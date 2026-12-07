import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs';
import { root, checkHealth, validateUrl, mobileEnvironment } from './dev-config.mjs';

export const sessionFile = `${root}/.expo/walkie-dev.json`;
// Backend provider configuration is never inherited by public-facing children. F5R removed AI from the
// product; the former AI names stay filtered so a stale local .env value can never reach Expo or a tunnel.
const backendSecret = /^(?:EXPO_PUBLIC_)?(ORS|MISTRAL|OPENAI|ANTHROPIC|GEMINI|GOOGLE)_API_KEY$/i;
export function publicEnvironment(env, privateEnv = env) {
  const secrets = [env, privateEnv].flatMap(source => Object.entries(source)
    .filter(([key, value]) => backendSecret.test(key) && typeof value === 'string' && value.trim())
    .map(([, value]) => value));
  return Object.fromEntries(Object.entries(env).filter(([key, value]) =>
    !backendSecret.test(key) && key !== 'PREPARATION_MODE' &&
    !(typeof value === 'string' && secrets.some(secret => value.includes(secret)))));
}
// Expo runs with EXPO_NO_DOTENV, so public client values from apps/mobile/.env
// (e.g. EXPO_PUBLIC_FIREBASE_*) must be forwarded explicitly. The API URL always
// comes from the session; secrets are still removed by publicEnvironment().
export function mobileFilePublicEnvironment(env = mobileEnvironment()) {
  return Object.fromEntries(Object.entries(env).filter(([key, value]) =>
    key.startsWith('EXPO_PUBLIC_') && key !== 'EXPO_PUBLIC_API_URL' && typeof value === 'string'));
}
export function assertFreePort(port) {
  return new Promise((resolve,reject) => {
    const server = createServer();
    server.once('error', cause => reject(Object.assign(Error(`Cannot use development port ${port} (${cause.code ?? 'unknown error'}).`), {code:cause.code})));
    server.listen(port,'0.0.0.0', () => server.close(resolve));
  });
}
export async function selectPorts(port, expoPort, check = assertFreePort) {
  const available = async (preferred, excluded) => {
    for (let candidate = preferred; candidate <= Math.min(65535,preferred + 99); candidate++) {
      if (candidate === excluded) continue;
      try {await check(candidate);return candidate;} catch (error) {
        if (error.code !== 'EADDRINUSE') throw error;
      }
    }
    throw Error(`No free development port near ${preferred}. Stop an old session or choose PORT / WALKIE_EXPO_PORT.`);
  };
  const selectedPort = await available(port,expoPort);
  return {port:selectedPort,expoPort:await available(expoPort,selectedPort)};
}
// Keep Expo Go as the default for existing workflows.
export function sessionOptions(args) {
  const networks = args.filter(arg => ['--lan','--tunnel','--configured'].includes(arg));
  if (new Set(args).size !== args.length || networks.length > 1 ||
      args.some(arg => !['--lan','--tunnel','--configured','--dev-client'].includes(arg))) {
    throw Error('Usage: npm run dev -- [--tunnel | --lan | --configured] [--dev-client]');
  }
  return {mode: networks[0]?.slice(2) ?? 'tunnel', devClient: args.includes('--dev-client')};
}
export function requireApiEnvironment(exists = existsSync) {
  if (!exists(`${root}/apps/api/.env`)) {
    throw Error('Missing apps/api/.env. Configure it privately from apps/api/.env.example before running npm run dev. No environment files were changed.');
  }
}
export async function checkDevelopmentApiPort(port, check = assertFreePort) {
  try {await check(port);} catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    throw Error(`API port ${port} is occupied, possibly by an old backend. Stop that process before starting a development build. No existing process was stopped.`);
  }
}
export function developmentClientUrl(info) {
  const link = new URL(info.url);
  if (link.protocol !== 'walkie:') throw Error('Metro did not return a Walkie development-client URL.');
  const address = link.searchParams.get('__expo_url') ?? link.searchParams.get('url');
  const metro = new URL(address);
  if (!['http:', 'https:'].includes(metro.protocol) || metro.username || metro.password) {
    throw Error('Metro returned an invalid development server URL.');
  }
  return `walkie://expo-development-client/?url=${encodeURIComponent(metro.href)}`;
}
export async function checkMetroManifest(link, fetcher = fetch, signal) {
  const origin = new URL(new URL(link).searchParams.get('url')).origin;
  try {
    const response = await fetcher(origin, {
      headers: {'expo-platform': 'ios', accept: 'application/expo+json'},
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
      redirect: 'error',
    });
    if (!response.ok) throw Error();
    const manifest = await response.json();
    if (new URL(manifest.launchAsset.url).origin !== origin) throw Error();
  } catch {
    throw Error('Public Metro manifest is unavailable. No QR was issued. Check the Expo tunnel and restart npm run device.');
  }
}
async function printDevelopmentQr(url) {
  // Reuse the installed Expo CLI QR renderer; no additional dependency.
  const require = createRequire(import.meta.url);
  const cli = require.resolve('@expo/cli/package.json');
  require(`${cli.slice(0, -'package.json'.length)}build/src/utils/qr.js`).printQRCode(url).print();
  console.log(`Development build: ${url}`);
}
export function tunnelUrl(child, timeout = 30000, signal) {
  return new Promise((resolve,reject) => {
    let buffer = '';
    const clean = () => {
      clearTimeout(timer);
      child.stdout?.off('data',onData);child.stderr?.off('data',onData);
      child.off('error',onError);child.off('exit',onExit);
      signal?.removeEventListener('abort',onAbort);
    };
    const onAbort = () => {clean();reject(Error('Development session stopped.'));};
    const onError = () => { clean();reject(Error('Cannot start cloudflared. Install it and ensure it is on PATH.')); };
    const onExit = () => { clean();reject(Error('Cloudflare exited before creating the API tunnel. Check network access and cloudflared configuration.')); };
    const onData = chunk => {
      buffer = (buffer + chunk.toString()).slice(-16384);
      const match = buffer.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com\b/);
      if (match) {clean();resolve(match[0]);}
    };
    const timer = setTimeout(() => {clean();reject(Error('Cloudflare did not provide an API tunnel URL within 30 seconds.'));},timeout);
    child.stdout?.on('data',onData);child.stderr?.on('data',onData);
    child.once('error',onError);child.once('exit',onExit);
    signal?.addEventListener('abort',onAbort,{once:true});
    if (signal?.aborted) onAbort();
  });
}
export function readSession(file = sessionFile) {
  try {
    const state = JSON.parse(readFileSync(file,'utf8'));
    if (!Number.isInteger(state.pid) || state.pid <= 0 || !Number.isInteger(state.port) || state.port < 1 || state.port > 65535) return undefined;
    process.kill(state.pid,0);
    return {...state,url:validateUrl(state.url)};
  } catch {return undefined;}
}

function signalChildGroup(child, signal) {
  if (!Number.isInteger(child.pid) || child.pid <= 1) return;
  if (process.platform === 'win32') {
    // taskkill targets this exact tree; never match executable names or ports.
    return new Promise((resolve,reject) => {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {stdio:'ignore',timeout:1500});
      killer.once('error',reject);
      killer.once('exit',code => {
        if (code === 0 || !childGroupAlive(child)) resolve();
        else reject(Error('Could not stop the owned development process tree.'));
      });
    });
  }
  try {process.kill(-child.pid,signal);} catch (error) {if (error.code !== 'ESRCH') throw error;}
}
function childGroupAlive(child) {
  if (!Number.isInteger(child.pid) || child.pid <= 1) return false;
  if (process.platform === 'win32') return child.exitCode === null && child.signalCode === null;
  try {process.kill(-child.pid,0);return true;} catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

export async function startSession({port,expoPort,apiEnv,mode,url,devClient = false,mobileFileEnv = {},onFailure = () => {}}, {
  spawnProcess = spawn, health = checkHealth, sleep = delay,
  save = state => {mkdirSync(`${root}/.expo`,{recursive:true});writeFileSync(sessionFile,JSON.stringify(state),{mode:0o600});},
  clear = () => {try {if (JSON.parse(readFileSync(sessionFile,'utf8')).pid === process.pid) unlinkSync(sessionFile);} catch {}},
  kill = signalChildGroup, isAlive = childGroupAlive,
  fetchMetro = fetch, checkMetro = checkMetroManifest, printQr = printDevelopmentQr, onDevClientLink = () => {},
  shutdownGraceMs = 1500, shutdownKillMs = 1000,
} = {}) {
  const children = [];
  const controller = new AbortController();
  let stopping = false;
  let interrupted = false;
  let shutdown;
  let resolveDone;
  const done = new Promise(resolve => {resolveDone = resolve;});
  const stop = () => {
    if (stopping) return shutdown;
    stopping = true;controller.abort();clear();
    // Capture only groups spawned by this session. Keep groups after their leader
    // exits: watchers and tunnels can leave living descendants in the same PGID.
    const remaining = new Set(children);
    const send = async signal => {
      await Promise.all([...remaining].map(async child => {
        try {await kill(child,signal);} catch {onFailure(Error('Could not signal an owned development process group.'));}
      }));
    };
    const wait = async timeout => {
      const deadline = Date.now() + timeout;
      do {
        for (const child of remaining) {
          try {if (!isAlive(child)) remaining.delete(child);} catch {
            onFailure(Error('Could not inspect an owned development process group.'));
          }
        }
        if (!remaining.size || Date.now() >= deadline) return;
        // A referenced timer keeps the launcher alive even if every group leader
        // has exited and closed its stdio. Startup cancellation must not cancel it.
        await delay(Math.min(50, Math.max(1, deadline - Date.now())));
      } while (true);
    };
    shutdown = (async () => {
      try {
        await send('SIGTERM');
        await wait(shutdownGraceMs);
        if (remaining.size) {await send('SIGKILL');await wait(shutdownKillMs);}
        if (remaining.size) onFailure(Error('Owned development process groups did not exit after forced shutdown.'));
      } finally {
        process.off('SIGINT',interrupt);process.off('SIGTERM',interrupt);resolveDone();
      }
    })();
    return shutdown;
  };
  const launch = (command,args,cwd,env,stdio = 'inherit') => {
    if (stopping) throw new DOMException('Development session stopped.','AbortError');
    const child = spawnProcess(command,args,{cwd,env,stdio,detached:process.platform !== 'win32'});
    children.push(child);
    child.on('error', () => { if (!stopping) {stop();onFailure(Error('A development process could not start. Check Node, cloudflared and Expo dependencies.'));} });
    child.on('exit', () => { if (!stopping) {stop();onFailure(Error('A development process exited. The session has been stopped; restart npm run dev.'));} });
    return child;
  };
  const waitHealth = async (address, attempts, interval = 500, timeout = 15000) => {
    const deadline = Date.now() + timeout;
    for (let attempt=0; attempt<attempts && !stopping && Date.now() < deadline; attempt++) {
      try {await health(address);if (!stopping) return;} catch {}
      if (!stopping) await sleep(interval,undefined,{signal:controller.signal});
    }
    throw Error('Development service did not become healthy. Check the network and restart the session.');
  };
  // Register cleanup before the first asynchronous step, including Ctrl+C during startup.
  const interrupt = () => {interrupted = true;void stop();};
  process.on('SIGINT',interrupt);process.on('SIGTERM',interrupt);
  try {
    launch(process.execPath,['--env-file-if-exists=.env',fileURLToPath(import.meta.resolve('tsx/cli')),'watch','src/server.ts'],`${root}/apps/api`,{...apiEnv,PORT:String(port)});
    await waitHealth(`http://127.0.0.1:${port}`,10);
    if (mode === 'tunnel') {
      console.log('API ready. Creating Cloudflare API tunnel…');
      const cloudflare = launch('cloudflared',['tunnel','--url',`http://127.0.0.1:${port}`,'--no-autoupdate'],root,publicEnvironment(process.env,apiEnv),['ignore','pipe','pipe']);
      // Raw Cloudflare logs (including generated URLs) stay out of terminal output.
      url = await tunnelUrl(cloudflare,30000,controller.signal);
      console.log('Cloudflare URL received. Waiting for public API health…');
      await waitHealth(url,90,1000,90000);
    }
    if (stopping) throw Error('Development session stopped.');
    const mobileEnv = publicEnvironment({...mobileFileEnv,...process.env,EXPO_PUBLIC_API_URL:url,EXPO_NO_DOTENV:'1'},apiEnv);
    if (devClient) mobileEnv.EXPO_NO_QR_CODE = '1';
    if (mode === 'lan') mobileEnv.REACT_NATIVE_PACKAGER_HOSTNAME = new URL(url).hostname;
    else delete mobileEnv.REACT_NATIVE_PACKAGER_HOSTNAME;
    save({pid:process.pid,port,url});
    console.log('API ready. Starting Expo. Scan the new QR code; no API URL editing is needed.');
    launch(process.execPath,[`${root}/node_modules/expo/bin/cli`,'start',...(devClient ? ['--dev-client','--scheme','walkie'] : ['--go']),'--clear','--port',String(expoPort),...(mode === 'tunnel' ? ['--tunnel','expo'] : ['--lan'])],`${root}/apps/mobile`,mobileEnv);
    if (devClient) {
      let link;
      for (let attempt = 0; attempt < 90 && !stopping; attempt++) {
        try {
          const response = await fetchMetro(`http://127.0.0.1:${expoPort}/_expo/open?platform=ios&runtime=custom`,
            {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2000)])});
          if (!response.ok) throw Error('Metro is not ready.');
          const candidate = developmentClientUrl(await response.json());
          // Expo answers with a LAN URL until ngrok is ready; a phone behind Wi-Fi
          // isolation cannot reach it. In tunnel mode wait for the HTTPS tunnel URL.
          if (mode === 'tunnel' && !decodeURIComponent(new URL(candidate).searchParams.get('url') ?? '').startsWith('https://')) {
            throw Error('Metro tunnel is not ready.');
          }
          link = candidate;
          break;
        } catch {
          if (!stopping) await sleep(1000,undefined,{signal:controller.signal});
        }
      }
      if (!link || stopping) throw Error('Metro did not provide a development-client URL within the startup window.');
      await checkMetro(link, fetchMetro, controller.signal);
      console.log('OK   iOS Metro manifest through the development-client URL');
      await printQr(link);
      await onDevClientLink(link, url);
    }
    return {stop,url,done};
  } catch (error) {
    await stop();
    if (interrupted) throw new DOMException('Development session stopped.','AbortError');
    throw error;
  }
}
