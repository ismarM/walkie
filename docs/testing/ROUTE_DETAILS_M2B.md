# M2B — functional Route Details checkpoint

Date: 2026-11-15. Branch: `feat/navigation-route-details`; HEAD remains `803d292`.
Baseline: the existing approved, uncommitted M2A changes were preserved in place.
Status: implemented; automated checks passed; physical-iPhone screenshots and device
smoke testing pending. M2A approval remains subject to those device checks. Stop for
screenshot review before M2C. No commit or push.

Scope and acceptance mapping: [M2B plan](../design/ROUTE_DETAILS_M2B_PLAN.md).

## Implemented behavior

Home now opens Details by stable route ID without editing inputs, loading a map or
making network requests. Details provides the licensed photographic hero/gradient,
Back, title/region, shared favorite heart/error/retry, published statistics and
sourced/unknown difficulty, description, itinerary, summit-versus-ascent distinction,
source/check-date/photo/license links and explicit Planner action. Unknown IDs and
photo/link failures have recoverable states. Text/cards wrap and stack for small
widths and large text; native rendering still needs device acceptance.

Details belongs to the existing Home bottom control. React Navigation and retained
Planner/Preparation sessions remain the M2A architecture. Published geometry and
ordered waypoints are unavailable for every existing catalogue entry; dedicated
availability components reserve their layout slots. Generated geometry and POIs are
never substituted. Existing sourced values and photo bytes are unchanged.

Supported-preset handoff applies only after explicit action, preserving the entered
date. Replacing existing input/plan state requires native confirmation. Cancel
changes nothing; Confirm invalidates through the existing session boundary and is
protected against duplicate/delayed callbacks and changed selections. Matching
selected presets resume the same plan/preparation without invalidation. Unsupported
presets open manual Planner with a notice while preserving inputs, results and requests.

Calculated forecast/AI context requires an explicit selected catalogue ID and a
completed valid revision with matching current/planned inputs/date. Forecasts remain
separate from published facts, labelled daily maxima for the calculated connection,
with sample locations/date/units and Open-Meteo attribution. Missing weather remains
unavailable. AI navigation opens the valid preparation revision, with Planner in
Back history, and never generates automatically. Original and refreshed preparation
contexts remain separate.

## Mockup support and deliberate deferrals

Supported: forest header, mountain photograph with gradient, prominent title/region,
floating Back/heart, rounded light metric strip, sourced difficulty, clear primary
button, compact cards, description/itinerary and source links. The licensed existing
photograph is reused; mockup imagery/content is not extracted.

Adapted: primary action is “Odpri v načrtovalniku”; two bottom controls remain.
Actual Storžič figures and Škarjev rob one-way itinerary replace the mockup's example
loop, figures and waypoint sequence. Small phone layouts stack content rather than
compressing it to the mockup's desktop-resolution pixel proportions.

Deferred: published map/waypoints/elevation profile until sourced geometry/data exist;
ratings/reviews, unsupported loop/dog-friendly tags, current weather/condition icons,
sunset time, offline downloads, sharing, profile/avatar and GPS navigation. No Active
Navigation, Firebase, gRPC, API/prompt changes, dependencies or billable calls.

## Commands and actual results

Environment: Linux, Node v24.22.2. Tests use synthetic fixtures and mocked/injected
providers/native boundaries, never production-route fixtures or live Mistral.

- `npm run verify`: passed. Strict workspace typechecking; 30 development-tool,
  187 backend, 66 mobile unit, 130 mobile UI (four suites), 41 shared tests; backend
  build passed. **454 tests passed; zero failed/skipped.**
- `npm run typecheck`: separately passed for API, mobile and shared.
- From apps/mobile, `npx expo install --check`: passed, dependencies up to date.
- From apps/mobile,
  `CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-m2b-final-export`:
  passed for Android and iOS, including existing photo/topographic/shade assets.
- `git diff --check`: passed.
- `git diff --exit-code HEAD -- apps/api/.env.example`: passed; protected template
  remains unchanged, as it was at the M2A baseline.

Intermediate checks and corrections:
- Activating the approved Details contract made the old compile-only “not mounted”
  expectation obsolete. It now asserts required ID params; malformed/unknown route
  references remain covered. This is the documented approved specification change.
- Initial Details UI run: 120 passed, one failed because a new test expected “0 °C”
  rather than the existing shared formatter's one-decimal Slovenian “0,0 °C”. Corrected
  that new expectation; production values/formatters unchanged.
- First expanded full gate: 129 UI tests passed, one new pending-request test timed
  out because fireEvent awaited its deliberately unresolved async handler. Use the
  existing userEvent pending-request pattern. Keep every result/request assertion
  and the original timeout; no production behavior changed to fit this harness.
- Final full gate passed after these corrections. No tests deleted/skipped,
  snapshots relaxed or provider assertions weakened.

## Regression evidence

- route-details.test.ts: exact ID lookup, sparse facts, unavailable published data,
  malformed/unknown IDs, preset validation, draft/result replacement policy, same
  preset resume and strict associated plan/selection snapshot checks.
- RouteDetailsScreen.ui.test.tsx: published facts/provenance, unknown route, compact
  missing states, photo failure, small width/large text properties, link failures,
  calculated forecast separation including zero values, unavailable weather and
  rejection of another route's association.
- App.ui.test.tsx: Home/Details/Back retains search and shared favorites; complete
  planning/preparation state and map identity survive browsing; pending planning
  and preparation finish on Details without abort/regeneration; explicit preset
  confirmation/Cancel/Confirm/date retention; manual handoff; matching-preset resume;
  associated AI Back; hardware Back; delayed confirmation; shared favorite write
  failure and retry. Existing stale-response, duplicate, cooldown, original-plan
  and preparation tests remain passing.
- navigation.test.ts: typed ID/revision contracts, malformed params, same Details
  destination updating IDs without duplicate history, contextual reverse Back.
- HomeScreen.ui.test.tsx: unchanged callback-ID/favorites/search/layout expectations
  use the new “Podrobnosti” accessibility labels. Existing preset tests explicitly
  enter Planner and confirm replacement, retaining their original data assertions.

## Exact incremental M2B files

Relative to the approved uncommitted M2A baseline (not just HEAD):

Modified application files:

- `apps/mobile/App.tsx`
- `apps/mobile/src/WalkieNavigator.tsx`
- `apps/mobile/src/navigation.ts`
- `apps/mobile/src/use-planning-session.ts`
- `apps/mobile/src/components/HomeNavigation.tsx`
- `apps/mobile/src/components/HomeRouteCard.tsx`
- `apps/mobile/src/screens/PlannerScreen.tsx`

New application files:

- `apps/mobile/src/route-details.ts`
- `apps/mobile/src/route-photos.ts`
- `apps/mobile/src/components/CalculatedRouteContext.tsx`
- `apps/mobile/src/components/PublishedRouteAvailability.tsx`
- `apps/mobile/src/screens/RouteDetailsScreen.tsx`

Tests:

- `apps/mobile/test/App.ui.test.tsx` (modified)
- `apps/mobile/test/HomeScreen.ui.test.tsx` (modified)
- `apps/mobile/test/navigation.test.ts` (modified)
- `apps/mobile/test/route-details.test.ts` (new)
- `apps/mobile/test/RouteDetailsScreen.ui.test.tsx` (new)

Documentation:

- `docs/ARCHITECTURE.md` (modified)
- `docs/DEVELOPMENT_PLAN.md` (modified)
- `docs/design/README.md` (modified)
- `docs/design/NAVIGATION_ROUTE_DETAILS_PLAN.md` (modified, M2A follow-up)
- `docs/testing/NAVIGATION_ROUTE_DETAILS.md` (modified, M2A approval follow-up)
- `docs/design/ROUTE_DETAILS_M2B_PLAN.md` (new)
- `docs/testing/ROUTE_DETAILS_M2B.md` (new, this record)

The M2A package manifest/lockfile, FavoritesProvider, HomeScreen, ScreenHost and
PreparationPanel are unchanged by M2B. Their earlier uncommitted work remains.

## Physical-iPhone acceptance checklist — all pending

Record device model, iOS/Expo Go versions, logical width, text size and date. Provide
screenshots with the native Expo Tools overlay hidden through Expo's own menu.

1. Cold open: Home matches its approved appearance, all four photos render, bottom
   controls remain fixed outside scroll. Capture Home and Details hero/stat/action
   area at matched logical width for Storžič; confirm correct sourced itinerary.
2. Scroll: capture the full Details content, including missing map/waypoint cards,
   AI/forecast state and credits. Repeat with sparse Ojstrica. Check photo crop,
   gradient/title contrast, spacing, metric wrapping, primary action, safe insets
   and reachable footer at small width (320/375 points where available).
3. Large text/VoiceOver: text wraps without truncation, controls are at least 48
   points, reading order/source links/heart states are meaningful, inactive Home,
   Planner and Preparation cannot intercept touches or accessibility focus.
4. Browse/Back: search/filter Home, open a route, Back; search/filter/scroll retained.
   Hearts synchronize both ways, retry storage failure where reproducible; verify
   force-close persistence independently from mocked file tests.
5. Handoff: set a date and existing plan, open another preset, Cancel retains all
   work; Confirm changes endpoints and clears old results/preparation while retaining
   date. Opening the same preset resumes existing results. Ojstrica opens manual
   selection with explanation and retains existing work until a real input edit.
6. Map/preparation: return to Planner and check viewport/scroll/native gestures and
   fit. Navigate away/back during a request and check no duplicate call/reset.
   Preparation preferences, checklist, disclosures and cooldown remain. Do not make
   a billable Mistral call for this visual review; use an approved mocked session.
7. Associated context: only the deliberately planned catalogue route shows calculated
   forecasts/AI action; a different route cannot reuse them. Back from Preparation
   returns to Planner, then Details/Home. Actual numbers must stay clearly separated
   from the published strip. Missing weather must not become current weather.

Android hardware Back/TalkBack/native-map behavior also remains a separate pending
physical smoke test. Bundle exports and native-boundary doubles cannot prove native
rendering, scroll retention or visual fidelity. No physical-device run was performed
in this checkpoint. M2C may begin only after screenshot review and user approval.
