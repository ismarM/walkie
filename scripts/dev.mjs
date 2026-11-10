import { assertNode, apiEnvironment, mobileEnvironment, validateApi, validateUrl, lanUrl } from './dev-config.mjs';
import { selectPorts, startSession } from './dev-session.mjs';
try {
  assertNode();
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => !['--lan','--tunnel','--configured'].includes(arg))) throw Error('Usage: npm run dev -- [--tunnel | --lan | --configured]');
  const mode = args.includes('--lan') ? 'lan' : args.includes('--configured') ? 'configured' : 'tunnel';
  const apiEnv = apiEnvironment();
  const preferredPort = validateApi(apiEnv);
  const preferredExpoPort = Number(process.env.WALKIE_EXPO_PORT ?? 8081);
  if (!Number.isInteger(preferredExpoPort) || preferredExpoPort < 1 || preferredExpoPort > 65535 || preferredExpoPort === preferredPort) throw Error('WALKIE_EXPO_PORT must be a valid port different from PORT.');
  const {port,expoPort} = await selectPorts(preferredPort,preferredExpoPort);
  if (port !== preferredPort) console.log(`API port ${preferredPort} is occupied; using ${port}. Existing processes are left running.`);
  if (expoPort !== preferredExpoPort) console.log(`Expo port ${preferredExpoPort} is occupied; using ${expoPort}. Existing processes are left running.`);
  const url = mode === 'lan' ? lanUrl(port,process.env.WALKIE_DEV_HOST) : mode === 'configured' ? validateUrl(mobileEnvironment().EXPO_PUBLIC_API_URL) : undefined;
  const session = await startSession({port,expoPort,apiEnv,mode,url,onFailure:error => {console.error(error.message);process.exitCode = 1;}});
  await session.done;
} catch (error) {console.error(error.name === 'AbortError' ? 'Development session stopped.' : error.message);process.exitCode = process.exitCode || (error.name === 'AbortError' ? 0 : 1);}
