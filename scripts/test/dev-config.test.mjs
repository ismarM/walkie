import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readEnvironment, validateApi, validateUrl, lanUrl, defaultLanHost, checkHealth, missingMobileAuth, mobileAuthVariables, staleDependencies } from '../dev-config.mjs';
import { mkdirSync } from 'node:fs';
test('environment files load explicitly with shell precedence and no example loading', () => {
 const directory=mkdtempSync(`${tmpdir()}/walkie-dev-`);
 try {
  writeFileSync(`${directory}/.env`,'PORT=3001\nORS_API_KEY="synthetic-test-key"');
  writeFileSync(`${directory}/.env.local`,'PORT=3002');
  writeFileSync(`${directory}/.env.example`,'PORT=9999');
  assert.deepEqual(readEnvironment(directory,['.env','.env.local'],{PORT:'3003'}),{PORT:'3003',ORS_API_KEY:'synthetic-test-key'});
  assert.deepEqual(readEnvironment(directory,['missing'],{}),{});
 } finally {rmSync(directory,{recursive:true});}
});
test('configuration rejects missing credentials, invalid ports and unsafe URLs without echoing values',()=>{
 assert.equal(validateApi({ORS_API_KEY:'synthetic-test-key'}),3000);
 for(const env of [{},{ORS_API_KEY:'replace-with-your-private-key'},{ORS_API_KEY:'synthetic-test-key',PORT:'0'}]) assert.throws(()=>validateApi(env));
 for(const url of ['bad','ftp://host','https://user:private@host','https://host/api','https://host?secret=value']) assert.throws(()=>validateUrl(url),error=>!error.message.includes(url));
 assert.equal(validateUrl('https://host/'),'https://host');
});
test('LAN selection detects one IPv4, requires override for ambiguity and ignores loopback',()=>{
 const interfaces={lo:[{family:'IPv4',internal:true,address:'127.0.0.1'}],eth:[{family:'IPv4',internal:false,address:'192.168.1.2'}]};
 assert.equal(lanUrl(3000,undefined,interfaces),'http://192.168.1.2:3000');
 const multiple={...interfaces,vpn:[{family:'IPv4',internal:false,address:'10.0.0.2'}]};
 assert.throws(()=>lanUrl(3000,undefined,multiple));assert.throws(()=>lanUrl(3000,'unknown',multiple));
 assert.equal(lanUrl(3000,'192.168.1.2',multiple),'http://192.168.1.2:3000');
});
test('health validates the contract and returns safe errors for HTTP, JSON and network failures',async()=>{
 await checkHealth('http://host',async(url,options)=>{assert.equal(url,'http://host/api/health');assert.equal(options.redirect,'error');assert.ok(options.signal);return Response.json({status:'ok'});});
 for(const fetcher of [async()=>Response.json({status:'bad'}),async()=>Response.json({status:'ok'},{status:503}),async()=>new Response('invalid'),async()=>{throw Error('private');}]) await assert.rejects(checkHealth('http://host',fetcher),{message:'Backend health check failed. Start the API and check networking/configuration.'});
});


test('LAN selection prefers the routed interface over VMware and Docker addresses',()=>{
 const interfaces={wlan0:[{family:'IPv4',internal:false,address:'192.168.1.20'}],vmnet8:[{family:'IPv4',internal:false,address:'192.168.3.1'}],docker0:[{family:'IPv4',internal:false,address:'172.17.0.1'}]};
 const lookup=()=>JSON.stringify([{dev:'wlan0',prefsrc:'192.168.1.20'}]);
 const preferred=defaultLanHost(interfaces,lookup);
 assert.equal(preferred,'192.168.1.20');
 assert.equal(lanUrl(3000,undefined,interfaces,preferred),'http://192.168.1.20:3000');
 assert.equal(lanUrl(3000,'192.168.3.1',interfaces,preferred),'http://192.168.3.1:3000');
 for(const lookup of [()=>{throw Error('unavailable');},()=>'invalid',()=>JSON.stringify([{dev:'unknown'}]),()=>JSON.stringify([{dev:'wlan0',prefsrc:'10.0.0.99'}])]) {
  assert.equal(defaultLanHost(interfaces,lookup),undefined);
 }
 assert.throws(()=>lanUrl(3000,undefined,interfaces,null));
});

test('mobile sign-in check reports missing or placeholder names without values',()=>{
 const complete=Object.fromEntries(mobileAuthVariables.map(name=>[name,'synthetic-value']));
 assert.deepEqual(missingMobileAuth(complete),[]);
 assert.deepEqual(missingMobileAuth({}),mobileAuthVariables);
 assert.deepEqual(missingMobileAuth({...complete,EXPO_PUBLIC_FIREBASE_API_KEY:' ',EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID:'replace-me'}),['EXPO_PUBLIC_FIREBASE_API_KEY','EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID']);
});

test('stale dependency check detects missing and outdated workspace packages and skips links',()=>{
 const directory=mkdtempSync(`${tmpdir()}/walkie-deps-`);
 try {
  const lock={packages:{
   '':{name:'walkie',devDependencies:{tsx:'^4'}},
   'apps/mobile':{name:'@walkie/mobile',dependencies:{'expo-dev-client':'~58','@walkie/shared':'*',react:'19.3.0'}},
   'node_modules/tsx':{version:'4.20.0'},
   'node_modules/expo-dev-client':{version:'58.0.21'},
   'node_modules/@walkie/shared':{resolved:'packages/shared',link:true},
   'apps/mobile/node_modules/react':{version:'19.3.0'},
  }};
  writeFileSync(`${directory}/package-lock.json`,JSON.stringify(lock));
  const install=(path,version)=>{mkdirSync(`${directory}/${path}`,{recursive:true});writeFileSync(`${directory}/${path}/package.json`,JSON.stringify({version}));};
  install('node_modules/tsx','4.19.0');
  install('apps/mobile/node_modules/react','19.3.0');
  assert.deepEqual(staleDependencies(directory),['tsx (root): expected 4.20.0, found 4.19.0','expo-dev-client (apps/mobile): expected 58.0.21, found missing']);
  install('node_modules/tsx','4.20.0');install('node_modules/expo-dev-client','58.0.21');
  assert.deepEqual(staleDependencies(directory),[]);
 } finally {rmSync(directory,{recursive:true});}
});
