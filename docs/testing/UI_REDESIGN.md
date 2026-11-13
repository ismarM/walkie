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

## Phase 2B — interactive AI preparation, 2026-11-10

Status: **Initial implementation passed automated gates, but its visual/UX result
was rejected by the user on a physical iPhone. Superseded by UX recovery below.**
Baseline: `0626d4c`, 356 passing tests. Reviewed all four design references,
Specification 007 R2/JSON/DTO, client validation and existing panel lifecycle.
The user's Phase 2B brief authorizes presentation and local checklist state only.
No backend/provider/prompt/contract, planner/map/results or dependency changes.

### Acceptance mapping before implementation

- **P2B-A:** themed overview/preferences, explicit generation, source Mistral vs
  mandatory demo provenance; existing 007 T9 and new Phase 2B UI tests.
- **P2B-B:** local checkbox toggle/progress, accessible states, reason disclosure;
  reset on preference/plan invalidation, regeneration and response replacement.
  New UI tests plus existing 007 T10 stale resolve/reject/unmount cases.
- **P2B-C:** compact food/water, first aid and additional tips disclosures retain
  original text. The user explicitly approved conservative local grouping of
  explicit equipment-name/reason and tip mentions; unmatched tips remain additional
  tips, and no-match sections explain no separate recommendation was returned.
  Unit tests cover Unicode, false positives, multi-topic text and content retention.
  This does not add fields to the approved seven-field DTO.
- **P2B-D:** AI warnings, factual time deficits, limitations, missing-data notices,
  source attribution and fixed safety notices stay visible outside disclosures.
  No completion-as-safety claim, fabricated quantities, forecast timing, risk rating
  or reference-only features. Existing grounding/time tests plus new safety tests.
- **P2B-E:** initial, generating, success, error/manual retry, cooldown, unavailable
  or disabled server, invalid preferences and stale/invalidated results. Existing
  client errors and 007 T9/T10 tests plus new UI state coverage. The contract uses
  the same safe 503 for disabled and unavailable; no client mode detection invented.
- **P2B-F:** wrapping and scalable text, 48-point controls, checkbox/disclosure
  accessibility states and live loading/error updates. Automated props checks and
  pending small-iPhone/large-text/VoiceOver/manual interaction cases below.

Existing always-expanded equipment reasons and optional tips/POI explanations
become user-opened details by the approved Phase 2B requirement; expected content,
provenance, safety, time and all lifecycle invariants stay unchanged.

### Implementation and review

- Reused Card, Button, FormField, InlineStatus and theme tokens. Added one shared
  Disclosure with native expanded state and optional controlled expansion/summary.
  Header, source badge, compact preference summary and themed blocks replace local
  hardcoded styles. Preferences start expanded and collapse on a current success;
  opening them alone preserves the response, and edits show explicit invalidation.
- Extracted PreparationContent, keeping networking/version/cancellation/cooldown
  logic in PreparationPanel. Only presentation state and native accessibility
  announcements were added around the existing request path. No transport, DTO,
  backend, prompt, model or API behavior changes.
- Local equipment checkboxes and progress start at zero; each reason has a separate
  expanded-state control. A fixed notice says completion does not establish safety.
  Component lifetime/request identity resets checklist and disclosures on new
  success; existing invalidation/loading unmounts remove all prior checklist state.
- Approved topic grouping matches explicit Slovenian food/water and first-aid
  terms in names/reasons and tips. It preserves exact returned strings, quantities
  and every checklist item; no extra dietary or medical advice is generated.
  Whole-word matching avoids waterproof clothing/guides becoming hydration advice.
  A multi-topic entry may appear in both applicable sections. This is conservative
  local organization, not semantic classification of arbitrary model language.
- Warnings and all model limitations remain expanded and distinctly labelled.
  Additional weather considerations, topic advice, POI explanations, equipment
  reasons and technical coordinates use disclosures. Fixed daily-maximum timing
  limitations remain visible. The refreshed-context notice now precedes the first
  factual time comparison; deficits/no reserve use amber without claiming safety.
  Refreshed stats, daily forecast facts, missing-data/omission notices, original
  plan separation, source attribution and water/POI limitations are retained.
- Idle/no-plan, invalid preferences, loading/busy, success, invalidated response,
  safe error/manual retry and cooldown remain distinct. Server-disabled and
  unavailable both use the existing 503/unavailable presentation; the mobile app
  cannot distinguish backend mode and never guesses or changes it. No requests
  occur on checkbox/disclosure interaction or automatic retries.
- Native loading/error/success announcements complement accessible labels/states;
  controls have at least 48-point targets, wrapping and uncapped font scaling.
  No animation dependency, persistence, new endpoint, navigation or safety action.

### Regression development results

Four added unit cases cover exact text/quantity retention, no mutation, Unicode/
case/reason matching, false positives, multi-topic entries and untouched cautions.
Sixteen added screen cases cover checkbox/progress/reasons, topic/no-match sections,
seven invalidation/regeneration reset paths, loading/announcements/manual retry,
visible deficits/cautions, late resolve/reject preserving a newer checked list,
small-width/large-text props and preference summary/disclosure behavior.
All existing 007 lifecycle/cooldown/provenance/grounding and Phase 2A assertions
are retained. Tests open newly optional reason/tip/weather/POI sections before
asserting the same content; header selectors become disclosure-button selectors
where appropriate. Post-success preference edits first open the new compact
controls. No expected factual value, stale-result guard or safety assertion was
relaxed, deleted or skipped; no snapshots changed.

Initial development mobile runs failed old always-expanded section selectors;
selectors were adapted to the explicitly approved disclosure behavior. A new test
then found the progress View lacked `accessible`, so the implementation was fixed
rather than dropping its progressbar assertion. Subsequent mobile run passed all
45 unit and 74 screen tests. Final whole-workspace gates are recorded below.

### Physical iPhone acceptance — pending

Record device model, iOS/Expo Go versions, text size and date for each case.
Phase 2A visual approval does not verify Phase 2B:

- **P2B-D1:** small iPhone/portrait/landscape and large accessibility text: inspect
  cards, long equipment names/reasons, progress, disclosures, keyboard, wrapping
  and scroll length; verify no clipping or overlapping actions.
- **P2B-D2:** VoiceOver labels/order, checked and expanded state, progress, and
  loading/error announcements; hardware-keyboard interactions where supported.
- **P2B-D3:** checkbox toggling, reason/topic/context disclosures and collapsed
  preference summary; opening preferences preserves checks, editing resets them.
  Check a fresh generation and route/date change reset the local list.
- **P2B-D4:** loading, disabled action, manual retry/cooldown, unavailable server,
  retained planning/map/results, time deficit, safety notice and source provenance.
  Use explicit development mocks for failure/interaction checks; no billable call
  is authorized by this checkpoint. Existing 007 live-provider acceptance remains
  partial and unchanged.

The unchanged API template checksum remains
`80eea73e4f985dc1cae55c0ea03bcdc53bab3e3d247e02b90b334064679e7e18`.
No staging, commit or push. Real launcher Ctrl+C cleanup remains manually
unverified; Phase 2B device review does not establish post-shutdown process cleanup.

### Final automated results — Linux, Node 24.22.2

- **Passed:** `npm run verify`: **376 tests**, zero failed/skipped (30 tooling,
  186 API, 45 mobile unit, 74 mobile UI, 41 shared), strict types and API build.
  This adds 20 tests over 356: four presentation unit cases and sixteen UI cases.
- **Passed:** independent `npm run typecheck`, all three workspaces.
- **Passed:** mobile `EXPO_NO_DOTENV=1 npx expo install --check`: dependencies up to date.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-phase2b-export`:
  both bundles exported outside the repository. Bundling does not establish device
  rendering, screen-reader usability or hardware keyboard support.
- **Passed:** root `git diff --check`; new presentation/helper/test files also
  checked for whitespace without staging. API template checksum matches above.
- **Passed:** final scope review: backend/shared/client transport, App/map/results,
  dependencies, launcher and design images unchanged. HEAD remains `0626d4c` and
  index is empty. No Mistral request, stage, commit or push.

After the first full passing run, final review moved the refreshed-context notice
before the time comparison and tightened checklist wrapping. Full verify,
independent types and both platform exports were rerun and passed on that final
source. Stop after Phase 2B for the user's iPhone review; no further phase started.

## Phase 2B UX recovery — 2026-11-10

Status: **Implemented; automated gates passed, physical iPhone review pending.**
The user rejected the prior single-screen presentation
on a physical iPhone despite 376 passing tests. Those gates remain historical
behavior evidence, not design acceptance. This brief supersedes the earlier
single-screen scope and empty-topic/always-visible-context expectations.

### Audit and acceptance changes

Clutter sources: full AI form appended after map/form/results; large nested cards;
repeated original/refreshed route metrics and several weather summaries; repeated
provenance/caveats; equipment names/reasons copied into topic sections; empty food/
first-aid rows; preferences/privacy/context preceding the central checklist.

Approved ownership: A contains planning/map, original route metrics, forecasts and
POIs. A successful plan exposes "Pripravi se na pohod". B contains back navigation,
one route-metric strip (planned before generation, refreshed context after success,
explicitly labelled), compact editable preferences, explicit generation, source,
short summary, visible model/time cautions, central checklist and relevant optional
advice. Sources, general limitations, coordinates and refreshed forecast samples
are disclosed once in B. Full original provider values stay on A. No provider,
DTO, prompt, request-concurrency or safety rule changes.

Verification mapping before coding:
- **R-A:** planner/preparation forward/back and Android Back; no hidden-screen
  accessibility leakage; preserve map/plan, preferences, pending AI, checklist and
  disclosures across navigation. New screen tests; no generation on navigation.
- **R-B:** one metric strip per visible screen, one compact factual time comparison,
  no repeated weather aggregates on B. Source/difference labels truthful. Existing
  factual assertions move to their owned screen/details; exact backend values and
  deficit comparisons remain covered. New count/duplicate-content assertions.
- **R-C:** one-place-only advice; equipment stays solely in checklist, topic
  grouping applies to tips only; ambiguous tips remain general. Exact duplicates
  need not be rendered twice; no meaningful text lost. Empty categories omitted.
  Unit tests plus UI tests with a representative multi-item mock fixture.
- **R-D:** all model warnings and time deficits immediately visible; general
  limitations and full fixed caveat consolidated into one disclosed section with
  a concise always-visible safety reminder. No safety-completion certification.
- **R-E:** retain 007 loading/duplicate protection, explicit retries/cooldown,
  late resolve/reject guards, plan-revision resets and independent planning.
  Tests use real navigation for edits and scope retained-map assertions explicitly.
- **R-F:** strict types, all tests, compatibility, Android/iOS exports and whitespace;
  physical small-screen/VoiceOver/navigation review remains pending.

### Recovery implementation and regression corrections

- App owns a two-value screen selection with explicit forward/back actions and
  Android Back handling, without a navigation dependency. The two native view
  containers retain their state while inactive, using display:none plus explicit
  accessibility exclusion. Planner map callbacks, full geometry, map instance,
  selection/date, scroll containers and readiness logic are preserved. Preparation
  remains keyed by plan revision and is removed when the plan is invalidated.
  Navigation itself neither generates nor aborts work; inactive completion causes
  no preparation announcement on the planner screen.
- The planner exposes its preparation action directly below route metrics. The
  AI interface is absent from the visible/accessibility planner layout. Selection
  coordinates are disclosed. Weather technical details contain metadata only;
  numeric forecasts stay in their existing three cards instead of being copied.
- Shared RouteSummary displays actual provider values with existing formatters.
  B uses the active plan before generation and the returned refreshed context
  afterward, labelled accordingly. No second route-stat block is in details.
  The compact time comparison shows the exact deficit/reserve (including sub-minute
  deficits) without repeating the duration/budget shown in metrics/preferences.
  If time is unspecified there is no artificial comparison row; the preference
  summary already conveys that fact. No hiking-duration formula changed.
- B now uses an unboxed layout, one preferences/edit row, strong generate/refresh
  action, source/summary, immediate model/time warnings and one central checklist
  with compact rows and expandable reasons. The checklist is not nested inside
  another large card. Conditional advice follows it; empty topics are omitted.
- Equipment occurs only in the checklist. Topic grouping operates on unique tips,
  with mixed/uncertain classifications retained as general tips. Exact repeated
  warning/advice/reason text is displayed once. General model limitations, fixed
  caveat, source/privacy information, availability notices, coordinates and
  refreshed daily samples share one sources/details disclosure. Fixed notices
  are not repeated as identical model limitations. One concise safety reminder is
  visible; all actual model warnings remain immediate. No forecast aggregate is
  generated for B, and sample timing stays explicitly daily rather than arrival-time.
- Added a clearly synthetic six-item mock fixture for tests only. Production mock
  service, Mistral adapter/prompts, JSON/DTO, transports, providers, launcher and
  dependencies remain unchanged. No fake route photos or unsupported controls.

These are approved expectation corrections, not weakened old acceptance gates:
AI controls that were disabled before planning are now absent until navigating
from a successful plan; preferences that started expanded now require Edit;
empty-topic explanations become absent rows; general limitations/source/technical
facts are asserted after disclosure, while cautions remain asserted immediately;
equipment reasons are no longer repeated in topics; ambiguous advice appears once
in general tips; the duplicate max-weather aggregate is replaced by exact returned
sample assertions; full time-advice prefixes are replaced by one metric strip,
preference budget and exact gap. Original geometry/plan preservation assertions
explicitly scope the retained hidden planner tree during B tests; new tests verify
that returning to A exposes the same actual plan and map controls. No tests,
assertions for meaningful source values or race protection were removed/skipped;
no snapshots were updated.

Six recovery unit cases add compact time boundary and deduplication coverage.
Eight new screen cases cover initial navigation/back, six-item checklist and
preference/reason/disclosure retention, pending completion while on A, Android
Back, one-place facts, duplicate/ambiguous advice, edit/abort/reset after back and
sparse responses. All previous request/cooldown/stale/provenance/plan cases remain.

During development, syntax/type failures in test adaptation and an optional
route-elevation type mismatch were fixed. Initial screen failures identified old
single-screen/expanded-content expectations; these were corrected only according
to the approved ownership changes above. The native Back test now passes the
actual typed event shape rather than a zero-argument stand-in. Repeated mobile
runs reached 82 passing UI cases; required final gates are recorded below.

### Recovery physical iPhone checklist — all pending

The previous Phase 2B visual result was rejected; no visual acceptance is inferred
from these tests. Record device/iOS/Expo versions, text setting and screenshots:

- **R-D1:** plan a route; check map/markers/fit and the "Pripravi se na pohod"
  action. B should show no planner form/map or large repeated weather cards.
- **R-D2:** inspect normal and large text on a small iPhone: compact route summary,
  editable preference row, primary action, source/short summary, immediate cautions
  and central multi-item checklist. Check wrapping, spacing and actual scroll length.
- **R-D3:** check/uncheck equipment, open reasons/advice/details, navigate back and
  forward, and verify preserved selections, checks, disclosure and scroll state.
  Route/date or preference edits must invalidate old preparation; mere navigation
  must not generate again. Test native Back on Android separately.
- **R-D4:** VoiceOver reading order, hidden-screen exclusion, checkbox/disclosure
  state and navigation/loading/error announcements; touch and keyboard behavior.
- **R-D5:** unavailable/disabled preparation, explicit retry/cooldown, sparse/demo
  content, retained plan, correct source and time deficit. Use mocked development
  data for these checks; no billable Mistral generation is authorized here.

Real launcher Ctrl+C cleanup is still manually unverified until the user confirms
an actual post-shutdown process check. No unrelated process or service was touched.

### Final recovery gates — Linux, Node 24.22.2

- **Passed:** `npm run verify`: **390 tests**, zero failed/skipped: 30 tooling,
  186 API, 51 mobile unit, 82 mobile UI, 41 shared; strict types and API build.
  Recovery adds 14 cases over 376 (six unit, eight UI). The earlier 20 Phase 2B
  cases remain with the user-authorized information-ownership corrections above.
- **Passed:** independent `npm run typecheck` for every workspace.
- **Passed:** mobile `EXPO_NO_DOTENV=1 npx expo install --check`: dependencies up to date.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-recovery-export`:
  both platforms exported outside the repository. Exports do not establish visual
  quality, native scrolling/map behavior or screen-reader usability.
- **Passed:** `git diff --check`, whitespace review of new source/test files,
  protected-scope review and exact environment-template checksum comparison.
- HEAD remains `0626d4c`; index empty. No commit, push or Mistral API request.

Final checks were rerun after eliminating the repeated planner weather values,
fixed/model caveat duplication and unspecified-time comparison row. Physical
screenshots and R-D1–R-D5 remain pending. Stop here for the user's iPhone review.

## Development checkpoint and handoff — 2026-11-13

Status: **WIP preserved, not visually accepted and not release-ready.** This
checkpoint supersedes the earlier no-commit/no-push instruction only for the
explicitly authorized development branch. It does not authorize merging to main,
starting a new phase, further redesign or billable provider requests. Earlier
results above are historical; the fresh results below apply to this checkpoint.

### Git checkpoint and audit

- Base: `0626d4cb2746461cd45502fed9af8e1e2caaeef4` (Phase 2A); Phase 1 is
  `d700cd6` and the separate launcher fix is `889cbd1`.
- Branch: `checkpoint/phase-2b-visual-wip-2026-11-13`.
- Implementation checkpoint: `4d9cd48`,
  `wip(mobile): checkpoint phase 2b and visual redesign`.
  This handoff is a separate documentation commit immediately following it;
  use `git log -2 --oneline` on the checkpoint branch for both commit IDs.
- All 20 existing non-environment changed/new files were preserved together,
  including the topographic PNG, marker/presentation components, helpers and tests.
  Functional and visual changes share App navigation, panel markup, summary/UI
  primitives and test assertions. Reconstructing a functional-only intermediate
  commit would require code edits and separate validation, so the user-authorized
  WIP fallback preserves the actual working tree instead of inventing a split.
- `docs/design/README.md` disappeared during inspection. The user explicitly
  requested restoration; its previously inspected uncommitted diff was restored
  before staging. Other pre-existing file bytes were checked against an integrity
  snapshot. No application code, tests, dependencies or assets were edited during
  this stabilization task.
- `apps/api/.env.example` remains an unrelated, unstaged local modification;
  SHA-256: `80eea73e4f985dc1cae55c0ea03bcdc53bab3e3d247e02b90b334064679e7e18`.
  It is excluded from both checkpoint commits. Credential-pattern review and
  comparison against local credential values found no secrets in the additions.
  No private environment files, logs, exports or build artifacts are included.

### Functional Phase 2B versus subsequent visual work

| Scope | Existing implementation and principal files |
| --- | --- |
| Functional preparation | `PreparationPanel.tsx` owns optional preferences, explicit generate/regenerate/manual retry, cooldown, request versions, abort and stale-response guards. `PreparationContent.tsx` owns local checklist/progress/reasons, provenance, immediate AI/time warnings and optional advice/source disclosures. `preparation-presentation.ts` groups explicit tips conservatively, retains ambiguous tips as general advice, consolidates exact duplicates and computes the factual time difference. Empty advice topics are omitted; equipment remains in the checklist. |
| Focused navigation | `App.tsx` owns local planner/preparation view state and plan revision. `HikingResults.tsx` exposes the preparation CTA after success; `RouteSummary.tsx` reuses actual backend statistics and shared formatters. Existing transport, DTO, backend prompts and providers remain unchanged. |
| Later visual redesign | `App.tsx`, `HikingResults.tsx`, `RouteSummary.tsx`, `ui.tsx`, `theme.ts` and `strings.ts` add map prominence, endpoint/date controls, surface/typography changes, icons and revised result styling. `MapPins.tsx` supplies custom marker artwork; `assets/topo.png` supplies the header texture. Manifests/lockfile add vector icons and safe-area handling. These changes overlap the functional files above. |
| Regression coverage | `App.ui.test.tsx`, `preparation-fixtures.ts` and `preparation-presentation.test.ts` cover navigation/state retention, checklist interactions/reset, disclosure/empty topics, provenance, errors/manual retry, no automatic/duplicate generation, stale completions, plan preservation and immediate cautions/time deficits. The richer six-item fixture is synthetic test-only mock content. |

### Current screen and state architecture

One Expo app, no navigation framework. App retains two mounted ScrollViews;
inactive views use `display: none` and accessibility hiding. Screen A contains
the planner, native map, route, daily weather and POIs. Its preparation CTA opens
Screen B, which contains the route summary, preference disclosure and AI panel.
Back navigation preserves the plan, checkbox/disclosure state and pending AI
request. Android Back is handled locally. Route edits/replanning change the plan
revision and unmount the preparation boundary. Preference edits invalidate and
abort preparation; loading/new responses reset checklist state. Data is in memory
only, with no persistence or automatic generation/retries. Disabled and unavailable
providers share the existing safe API error; the client cannot infer server mode.

### Fresh verification — Linux, Node 24.22.2

| Command | Actual result |
| --- | --- |
| Root `npm run verify` | **Passed:** 390 tests, zero failed/skipped: 30 tooling, 186 API, 51 mobile unit, 82 mobile UI, 41 shared; strict types and API build passed. |
| Root `npm run typecheck` | **Passed** independently for all workspaces. |
| Root `git diff --check`; staged `git diff --cached --check` | **Passed**, including the new source/test files staged for checkpoint. |
| Mobile `EXPO_NO_DOTENV=1 CI=1 npx expo install --check` | **Failed (exit 1):** installed `expo@58.0.23`, expected `~58.0.25`. Other packages were not reported as incompatible. The Expo version was already `~58.0.23` in the base commit; no package upgrade or install was performed here. Investigate/update the Expo patch in a separately scoped follow-up, then rerun this gate. |
| Mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-checkpoint-export` | **Passed:** both platform bundles exported outside Git. This does not establish native rendering or device acceptance. |

Tests emitted a React Native `ImageBackground` deprecation warning from
`ForestHeader`; exports emitted environment color-flag warnings. Neither failed
its command. No Mistral or other billable request was made. Passing tests/exports
do not override the failed dependency compatibility gate.

### Known unfinished work and next acceptance checks

- The visual result remains unaccepted. The preparation screen still has a simple
  header/metrics/preferences composition rather than the reference's full visual
  hierarchy; it has no route-map preview. `routeRegion` is an unused preview helper,
  and the shared `ForestHeader` is currently used only by the planner. Preserve
  these unfinished pieces for a later scoped decision, not as working features.
- The icon package supplies actual control/category glyphs; safe-area context
  supplies native insets. Earlier no-new-dependency/token descriptions in the
  design documents describe prior checkpoints, not this later visual experiment.
- Review readability/contrast after the typography/color changes, actual scroll
  length, date keyboard behavior, map overlays/fit/custom pins and safe areas on
  device. Automated map doubles do not verify pixels or gestures.
- All R-D1–R-D5 checks remain pending for this exact visual revision: small iPhone,
  portrait/landscape, large text; map/CTA/back; checkbox/reason/advice/preferences
  interaction and retained state; edit/regenerate resets; VoiceOver reading order,
  hidden-view exclusion, loading/error announcements and keyboard/touch behavior;
  manual retry/cooldown, sparse/unavailable data, source labels and visible deficits.
  Use mocked preparation responses; this checkpoint does not authorize paid tests.
- Real launcher Ctrl+C cleanup remains manually unverified until an actual
  post-shutdown process check is explicitly confirmed. Android device acceptance
  and the remaining Specification 007 live/device cases are separate pending work.
- All four original references remain in `docs/design/`: `Walkie-home.png`,
  `Walkie-Detailed.png`, `Walkie-Map.png`, `Walkie-detail-profile.png`.
  The last is the strongest preparation reference. Reference-only GPS, SOS,
  offline maps, accounts/reviews and fabricated route imagery remain unimplemented.

Next: agree the remaining focused phases and acceptance criteria before any new
implementation. This branch is a recoverable checkpoint, not visual approval.
