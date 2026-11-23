// One command for an iPhone test of the installed Walkie development build:
//   npm run device
// 1. copies missing apps/api/.env and apps/mobile/.env from the main checkout,
// 2. installs dependencies if node_modules is stale,
// 3. runs the mobile preflight (Node, deps, sign-in variable names, ORS key),
// 4. starts the API, the Cloudflare API tunnel (public health is verified) and
//    Metro with --dev-client --tunnel, then prints the QR code to scan.
// Values from .env files are never printed. Ctrl+C stops every started process.
import { spawnSync } from 'node:child_process';
import { assertNode, apiEnvironment, mobileEnvironment, missingMobileAuth, root, staleDependencies, validateApi } from './dev-config.mjs';
import { checkDevelopmentApiPort, mobileFilePublicEnvironment, selectPorts, startSession } from './dev-session.mjs';
import { copyMissingEnvFiles, mainCheckout, writeQrImage } from './device-setup.mjs';

const ok = message => console.log(`OK   ${message}`);
try {
  assertNode(); ok('Node version');

  const source = mainCheckout(root);
  for (const {file, status} of copyMissingEnvFiles(root, source)) {
    if (status === 'copied') ok(`${file} copied from main checkout ${source} (values hidden)`);
    else if (status === 'present') ok(`${file} present`);
    else throw Error(`${file} is missing and no copy was found in the main checkout. Create it privately (see docs/auth/F1_SETUP.md and apps/api/.env.example).`);
  }

  if (staleDependencies().length) {
    console.log('node_modules does not match package-lock.json; running npm install --include=dev …');
    const install = spawnSync('npm', ['install', '--include=dev'], {cwd: root, stdio: 'inherit'});
    if (install.status !== 0 || staleDependencies().length) throw Error('npm install --include=dev failed. Fix it and retry.');
  }
  ok('Installed dependencies match package-lock.json');

  const missing = missingMobileAuth(mobileEnvironment());
  if (missing.length) throw Error(`Sign-in configuration missing in apps/mobile/.env:\n     ${missing.join('\n     ')}`);
  ok('Firebase/Google sign-in configuration present (values hidden)');
  const apiEnv = apiEnvironment();
  const preferredPort = validateApi(apiEnv);
  ok('ORS_API_KEY configured (value hidden)');

  await checkDevelopmentApiPort(preferredPort);
  const {port, expoPort} = await selectPorts(preferredPort, Number(process.env.WALKIE_EXPO_PORT ?? 8081));
  const qrFile = `${root}/.expo/walkie-dev-client-qr.png`;
  const session = await startSession({port, expoPort, apiEnv, mode: 'tunnel', devClient: true,
    mobileFileEnv: mobileFilePublicEnvironment(),
    onFailure: error => { console.error(error.message); process.exitCode = 1; }}, {
    onDevClientLink: (link, apiUrl) => {
      writeQrImage(link, qrFile);
      ok(`Backend health through the API tunnel ${apiUrl}`);
      console.log(`\nQR image: ${qrFile}`);
      console.log('Scan the QR code with the iPhone camera; it opens the Walkie development build (not Expo Go).');
      console.log('Press Ctrl+C to stop the API, tunnels and Metro.\n');
    },
  });
  await session.done;
} catch (error) {
  console.error(error.name === 'AbortError' ? 'Development session stopped.' : `FAIL ${error.message}`);
  process.exitCode = process.exitCode || (error.name === 'AbortError' ? 0 : 1);
}
