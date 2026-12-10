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

// F7-4/F7-6 background-tracking gate. The native background location mode (UIBackgroundModes: location) is compiled in ONLY when BOTH hold:
//  1. the build sets WALKIE_F7_BACKGROUND=1, and
//  2. its EAS profile is listed in BACKGROUND_PROFILES, or it is a local non-EAS build that ALSO sets WALKIE_F7_BACKGROUND_LOCAL=1
//     (so a stray WALKIE_F7_BACKGROUND in a .env file can never put the mode into a local Release build).
// `production` is deliberately NOT listed: enabling background tracking for the store build is a separate, approved change that must edit this
// list AND the profile's env in eas.json (a test pins both), so a leaked variable alone can never ship the mode.
const BACKGROUND_PROFILES = ['development-background'];
const profile = process.env.EAS_BUILD_PROFILE;
const backgroundBuild = process.env.WALKIE_F7_BACKGROUND === '1'
  && (profile ? BACKGROUND_PROFILES.includes(profile) : process.env.WALKIE_F7_BACKGROUND_LOCAL === '1');
const withBackgroundGate = plugin => Array.isArray(plugin) && plugin[0] === 'expo-location'
  ? [plugin[0], {
    ...plugin[1],
    // Walkie never asks for "Always" and never requests temporary full accuracy: the strings the plugin would add by default (English, and claiming
    // access Walkie does not use) are replaced or removed so every OS-visible text is truthful. The motion purpose string is KEPT with a truthful text:
    // expo-location links CoreMotion, and Apple's upload validation checks purpose strings of linked APIs (ITMS-90683), not of the APIs Walkie calls.
    locationAlwaysPermission: 'Walkie ne zahteva dovoljenja »Vedno«. Lokacijo uporablja le, ko izbereš »Uporabi mojo lokacijo« in med pohodom, ki ga začneš sam.',
    motionUsagePermission: 'Walkie ne uporablja podatkov o gibanju telefona.',
    locationFullAccuracyPermission: false,
    ...(backgroundBuild ? {
      isIosBackgroundLocationEnabled: true,
      // The default text says "not tracked in the background", which would be false in this build.
      locationWhenInUsePermission: 'Walkie uporablja tvojo lokacijo, ko izbereš »Uporabi mojo lokacijo« in med pohodom, ki ga začneš sam. Če pri pohodu vklopiš sledenje v ozadju, se lokacija spremlja tudi ob izklopljenem zaslonu. Lokacija ostane na telefonu.',
    } : {}),
  }]
  : plugin;
// expo-task-manager's own config plugin adds UIBackgroundModes `fetch` to EVERY build. Walkie uses no background fetch, so it is removed;
// only `location` (gated above) may remain. This mod is registered before the plugins list so it runs after theirs. If a future feature really needs
// background fetch (push, background tasks), remove this mod deliberately and review the App Review justification for it.
const withoutBackgroundFetch = config => {
  const {withInfoPlist} = require('expo/config-plugins');
  return withInfoPlist(config, c => {
    const modes = Array.isArray(c.modResults.UIBackgroundModes) ? c.modResults.UIBackgroundModes.filter(mode => mode !== 'fetch') : [];
    if (modes.length) c.modResults.UIBackgroundModes = modes; else delete c.modResults.UIBackgroundModes;
    return c;
  });
};

module.exports = ({config: base}) => ({
  ...base,
  scheme: 'walkie',
  ios: {...base.ios, bundleIdentifier: 'si.walkie.app'},
  android: {package: 'si.walkie.app'},
  plugins: [
    withoutBackgroundFetch,
    ...base.plugins.map(withBackgroundGate),
    'expo-dev-client',
    ...(process.env.GOOGLE_IOS_URL_SCHEME ? [['@react-native-google-signin/google-signin', {iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME}]] : []),
  ],
});
