# F1 verification checkpoint — 2026-11-18

Base: verified origin/main e8eaf183f99a74d0fdc8648fd22a4c1763e3d113.
Branch: feat/firebase-auth-profile. No backend behavior changes.

## Executed results

- npm run verify — passed: protobuf drift check, all workspace type checks,
  30 development-tool tests, 204 API tests, 70 mobile unit tests,
  162 UI tests across 11 suites, 41 shared tests, backend build.
- npm run typecheck — passed separately.
- npm run test:ui -w @walkie/mobile -- --runTestsByPath
  test/Auth.ui.test.tsx test/AuthProvider.ui.test.tsx
  test/AccountFavorites.ui.test.tsx — 5 tests passed.
- npx expo install --check — dependencies up to date.
- npx expo-doctor — 20/20 checks passed.
- npx expo export --platform ios --platform android --output-dir
  /tmp/walkie-f1-export — passed, both Hermes bundles exported.
- GOOGLE_IOS_URL_SCHEME=com.googleusercontent.apps.configuration-check
  npx expo prebuild --no-install --platform all — passed. The placeholder tests
  plugin generation only, not OAuth registration. Newly generated ignored native
  directories were removed afterward so no placeholder reaches a real build.
  Prebuild reports the optional existing Android userInterfaceStyle/expo-system-ui
  warning; no additional dependency was added for it.
- git diff --check — passed.

Initial harness failures were corrected (async renderer calls, mock hoisting names,
typed requireActual); no behavior assertions were removed or weakened.
Existing app regressions explicitly supply an authenticated identity at the auth
boundary; dedicated gate tests cover the unauthenticated/loading/logout cases.

## Acceptance mapping

- Mandatory initialization gate and no Home flash: Auth.ui.test.tsx restoration test.
- Central email/Google/reset actions: Auth.ui.test.tsx controls test.
- SDK identity and sign-out: AuthProvider.ui.test.tsx.
- No inherited legacy favorites / account isolation: AccountFavorites.ui.test.tsx.
- Name/email validation and safe Slovenian errors: auth.test.ts.
- Existing app features: unchanged app, catalogue, preview and planning regressions.

## Pending manual acceptance

All real Firebase and native Google actions, cancellation, credential conflicts,
registration, reset email delivery, name/photo display, actual process-death session
restoration, revocation, keyboard/safe-area polish and native build installation
remain pending. Follow F1_SETUP.md's physical iPhone and Android checklist.
Mocks prove application boundaries, not real Firebase service success.

Native compilation was not performed: this Linux environment has no Xcode or adb,
and no Firebase/OAuth/Apple signing/EAS project credentials were supplied.
JavaScript exports and prebuild are not substitutes for native compilation.
No paid Mistral request, cloud synchronization, database, protected environment
file modification, or merge was performed. Keep the PR draft until device review.
