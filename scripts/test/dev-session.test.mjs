import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { startSession, tunnelUrl, publicEnvironment, readSession, assertFreePort, selectPorts } from '../dev-session.mjs';

test('port selection preserves free preferences and avoids occupied and overlapping ports',async()=>{
 assert.deepEqual(await selectPorts(3000,8081,async()=>{}),{port:3000,expoPort:8081});
 const checked=[];
 const ports=await selectPorts(8080,8081,async port=>{
  checked.push(port);
  if ([8080,8081].includes(port)) throw Object.assign(Error('busy'),{code:'EADDRINUSE'});
 });
 assert.deepEqual(ports,{port:8082,expoPort:8083});
 assert.deepEqual(checked,[8080,8082,8081,8083]);
});
test('port selection bounds retries and preserves non-occupancy errors',async()=>{
 let calls=0;
 await assert.rejects(selectPorts(65535,8081,async()=>{calls++;throw Object.assign(Error('busy'),{code:'EADDRINUSE'});}),/No free development port near 65535/);
 assert.equal(calls,1);
 await assert.rejects(selectPorts(3000,8081,async()=>{throw Object.assign(Error('denied'),{code:'EACCES'});}),/denied/);
});
test('occupied local listener remains usable while another port is selected',async()=>{
 const server=createServer();
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'0.0.0.0',resolve);});
 try {
  const busy=server.address().port;
  await assert.rejects(assertFreePort(busy),error=>error.code==='EADDRINUSE' && error.message.includes(String(busy)));
  const selected=await selectPorts(busy,busy===8081?8082:8081);
  assert.notEqual(selected.port,busy);assert.notEqual(selected.port,selected.expoPort);
  await assertFreePort(selected.port);await assertFreePort(selected.expoPort);
  assert.equal(server.listening,true);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('fallback API and Expo ports reach child processes, tunnel, health checks and session metadata',async()=>{
 const h=harness();
 const session=await startSession({...h.config,port:3001,expoPort:8083,apiEnv:{...h.config.apiEnv,PORT:'3000'}},h.options);
 try {
  assert.equal(h.launches[0].env.PORT,'3001');
  assert.ok(h.launches[1].args.includes('http://127.0.0.1:3001'));
  const args=h.launches[2].args;assert.equal(args[args.indexOf('--port')+1],'8083');
  assert.equal(h.healthCalls[0],'http://127.0.0.1:3001');
  assert.equal(h.states[0].port,3001);
 }finally{await session.stop();}
});
function child() { const result = new EventEmitter();result.stdout=new PassThrough();result.stderr=new PassThrough();return result; }
test('Cloudflare URL parsing handles split stderr chunks and ignores other URLs', async()=>{
 const process=child();const pending=tunnelUrl(process);
 process.stderr.write('See https://developers.cloudflare.com/\nhttps://new-session.trycloud');
 process.stderr.write('flare.com created\n');assert.equal(await pending,'https://new-session.trycloudflare.com');
 assert.equal(process.stderr.listenerCount('data'),0);
});
test('Cloudflare missing binary, premature exit, timeout and cancellation fail safely',async()=>{
 for(const event of ['error','exit']) {
  const process=child();const pending=assert.rejects(tunnelUrl(process),/cloudflared|Cloudflare/);
  process.emit(event,event==='error'?Error('private details'):1);await pending;
 }
 await assert.rejects(tunnelUrl(child(),5),/within 30 seconds/);
 const controller=new AbortController();const pending=assert.rejects(tunnelUrl(child(),30000,controller.signal),/stopped/);controller.abort();await pending;
});
function harness({publicFailure=false,cloudflareFailure=false}={}) {
 const launches=[],killed=[],states=[],healthCalls=[],errors=[];
 const options={
  spawnProcess(command,args,options) {
   const process=child();launches.push({command,args,...options,process});
   if(command==='cloudflared') queueMicrotask(()=>cloudflareFailure?process.emit('exit',1):process.stderr.write('https://fresh-api.trycloudflare.com'));
   return process;
  },
  health:async url=>{healthCalls.push(url);if(publicFailure && url.startsWith('https:'))throw Error('unavailable');},
  checkMetro:async()=>{},sleep:async()=>{},save:state=>states.push(state),clear:()=>states.push('cleared'),kill:process=>killed.push(process),
 };
 const config={port:3000,expoPort:8082,apiEnv:{ORS_API_KEY:'synthetic-backend-key'},mode:'tunnel',onFailure:error=>errors.push(error)};
 return {launches,killed,states,healthCalls,errors,options,config};
}
test('tunnel session starts API then Cloudflare then Expo with the fresh URL; shutdown owns all three',async()=>{
 const h=harness();const session=await startSession(h.config,h.options);
 assert.equal(h.launches.length,3);
 assert.ok(h.launches[0].args.includes('src/server.ts'));
 assert.equal(h.launches[1].command,'cloudflared');assert.ok(h.launches[1].args.includes('http://127.0.0.1:3000'));
 const expo=h.launches[2];assert.equal(expo.env.EXPO_PUBLIC_API_URL,'https://fresh-api.trycloudflare.com');
 assert.equal(expo.env.EXPO_NO_DOTENV,'1');assert.equal(expo.env.ORS_API_KEY,undefined);
 assert.deepEqual(expo.args.slice(-2),['--tunnel','expo']);assert.ok(expo.args.includes('--clear'));
 assert.deepEqual(h.healthCalls,['http://127.0.0.1:3000','https://fresh-api.trycloudflare.com']);
 assert.equal(h.states[0].url,session.url);await session.stop();assert.equal(h.killed.length,3);assert.equal(h.states.at(-1),'cleared');
});
test('failed public tunnel health or early Cloudflare exit prevents Expo and cleans API/tunnel',async()=>{
 for(const setting of [{publicFailure:true},{cloudflareFailure:true}]) {
  const h=harness(setting);await assert.rejects(startSession(h.config,h.options));
  assert.equal(h.launches.length,2);assert.equal(h.killed.length,2);assert.equal(h.states.at(-1),'cleared');
 }
});
test('Cloudflare exit after startup stops the whole session and clears session state',async()=>{
 const h=harness();const session=await startSession(h.config,h.options);
 h.launches[1].process.emit('exit',1);assert.equal(h.killed.length,3);assert.equal(h.errors.length,1);await session.stop();
});
test('LAN and configured modes preserve their URL without starting Cloudflare',async()=>{
 for(const mode of ['lan','configured']) {
  const h=harness();const session=await startSession({...h.config,mode,url:'http://192.168.1.2:3000'},h.options);
  assert.equal(h.launches.length,2);assert.equal(h.launches[1].env.EXPO_PUBLIC_API_URL,'http://192.168.1.2:3000');await session.stop();
 }
 assert.deepEqual(publicEnvironment({ORS_API_KEY:'synthetic',PATH:'path'}),{PATH:'path'});
});

test('Expo waits through Cloudflare DNS/health propagation and overrides a stale mobile URL',async()=>{
 const h=harness();let publicCalls=0;
 const previous=process.env.EXPO_PUBLIC_API_URL;
 process.env.EXPO_PUBLIC_API_URL='https://stale-api.example.com';
 try {
  const health=async url=>{
   if(url.startsWith('https:') && ++publicCalls<3) {
    assert.equal(h.launches.length,2,'Expo must not start before public health succeeds');
    throw new TypeError('DNS not ready');
   }
  };
  const session=await startSession(h.config,{...h.options,health});
  assert.equal(publicCalls,3);assert.equal(h.launches[2].env.EXPO_PUBLIC_API_URL,'https://fresh-api.trycloudflare.com');
  assert.equal(h.launches[1].env.ORS_API_KEY,undefined);await session.stop();
 } finally {if(previous===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=previous;}
});


test('checker session metadata accepts a live owner and rejects stale or invalid state',()=>{
 const directory=mkdtempSync(`${tmpdir()}/walkie-session-`),file=`${directory}/session.json`;
 try {
  const state={pid:process.pid,port:3000,url:'https://fresh-api.trycloudflare.com'};
  writeFileSync(file,JSON.stringify(state));assert.deepEqual(readSession(file),state);
  for(const bad of [{...state,pid:2147483647},{...state,pid:-1},{...state,port:0},{...state,url:'https://user:private@host'}]) {
   writeFileSync(file,JSON.stringify(bad));assert.equal(readSession(file),undefined);
  }
  writeFileSync(file,'invalid');assert.equal(readSession(file),undefined);
 }finally{rmSync(directory,{recursive:true});}
});

test('public child filtering removes private provider keys and aliases without mutating backend configuration',()=>{
 const env={PATH:'/bin',ORS_API_KEY:'synthetic-ors-private',MISTRAL_API_KEY:'synthetic-llm-private',
  OPENAI_API_KEY:'synthetic-future-private',PREPARATION_MODE:'mock',
  EXPO_PUBLIC_BAD:'prefix-synthetic-llm-private-suffix',EXPO_PUBLIC_OTHER:'synthetic-future-private',EXPO_PUBLIC_OK:'ordinary'};
 const copy={...env};
 assert.deepEqual(publicEnvironment(env),{PATH:'/bin',EXPO_PUBLIC_OK:'ordinary'});
 assert.deepEqual(env,copy);
});

test('launcher isolates shell and file credentials from Cloudflare/Expo; backend receives private configuration',async()=>{
 const directory=mkdtempSync(`${tmpdir()}/walkie-secret-test-`);
 const inherited={ORS_API_KEY:'synthetic-shell-ors',MISTRAL_API_KEY:'synthetic-shell-mistral',
  EXPO_PUBLIC_SHELL_ALIAS:'synthetic-shell-mistral',EXPO_PUBLIC_FILE_ALIAS:'prefix-synthetic-file-mistral'};
 const previous=Object.fromEntries(Object.keys(inherited).map(key=>[key,process.env[key]]));
 const {readEnvironment}=await import('../dev-config.mjs');
 try {
  writeFileSync(`${directory}/.env`,'ORS_API_KEY=synthetic-file-ors\nMISTRAL_API_KEY=synthetic-file-mistral\nPREPARATION_MODE=mock\nNODE_ENV=development\n');
  Object.assign(process.env,inherited);
  for(const shell of [false,true]) {
   const apiEnv=readEnvironment(directory,['.env'],shell?inherited:{});
   process.env.EXPO_PUBLIC_FILE_ALIAS=`prefix-${apiEnv.MISTRAL_API_KEY}`;
   const h=harness();
   const session=await startSession({...h.config,apiEnv},h.options);
   try {
    assert.equal(h.launches[0].env.MISTRAL_API_KEY,shell?'synthetic-shell-mistral':'synthetic-file-mistral');
    assert.equal(h.launches[0].env.ORS_API_KEY,shell?'synthetic-shell-ors':'synthetic-file-ors');
    assert.equal(h.launches[0].env.PREPARATION_MODE,'mock');
    for(const child of h.launches.slice(1)) {
     assert.equal(child.env.ORS_API_KEY,undefined);assert.equal(child.env.MISTRAL_API_KEY,undefined);
     assert.equal(child.env.PREPARATION_MODE,undefined);
     const serialized=JSON.stringify(child.env);
     for(const sentinel of ['synthetic-shell-ors','synthetic-shell-mistral','synthetic-file-ors','synthetic-file-mistral']) {
      assert.equal(serialized.includes(sentinel),false);
     }
    }
   }finally{await session.stop();}
  }
 }finally{
  for(const [key,value] of Object.entries(previous)) {if(value===undefined)delete process.env[key];else process.env[key]=value;}
  rmSync(directory,{recursive:true});
 }
});

test('Mistral tunnel launch passes explicit mode/key only to API and performs health checks only',async()=>{
 const h=harness();
 const apiEnv={...h.config.apiEnv,PREPARATION_MODE:'mistral',MISTRAL_API_KEY:'synthetic-mistral-step5'};
 const session=await startSession({...h.config,apiEnv},h.options);
 try {
  assert.equal(h.launches[0].env.PREPARATION_MODE,'mistral');
  assert.equal(h.launches[0].env.MISTRAL_API_KEY,'synthetic-mistral-step5');
  for(const child of h.launches.slice(1)) {
   assert.equal(child.env.PREPARATION_MODE,undefined);
   assert.equal(child.env.MISTRAL_API_KEY,undefined);
   assert.equal(JSON.stringify(child.env).includes('synthetic-mistral-step5'),false);
  }
  assert.deepEqual(h.healthCalls,['http://127.0.0.1:3000','https://fresh-api.trycloudflare.com']);
  assert.equal(h.launches.length,3);
  assert.deepEqual(h.launches[2].args.slice(-2),['--tunnel','expo']);
 }finally{await session.stop();}
});

test('development build options compose with networking and reject ambiguous flags',async()=>{
 const {sessionOptions}=await import('../dev-session.mjs');
 assert.deepEqual(sessionOptions(['--dev-client']),{mode:'tunnel',devClient:true});
 assert.deepEqual(sessionOptions([]),{mode:'tunnel',devClient:false});
 assert.deepEqual(sessionOptions(['--lan','--dev-client']),{mode:'lan',devClient:true});
 for(const args of [['--bad'],['--lan','--tunnel'],['--dev-client','--dev-client']]) assert.throws(()=>sessionOptions(args),/Usage/);
});
test('missing private env is explicit and occupied development API port fails without fallback',async()=>{
 const {requireApiEnvironment,checkDevelopmentApiPort}=await import('../dev-session.mjs');
 assert.throws(()=>requireApiEnvironment(()=>false),/Missing apps\/api\/\.env/);
 requireApiEnvironment(()=>true);
 await assert.rejects(checkDevelopmentApiPort(3000,async()=>{throw Object.assign(Error(),{code:'EADDRINUSE'});}),/API port 3000 is occupied.*old backend/);
 await assert.rejects(checkDevelopmentApiPort(3000,async()=>{throw Error('denied');}),/denied/);
 await checkDevelopmentApiPort(3000,async()=>{});
});
test('development build waits for Metro and prints a QR for its bundle tunnel',async()=>{
 const h=harness();const qr=[];let calls=0;
 const session=await startSession({...h.config,devClient:true},{...h.options,
  fetchMetro:async url=>{
   assert.equal(url,'http://127.0.0.1:8082/_expo/open?platform=ios&runtime=custom');
   if(++calls===1) throw Error('starting');
   return {ok:true,json:async()=>({url:'walkie://?__expo_url=https%3A%2F%2Fmetro.ngrok.app'})};
  },printQr:async url=>qr.push(url)});
 try {
  assert.equal(calls,2);
  assert.deepEqual(qr,['walkie://expo-development-client/?url=https%3A%2F%2Fmetro.ngrok.app%2F']);
  const expo=h.launches[2];
  assert.equal(expo.env.EXPO_NO_QR_CODE,'1');
  assert.ok(expo.args.includes('--dev-client'));assert.ok(!expo.args.includes('--go'));
  assert.equal(expo.args[expo.args.indexOf('--scheme')+1],'walkie');
  assert.deepEqual(expo.args.slice(-2),['--tunnel','expo']);
  assert.equal(expo.env.EXPO_PUBLIC_API_URL,'https://fresh-api.trycloudflare.com');
 }finally{await session.stop();}
});
test('invalid Metro links never become QR codes; readiness failure cleans up children',async()=>{
 const {developmentClientUrl}=await import('../dev-session.mjs');
 for(const url of ['exp://host','walkie://?url=file:///private','walkie://?url=https://user:pass@host']) assert.throws(()=>developmentClientUrl({url}));
 assert.equal(developmentClientUrl({url:'walkie://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081'}),
  'walkie://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081%2F');
 const h=harness();let printed=false;
 await assert.rejects(startSession({...h.config,devClient:true},{...h.options,fetchMetro:async()=>({ok:false}),printQr:async()=>{printed=true;}}),/Metro did not provide/);
 assert.equal(printed,false);assert.equal(h.killed.length,3);
});

test('development build forwards public sign-in values from apps/mobile/.env despite EXPO_NO_DOTENV; secrets and stale API URL never',async()=>{
 const {mobileFilePublicEnvironment}=await import('../dev-session.mjs');
 const file=mobileFilePublicEnvironment({EXPO_PUBLIC_FIREBASE_API_KEY:'public-firebase',EXPO_PUBLIC_API_URL:'https://stale.example.com',
  GOOGLE_IOS_URL_SCHEME:'build-only',PATH:'/bin'});
 assert.deepEqual(file,{EXPO_PUBLIC_FIREBASE_API_KEY:'public-firebase'});
 const h=harness();const links=[];
 const session=await startSession({...h.config,devClient:true,mobileFileEnv:{...file,EXPO_PUBLIC_ORS_API_KEY:'leak'}},{...h.options,
  fetchMetro:async()=>({ok:true,json:async()=>({url:'walkie://?__expo_url=https%3A%2F%2Fmetro.ngrok.app'})}),
  printQr:async()=>{},onDevClientLink:async(link,url)=>links.push([link,url])});
 try {
  const expo=h.launches[2];
  assert.equal(expo.env.EXPO_PUBLIC_FIREBASE_API_KEY,'public-firebase');
  assert.equal(expo.env.EXPO_PUBLIC_API_URL,'https://fresh-api.trycloudflare.com');
  assert.equal(expo.env.EXPO_PUBLIC_ORS_API_KEY,undefined);
  assert.equal(expo.env.EXPO_NO_DOTENV,'1');
  assert.deepEqual(links,[['walkie://expo-development-client/?url=https%3A%2F%2Fmetro.ngrok.app%2F','https://fresh-api.trycloudflare.com']]);
 }finally{await session.stop();}
});

test('tunnel-mode development build waits until Metro reports the HTTPS tunnel instead of a LAN URL',async()=>{
 const h=harness();const qr=[];let calls=0;
 const session=await startSession({...h.config,devClient:true},{...h.options,
  fetchMetro:async()=>({ok:true,json:async()=>({url:++calls<3?'walkie://?url=http%3A%2F%2F192.168.0.43%3A8081':'walkie://?url=https%3A%2F%2Fmetro.ngrok.app'})}),
  printQr:async url=>qr.push(url)});
 try {
  assert.equal(calls,3);
  assert.deepEqual(qr,['walkie://expo-development-client/?url=https%3A%2F%2Fmetro.ngrok.app%2F']);
 }finally{await session.stop();}
});


test('public Metro manifest rejects dead tunnels and invalid asset origins before issuing QR', async () => {
 const {checkMetroManifest}=await import('../dev-session.mjs');
 const link='walkie://expo-development-client/?url=https%3A%2F%2Fmetro.example.com';
 await checkMetroManifest(link,async(url,options)=>{
  assert.equal(url,'https://metro.example.com');
  assert.equal(options.headers['expo-platform'],'ios');
  return Response.json({launchAsset:{url:'https://metro.example.com/index.bundle?platform=ios'}});
 });
 for(const fetcher of [
  async()=>new Response('dead tunnel',{status:404}),
  async()=>new Response('<html>proxy failure</html>'),
  async()=>Response.json({launchAsset:{url:'https://other.example.com/index.bundle'}}),
  async()=>{throw new TypeError('network failure');},
 ]) await assert.rejects(checkMetroManifest(link,fetcher),/Public Metro manifest is unavailable/);
 const h=harness();let printed=false;
 await assert.rejects(startSession({...h.config,devClient:true},{...h.options,
  fetchMetro:async()=>Response.json({url:'walkie://?url=https%3A%2F%2Fmetro.example.com'}),
  checkMetro:async()=>{throw Error('Public Metro manifest is unavailable');},
  printQr:async()=>{printed=true;},
 }),/Public Metro manifest is unavailable/);
 assert.equal(printed,false);assert.equal(h.killed.length,3);assert.equal(h.states.at(-1),'cleared');
});
