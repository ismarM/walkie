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

// F7-4 development gate. Background hike tracking is UNVERIFIED on a physical iPhone (F7-0 has not been run), so the native background
// location mode (UIBackgroundModes: location) is compiled in ONLY by building with WALKIE_F7_BACKGROUND=1 (EAS profile
// `development-background`). Every other build, including preview and production, is unchanged and cannot track in the background.
// The flag is ignored in any EAS build that is not the `development-background` profile, so a leaked variable cannot ship the mode.
const profile = process.env.EAS_BUILD_PROFILE;
const backgroundBuild = process.env.WALKIE_F7_BACKGROUND === '1' && (!profile || profile === 'development-background');
const withBackgroundGate = plugin => Array.isArray(plugin) && plugin[0] === 'expo-location' && backgroundBuild
  ? [plugin[0], {...plugin[1], isIosBackgroundLocationEnabled: true,
    // The default text says "not tracked in the background", which would be false in this build.
    locationWhenInUsePermission: 'Walkie uporablja tvojo lokacijo, ko izbereš »Uporabi mojo lokacijo« in med pohodom, ki ga začneš sam. Če pri pohodu vklopiš poskusno sledenje v ozadju, se lokacija spremlja tudi ob izklopljenem zaslonu. Lokacija ostane na telefonu.'}]
  : plugin;

module.exports = ({config: base}) => ({
  ...base,
  scheme: 'walkie',
  ios: {...base.ios, bundleIdentifier: 'si.walkie.app'},
  android: {package: 'si.walkie.app'},
  plugins: [
    ...base.plugins.map(withBackgroundGate),
    'expo-dev-client',
    ...(process.env.GOOGLE_IOS_URL_SCHEME ? [['@react-native-google-signin/google-signin', {iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME}]] : []),
  ],
});
