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

## Specification-based checkpoint audit (2026-11-09)

Added coverage without changing the approved behavior or production code:

- apps/api/test/planning-contract.test.ts: invalid-input matrix with zero upstream
  calls; actual mobile client -> HTTP backend -> routing adapter -> mocked provider;
  exact route/statistics/enrichment contract; safe error/no-fallback/no-retry cases;
  missing credentials independent of NODE_ENV.
- apps/api/test/routing.test.ts: malformed geometry/statistics and the exact
  10-second default deadline, including reading the response body.
- apps/mobile/test/api.test.ts: HTTPS tunnel URLs without mock headers, invalid URL
  configuration, safe unknown HTTP errors and the exact 15-second client deadline.
- packages/shared/test/contracts.test.ts: coordinate boundaries, leap centuries,
  invalid statistics and unavailable enrichment invariants.
- apps/mobile/test/App.ui.test.tsx: actual rendered screen controls and effects,
  validation, distinct markers/replacement, loading/duplicate taps, accurate units,
  elevation, full polyline/fit calls and map readiness, retained inputs/retry,
  stale success/failure and input invalidation, missing configuration.

The first screen test run failed because fireEvent awaited the handler's pending
network promise; switched to userEvent's press sequence so loading can be tested
before resolution. This preserves the loading, duplicate-tap and stale-response
assertions. Corrected a text matcher to test the specified actionable message
without requiring exact copy. The first full type check caught a new test's
NodeNext dynamic import path; replaced it with the existing static-import style.
No acceptance requirement, production behavior, or prior assertion was weakened.

Fault-detection experiment: temporarily reversed returned coordinates, changed the
provider deadline from 10 to 20 seconds, and bypassed the stale-success guard.
The corresponding tests failed for each fault. All temporary production mutations
were restored in finally blocks. The focused mutation UI command selected one
case (seven other cases not selected); the normal full run selects all cases.
This is a sample of regression sensitivity, not exhaustive mutation coverage.

New development dependencies: Expo-compatible jest and jest-expo plus React Native
Testing Library for screen interactions. Native maps and screen API calls are
mocked only at their boundaries; actual-client integration uses local HTTP and a
mocked external provider. No live ORS calls or secrets are needed.

New gate: npm run verify (types, every workspace's tests, backend build), plus
.github/workflows/verify.yml for CI compatibility checks and native exports.
CI has been configured locally, not executed remotely by this task. See
../../docs/TESTING.md for requirement mappings and every future milestone's gates.

The full local gate passed: 45 tests (18 API, 13 mobile unit, 8 mobile screen,
6 shared), all type checks and backend build. Expo dependency compatibility check
also passed. Device/live-provider acceptance is still not inferred from these tests.

Final restored-code verification:

- npm run verify: passed; all 45 tests selected and passing, no skipped tests;
  strict checks in all workspaces and backend build passed.
- npx expo install --check (apps/mobile): passed.
- CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-checkpoint-export (apps/mobile): passed for both native bundles.
- git diff --check: passed.
- git diff --exit-code -- apps/mobile/App.tsx apps/api/src apps/mobile/src
  packages/shared/src naloga1 naloga2 naloga3: passed; temporary faults fully
  restored, runtime implementation and assignment directories unchanged.

Installation reported 24 dependency audit findings (1 low, 23 moderate) after
adding the test tooling; no forced dependency upgrades were applied. No new
runtime dependencies were added. No remote CI run, live provider call, or new
physical-device test was performed. The user's earlier working-phone report
remains partial evidence, not a completed Android/iOS acceptance record.
