import { assertNode, apiEnvironment, mobileEnvironment, validateApi, validateUrl, lanUrl, checkHealth } from './dev-config.mjs';
import { readSession } from './dev-session.mjs';
try {
  assertNode();
  let port = validateApi(apiEnvironment());
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--lan')) throw Error('Usage: npm run dev:check -- [--lan]');
  const session = args.includes('--lan') ? undefined : readSession();
  if (session) port = session.port;
  const url = args.includes('--lan') ? lanUrl(port, process.env.WALKIE_DEV_HOST) : session?.url ?? validateUrl(mobileEnvironment().EXPO_PUBLIC_API_URL);
  console.log('Node version and required configuration: OK (values hidden).');
  await checkHealth(`http://127.0.0.1:${port}`);
  console.log('Local API health: OK.');
  await checkHealth(url);
  console.log('Mobile API URL health from this computer: OK. Verify /api/health separately on the phone.');
  console.log('Health does not verify ORS credentials, provider availability or phone connectivity.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
