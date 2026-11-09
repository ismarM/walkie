# Specification 001 verification

Implementation and verification date: 2026-10-28.

## Implemented

- npm workspace with isolated Expo mobile, Express API, and shared schema/type packages.
- Health endpoint, development-only explicitly labeled mock plan, input validation, bounded JSON body, centralized JSON errors, and strict TypeScript.
- Configurable mobile API URL, timed requests, response validation, mock summary, initial/loading/success/error states, and retry.
- Environment examples and installation/manual verification documentation.

## Commands and results

- `npm install`: passed; root lockfile generated. npm reports blocked esbuild postinstall scripts, but installed platform binaries successfully ran tests and bundling without enabling those scripts.
- `npm run typecheck`: passed for backend, mobile, and shared after explicitly configuring Node test types.
- `npm test`: passed, 16 tests (6 backend, 6 mobile API client, 4 shared). No live external services.
- `npm run build:api`: passed; bundled server generated under ignored `apps/api/dist`.
- `npm start -w @walkie/api`: started bundled backend successfully on port 3000.
- `curl --fail --silent http://localhost:3000/api/health`: returned HTTP 200 and `{"status":"ok"}`.
- `npx tsx -e …`: actual mobile `requestMockPlan` client fetched and validated the running backend response; passed.
- After stopping backend, `npx tsx -e …`: client rejected connection failure with the expected user-facing error; passed.
- `npx expo install --check` in `apps/mobile`: passed after changing template React Native 0.88.1 to Expo's expected 0.88.0.
- `CI=1 npx expo start --offline --port 8085`: Metro started and waited on localhost:8085; stopped after verification.
- `CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-native-export`: passed; Android and iOS Hermes bundles generated outside repository.
- `git diff --exit-code -- naloga1 naloga2 naloga3`: passed; assignments untouched.
- `git diff --check`: passed.
- `npm audit --json`: failed audit, with 8 remaining findings (5 low, 3 high) in Expo's dependency tree after updating our direct esbuild dependency to a fixed version. The high entries are Expo/CLI and its nested Zod dependency; low entries involve deepmerge and Expo tooling. No forced major-version downgrade or dependency override was applied.

## Limitations and outstanding acceptance

No Android emulator tooling or connected device was available. Starting Metro and producing native bundles verifies compilation, not screen rendering or physical-device networking. Device acceptance criteria 1, 4, 5, and 6 remain only partially verified until the manual checklist in `docs/FOUNDATION.md` is completed on Android or iOS.

No real routes, weather, POIs, navigation, PDF, authentication, database, or API credentials are present. The fixture's distance and duration are fixed synthetic values and unsuitable for hiking decisions.

Review Expo transitive dependency audit findings before distributing a build. Confirm proposed POI/warning vocabulary when approving later milestones. Specification 002 requires explicit approval; no commits or pushes were made.

## Files

Created: root package.json/package-lock.json/tsconfig.base.json; apps/api package, configuration, environment example, source and HTTP tests; apps/mobile package, Expo/TypeScript configuration, environment example, entrypoint, screen, API client and tests; packages/shared package, TypeScript configuration, contracts/schemas and tests; docs/FOUNDATION.md; this report.

Modified: .gitignore, README.md, docs/API_CONTRACT.md (fixture/header behavior and proposed vocabulary), and this milestone's task checklist.

## Current checkpoint audit

See ../002-route-planning/verification.md and ../../docs/TESTING.md for current
regression results and requirement mappings. The original mock-only behavior above
was explicitly superseded by Specification 002; this report is historical and its
old commands/results must not be interpreted as a fresh run against current code.
The user reported successful phone setup, but did not supply the full per-platform
acceptance checklist. Remaining device checks must still be recorded separately.
