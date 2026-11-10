import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startSession } from '../../dev-session.mjs';
const report = message => process.send ? process.send(message) : console.log(JSON.stringify(message));
const phase = process.argv[2] ?? 'ready';
const launches = [];
const started = [];
const config = {port:3000,expoPort:8081,apiEnv:{},mode:'tunnel',onFailure:error => {
  report({failure:error.message});process.exitCode = 1;
}};
process.channel?.unref();
try {
const session = await startSession(config, {
  spawnProcess(_command, _args, options) {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./dev-worker.mjs',import.meta.url)),
      phase === 'leader-exits' ? 'leader-exits' : 'resistant'], {detached:options.detached,stdio:['ignore','pipe','pipe','ipc']});
    launches.push(child);
    started.push(new Promise(resolve => child.once('message', message => {
      report({worker:message});
      if (_command === 'cloudflared') child.stderr.emit('data',Buffer.from('https://isolated-test.trycloudflare.com'));
      resolve();
    })));
    return child;
  },
  async health() {
    await started.at(-1);
    if (phase === 'startup') {
      report({phase:'startup'});
      // Real readiness checks are bounded; this exercises shutdown while one is pending.
      await new Promise(resolve => setTimeout(resolve,250));
      throw Error('not ready');
    }
  },
  save() {}, clear() {},
  shutdownGraceMs:150, shutdownKillMs:500,
});
await started.at(-1);
report({phase:'ready'});
if (phase === 'stop') {await session.stop(); process.disconnect?.();}
else {
  process.on('message', message => {
    if (message === 'exit-child') launches[0].kill('SIGKILL');
  });
  // IPC should not keep the driver alive after its owned processes have stopped.
  process.channel?.unref();
}

} catch (error) {if (error.name !== 'AbortError') throw error;process.disconnect?.();}
