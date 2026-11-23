// Preflight for running the mobile development build on a device.
// Usage: EXPO_PUBLIC_API_URL=<tunnel> npm run mobile:check
import { assertNode, mobileEnvironment, missingMobileAuth, staleDependencies, validateUrl, checkHealth } from './dev-config.mjs';
let failed = false;
const fail = message => { failed = true; console.error(`FAIL ${message}`); };
try { assertNode(); console.log('OK   Node version'); } catch (error) { fail(error.message); }
const stale = staleDependencies();
if (stale.length) fail(`node_modules does not match package-lock.json. Run \`npm install\` in the repository root.\n     ${stale.slice(0, 10).join('\n     ')}${stale.length > 10 ? `\n     …and ${stale.length - 10} more` : ''}`);
else console.log('OK   Installed dependencies match package-lock.json');
const env = mobileEnvironment();
const missing = missingMobileAuth(env);
if (missing.length) fail(`Sign-in configuration missing in apps/mobile/.env (values are private, see docs/auth/F1_SETUP.md):\n     ${missing.join('\n     ')}`);
else console.log('OK   Firebase/Google sign-in configuration present (values hidden)');
if (!env.GOOGLE_IOS_URL_SCHEME) console.warn('WARN GOOGLE_IOS_URL_SCHEME not set; only needed when creating a new EAS iOS build.');
try {
  const url = validateUrl(env.EXPO_PUBLIC_API_URL);
  await checkHealth(url);
  console.log('OK   EXPO_PUBLIC_API_URL backend health');
} catch (error) { fail(`${error.message} (EXPO_PUBLIC_API_URL)`); }
if (failed) { console.error('\nMobile preflight failed. Fix the items above before `npx expo start --dev-client`.'); process.exitCode = 1; }
else console.log('\nMobile preflight passed.');
