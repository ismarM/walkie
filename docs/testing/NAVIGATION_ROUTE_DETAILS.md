# M2A navigation checkpoint

Date: 2026-11-15. Branch: `feat/navigation-route-details`; parent/HEAD `803d292`
from `feat/home-screen-redesign`. Status: implemented, automated checks passed;
physical-device acceptance and user M2A review pending. No commit or push.

Specification and requirement mapping:
[Navigation architecture plan](../design/NAVIGATION_ROUTE_DETAILS_PLAN.md).
M2B Route Details UI and M2C visual acceptance have not started.

## Subsequent approval

The user approved M2A subject to physical-device smoke testing, which remains
pending. M2B is subsequently authorized separately; see [its incremental record](ROUTE_DETAILS_M2B.md).
The M2A implementation/results below remain historical checkpoint evidence.

## Implemented

React Navigation 7 owns stack history and hardware Back; typed destination
callbacks pass only identifiers. Existing Home/Planner bottom controls are retained.
The presentation adapter keeps session trees independent of stack membership so
Back does not dispose Preparation. No app-owned history reducer, native animation,
swipe-back or Expo Router migration is introduced.

usePlanningSession owns planning inputs, original plan/request, revisions, errors,
request versions and a synchronous pending guard above NavigationContainer.
PlannerScreen retains the same native map ref/readiness/deferred-fit lifecycle.
PreparationPanel and its nested checklist/disclosures are unchanged, retained by
valid plan revision, and disposed only on the existing invalidation/replan boundary.
FavoritesProvider is the single persistence owner; Home uses its context.

ScreenHost hides inactive sessions using display, pointer exclusion and both native
accessibility exclusion properties. Home presentation styles/assets and bottom
navigation appearance are unchanged. Home's existing route-to-preset action remains
until the separately approved M2B Details integration.

## Commands and actual results

Environment: Linux, Node v24.22.2. External providers mocked/injected in tests.

- `npm install -w @walkie/mobile @react-navigation/native@^7 @react-navigation/routers@^7`:
  passed; adds the navigation packages and their JS dependencies. No native config.
- `npm ci --include=dev`: passed at repository root, including backend dependencies.
- `npm run verify`: passed. Strict workspace checks, 30 development-tool tests,
  187 backend tests, 61 mobile unit tests, 114 mobile UI tests (three suites),
  41 shared tests, and backend build. **433 tests passed, zero failed/skipped.**
- `npm run typecheck`: separately passed for API, mobile and shared.
- From apps/mobile, `npx expo install --check`: passed, dependencies up to date.
- From apps/mobile,
  `CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-m2a-export`:
  passed for Android and iOS, including bundled route photographs/topographic assets.
- `git diff --check`: passed.
- `git diff --exit-code HEAD -- apps/api/.env.example`: passed; protected template
  is byte-for-byte unchanged relative to the approved parent commit.

Intermediate failures were resolved, not hidden:
- Early mobile typecheck caught router generic/partial-state test typing; use the
  builder's inferred router state and its rehydration API in router tests. Typed
  destination contracts and compile-time negative cases remain enforced.
- Initial UI run: 109 passed, two failed on legacy Back subscription lifetime
  assumptions. Replace those internal expectations with actual child Back/root OS
  behavior and container-unmount cleanup. Existing preservation assertions remain.
- Initial full-workspace attempt stopped at typecheck because a mobile-scoped
  dependency installation left backend packages absent. Root npm ci installed all
  workspace dev dependencies; the complete gate subsequently passed.

No tests were skipped or deleted, no snapshots changed and no provider assertions
were weakened. No live ORS/weather/POI/Mistral calls were made by these checks.

## New regression coverage

- navigation.test.ts: actual StackRouter/action behavior, params, reverse Back,
  duplicate navigation, tab root shortcuts, malformed revision references and
  unimplemented destination rejection. Compile-only negative cases enforce params.
- FavoritesProvider.ui.test.tsx: two consumers, one initial read; shared pending,
  failure, success and retry state; no false persisted claim or duplicate write.
- App.ui.test.tsx: retained map identity, hidden touch/accessibility properties,
  same-turn duplicate submissions and stale finally unable to unlock a new request.
- Existing Home H5, 002/003/007 and Recovery cases passed with real React Navigation,
  including hidden request completion, stale results, input invalidation, abort,
  cooldown, preferences, checklist, disclosure and original/refreshed-plan separation.
- HomeScreen.ui.test.tsx: existing assertions preserved with FavoritesProvider in
  its standalone harness; no navigation behavior mocked out.

## Exact changed files

Application and dependency files:

- `apps/mobile/App.tsx`
- `apps/mobile/package.json`
- `apps/mobile/src/FavoritesProvider.tsx` (new)
- `apps/mobile/src/WalkieNavigator.tsx` (new)
- `apps/mobile/src/navigation.ts` (new)
- `apps/mobile/src/use-planning-session.ts` (new)
- `apps/mobile/src/components/ScreenHost.tsx` (new)
- `apps/mobile/src/components/HomeNavigation.tsx`
- `apps/mobile/src/screens/HomeScreen.tsx`
- `apps/mobile/src/screens/PlannerScreen.tsx` (new)
- `package-lock.json`

Tests:

- `apps/mobile/test/App.ui.test.tsx`
- `apps/mobile/test/HomeScreen.ui.test.tsx`
- `apps/mobile/test/FavoritesProvider.ui.test.tsx` (new)
- `apps/mobile/test/navigation.test.ts` (new)

Documentation:

- `docs/ARCHITECTURE.md`
- `docs/DEVELOPMENT_PLAN.md`
- `docs/design/README.md`
- `docs/design/NAVIGATION_ROUTE_DETAILS_HANDOFF.md`
- `docs/design/NAVIGATION_ROUTE_DETAILS_PLAN.md` (new)
- `docs/testing/NAVIGATION_ROUTE_DETAILS.md` (new, this report)

## Pending device cases and approval boundary

D1: physical iPhone Home comparison, image cold rendering, scroll/viewport
retention, VoiceOver/large text, safe areas, hidden-screen touches/focus.
D2: Android Back sequence and OS exit, TalkBack, native map gestures/fit retention
and attribution. Automated native-boundary doubles and exports do not prove these.
No device session was available/performed for this checkpoint.

The small retained presentation adapter remains app-maintained. Native animations,
swipe-back, persisted navigation and deep linking have not been enabled/tested.
Future route components using navigation hooks/nested navigators must render via
current React Navigation descriptors; retained domain sessions remain outside those
route lifecycles. This is explicit architecture work, not a claim of native-stack
animation/gesture support.

Ready for M2B review: routeDetails({routeId}) contract, shared favorites and retained
planning session, existing licensed images/catalogue provenance. M2B still needs
its checked route lookup, published Details UI, sourced/unavailable data model and
explicit Planner handoff. Generated ORS results remain in Planner.
No invented facts, GPS, Firebase, gRPC, API/prompt changes or billable requests.
Stop for user M2A approval before implementing M2B. No commit or push is authorized.
