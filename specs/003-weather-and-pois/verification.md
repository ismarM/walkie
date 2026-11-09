# 003 implementation checkpoint — 2026-11-09

User approved proposed policies with “start”. Implemented representative route
sampling, daily forecasts, bounded POI corridor queries, validated normalization,
independent parallel enrichment with deadlines, forecast display and POI markers.
Shared response fields unchanged; warnings remain empty. No dependencies added.
Existing user modification to apps/api/.env.example preserved.

## Commands and actual outcomes

- Initial npm run verify: failed because installed test dependencies were missing.
- npm ci --include=dev: passed; restored lockfile dependencies.
- Next npm run verify: failed one new exact-distance assertion (floating-point
  residue of 1.14e-13 meters on a route segment). Corrected implementation to
  normalize distances below one nanometer to zero; original assertion retained.
  Added an inclusive 500m / just-outside boundary case. Other tests passed.
- Final npm run verify: passed strict workspace type checks, 58 tests (29 API,
  13 mobile unit, 10 mobile screen, 6 shared), and backend build. No skipped tests.
- npx expo install --check in apps/mobile: passed.
- CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-003-export in apps/mobile: passed both native bundles.

Expected behavior changes: replaced obsolete “not integrated yet” UI expectation
with forecast-section expectation; changed exact client deadline from 15 to 25
seconds per approved specification. Existing routing contract tests inject failed
external adapters so automated tests never access live weather or Overpass.
No test was removed, skipped, or weakened to hide an implementation failure.

## Files and limitations

Runtime: apps/api/src/enrichment.ts, apps/api/src/app.ts, apps/mobile/App.tsx,
apps/mobile/src/api.ts. Tests: enrichment.test.ts plus existing backend contract,
mobile client and screen tests. Documentation: README, API contract, route setup,
testing guide and this specification directory. No assignment directories changed.

Provider documentation review is recorded in provider-notes.md. No live-provider
calls or physical-device verification performed. POI center filtering uses a local
tangent-plane approximation; centers are not verified entrances. Large routes
return unavailable POIs rather than incomplete coverage. Forecast sample failure
makes the entire weather section unavailable. These are explicit approved policies.

002 phone run remains partial confirmation; detailed platform, complete route
visibility, endpoint replacement and error/retry evidence are still pending.
003 manual cases D1–D5 and final acceptance remain pending. Next milestone is
summary/warnings, then separately specified LLM suggestions using actual context.
No commits, pushes, credentials or additional user decisions required.

## Automated completion follow-up — 2026-11-09

Updated test-cases.md to map implemented assertions to their actual files and test
names, including enrichment.test.ts, screen/client tests and shared contracts.
Removed the obsolete statement that these were only proposed tests. Kept manual
cases D1–D5 explicitly pending and distinguished mocked evidence from native and
live-provider acceptance.

Added explicit tests for halfway sampling ties and Overpass HTTP errors
(400/429/500/503), network rejection and malformed JSON with HTTP 200. Each
Overpass case exercises both the adapter and real Express endpoint, asserting
exact unavailable/empty POIs, no retry, HTTP 200, unchanged route, successful
weather, empty warnings and no raw upstream details in the response.

The first focused command, npm run test -w @walkie/api, failed: 32/33 tests passed.
The equal-segment sampling test selected the later interior vertex because
floating-point cumulative distances made it appear marginally nearer. This
violated the approved earlier-vertex tie rule. The smallest runtime fix changes
only the midpoint comparison to preserve the earlier vertex within a precision
margin proportional to total route length (8 * Number.EPSILON * length).
The expected earlier vertex was retained. Added checks on both sides of the tie
using genuinely unequal distances to ensure the nearest-vertex behavior remains.
No Overpass implementation change was necessary; all new failure cases passed.

Final commands and actual results on the local Linux development environment:

- npm run verify: passed, including strict type checks in all workspaces,
  62 tests (33 API, 13 mobile unit, 10 mobile screen, 6 shared), and backend build.
  No tests skipped. All external service responses were mocked.
- git diff --check: passed.

This follow-up changes only apps/api/src/enrichment.ts,
apps/api/test/enrichment.test.ts, this report and test-cases.md. No dependencies,
environment files, design references or unrelated features changed. Nothing
staged or committed. Prior Expo compatibility/export evidence remains historical;
those commands were not repeated for this backend comparison and test/doc change.

003 is ready for its implementation commit with manual acceptance pending.
D1–D5 remain pending, including the detailed 002 phone checklist. This does not
mark 003 fully accepted. The existing apps/api/.env.example modification remains
outside the commit scope and must not be staged because it contains a
credential-looking value. No credential value is reproduced in this report.
