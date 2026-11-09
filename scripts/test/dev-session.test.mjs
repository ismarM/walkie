import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { startSession, tunnelUrl, publicEnvironment, readSession } from '../dev-session.mjs';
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
  sleep:async()=>{},save:state=>states.push(state),clear:()=>states.push('cleared'),kill:process=>killed.push(process),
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
 assert.deepEqual(expo.args.slice(-2),['--tunnel','ngrok']);assert.ok(expo.args.includes('--clear'));
 assert.deepEqual(h.healthCalls,['http://127.0.0.1:3000','https://fresh-api.trycloudflare.com']);
 assert.equal(h.states[0].url,session.url);session.stop();assert.equal(h.killed.length,3);assert.equal(h.states.at(-1),'cleared');
});
test('failed public tunnel health or early Cloudflare exit prevents Expo and cleans API/tunnel',async()=>{
 for(const setting of [{publicFailure:true},{cloudflareFailure:true}]) {
  const h=harness(setting);await assert.rejects(startSession(h.config,h.options));
  assert.equal(h.launches.length,2);assert.equal(h.killed.length,2);assert.equal(h.states.at(-1),'cleared');
 }
});
test('Cloudflare exit after startup stops the whole session and clears session state',async()=>{
 const h=harness();const session=await startSession(h.config,h.options);
 h.launches[1].process.emit('exit',1);assert.equal(h.killed.length,3);assert.equal(h.errors.length,1);session.stop();
});
test('LAN and configured modes preserve their URL without starting Cloudflare',async()=>{
 for(const mode of ['lan','configured']) {
  const h=harness();const session=await startSession({...h.config,mode,url:'http://192.168.1.2:3000'},h.options);
  assert.equal(h.launches.length,2);assert.equal(h.launches[1].env.EXPO_PUBLIC_API_URL,'http://192.168.1.2:3000');session.stop();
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
  assert.equal(h.launches[1].env.ORS_API_KEY,undefined);session.stop();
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
