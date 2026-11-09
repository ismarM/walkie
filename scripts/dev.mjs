import { assertNode, apiEnvironment, mobileEnvironment, validateApi, validateUrl, lanUrl } from './dev-config.mjs';
import { assertFreePort, startSession } from './dev-session.mjs';
try {
  assertNode();
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => !['--lan','--tunnel','--configured'].includes(arg))) throw Error('Usage: npm run dev -- [--tunnel | --lan | --configured]');
  const mode = args.includes('--lan') ? 'lan' : args.includes('--configured') ? 'configured' : 'tunnel';
  const apiEnv = apiEnvironment();
  const port = validateApi(apiEnv);
  const expoPort = Number(process.env.WALKIE_EXPO_PORT ?? 8081);
  if (!Number.isInteger(expoPort) || expoPort < 1 || expoPort > 65535 || expoPort === port) throw Error('WALKIE_EXPO_PORT must be a valid port different from PORT.');
  const url = mode === 'lan' ? lanUrl(port,process.env.WALKIE_DEV_HOST) : mode === 'configured' ? validateUrl(mobileEnvironment().EXPO_PUBLIC_API_URL) : undefined;
  await assertFreePort(port);await assertFreePort(expoPort);
  await startSession({port,expoPort,apiEnv,mode,url,onFailure:error => {console.error(error.message);process.exitCode = 1;}});
} catch (error) {console.error(error.name === 'AbortError' ? 'Development session stopped.' : error.message);process.exitCode = error.name === 'AbortError' ? 0 : 1;}
