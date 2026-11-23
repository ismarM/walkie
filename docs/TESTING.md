# Specification-based verification

## Rules for every checkpoint

Expected behavior comes from the approved specification and API contract, not
from current output. Before implementation, name each acceptance criterion, its
input, expected result, failure cases, test file, and any required device check.
When documents conflict, record the conflict and request a decision; do not pick
whichever interpretation makes a test pass.

A checkpoint is not complete until its relevant tests and workspace checks pass.
Never remove assertions, skip a failing case, update snapshots, relax validation,
or change expected values just to obtain a green result. Fix implementation bugs.
A test expectation may change only with a documented specification correction or
approved requirement change, including the old expectation, new expectation, and
reason. Harness fixes (for example, modeling a pending request correctly) must
preserve the same observable behavior assertions and be explained in the report.
Prefer explicit assertions over snapshots and independently specified expected
values over calling the implementation to calculate its own expected results.

Mock only external services and native boundaries. Do not mock the behavior being
verified. Never use live providers in the automated test suite. A mocked success
cannot establish provider availability or physical map rendering.

For each checkpoint record: requirement, commands/cases, actual results, platform,
date, and remaining failures or pending checks. Use passed, failed, pending, or
superseded explicitly. Pending is not passed. Do not mark a milestone accepted
just because the automated gate is green.

## Commands

From the repository root:

```sh
npm ci --include=dev
npm run verify
```

The verify command runs strict type checks, all workspace unit/integration/screen
tests, and the backend build. It stops on failure. Individual commands:

```sh
npm test
npm run test -w @walkie/api
npm run test:unit -w @walkie/mobile
npm run test:ui -w @walkie/mobile
npm run test -w @walkie/shared
```

From apps/mobile, also check native compatibility and compilation:

```sh
npx expo install --check
CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-test-export
```

CI runs these gates on pushes and PRs using .github/workflows/verify.yml without
provider keys. Successful local execution does not mean a remote CI run occurred.

Jest, jest-expo and React Native Testing Library are development dependencies for
rendering and interacting with the real screen under Expo's native test preset.
The map is a native-boundary double; its coordinate/fit calls are asserted, but
its pixels are not verified. The screen's API function is controlled in screen
tests; separate HTTP integration tests exercise the real API client and backend.
Existing Node tests still run using tsx. See the
[Expo testing guide](https://docs.expo.dev/develop/unit-testing/).

## Current requirements and executable coverage

### 001 foundation

- Health and consistent validation/error envelopes: apps/api/test/app.test.ts
  and planning-contract.test.ts.
- Shared coordinates, dates, and API validation: packages/shared/test/contracts.test.ts.
- Client loading/error/retry behavior: mobile API tests and App.ui.test.tsx.
- Strict types and backend compilation: npm run verify.
- Device start/connect/render acceptance: manual checklist below; not established
  by bundling. The user reported successful phone startup and connection, but did
  not record the OS or every acceptance case.
- The original mock response and mock-label behavior are **superseded** by 002's
  explicit real-routing replacement. Do not restore mocks to satisfy historical
  001 tests. The original 001 report remains historical evidence, not a claim
  about current behavior.

### 002 route planning acceptance criteria

1. Endpoint selection and replacement, distinct labeled markers: App.ui.test.tsx.
   Marker rendering and map gestures also need device confirmation.
2. Invalid dates, missing inputs, identical endpoints and coordinate bounds:
   App.ui.test.tsx, planning-contract.test.ts, contracts.test.ts. Invalid requests
   assert zero provider calls.
3. Fixed foot-hiking request, normalization and client/backend compatibility:
   routing.test.ts and planning-contract.test.ts. A privately configured live
   route remains a manual smoke check.
4. Every coordinate reaches the polyline and fit request, with expected display
   units: App.ui.test.tsx and planning.test.ts. Full visibility and padding in the
   native map must also be checked on a device.
5. Available elevation is preserved and missing elevation remains null/Unavailable:
   routing.test.ts and App.ui.test.tsx. No derived elevation is invented.
6. No-route, service/auth/quota/network/malformed-response errors, no retries or
   synthetic fallback, retained inputs and successful retry: routing.test.ts,
   planning-contract.test.ts, api.test.ts, App.ui.test.tsx.
7. Input edits clear current plans; stale successes and failures cannot replace a
   newer pending result: App.ui.test.tsx and planning.test.ts.
8. Safe API errors and no provider key in responses: planning-contract.test.ts.
   API credentials are set only in the backend; review mobile configuration and
   bundle contents before distributing a build. Synthetic test keys prove only
   the exercised response paths, not arbitrary secret absence everywhere.
9. npm run verify, Expo dependency check, Android/iOS bundle exports.
10. Actual platform results and pending cases must be recorded in the checkpoint
    report. Automated tests cannot perform or replace that recording.

## Manual setup and device checkpoints

Follow the [current setup guide](ROUTE_PLANNING.md): `npm run dev` starts the API,
Cloudflare and Expo/ngrok together; Ctrl+C stops the session. The earlier manual
three-terminal workflow is historical. Use the following cases as acceptance
tests, not as steps assumed to have passed:

- **Install:** npm ci --include=dev succeeds from root; npm run verify succeeds.
- **API startup:** backend prints listening; local GET /api/health returns HTTP
  200 and exactly {"status":"ok"}. This does not validate the ORS key.
- **Phone connectivity:** generated Cloudflare URL + /api/health returns the same
  response in the phone browser. Record actual URL privately, not provider keys.
- **Expo startup:** new QR opens Walkie; map and empty state render. Record device,
  OS, Expo Go version and date for each Android/iOS run.
- **Selection/date:** select and replace each endpoint; markers differ. Missing
  endpoints, equal endpoints and 2026-02-30 disable planning. A valid leap date
  such as 2028-02-29 is accepted (no weather-horizon rule exists in 002).
- **Live route:** with an ORS key, plan between nearby mapped hiking locations.
  Verify route matches the requested points, statistics appear, and attribution
  remains visible. Do not use the synthetic automated fixtures for this check.
- **Map fit:** zoom away, press Fit route, verify the complete polyline is visible,
  then pan/zoom normally; check both platform renderers.
- **Lifecycle:** during a slow request, edit each input and resubmit; only the new
  result appears. Completed routes disappear immediately when inputs change.
- **Failure/retry:** stop API, submit, verify error and retained inputs; restart
  API and retry successfully. Restart `npm run dev` to recreate the tunnels and
  verify the fresh API URL reaches Expo automatically.
- **Shutdown:** stop API, tunnel and Expo; development endpoints cease working.

Use docs/testing/CHECKPOINT_TEMPLATE.md for each run. Do not commit API keys,
private URLs, screenshots containing secrets, or .env files as evidence.

## Remaining milestone gates

001–003 have implemented tests and recorded automated results above/below; their
manual acceptance remains pending. Later milestones are required test plans, not
implemented or passed features. Add named tests and acceptance mappings when each
future specification is written; do not begin future functionality here.

- **M0 specifications:** review consistency of scope, contracts, acceptance
  criteria and test mappings; resolve conflicts before coding. Documentation-only
  checkpoints use review and git diff --check rather than fabricated unit tests.
- **M1 foundation / M2 routing:** use the current mappings and manual cases above.
- **M3 weather/POIs:** implemented automated coverage is described in the
  [003 section](#003-implemented-coverage-acceptance-pending). Device/live-provider
  cases D1–D5 remain pending; do not interpret this as unimplemented functionality.
- **M4 summary/warnings:** approved thresholds at below/equal/above boundaries,
  missing-data behavior, no safety guarantees, summary units and sections,
  loading/error/empty states, and whole-flow mocked integration plus device run.
- **M5 foreground GPS:** mocked permission denial, unavailable GPS, subscription
  start/stop/unmount, repeated sessions and recenter. Verify on a physical device
  that End Hike stops tracking and no background tracking starts.
- **M6 export:** route bounds/readiness and export failure handling, PDF metadata
  and attribution, optional GPX coordinate order. On Android and iOS, verify full
  route visibility, sharing/saving, provider licensing and reopening the saved
  PDF without internet; a screenshot does not prove interactive offline maps.
- **M7 final verification:** rerun all gates, the supported-device main journey,
  external failure cases, GPS lifecycle and saved exports; record every open issue.
- **LLM assignment (requires its own specification):** dynamic prompt built from
  user context, JSON response validation and conversion into a class, malformed
  JSON/schema failures, timeout/quota/auth handling and server-only credentials.
  Mock provider responses, verify results in the app and record a separate live
  smoke test. Do not accept fabricated route/weather/POI data from model output.

## 003 implemented coverage (acceptance pending)

Specification and detailed case matrix: specs/003-weather-and-pois. Backend
apps/api/test/enrichment.test.ts covers sampling, daily normalization, Ljubljana
horizon, malformed/missing data, bounded queries and results, corridor distances,
header/body timeouts, independent failures and parallel startup. Existing contract
tests now inject unavailable external adapters instead of contacting live services.
App.ui.test.tsx covers forecast values/units, all marker categories, empty versus
unavailable sections and clearing enrichment on edits; existing stale-request
checks still apply to the whole response. api.test.ts expects the approved
25-second deadline, superseding 002's 15-second expectation.
Manual cases D1–D5 remain pending; automated maps are native-boundary doubles.

## Local development tooling

`npm run verify` also runs `npm run test:dev` for environment-file precedence,
configuration validation, LAN interface selection and safe health checks. See
[development environment evidence](testing/DEV_ENVIRONMENT.md) for the actual local
startup smoke and separate pending physical-device/tunnel checks.

## Catalogue RPC M3B

Specification/acceptance mapping: [M3B](../specs/008-grpc-catalogue/M3B.md).
`apps/api/test/catalogue-service.test.ts` tests transport-independent validation,
lookup, search, missing facts and abort handling. `catalogue-spike.test.ts` retains
all spike assertions and covers all four methods over real local binary HTTP,
malformed/oversized requests, unknown IDs, Unicode/trim limits, stream/search parity,
pre-completion receipt, cancellation, deadlines, sanitized errors and bounded shutdown.
Controlled blocked producers are test-only; production has no simulated delay.
Existing UI/navigation/planning/preparation tests remain regression gates.

`npm run verify` now also checks protobuf compilation and generated-source drift
using `npm run grpc:check`. Regenerate explicitly with `npm run grpc:generate` after
editing the active proto; the check itself does not edit tracked/generated source.
Record device results separately; user-reported iPhone spike success does not claim
new SearchRoutes/GetRouteDetails UI or Android device acceptance. Exact existing
current demonstration commands are in [the assignment guide](../specs/008-grpc-catalogue/spec.md).

### M3C mobile catalogue

`Catalogue.ui.test.tsx` covers explicit list/search/stream/details actions, duplicate
in-flight taps, query-edit cancellation, obsolete responses, partial-message updates,
network/empty/cancel/retry states, details identity/races and explicit offline choices.
`App.ui.test.tsx` additionally checks completed plan/map/Preparation/favorite retention
through online browsing; navigation.test.ts covers catalogue/source history.
`apps/api/test/catalogue-spike.test.ts` invokes the real mobile adapter over binary
HTTP for all four methods, including malformed response and unknown/invalid ID cases.
After user confirmation, panel regressions moved to CatalogueRegression.ui.test.tsx. Follow the
[M3C iPhone checklist](../specs/008-grpc-catalogue/M3C.md#physical-iphone-acceptance-checklist);
message reception and physical intermediate-frame observations are separate results.

M3D: the two original panel cases now run against the real catalogue (partial update,
cancel/stale rejection, unary retry, safe error/retry). No acceptance assertion was
removed. The ordinary UI uses Slovenian safe errors instead of the panel's raw English
diagnostics. Final counts and results are in the specification verification record.

## F2 saved plans and favorites

Run `npm run test:rules` (Java 21, local Firestore emulator) in addition to
`npm run verify` and the Expo compatibility/export gates. CI runs both gates.
See [F2 contracts, setup, acceptance mapping and device checklist](product/F2_SAVED_PLANS.md).
Mandatory development-client login supersedes historical guest/Expo Go setup.
