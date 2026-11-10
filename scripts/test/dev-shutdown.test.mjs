import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startSession } from '../dev-session.mjs';
import { EventEmitter } from 'node:events';

const fixture = new URL('./fixtures/dev-session-driver.mjs',import.meta.url);
function driver(phase = 'ready') {
  const child = fork(fixture,[phase],{silent:true});
  const workers = [], messages = [];
  let output = '';
  child.stdout.on('data',chunk => {output += chunk;});
  child.stderr.on('data',chunk => {output += chunk;});
  child.on('message',message => {messages.push(message);if(message.worker) workers.push(message.worker);});
  const exited = new Promise(resolve => child.once('exit',(code,signal) => resolve({code,signal})));
  return {child,workers,messages,exited,output:()=>output};
}
function alive(pid) {try{process.kill(pid,0);return true;}catch(error){if(error.code === 'ESRCH')return false;throw error;}}
async function until(predicate, message, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() >= deadline) assert.fail(message);
    await delay(20);
  }
}
async function cleanup(instance) {
  // Only the exact PIDs/PGIDs created by this test; never names or occupied ports.
  for (const {pid} of instance.workers) {try{process.kill(-pid,'SIGKILL');}catch{}}
  if (instance.child.exitCode === null && instance.child.signalCode === null) instance.child.kill('SIGKILL');
  await instance.exited;
}
async function assertStopped(instance, expectedCode = 0) {
  const result = await Promise.race([instance.exited,delay(5000,{timeout:true},{ref:false})]);
  assert.deepEqual(result,{code:expectedCode,signal:null},instance.output());
  await until(()=>instance.workers.every(({pid,descendant}) => !alive(pid) && !alive(descendant)),
    'owned group leaders and descendants must all be gone');
  return result;
}

for (const signal of ['SIGINT','SIGTERM']) {
  test(`native ${signal} cleans three resistant process groups and preserves a separate session`, {skip:process.platform === 'win32',timeout:15000}, async()=>{
    const owned = driver(), unrelated = driver();
    try {
      await until(()=>[owned,unrelated].every(instance=>instance.messages.some(message=>message.phase === 'ready')),'both sessions start');
      assert.equal(owned.workers.length,3);assert.equal(unrelated.workers.length,3);
      owned.child.kill(signal);
      // npm/terminal forwarding can repeat a signal. Handlers must remain installed
      // throughout the grace period rather than reverting to default termination.
      await delay(30);owned.child.kill(signal);owned.child.kill(signal === 'SIGINT' ? 'SIGTERM' : 'SIGINT');
      await assertStopped(owned);
      assert.equal(owned.messages.some(message=>message.failure),false,owned.output());
      assert.ok(unrelated.workers.every(({pid,descendant})=>alive(pid) && alive(descendant)));
      unrelated.child.kill('SIGTERM');await assertStopped(unrelated);
    } finally {await cleanup(owned);await cleanup(unrelated);}
  });
}
for (const phase of ['startup','leader-exits','stop','child-failure']) {
  test(`native cleanup handles ${phase}`, {skip:process.platform === 'win32',timeout:10000}, async()=>{
    const instance = driver(phase);
    try {
      if (phase !== 'stop') {
        await until(()=>instance.messages.some(message=>message.phase === (phase === 'startup' ? 'startup' : 'ready')),'fixture reaches shutdown point');
        if (phase === 'child-failure') instance.child.send('exit-child');
        else instance.child.kill('SIGTERM');
      }
      await assertStopped(instance,phase === 'child-failure' ? 1 : 0);
      assert.equal(instance.workers.length,phase === 'startup' ? 1 : 3);
    } finally {await cleanup(instance);}
  });
}

test('cleanup is awaitable/idempotent, retains exited leaders and escalates only still-owned groups',async()=>{
  const children=[], signals=[], live=new Set(), failures=[];
  const before = ['SIGINT','SIGTERM'].map(signal=>process.listenerCount(signal));
  const session = await startSession({port:3000,expoPort:8081,apiEnv:{},mode:'lan',url:'http://127.0.0.1:3000',onFailure:error=>failures.push(error)}, {
    spawnProcess() {const child=new EventEmitter();child.pid=40000+children.length;children.push(child);live.add(child);return child;},
    health:async()=>{},save(){},clear(){},shutdownGraceMs:10,shutdownKillMs:10,
    isAlive:child=>live.has(child),
    kill(child,signal) {
      signals.push([child.pid,signal]);
      if(child === children[0] || signal === 'SIGKILL') live.delete(child);
    },
  });
  const first = session.stop();assert.equal(first,session.stop());
  // The leader may have exited; its resistant descendants still need SIGKILL.
  children[1].emit('exit',0);
  await first;await session.done;
  assert.deepEqual(signals,[[40000,'SIGTERM'],[40001,'SIGTERM'],[40001,'SIGKILL']]);
  assert.equal(failures.length,0);
  assert.deepEqual(['SIGINT','SIGTERM'].map(signal=>process.listenerCount(signal)),before);
  await session.stop();assert.equal(signals.length,3);
});

test('npm foreground-group Ctrl+C cleans detached Walkie groups', {skip:process.platform === 'win32',timeout:12000}, async()=>{
  const directory = mkdtempSync(`${tmpdir()}/walkie-npm-shutdown-`);
  writeFileSync(`${directory}/package.json`,JSON.stringify({private:true,scripts:{dev:`node "${fileURLToPath(fixture)}"`}}));
  const child = spawn('npm',['run','dev'],{cwd:directory,detached:true,stdio:['ignore','pipe','pipe']});
  const workers=[];
  let output='';
  child.stdout.on('data',chunk=>{output+=chunk;});
  child.stderr.on('data',chunk=>{output+=chunk;});
  const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));
  try {
    await until(()=>{
      for (const line of output.split('\n')) {
        try {const message=JSON.parse(line);if(message.worker && !workers.some(worker=>worker.pid === message.worker.pid))workers.push(message.worker);}catch{}
      }
      return output.includes('"phase":"ready"');
    },'npm launches all three native process groups');
    assert.equal(workers.length,3);
    // A terminal Ctrl+C signals the foreground group, including npm and its shell.
    // API, cloudflared and Expo were detached and must be cleaned explicitly.
    process.kill(-child.pid,'SIGINT');
    await until(()=>workers.every(({pid,descendant})=>!alive(pid) && !alive(descendant)),'npm Ctrl+C must leave no owned processes');
    const result=await Promise.race([exited,delay(5000,{timeout:true},{ref:false})]);
    assert.equal(result.timeout,undefined,output);
  } finally {
    for(const {pid} of workers){try{process.kill(-pid,'SIGKILL');}catch{}}
    try{process.kill(-child.pid,'SIGKILL');}catch{}
    await exited;
    rmSync(directory,{recursive:true});
  }
});

test('shutdown failures are reported without targeting anything outside the owned groups',async()=>{
  const signals=[],failures=[];
  let count=0;
  const session=await startSession({port:3000,expoPort:8081,apiEnv:{},mode:'lan',url:'http://127.0.0.1:3000',onFailure:error=>failures.push(error.message)}, {
    spawnProcess(){const child=new EventEmitter();child.pid=41000+count++;return child;},
    health:async()=>{},save(){},clear(){},shutdownGraceMs:1,shutdownKillMs:1,isAlive:()=>true,
    kill(child,signal){signals.push([child.pid,signal]);throw Object.assign(Error('private OS details'),{code:'EPERM'});},
  });
  await session.stop();await session.done;
  assert.equal(signals.length,4);
  assert.deepEqual(signals,[[41000,'SIGTERM'],[41001,'SIGTERM'],[41000,'SIGKILL'],[41001,'SIGKILL']]);
  assert.ok(failures.includes('Owned development process groups did not exit after forced shutdown.'));
  assert.ok(failures.every(message=>!message.includes('private OS details')));
});

test('synchronous startup failure awaits cleanup of earlier owned groups',async()=>{
  const signals=[];
  let count=0;
  await assert.rejects(startSession({port:3000,expoPort:8081,apiEnv:{},mode:'lan',url:'http://127.0.0.1:3000'}, {
    spawnProcess(){if(count++)throw Error('spawn failed');const child=new EventEmitter();child.pid=42000;return child;},
    health:async()=>{},save(){},clear(){},isAlive:()=>false,
    kill(child,signal){signals.push([child.pid,signal]);},
  }),/spawn failed/);
  assert.deepEqual(signals,[[42000,'SIGTERM']]);
});
