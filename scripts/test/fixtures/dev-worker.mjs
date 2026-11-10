// Isolated native boundary for shutdown tests: never starts services or reads .env.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const role = process.argv[2];
if (role === 'descendant') {
  process.on('SIGTERM', () => {});
  process.on('SIGINT', () => {});
  process.send?.({pid:process.pid});
  setInterval(() => {}, 1000);
} else {
  process.on('SIGTERM', () => {
    if (role === 'leader-exits') process.exit(0);
  });
  process.on('SIGINT', () => {});
  const descendant = spawn(process.execPath, [fileURLToPath(import.meta.url), 'descendant'], {stdio:['ignore','ignore','ignore','ipc']});
  descendant.once('message', message => process.send?.({pid:process.pid,descendant:message.pid}));
  setInterval(() => {}, 1000);
}
