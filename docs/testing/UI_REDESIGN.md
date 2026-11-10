# UI redesign — consolidated verification

## Phase 1 — planning foundation, 2026-11-10

Status: **Implemented; iPhone visual review passed (user-confirmed).** The user
reported that the updated Slovenian planning interface looks good on their iPhone.
Required automated gates passed on Linux. Detailed D1–D4 checks and Android review
remain **pending**; general visual approval does not establish those results. Design and acceptance mapping:
[approved baseline](../design/README.md#phase-1-acceptance-and-verification-mapping).
Baseline: `1c7b066`, 331 passing tests recorded by Specification 007.

### Scope and review

- Added native-font theme tokens and four used primitives (Button, Card,
  FormField, InlineStatus). Forest header, two restrained content cards, clearer
  endpoint mode, scalable/wrapping text, 48-point minimum controls and no shadows.
- Localized planning controls, marker categories, coordinates, date instructions,
  route statistics, weather, POI states, attribution, safety and errors. Existing
  shared formatters supply Slovenian numbers and hours/minutes. ISO date values
  and source names are unchanged. Daily forecasts remain spatial daily maxima.
- Safe client errors map known codes without showing raw backend text; malformed
  responses, unknown failures, configuration/network/timeout paths remain failures.
  This intentionally replaces English errors and raw HTTP-status messages.
- Reviewed actual App/client/test diff: original state, request versions, plan
  revision, invalidation and stale success/error/finally handling are preserved.
  Map callbacks, markers, geometry, initial region, readiness, fit coordinates and
  padding remain; only route color and localized marker text change. Fit control
  moves next to the map. Map remains 340 points high in this phase.
- PreparationPanel.tsx, preparation client, backend, shared contracts and dependencies
  are unchanged. No navigation, added screen, live provider request, state framework,
  environment edit, staging, commit or push. Existing API `.env.example` diff SHA-256
  was identical before/after: `df1afecf3862000bfaf4257817e60525d597edf5109d080f84443f56c92354de`.

### Automated results

All final commands below **passed**:

- Root `npm run verify`: strict workspace typechecks, tooling tests, application
  tests and API build. **340 tests passed**, zero failed/skipped: 20 tooling,
  186 API, 40 mobile unit, 53 mobile UI, 41 shared. Nine new cases over baseline:
  six client error/input cases and three screen accessibility/localization cases.
- Root `npm run typecheck`: independently passed all three workspaces.
- In apps/mobile, `EXPO_NO_DOTENV=1 npx expo install --check`: dependencies up to date.
- In apps/mobile, `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-ui-foundation-export`:
  both bundles exported outside the repository. This is compilation evidence only.
- Root `git diff --check`: passed.
- One-off WCAG luminance calculation against actual theme constants: all checked
  normal text/control pairs exceed 4.5:1. White/forest 12.06, white/primary 9.33,
  white/disabled 5.17, text/white 12.37, muted/white 9.35, muted/canvas 8.65,
  error/canvas 7.55, control border/white 5.05, soft/forest 10.68. Device rendering,
  pressed-state appearance and map contrast still require manual inspection.

P1-A through P1-F retain 002/003/007 behavior assertions. Explicit new coverage
checks selected/disabled/busy state, minimum target dimensions, unconstrained font
props, safe unexpected errors, three daily samples including zero/negative values,
localized categories, proper names and visible source/safety notices. These props
cannot establish actual 320-point layout, screen-reader usability or map pixels.

Development checks also executed: `npm run test -w @walkie/mobile` twice. Initial
runs failed while translating selectors and safe-error expectations. The first
run found identical plan/AI weather headings causing ambiguous selectors and
one old English POI category expectation; leftover one-shot mocks then caused
cascading failures. The plan heading was made context-specific; AI copy and all
race assertions stayed intact. The second run exposed one remaining raw-error
expectation and an exact-text attribution expectation; both were corrected to
approved full localized strings. No tests/assertions were removed or skipped,
no snapshots changed, and no freshness expectations relaxed. Final full verify
passed every original and new case.

### Pending phone cases — do not mark passed without evidence

For each case record device, OS, Expo Go version, date and actual result. Use the
existing `npm run dev` workflow from ROUTE_PLANNING.md; no environment-file edit
is required. No additional paid Mistral call was made for this checkpoint.

- **D1 (iPhone/Android pending):** small display/320-point layout, landscape, largest
  useful accessibility text, wrapping, date keyboard, scrolling and visible actions.
- **D2 (iPhone/Android pending):** VoiceOver/TalkBack labels/order, selected endpoint,
  disabled/busy/error feedback, readable contrast and comfortable touch targets.
- **D3 (iPhone/Android pending):** real map rendering, pan/zoom, replacing both
  markers, full route fitting after readiness, fit button and unobscured attribution.
- **D4 (iPhone/Android pending):** real route/date/units, weather and POI availability,
  service failure/retry, input edits during a request and retained independent AI
  functionality/disclosures. Existing 007 live/device limitations remain tracked in
  its original verification record; they are not duplicated or passed here.

Continue this same consolidated record for future approved UI checkpoints.

### Final Git review and authorized Phase 1 commit — 2026-11-10

The user authorized safely separated commits after reviewing the Slovenian planner
on their iPhone. Initial HEAD and local origin/main both point to `1c7b066`, which
already contains Step 5 live Mistral activation, prompt v3, integration/screen tests
and 007 verification. No uncommitted Step 5 implementation remains; no duplicate
commit, history rewrite or hunk splitting is needed. Changes to existing AI screen
tests in Phase 1 translate planning selectors/factual display expectations while
preserving their AI behavior assertions. Roadmap corrections describe existing
007 evidence and do not introduce new AI functionality.

The scoped Phase 1 commit contains exactly App.tsx, src/api.ts, src/theme.ts,
src/strings.ts, src/components/ui.tsx, test/App.ui.test.tsx and test/api.test.ts
under apps/mobile, plus docs/design/README.md, docs/DEVELOPMENT_PLAN.md and this
record. No backend/shared-contract/AI implementation or environment files are staged.
The unrelated apps/api/.env.example modification remains excluded and unchanged.
No billable requests or Phase 2 work are authorized/performed; push is withheld.

Final review reruns npm run verify, npm run typecheck and git diff --check; results
are recorded below after completion. Existing Expo compatibility and dual-platform
export evidence above remains applicable: runtime code has not changed since then.

Final Git-review results on Linux: **npm run verify passed**, with **340 tests
passed** (20 tooling, 186 API, 40 mobile unit, 53 mobile UI, 41 shared), zero failed
or skipped, strict types and backend build. Independent **npm run typecheck passed**
for all three workspaces. **git diff --check passed**. The user-confirmed iPhone
visual review is the only newly reported device result; detailed cases stay pending.

## Phase 2A — hiking results, 2026-11-10

Status: **Implemented; physical iPhone visual presentation approved by the user.
Detailed accessibility and interaction acceptance remain pending.** Baseline HEAD: `d700cd6`.
Scope and acceptance: [Phase 2A](../design/README.md#phase-2a--hiking-results-authorized-2026-11-10),
authorized by the user's hiking-results brief. Phase 2B remains out of scope.

### Changes and requirement coverage

- Extracted factual results into HikingResults, using existing Card, Button,
  typography, tokens and shared formatters. Compact label/value statistics retain
  backend distance, seconds and optional elevation; no duration formula changes.
  A null elevation stays unavailable and zero stays `0 m`.
- Three soft-green forecast cards identify spatial start/middle/end, date, daily
  maximum temperature, precipitation probability and wind speed. Visible copy
  explicitly disclaims arrival-time precision. Coordinates, original samples and
  timezone/source/units are available through an initially collapsed disclosure
  with expanded accessibility state and a 48-point minimum target.
- Location matching handles deduplicated endpoint samples and closed routes without
  shifting an endpoint forecast into the middle card. If no distinct midpoint
  sample was returned, that card explains its absence. No forecasts are interpolated
  or invented; all returned samples remain available in the details.
- POI name/category cards retain all returned entries and map markers. Successful
  empty and unavailable messages remain distinct. There is no partial POI status
  in the planning contract; independent weather/POI failures remain supported.
- Result grids wrap; narrow widths below 360 points or font scales above 1.3 use
  full-width items. Text has no line limit or font-scaling cap. Attribution,
  water safety and planning safety notices remain visible.
- Map, form, request/version handling, PreparationPanel, API/backend/shared
  contracts, dependencies and original design images remain unchanged. The only
  shared primitive addition is optional disclosure accessibility state.

P2A-A–E coverage: existing 002/003/007 screen assertions remain, adapted to split
statistic labels/values and POI name/category text. Weather coordinate assertions
now open the authorized optional details first. An AI factual assertion is scoped
to its existing section because the route now also renders the same compact
formatted duration. Its expected values are unchanged. Five added UI cases cover
forecast positions/values, negative/zero data, disclosure state/reset, absent
midpoint samples, independent POI state, 320/390-point widths and large text.
One added unit case covers sample assignment, missing samples and a closed route.
Native dimensions are set/restored to exercise the real responsive hook; props
checks do not prove native text layout.

### Verification development notes

Initial screen runs failed: extracting the result block initially reused the
numeric sibling key of PreparationPanel, which caused React reconciliation errors
and cascading lifecycle failures. Results now have a distinct key prefix; existing
AI lifecycle assertions remain intact. Other failures were corrected by opening
forecast details before checking their contents, scoping the duplicate duration
selector, importing `within` statically under Jest and checking child text within
its card. A new layout test initially spied on an import wrapper rather than
changing native dimensions; using Dimensions.set corrected the harness without
changing its expected compact/stacked styles. The focused three-layout-case run
passed (55 unrelated cases not selected); no test was deleted or disabled.

### User-confirmed iPhone visual review — 2026-11-10

The user explicitly approved Phase 2A's visual presentation on a physical iPhone:
route map and markers render correctly; compact statistics display correctly;
three weather cards are readable; unavailable POI state displays correctly; the
AI preparation panel remains visible; no obvious clipping or overlap was observed.
Device model, iOS/Expo Go versions and accessibility text settings were not supplied.
This is visual approval only. It does not verify disclosure controls, VoiceOver,
large text, retry, route-fit gestures, input edits, AI generation or other untested
interactions. No post-shutdown process check was confirmed, so manual launcher
Ctrl+C cleanup remains pending separately in DEV_ENVIRONMENT.md.

### Detailed iPhone acceptance checklist — pending beyond the visual review

Record model, iOS/Expo Go versions, text setting, date and screenshots:

- **P2A-D1:** review results on a small iPhone in portrait and landscape, then with
  large accessibility text; numbers, long POI names and controls wrap without
  clipping or horizontal scrolling. Check normal-size compactness and overall
  scroll length.
- **P2A-D2:** VoiceOver reads each statistic with its label/unit, weather location
  before values, and disclosure collapsed/expanded state; details toggle reliably.
- **P2A-D3:** compare route values with the response; confirm daily maximum/date
  labels and no-arrival-time limitation. Review all three samples and optional
  coordinates; absent midpoint and unavailable weather stay explicit.
- **P2A-D4:** review named POIs, successful-empty and unavailable messages,
  attribution and safety copy. Confirm route fit/gestures, endpoint/date edits,
  loading/retry and cleared old results. No paid AI generation is needed.

Phase 2B remains unauthorized after this visual approval. At the implementation
checkpoint no staging, commit, push or billable Mistral calls were performed.
The pre-existing apps/api/.env.example modification
is excluded; its initial SHA-256 is
`80eea73e4f985dc1cae55c0ea03bcdc53bab3e3d247e02b90b334064679e7e18`.

### Final automated results — Linux

- **Passed:** root `npm run verify`: strict workspace types, **346 tests**
  (20 tooling, 186 API, 41 mobile unit, 58 mobile UI, 41 shared), zero failed or
  skipped in the full run, and API build. Six cases added over Phase 1's 340.
- **Passed:** independent root `npm run typecheck` for all three workspaces.
- **Passed:** mobile `EXPO_NO_DOTENV=1 npx expo install --check` (dependencies up to date).
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-phase2a-export`;
  both native bundles exported outside the repository. Only environment color
  warnings were emitted. Compilation does not establish device appearance.
- **Passed:** root `git diff --check`. Final `.env.example` SHA-256 matches the
  initial checksum above exactly; staging remains empty and HEAD is `d700cd6`.

Detailed device/interaction cases beyond the visual approval remain pending; no live providers were invoked
for these automated checks. The first full verify attempt failed the new
390-point layout harness assertion and therefore did not complete the API build;
the corrected full run above passed, with expectations unchanged.

### Authorized finalization review — 2026-11-10

The user authorized `feat(mobile): redesign hiking results UI phase 2a` after the
separate launcher-fix commit. Full code/test/document review retains the scope
above: no backend/shared contract, map/form, AI implementation or dependency
changes. No Phase 2B work or Mistral request. The API environment template remains
excluded and byte-for-byte unchanged from the recorded checkpoint checksum.

Fresh verification on the combined working tree **passed**:

- `npm run verify`: **356 tests**, zero failed/skipped (30 tooling, 186 API,
  41 mobile unit, 58 mobile UI, 41 shared), strict types and API build.
- Independent `npm run typecheck`: all three workspaces passed.
- In apps/mobile, `EXPO_NO_DOTENV=1 npx expo install --check`: dependencies up to date.
- In apps/mobile, `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-finalize-phase2a-export`:
  both platforms exported outside the repository.
- `git diff --check`: passed; staged whitespace checks are also required before
  each scoped commit.

The 356 total includes ten new launcher regressions alongside Phase 2A's six new
cases. User-confirmed physical iPhone visual presentation is approved as recorded
above. Untested accessibility, disclosures, retry and other interactions remain
pending. Visual approval does not establish manual Ctrl+C cleanup. No push and
no Phase 2B implementation are authorized.
