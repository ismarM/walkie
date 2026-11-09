import { spawn } from 'node:child_process';
import { assertNode, apiEnvironment, mobileEnvironment, validateApi, validateUrl, lanUrl, checkHealth, root } from './dev-config.mjs';
const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true; process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
  const timer = setTimeout(() => { for (const child of children) child.kill('SIGKILL'); }, 3000);
  timer.unref();
}
function launch(args, cwd, env) {
  const child = spawn(process.execPath, args, {cwd, env, stdio:'inherit'});
  children.push(child);
  child.on('error', () => { console.error('Development process could not start.'); stop(1); });
  child.on('exit', code => { if (!stopping) stop(code ?? 1); });
  return child;
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
try {
  assertNode();
  const args = process.argv.slice(2);
  if (args.some(arg => !['--lan','--tunnel'].includes(arg)) || args.includes('--lan') && args.includes('--tunnel')) throw Error('Usage: npm run dev -- [--lan | --tunnel]');
  const apiEnv = apiEnvironment();
  const port = validateApi(apiEnv);
  const url = args.includes('--lan') ? lanUrl(port, process.env.WALKIE_DEV_HOST) : validateUrl(mobileEnvironment().EXPO_PUBLIC_API_URL);
  // Fail rather than accidentally connecting Expo to another process already on this port.
  let occupied = false;
  try { await checkHealth(`http://127.0.0.1:${port}`); occupied = true; } catch {}
  if (occupied) throw Error('A healthy API is already running. Stop it before npm run dev, or use the separate commands.');
  const api = launch(['--env-file-if-exists=.env','--import','tsx','--watch','src/server.ts'], `${root}/apps/api`, apiEnv);
  let ready = false;
  for (let attempt=0; attempt<30 && !stopping; attempt++) {
    try { await checkHealth(`http://127.0.0.1:${port}`); ready = true; break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (!ready || api.exitCode !== null || stopping) throw Error('API did not become ready. Check the API terminal output.');
  // Supply only the public API URL; never pass backend file credentials to Expo.
  const mobileEnv = {...process.env, EXPO_PUBLIC_API_URL:url, EXPO_NO_DOTENV:'1'};
  delete mobileEnv.ORS_API_KEY;
  if (args.includes('--lan')) mobileEnv.REACT_NATIVE_PACKAGER_HOSTNAME = new URL(url).hostname;
  console.log('API ready. Starting Expo with the session API URL; environment files unchanged.');
  launch([`${root}/node_modules/expo/bin/cli`,'start','--go', ...(args.includes('--tunnel') ? ['--tunnel','ngrok'] : ['--lan'])], `${root}/apps/mobile`, mobileEnv);
} catch (error) { console.error(error.message); stop(1); }
