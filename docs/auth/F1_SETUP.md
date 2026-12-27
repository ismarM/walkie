# F1: mandatory Firebase authentication

This implementation supersedes roadmap guest-mode/no-social-login guidance for F1.
Firebase Auth owns display names; no Firestore profile or synchronization is introduced.
The backend remains public catalogue/planning infrastructure; this gate is a mobile UI
boundary, not backend authorization. Future user-data endpoints must verify Firebase
ID tokens server-side and derive UID from the verified token.

## Dependencies and architecture

Firebase JS Auth uses its React Native AsyncStorage persistence adapter. AsyncStorage
is sandboxed application storage, not encrypted storage; Firebase manages refresh tokens.
Never copy tokens/passwords to app data or logs. Native Google Sign-In obtains a Google
ID token and exchanges it with Firebase. Expo Go cannot run this integration.
AuthProvider is the sole identity owner. Initial restoration blocks all application
screens; missing configuration fails closed. Firebase listeners drive entry/logout.
The protected subtree is keyed by UID, clearing navigation, planning and preparation on
account changes. Favorites use UID-specific local files. Legacy favorites remain
untouched and are never automatically imported. Preview caches are cleared and late
responses cannot repopulate them across an authentication boundary. No cloud sync.

## Firebase and Google setup

1. Create/select a Firebase project. In Authentication > Sign-in method enable
   Email/Password and Google; select a project support email. Keep one account per
   email enabled. In Authentication > Settings enable email enumeration protection
   where available. Configure Slovenian password-reset email templates and authorized
   domains for your owned reset landing page (or use Firebase's hosted action page).
2. Register a Web app in Project settings. Copy its public client configuration into
   a local, ignored apps/mobile/.env file using the variable names below. These values
   are shipped to clients and are not server credentials.
3. Register iOS app **si.walkie.app** and Android app **si.walkie.app**. These identifiers
   are set in app.config.js. If replacing them, update Firebase/OAuth registrations
   and Expo configuration together.
4. Download GoogleService-Info.plist and google-services.json privately as references.
   This JS SDK/native Google implementation does not bundle or require those files.
   Never use a service-account JSON file in the app. Copy CLIENT_ID and
   REVERSED_CLIENT_ID from the iOS plist to the iOS client ID and URL scheme below.
5. In the same Google Cloud project, configure Google Auth Platform branding, support
   email, audience and test users if the OAuth app is in testing. Use basic
   openid/email/profile scopes only. In Clients verify an iOS OAuth client for
   si.walkie.app and a Web OAuth client. Use the **Web** client ID as webClientId
   (not the Android/iOS client ID). No client secret belongs in Walkie.
6. In Firebase Android app settings add SHA-1 and SHA-256 for every signing certificate
   used: local debug and EAS development/release. Retrieve EAS fingerprints with
   eas credentials -p android; local debug with keytool -list -v -alias androiddebugkey
   -keystore ~/.android/debug.keystore (standard debug password android).
   Verify matching Android OAuth clients in Google Cloud. Refresh downloaded config
   references after changing fingerprints. Mismatches cause DEVELOPER_ERROR.
7. Rebuild native apps after changing the iOS URL scheme or plugin configuration.
   Do not configure auth.expo.io, OAuth proxy redirects or Expo Go workarounds.

Local variables (use actual values privately; do not commit .env):

- EXPO_PUBLIC_FIREBASE_API_KEY
- EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN (project-id.firebaseapp.com)
- EXPO_PUBLIC_FIREBASE_PROJECT_ID
- EXPO_PUBLIC_FIREBASE_APP_ID (Web app ID)
- EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
- EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
- GOOGLE_IOS_URL_SCHEME (REVERSED_CLIENT_ID, com.googleusercontent.apps.…)

Use the same project for Firebase and all OAuth clients. Set these variables in the
EAS development environment as well as locally. GOOGLE_IOS_URL_SCHEME is a native
build-time value; the EXPO_PUBLIC values are bundled public configuration.
The Google plugin is enabled when that URL scheme is supplied. Missing runtime
Firebase/Google config shows a Slovenian error and never grants access.

## Physical iPhone development build

From the repository root run npm ci, then cd apps/mobile.

1. Install EAS CLI (or prefix commands with npx eas-cli).
2. eas login
3. eas init (link your Expo project; review the generated projectId change).
4. eas device:create — register the iPhone UDID with your Apple Developer team.
5. Supply the environment variables above in EAS and locally.
6. eas build --profile development --platform ios
7. Open the resulting installation URL on the registered iPhone, install the build,
   and enable iOS Developer Mode when prompted.
8. npx expo start --dev-client --lan (or --tunnel if needed).
9. Open the development build and scan/open the Metro URL.

A paid Apple Developer team and provisioning are needed for EAS physical iPhone
distribution. On a Mac, local alternative: npx expo run:ios --device with Xcode signing.
Android: eas build --profile development --platform android, install the APK, then
npx expo start --dev-client. Recheck certificate fingerprints for that build.
Native builds require configured credentials, platform toolchains or EAS access;
JS export alone does not validate native sign-in.

## Required physical-device review (do not merge before this passes)

Run on iPhone and Android, recording device/OS/build, date and actual result:

- Fresh install: loading state then authentication; no flash of Home, Back/deep
  navigation cannot reach Home, routes, Planner, preview or favorites.
- Register email/password, verify Firebase user record; edit display name and restart.
- Sign out; wrong password, malformed email, offline and throttling show safe errors.
- Log in again, force quit and relaunch: restore same UID without login flash.
- Password reset: receive real email, change password, verify old/new password behavior.
- Google: select existing Google account, confirm Firebase user creation on first use,
  name/email/photo, cancel picker, retry, force quit/relaunch and sign out.
- Existing email-account conflict: use original provider; no automatic linking/merging.
- Account A: favorite a route and create a plan; sign out, sign into B: neither appears.
  Sign back into A: its local favorite returns, prior plan does not.
- Legacy device favorites remain unassigned; do not import them automatically.
- Exercise Home, catalogue gRPC, Details, Planner, 3D, weather and preparation without
  making a paid Mistral call. Verify keyboard, safe areas, large text and busy taps.
- Delete a **test** account in Profil → "Izbriši račun" (UI7): its user is gone in Authentication and `users/{uid}` is empty in Firestore.
- Disable/revoke a user remotely; online auth failures must require signing in again.
  Offline cached Firebase sessions are not proof of current server authorization.

Firebase persistence restoration is SDK-managed. Live token refresh, revocation,
password-reset delivery and native Google flows require real project/device testing.

References: https://docs.expo.dev/guides/google-authentication/
https://docs.expo.dev/guides/using-firebase/
https://react-native-google-signin.github.io/docs/setting-up/expo
https://firebase.google.com/docs/reference/js/auth#getreactnativepersistence
