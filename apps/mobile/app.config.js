// Mandatory sign-in needs these public values in apps/mobile/.env (see docs/auth/F1_SETUP.md).
// Warn on every `expo start` instead of failing late on the device; names only, never values.
const signInVariables = [
  'EXPO_PUBLIC_FIREBASE_API_KEY', 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_FIREBASE_APP_ID', 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
];
const missing = signInVariables.filter(name => !process.env[name]);
if (missing.length && !process.env.CI) {
  console.warn(`\n⚠️  Walkie: sign-in will fail — missing in apps/mobile/.env: ${missing.join(', ')}\n   Run \`npm run mobile:check\` from the repository root.\n`);
}

module.exports = ({config: base}) => ({
  ...base,
  scheme: 'walkie',
  ios: {...base.ios, bundleIdentifier: 'si.walkie.app'},
  android: {package: 'si.walkie.app'},
  plugins: [
    ...base.plugins,
    'expo-dev-client',
    ...(process.env.GOOGLE_IOS_URL_SCHEME ? [['@react-native-google-signin/google-signin', {iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME}]] : []),
  ],
});
