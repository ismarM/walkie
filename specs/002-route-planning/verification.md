# Specification 002 verification

## Changes

Implemented backend openrouteservice routing with response validation, safe errors,
timeouts and injectable fetch; replaced runtime development mock behavior.
Added mobile map selection, calendar date validation, route polyline and fit,
statistics, attribution, retry, and stale-result protection. Added mocked tests
and setup documentation. Shared v1 shapes remain unchanged.

Files changed: apps/api/.env.example, apps/api/src/app.ts,
apps/api/src/routing/ors.ts, apps/api/test/app.test.ts,
apps/api/test/routing.test.ts; apps/mobile/App.tsx, apps/mobile/src/api.ts,
apps/mobile/src/planning.ts, apps/mobile/test/api.test.ts,
apps/mobile/test/planning.test.ts, apps/mobile/package.json; package-lock.json;
README.md, docs/API_CONTRACT.md, docs/ROUTE_PLANNING.md; this specification directory.

## Commands and actual results

- npx expo install react-native-maps: passed; native maps dependency added.
- Initial npx expo install --check: failed compatibility check for Expo and React
  Native patch versions. Applied npx expo install --fix, updating Expo to
  ~58.0.23 and React Native to 0.88.1. Subsequent check passed.
- npm run typecheck after patch updates: passed in all workspaces.
- npm test after patch updates: passed, 25 tests (12 backend, 9 mobile, 4 shared).
  All provider responses are mocked.
- npm run build:api: passed.
- CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-002-final-export: passed with both Hermes bundles.
- git diff --check: passed.
- git diff --exit-code -- naloga1 naloga2 naloga3: passed.

## Remaining acceptance and limitations

No live ORS route was requested: a privately configured ORS_API_KEY is needed.
No supported device/emulator verification was performed. Map rendering, native
attribution, full route fitting and interaction still require Android/iOS checks.
M1's pending device verification remains pending. M2 is implemented but not
fully accepted until these checks pass.

Standalone Android map credential setup is documented but not configured.
Dependency installation reports five moderate vulnerabilities; no forced updates
or overrides were applied. Weather, POIs, navigation, PDF and LLM are not included.
No commits, pushes or new approval requests were made.
