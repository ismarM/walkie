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

## Home session baseline and Expo repair — 2026-11-13

Scope: user-authorized checkpoint inspection, feature branch, Expo compatibility
repair and Home implementation planning. **Home implementation awaits approval.**
See [the draft Home plan](../design/HOME_SCREEN_PLAN.md) for architecture,
reference comparison, proposed data sources, exact file scope and acceptance cases.

The T3 worktree initially had a clean index/worktree on
`t3/home-screen-redesign` at `0626d4c`. Local checkpoint and origin checkpoint refs
both pointed to `87f527c`, whose parent is the expected `4d9cd48` WIP commit.
Created `feat/home-screen-redesign` here from that checkpoint. Main and the
checkpoint checkout remain unchanged; no merge, commit, staging or push.

The unrelated modified `apps/api/.env.example` is in the original checkout
(`/home/ismarm/FERI/3.letnik/1_SEMESTER/TEH/Projekt/walkie`), not this worktree.
Its initial/final SHA-256 remains
`80eea73e4f985dc1cae55c0ea03bcdc53bab3e3d247e02b90b334064679e7e18`.
This worktree's tracked template remains clean, with initial/final SHA-256
`39065df82bae31f82cf4beac7582e956313f924404fe167a38690f4832bd09c6`.
Neither file was edited, staged, copied or overwritten.

Changed `apps/mobile/package.json` from `expo: ~58.0.23` to `~58.0.25` and
regenerated the root lockfile with npm. Installed Expo resolves to `58.0.25`;
the lockfile includes its resolved transitive dependency updates. No new direct
dependency or application behavior change. Node version: 24.22.2, Linux.

Executed commands and actual results:

- `npm install 'expo@~58.0.25' --workspace @walkie/mobile --ignore-scripts --no-audit --no-fund`:
  passed. This initially installed only the selected workspace's dependencies.
- First `npm run verify`: failed during API type checking because this fresh
  worktree lacked Express/Supertest and their types. It did not run tests/build.
  No code or assertion changes were needed. Root
  `npm ci --include=dev --no-audit --no-fund` then passed and installed all workspaces.
- Fresh root `npm run verify`: **passed**, 390 tests, zero failed/skipped:
  30 tooling, 186 API, 51 mobile unit, 82 mobile UI, 41 shared; strict types and
  API build passed. Existing `ImageBackground` deprecation warning remains.
- Independent root `npm run typecheck`: **passed** for all three workspaces.
- Mobile `EXPO_NO_DOTENV=1 CI=1 npx expo install --check`: **passed** before
  and after the clean root install; dependencies up to date.
- Mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-home-baseline-export`:
  **passed**, both native bundles outside Git; color-environment warnings only.
- Manifest/lockfile/installed-version consistency assertion: **passed** for
  `~58.0.25` / `58.0.25`. `git diff --check`: **passed**.

All four design reference images were inspected. No Home source code, other
screen redesign, backend/shared-contract change, live provider request or paid
Mistral request was made. Physical iPhone appearance, accessibility and earlier
pending device cases remain unverified; bundle exports do not establish them.
Stop for user approval of the proposed Home scope before implementing it.

## Home Phase 1 implementation — 2026-11-13

Status: **Implemented; automated gates passed; physical-iPhone screenshot review
and device accessibility acceptance pending.** The user explicitly approved the
Home plan, two working bottom destinations, “Okolica Maribora” and exclusion of
profile/favorites/GPS/current-city-weather features. Only Home is in scope.

### Implementation and acceptance mapping

- **H1:** `HomeScreen` is the initial view. Four real, locally bundled catalogue
  entries/photos appear without a backend or startup request. The native planner
  map mounts only on its first visit, then stays mounted. Covered by the new App
  Home-entry case (zero plan/preparation requests, no hidden native map mount).
- **H2:** accent/case-insensitive name/region/itinerary search, clear, explicit
  empty feedback, full-catalogue Show all/return, and each card's selection are
  covered by `home-routes.test.ts` and `HomeScreen.ui.test.tsx`.
- **H3:** individually licensed, identifiable photos and published facts are
  separated from presentation in `home-routes.ts`. The
  [source record](../../apps/mobile/assets/routes/README.md) gives URLs, checked
  dates, photo licenses, creators, downloaded renditions and checksums. In-app
  source/photo/license links, a crop notice, unavailable-image feedback and safe
  link-opening errors are tested. No missing route metric is invented. Summit
  altitude is labelled “Vrh”, not ascent. No production fixture or demo route.
- **H4:** three checked pairs of endpoint map anchors populate the existing
  planner without a request; only its explicit Plan action calls the existing
  validated API client. Dates remain unchanged. Published itinerary estimates
  remain separate from backend values; a notice explains that ORS can choose a
  different path. Ojstrica has no verified coordinate pair and opens manual map
  selection with an explanation, not invented points. Unit and App tests assert
  exact latitude/longitude, invalid-date/coordinate rejection, the actual request,
  source/backend distinction and manual selection.
- **H5:** Home/planner/preparation navigation retains the plan, date, map tree,
  preferences, checkbox/reason/disclosure state and Home search. Pending planning
  and preparation may complete while Home is visible; no repeat/automatic AI
  generation, abort on mere navigation or stale result after a new preset.
  Already fitted map viewports are not refitted on ordinary navigation; hidden
  new results defer fitting until visible. Android Back returns preparation →
  planner → Home and leaves OS behavior alone on Home. New App cases plus all
  original planning/preparation/race regressions cover these behaviors. ScrollViews
  remain mounted; actual native scroll/viewport retention still needs device review.
- **H6:** props/state checks exercise 320/375/390/430-point widths, landscape-width
  844 and fontScale 2. Cards stack below 360 or above fontScale 1.3. Text scales
  without truncation, controls have minimum 48-point targets, and inactive views
  are excluded from accessible queries. Safe-area layout uses existing context.
- **H7:** reference comparison and a CSS layout approximation from the actual
  rendered native component tree were inspected. Temporary inspection files and
  font subsets remain outside Git; no web app, browser dependency or duplicate
  product UI was added. This is not a physical-device screenshot or accessibility
  verification. Physical review remains pending below.

The previous App tests now explicitly enter the planner through the working
bottom tab. This is the user-approved entry-screen correction; their original
planning, enrichment, AI, freshness and lifecycle assertions remain intact.
Added **21 permanent cases**: three catalogue unit cases and eighteen UI cases
(seven App and eleven Home cases). No snapshots changed or original tests skipped.

Development failures were fixed rather than weakening assertions: RN 0.88 no
longer exports `absoluteFillObject`, so the hero uses explicit absolute bounds;
source-link controls needed explicit accessibility labels; a pending-planning
test initially awaited an unresolved async handler through `fireEvent.press`,
so it now uses the existing suite's `userEvent.press` pattern, resolving its
controlled promise explicitly. The focused Home run passed eighteen cases with
82 unrelated cases intentionally not selected; the full final run below passed
all cases with none skipped. Hero/card sizing was then refined against the
reference and all required gates were rerun on the final styles.

### Final verification — Linux, Node 24.22.2

- **Passed:** root `npm run verify`: **411 tests**, zero failed/skipped
  (30 tooling, 186 API, 54 mobile unit, 100 mobile UI, 41 shared), strict workspace
  types and API build.
- **Passed:** independent root `npm run typecheck` for all three workspaces.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo install --check`.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-home-phase1-final-export`:
  both platform bundles and all four photos exported outside Git.
- **Passed:** `git diff --check`, new-text whitespace inspection, protected-file
  checksums and empty-index review. Both environment-template checksums remain
  identical to the baseline section above. No environment file was modified.

Existing Expo `ImageBackground` deprecation/color-environment warnings remain
non-failing warnings. No new dependency, API contract/backend/provider change,
other-screen redesign, paid Mistral request, staging, commit, push or merge.

### Explicit visual differences from the original Home image

1. Genuine licensed photographs replace the reference's example
   photography: the hero shows the actual Lovrenška jezera landscape, Storžič is
   viewed from Kalški greben, and Piramida shows the identifiable Maribor hill.
2. Actual itinerary names/figures replace mockup examples. Missing distance/ascent
   is omitted; some cards instead show published summit altitude. These produce
   different metric counts and wrapping. No generic “medium” rating is invented.
3. Approved adaptations: no avatar/weather/favorite controls; two working bottom
   destinations; regional heading “Okolica Maribora”. No location/distance badge.
4. Native system typography, the existing mountain glyph and contour asset differ
   from the mockup's exact logo/font/texture. The hero uses a native image plus
   a code-generated shade ramp, rather than a flattened mockup screenshot.
5. Search/touch targets, readable scalable text and long factual labels make some
   sections taller. A source-estimate notice and credits disclosure add scroll
   content. The browser approximation displays the whole scroll tree; the native
   bottom navigation stays outside the scrolling screen. Exact native typography,
   safe areas, crop, shadows and overall density await the user's iPhone image.

These differences are disclosed, not physical visual acceptance. No Route Planner
or later phase may begin until Home has been reviewed and explicitly accepted.

### Physical iPhone acceptance checklist — all pending

Record iPhone model, iOS, Expo Go version, text size, date and screenshots:

- **H-D1:** cold launch in portrait; compare header/search/hero, photo crops,
  typography, card spacing/radii/shadows and bottom bar against `Walkie-home.png`.
  Scroll to the regional card and source footer; confirm nothing is obscured.
- **H-D2:** search by name/region, clear, try an empty result, use both Show all
  actions, open each card and switch both bottom tabs. Verify three presets;
  Ojstrica should explain manual selection. Planning occurs only on explicit Plan.
- **H-D3:** with a real plan, navigate Home and back; retain inputs, map viewport,
  plan and scroll. Check existing preparation choices/checks/disclosures with an
  already loaded response or explicitly configured mock mode; no paid generation.
- **H-D4:** repeat at large accessibility text, landscape and the smallest available
  iPhone width. Review VoiceOver order, labels, card estimates, tab selection,
  hidden-screen exclusion, keyboard dismissal, touch targets and visible actions.

Stop here for the user's iPhone screenshot review. No new permission decision is
needed to review the implemented Home; proceeding to later phases still requires
Home acceptance and authorization of that next scope.

## Home Phase 1B — native visual repair and local favorites

Status: **Implemented; automated checks passed; NOT visually accepted.** The user
reviewed Phase 1 on a physical iPhone and rejected its appearance. That review
reported pale/invisible hero text, photos painting behind card information and a
blue-looking regional card. It does not establish acceptance of this new revision.
The user authorized the repairs, device-local favorites, sourced difficulty,
missing-data states and deprecation fix while preserving all Phase 2B behavior.

### Root cause and visual changes

React Native's `Image.ios.js` initializes a bundled Image with its intrinsic
width/height before applying its styles. The earlier absolute-position-only image
styles did not override those dimensions. Consequently a large photo could overflow
its intended photo panel, and the 1-pixel-wide gradient could cover only a sliver
of the hero. The earlier CSS inspection adapter forced width/height on every image
and masked this native failure; it was not evidence of correct iPhone rendering.

Photos, hero shade and header texture now explicitly specify both `width: 100%`
and `height: 100%` inside bounded panels. Each photo panel clips its contents.
Recommendation photos use a consistent 1.95 aspect ratio and white sibling
information panels; the regional card uses a 43% left photograph and white right
panel, stacking on narrow widths/large text. Photo bytes are reused for Lovrenška
jezera, Storžič and Ojstrica. Their correct cover sizing now includes the mountain,
lake or actual Pohorje landscape rather than a small intrinsic-image corner.

The hero keeps white text, with a darker code-generated alpha gradient behind it,
an inset integrated statistics bar, a reliable difficulty badge, restrained text
shadow and an arrow aligned with the description. The whole hero, including its
arrow, opens the existing planner. Hearts sit independently over photo corners;
the horizontal Piramida heart is specifically positioned over the left photograph.
The source-verified vineyard view replaces Piramida's sky-heavy city/hill photo;
creator, CC BY 2.0 license, URL, crop notice and checksum are recorded in the
[asset record](../../apps/mobile/assets/routes/README.md) and visible credits.

The shared `ForestHeader` was the only application `ImageBackground` source.
It now uses a View with an explicitly bounded, noninteractive Image and the same
texture opacity, clipping and caller styles. No warning suppression was added.
This is a shared header compatibility fix, not a planner/preparation redesign.

### Favorites, facts and interactions

- All four route cards have a 48-point accessible favorite button, outlined/filled
  heart and selected/disabled/busy states. It is a sibling of the route action,
  so saving does not navigate or invalidate the current plan/preparation.
- `favorites.ts` validates bounded, versioned stable-ID data and removes duplicate
  or obsolete IDs. `favorite-storage.ts` reads/writes `walkie-favorites-v1.json`
  in Expo's document directory; `use-favorites.ts` owns load/save/retry state.
  Only catalogue IDs are saved, with no account, remote store or plan/AI content.
  The already installed Expo FileSystem module is now an explicit supported
  `~58.0.13` dependency. See [SDK 58 API documentation](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/).
- Hearts remain disabled until initial data is read, so unread data cannot be
  overwritten. Local saves do not overlap. The selected state changes only after
  a successful write. Read/write errors are visible and retry is explicit; a
  failed save retains the previously stored state. Invalid/unreadable saved data
  is reported instead of silently reset. Actual device restart persistence still
  needs the manual case below; native storage is a boundary double in Jest.
- A working header filter exposes saved routes, with loading, empty, search and
  return-to-Home states. Clearing search returns to normal Home. Recommendation
  Show all exposes all four entries; regional Show all exposes the Maribor
  collection. This corrects the earlier test expectation that both always show all
  four, according to the Phase 1B section-specific interaction requirement.
- The exact authored Storžič/Škarjev rob itinerary now supplies 3 h 5 min, 3.59 km
  and 1015 m ascent. The prior hut's rounded 3 h estimate is superseded, not mixed
  with another approach. The maintaining PD Tržič classifies this path as Zahtevna;
  see the [source record](../../apps/mobile/assets/routes/README.md). This documents
  the approved fact correction and the updated independent test expectations.
- `DifficultyBadge` uses sourced Lahka/Zahtevna classifications with green/amber
  bars and a defined neutral Neocenjeno state for Ojstrica. It supports the
  very-demanding category but assigns it to no current entry. No arbitrary Srednja
  classification or difficulty inferred from duration/height. Source links are
  available for every rated route.
- Every card shows duration, distance and ascent slots. Unverified values display
  “—”, with accessible “Ni podatka” labels and a visible legend. Summit elevation
  remains in source details and never substitutes for ascent. The prior visible
  summit assertion now opens those details; the actual 611 m value is still checked.
- Route-card/hero selection, three real presets, Ojstrica manual selection,
  bottom navigation, retained map/input/result/AI state and all stale-request
  protections remain covered. No new route-detail view, backend request or automatic
  generation was added. The integration test saves a favorite with an existing
  plan/checklist and checks that both remain and request counts do not increase.

### Verification — Linux, Node 24.22.2

Added **11 permanent cases** over Phase 1: two favorites unit cases, eight Home UI
cases, one App integration case. Native-file-boundary tests verify persisted IDs
through actual repository/hook code and a Home remount, independent card actions,
four accessible hearts, favorites search/empty behavior, unread-data protection,
read/save failures, explicit retry and overlapping-save prevention. Image tests
assert both native dimensions, cover mode, clipped panels, white information
surfaces, separate overlay placement and the regional heart position. These are
regressions for the diagnosed native issue, not pixel-fidelity proof.

Initial development type checking caught a narrowed property used inside a callback;
the validated IDs are now captured in a local variable. Initial UI checks caught
three harness issues: an unspecified default test viewport stacked the regional
card, and two exact-text matchers expected only part of an error. The harness now
sets a 390-point normal-text viewport explicitly and asserts the full error text.
No functional assertion was weakened, removed or skipped. Final runs passed all
old and new cases; no snapshots changed.

- **Passed:** root `npm run verify`: **422 tests**, zero failed/skipped:
  30 tooling, 186 API, 56 mobile unit, 109 mobile UI, 41 shared; strict types and
  API build passed. Previous full run before the additional App integration case
  passed 421; the final 422 count is the current checkpoint.
- **Passed:** independent root `npm run typecheck`.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo install --check`.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-home-phase1b-export`.
  Both platforms bundle with local photos, the shade and FileSystem integration.
- **Passed:** `git diff --check`, new-source whitespace checks, source-photo
  checksum review, protected-file review and empty-index review.
- **Warnings:** no ImageBackground deprecation in the full test log or native
  exports. Exports still print the existing NO_COLOR/FORCE_COLOR environment warning.

The final source component tree was also inspected with a temporary CSS adapter
that does **not** inject image fill dimensions. It showed the white information
panels, hero shade/arrow/stat bar, photo hearts and regional crop. This is only a
layout aid: it cannot establish native pixels, shadows, text metrics, gestures,
screen-reader behavior or device filesystem persistence. The inspection harness,
HTML and font subset are outside the repository; they are not included in the
422 application tests. No browser implementation or new preview dependency added.

### Blue settings control investigation

The app contains no settings/cog control or floating blue Home button. Its only
floating planner control is the white route-fit action; it is not rendered on Home.
The reported control is therefore not produced by the Home component tree and is
consistent with a development/host overlay. The referenced screenshot was not
attached to this turn, so the exact Expo/native overlay cannot be positively
identified from its pixels. No Expo development control was removed or disabled.

### Exact Phase 1B file changes (relative to the previous session's working tree)

- `apps/mobile/src/components/HomeRouteCard.tsx`
- `apps/mobile/src/components/DifficultyBadge.tsx` (new)
- `apps/mobile/src/components/ui.tsx`
- `apps/mobile/src/screens/HomeScreen.tsx`
- `apps/mobile/src/home-routes.ts`
- `apps/mobile/src/strings.ts`
- `apps/mobile/src/favorites.ts` (new)
- `apps/mobile/src/favorite-storage.ts` (new)
- `apps/mobile/src/use-favorites.ts` (new)
- `apps/mobile/assets/hero-shade.png`
- `apps/mobile/assets/routes/piramida.jpg`
- `apps/mobile/assets/routes/README.md`
- `apps/mobile/test/HomeScreen.ui.test.tsx`
- `apps/mobile/test/home-routes.test.ts`
- `apps/mobile/test/favorites.test.ts` (new)
- `apps/mobile/test/App.ui.test.tsx`
- `apps/mobile/package.json`
- `package-lock.json`
- `docs/design/README.md`
- `docs/design/HOME_SCREEN_PLAN.md`
- `docs/testing/UI_REDESIGN.md`

All previous uncommitted Phase 1 changes are retained. Branch remains
`feat/home-screen-redesign`; HEAD stays `87f527c`, index empty. API/shared contracts,
Mistral/provider behavior, the Phase 2B implementation and assignment directories
are unchanged. Both environment-template checksums still match the baseline
section exactly. No paid requests, staging, commit, push, main merge, planner
redesign or gRPC work.

### Remaining differences and physical-iPhone review — pending

The real photographs, actual facts, unsupported-metric placeholders, official
Zahtevna/unknown ratings, two-tab navigation, absence of avatar/current weather,
native font/mountain glyph and coarse existing contour texture differ from the
mockup. Facts are not replaced with the mockup's example values or generic ratings.
Controls retain 48-point targets; labels/metrics may wrap and the source footer adds
scroll length. Native cropping, contrast, density, safe-area behavior, shadows,
VoiceOver and restart persistence require review of this exact revision.

Record iPhone model/iOS/Expo Go/text size and screenshots:

- **B-D1:** cold-launch Home offline; inspect photo-filled hero, legible white
  title/description, connected arrow, integrated statistics/difficulty and all photo
  crops. Standard cards must have photos above white information; Piramida must
  have photo left and white information right at normal width.
- **B-D2:** save/un-save hearts on hero/recommendation/regional cards; no navigation
  should occur. Open the favorites filter, force-close and reopen the same app,
  confirm saved IDs survive, then remove a favorite and verify removal survives.
- **B-D3:** search/clear, both Show all actions, hero arrow/card selection, three
  endpoint presets and Ojstrica's manual explanation. Return Home and back with
  a plan and existing/mock preparation; retain inputs/results/checks/disclosures.
  No billable generation is needed.
- **B-D4:** smallest available iPhone width, landscape, large accessibility text,
  keyboard and VoiceOver: inspect wrapping, selected/busy heart announcements,
  reading order, missing-data labels, hidden-view exclusion, safe areas and visible
  bottom actions. Note whether the blue overlay follows Expo across screens.

Stop for another screenshot review. Home remains **not visually accepted** and no
later phase starts from these passing automated gates.

## Home Phase 1C — final quality and route-data review

Status: **Targeted corrections implemented; final Phase 1 acceptance pending.**
The user reported significantly improved appearance on a physical iPhone after
Phase 1B. No device model, OS/Expo version or full interaction/accessibility results
were provided; that positive review is not treated as final acceptance.

Detailed investigation, primary sources, numeric observations and remaining
limitations: [HOME_ROUTE_DATA_REVIEW.md](HOME_ROUTE_DATA_REVIEW.md).

### Findings and necessary corrections

- Published source figures remain unchanged. ORS receives only two endpoints;
  published routes/approaches are not loaded. The reported Lovrenška rounded
  distance cannot establish route identity; the shorter Storžič connection cannot
  be asserted to follow Škarjev rob. Original traces/provider metadata were not
  available and no live requests were made to invent a reconstruction.
- The adapter correctly forwards provider duration/ascent without a local formula,
  endpoint-altitude subtraction or catalogue substitution. That does not certify
  terrain accuracy or realistic mountain-hiking time. ORS documents a speed-based
  walking model. Ascent depends on provider geometry/elevation data/processing.
- The selected catalogue description/source and published figures are now separate
  from the result labelled “Izračun ORS med izbranima točkama”. Its time metric is
  labelled “Ocena časa ORS”, with a visible optimistic-time caution before the
  preparation action. Ascent is labelled as a provider estimate and generated-route
  difficulty is explicitly unverified. Published grades apply only to their source
  approaches. No difficulty or time correction is inferred from distance/height.
- Editing the date retains catalogue-preset provenance because endpoints have not
  changed; editing endpoints clears that reference. Existing versioning, plan
  invalidation and preparation lifecycle behavior remain unchanged.
- Map text now distinguishes missing points, changing an already selected point,
  and changing either endpoint of a fully populated preset. No map layout change.
- Compact cards omit unknown distance/ascent instead of repeating dashes. Source
  entries explain missing values once; accessible card values also retain that
  information. Known zero values remain real values. Unknown difficulty stays
  Neocenjeno. Original source/number assertions remain, with the user-authorized
  missing-data display correction reflected in tests.
- The existing wrapping header now explicitly bounds/shrinks the brand and favorites
  control, without truncation or font-scale caps. Composition, photos, forest
  palette, white panels, badges, hearts and two-tab navigation remain intact.

### Images, interaction audit and Expo overlay

All four bundled photos fully decode locally with unchanged source checksums.
Piramida is a valid 1920 × 2474 JPEG; other photos are 1280-wide JPEGs. There are
no remote photo downloads or temporary image URIs. Explicit fill/clip/cover behavior
and independent heart targets from Phase 1B remain covered by regressions.
Exports include the photos, but cold-start UIKit rendering still needs device review.

All existing favorites persistence/remount, read/write failure/retry, independent
heart action, empty favorites, search/clear, both section-specific Show all,
preset/manual selection, tab/back navigation, request races and planner/preparation
state cases pass. The new navigation-layout case verifies that the tabs are outside
Home's scroll and are siblings of its flexible screen, with footer padding and
minimum touch targets. Header checks cover narrow widths/large font scales.
These tests do not establish actual device restart persistence, native scrolling,
VoiceOver, hit-testing or safe-area pixels.

The blue gear's source is now established in Expo SDK 58's native
[DevMenuFABView.swift](https://github.com/expo/expo/blob/sdk-58/packages/expo-dev-menu/ios/FAB/DevMenuFABView.swift),
which draws the blue circular gear. It is Expo's floating Tools button outside the
Walkie tree. Expo's
[developer-tools menu](https://github.com/expo/expo/blob/sdk-58/packages/expo-dev-menu/ios/SwiftUI/DevMenuDeveloperTools.swift)
already has a Tools button toggle. Open that menu, switch the toggle off and close
the menu for a clean iPhone screenshot. No app-side hiding code, Expo preference,
development dependency or tool configuration was changed. Walkie's component/layout
audit excludes the native overlay; physical verification with it hidden is pending.

### Focused regressions and final gates — Linux, Node 24.22.2

Added five cases over Phase 1B: one mocked API normalization case, two mobile unit
cases, two App UI cases. They independently assert provider pass-through for the
reported figure combinations, no endpoint-height substitution, all map-selection
states, published/missing/zero statistics, published-versus-ORS source separation,
unchanged returned geometry, source-context lifecycle and scroll/tab separation.
Mock figure combinations and geometry are explicitly synthetic, not live evidence.

Existing planner-only time-label assertions now expect the explicit ORS label;
numeric values and preparation assertions remain intact. This is the approved
provenance correction, not relaxed numeric expectations. An initial new layout
test tried to query a nonfocusable tab-group View as an accessible element. It now
finds the actual accessible tab and verifies its group/parent placement directly;
the same sibling/no-scroll-overlap requirements remain asserted. The focused run
passed two cases with ninety unrelated cases not selected. The full run below
passed every test without skips. No snapshots changed.

- **Passed:** root `npm run verify`: **427 tests**, zero failed/skipped:
  30 tooling, 187 API, 58 mobile unit, 111 mobile UI, 41 shared; strict types and
  API build passed.
- **Passed:** independent root `npm run typecheck` for all workspaces.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo install --check`.
- **Passed:** mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-home-phase1c-export`.
- **Passed:** full local JPEG decoding/checksums, `git diff --check`, new-source
  whitespace review, empty-index and protected-file review.
- **Warnings:** the existing NO_COLOR/FORCE_COLOR export warning remains. No
  ImageBackground warning returned. Passing gates are not native visual acceptance.

### Files changed in Phase 1C relative to the Phase 1B working tree

- `apps/mobile/App.tsx`
- `apps/mobile/src/components/HomeRouteCard.tsx`
- `apps/mobile/src/components/HikingResults.tsx`
- `apps/mobile/src/components/RouteSummary.tsx`
- `apps/mobile/src/screens/HomeScreen.tsx`
- `apps/mobile/src/home-routes.ts`
- `apps/mobile/src/planning.ts`
- `apps/mobile/src/strings.ts`
- `apps/mobile/test/App.ui.test.tsx`
- `apps/mobile/test/HomeScreen.ui.test.tsx`
- `apps/mobile/test/home-routes.test.ts`
- `apps/mobile/test/planning.test.ts`
- `apps/api/test/routing.test.ts` (mocked regression only; no backend runtime edit)
- `apps/mobile/assets/routes/README.md` (documentation only; photos unchanged)
- `docs/design/README.md`
- `docs/design/HOME_SCREEN_PLAN.md`
- `docs/testing/HOME_ROUTE_DATA_REVIEW.md` (new audit)
- `docs/testing/UI_REDESIGN.md`

Branch remains `feat/home-screen-redesign`, HEAD `87f527c`, index empty. Both API
environment-template checksums match the initial baseline exactly. No dependency,
API contract, backend formula, Mistral/prompt/provider, Firebase, gRPC or later
redesign change; no billable calls, staging, commit, push or merge.

### Remaining concerns and final iPhone acceptance — pending

Exact published-route matching, terrain elevation accuracy and a validated realistic
hiking-time model remain unresolved. Existing preparation time comparisons still
use provider estimates. A new model or exact-itinerary routing would require an
approved follow-up and its own tests; no silent formula change is made here.
The detailed audit explains which facts, mappings and inferences are established.

Real photos/published facts, native font/logo/contour asset and two-tab adaptations
remain deliberate differences from the mockup. The new provenance/caution copy
adds information but does not replace the improved Home composition.

Record iPhone model, iOS, Expo Go and text settings:

- **C-D1:** hide Expo's Tools button using its own menu; cold-start the app with
  the bundle available. Confirm all four photos (especially Piramida), header,
  favorite hit targets, safe areas and footer reachability without the overlay.
- **C-D2:** save a favorite, force-close/reopen the same app and confirm retention;
  remove it and repeat. Check empty favorites, search/clear and both Show all scopes.
- **C-D3:** select both mountain presets. Check published figures/source separately
  from the generated ORS route/time/ascent, the time caution and unverified difficulty;
  selected-point prompts must offer replacement. Date edits retain source context;
  manual endpoint edits clear it. Exact route identity is not implied.
- **C-D4:** return Home/planner/preparation using an existing or mock preparation;
  retain inputs, route, checklist and disclosures. Check the smallest iPhone width,
  landscape, large text, VoiceOver, independent hearts and unobscured bottom actions.
  No paid generation is needed.

Stop for the user's final Phase 1 acceptance; no acceptance or commit is inferred
from these automated results.

## Authorized finalization and physical-iPhone visual approval — 2026-11-15

The user reviewed Phase 1C on a physical iPhone and explicitly approved the current
Home visual design. Preserve that appearance. This supersedes the earlier stop /
no-commit/no-push instructions only for the authorized scoped commits and push of
`feat/home-screen-redesign`; main merge and later-phase implementation remain excluded.
Device model, iOS/Expo Go versions and a complete named accessibility/interaction
checklist were not supplied. Visual approval does not certify route data or convert
unreported device cases into passing results.

Reviewed the full Phase 1/1B/1C working tree against checkpoint `87f527c`, including
new source/tests, locally bundled photographs/gradient, licenses, dependency changes
and historical verification/audit documents. No Home implementation, style or asset
bytes changed during finalization. Dependency resolution changes are isolated in
`ba0a574`; the integrated Home code/assets/tests and records form the next commit.
The exact complete committed file manifest is [HOME_COMMITTED_FILES.md](HOME_COMMITTED_FILES.md).

Fresh final gates on Linux / Node 24.22.2:

- Root `npm run verify`: passed, **427 tests**, zero failed/skipped (30 tooling,
  187 API, 58 mobile unit, 111 mobile UI, 41 shared), strict workspace types and API build.
- Independent root `npm run typecheck`: passed for all workspaces.
- Mobile `EXPO_NO_DOTENV=1 CI=1 npx expo install --check`: passed, dependencies up to date.
- Mobile `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-home-finalize-export`:
  passed for both platforms. Bundle hashes match Phase 1C; compilation does not
  establish additional device acceptance. Only existing color-environment warnings.
- `git diff --check`, new text/asset/source review and pre-commit staged whitespace
  checks: passed. No secret-pattern matches were found in reviewed application/docs additions.
- Protected template checksums remain unchanged: this worktree
  `39065df82bae31f82cf4beac7582e956313f924404fe167a38690f4832bd09c6`;
  original checkpoint checkout's unrelated modification
  `80eea73e4f985dc1cae55c0ea03bcdc53bab3e3d247e02b90b334064679e7e18`.
  Neither environment template is staged or committed.

The approved two-tab navigation remains until an explicitly approved architecture
milestone. [NAVIGATION_ROUTE_DETAILS_HANDOFF.md](../design/NAVIGATION_ROUTE_DETAILS_HANDOFF.md)
records current state ownership, the proposed multi-screen/Route Details sequence,
regression/device requirements and deferred Planner/Navigation data work. Exact
published-route identity, reliable terrain-aware durations and elevation accuracy
remain unresolved as detailed in [HOME_ROUTE_DATA_REVIEW.md](HOME_ROUTE_DATA_REVIEW.md).
Preparation's time comparisons still inherit provider-time limitations. No formulas,
contracts, Mistral behavior, credentials or university assignment code were changed.
No paid requests, new implementation phase or main merge were performed.
