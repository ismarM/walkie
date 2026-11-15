# M2A — navigation architecture

Date: 2026-11-15. Scope approved by the user's M2A instruction; implementation
checkpoint automated checks passed; the user approved M2A subject to physical-device
smoke testing. M2B/M2C are separate checkpoints.
This is the UI navigation milestone, not historical routing specification 002.

## Feasibility and decision

Use React Navigation 7 with its built-in StackRouter, NavigationContainer and
useNavigationBuilder. There is no application-owned routing reducer. A small
retained-session presentation adapter preserves the existing session boundaries.
The two existing bottom controls select Home and Planner roots in this stack;
there is no second tab-history state or extra tab bar. Preparation is contextual.

A conventional native stack is installable in Expo, but popping Preparation
unmounts its local preferences, controller, cooldown, disclosures and checklist.
Preserving that with a conventional stack would require lifting both preparation
logic and nested disclosure/checklist state, or changing Back semantics. Neither
is necessary for M2A. The retained presentation adapter keeps these session trees
independent of stack membership, including after Back pops their route. It does
not cache stale React Navigation descriptors or retain removed route contexts.
Current sessions receive explicit typed navigation callbacks; future nested
navigators must use the current descriptor's render method for route context.

React Navigation owns history, route keys, duplicate destination resolution and
hardware Back. Immediate transitions preserve existing behavior; native swipe-back
and animated transitions are not implemented. This presentation layer is small,
but is app-maintained and needs native touch/accessibility verification.

Dependencies: @react-navigation/native (container, builder, React Native Back
integration) and @react-navigation/routers (built-in StackRouter/actions and types).
No screens, gesture-handler, reanimated, Expo Router, entry-point, app.json or
native-project changes are needed for this JavaScript presentation adapter.
Existing Expo safe-area-context is reused. A custom reducer would avoid these JS
packages but make us own history semantics, route keys, action handling and Back
integration. This adapter keeps those responsibilities in React Navigation.

Official references checked during assessment:
- https://reactnavigation.org/docs/custom-navigators/
- https://reactnavigation.org/docs/navigation-lifecycle/
- https://reactnavigation.org/docs/params/
- https://docs.expo.dev/router/introduction/

## Ownership and approved behavior

- Navigation: StackRouter, identifier-only ScreenContracts and typed Destination.
  Mounted destinations: home, planner and preparation({planRevision}). Route
  Details({routeId}) is a type-only M2B contract, with no registration or UI yet.
- Planning: usePlanningSession lives above NavigationContainer. It owns inputs,
  selected published reference, original response/request, revision, errors,
  pending guard and request versions. Navigation never invalidates this session.
- Planner: lazily mounted, then retained. Native map ref, readiness, pending fit,
  scroll and result disclosures stay in PlannerScreen. New hidden results defer
  fitting until active/ready; ordinary return does not reset a fitted viewport.
- Preparation: one retained tree keyed by valid plan revision, even after its
  route is popped. Original plan and refreshed preparation context remain separate.
  Actual input edits/replanning remove it and abort/invalidate existing work.
- Favorites: exactly one FavoritesProvider calls useFavorites. Home and future
  Details consume the same read/write/error/retry state. Existing file format and
  persistence semantics remain unchanged.
- Home: retained search/filter/scroll and unchanged presentation styles/assets.
- ScreenHost: hidden trees use display:none, pointerEvents:none, iOS accessibility
  exclusion and Android no-hide-descendants. Active announcements only.

Back: Preparation -> Planner -> Home -> OS. Tab shortcuts navigate to existing
roots and pop intervening history; repeat presses add no entries. Popped session
UI remains mounted independently. Opening a current valid preparation revision
never generates. Invalid preparation references return to Planner. Navigation alone
never starts ORS/Mistral requests or changes a plan revision. A synchronous pending
ref protects even two calls before React commits a loading update.

Home card selection intentionally retains its existing preset-to-Planner behavior
for M2A. M2B will change it to browse published Details without editing inputs.
Published Details stays distinct from generated ORS results in Planner; do not
extract HikingResults into published Details. This supersedes the contrary flow
and extraction suggestion in NAVIGATION_ROUTE_DETAILS_HANDOFF.md.

## Future boundaries

Home discovers routes; Catalogue browses/searches; Details presents sourced
published facts; Planner calculates connections; Preparation uses a valid plan.
Active Navigation will have its own foreground permission/subscription/session
lifecycle and 3D renderer. Existing 2D GeoJSON is not terrain or turn guidance.
No tracking, dummy future destinations or Start Navigation action is added here.
Firebase/profile/auth will be a separately approved account/persistence boundary,
not the owner of today's local favorites or active session. Future gRPC adapters
may replace transport behind shared contracts in packages/shared; no API, schema,
provider, credential or backend change is part of M2A.

## Acceptance mapping (before final verification)

All listed automated cases run without live providers. Keep existing 002/003/007
assertions, including stale success/error/finally, partial enrichment and unchanged
preparation context/cancellation/cooldown behavior.

- A1: navigation.test.ts — Home -> Planner -> Preparation(revision), Back in reverse,
  root Back unhandled, repeated destinations and root shortcuts add no duplicates;
  malformed revisions/references rejected. Typecheck rejects invalid params.
- A2: App.ui.test.tsx — existing Home H5 and Recovery back/forward cases preserve
  dates, geometry, search, preferences, checklist, reasons and disclosures;
  M2A hidden-screen and repeated-tab Back cases assert exclusion and root behavior.
- A3: App.ui.test.tsx — Home H5 hidden planning/preparation completions, existing
  stale-result/edit/abort/cooldown tests, and M2A synchronous duplicate hook calls.
  No navigation-triggered provider calls or original-plan replacement.
- A4: FavoritesProvider.ui.test.tsx — two consumers share one initial read, toggle,
  pending state, failed-write state and retry, with no optimistic saved claim.
  Existing Home and favorites storage tests stay intact.
- A5: App.ui.test.tsx — existing map fitting, hidden result deferred-fit and no-fit
  on ordinary return tests; M2A map instance retention. No native map mocked away
  except its native boundary.
- A6: all workspace gates, Expo compatibility, Android/iOS exports and diff check.
  Record actual results in docs/testing/NAVIGATION_ROUTE_DETAILS.md.
- D1 pending device: iPhone Home comparison, scroll/viewport and cold image render,
  VoiceOver, large text, hidden screen focus/touches and safe areas.
- D2 pending device: Android Back through Preparation/Planner/Home, TalkBack,
  native map touch/fit retention and route attribution. Exports do not prove this.

Harness correction: old tests assert Back subscription setup/removal on each
screen. React Navigation correctly installs one container-lifetime listener. Assert
root Back returns false, child Back returns true with retained state, and cleanup
occurs on app unmount. This changes framework-internal expectations, not product
behavior or the state-preservation assertions.

## M2B readiness and limits

Typed routeDetails(routeId) and shared favorites/session access are ready. M2B
must implement checked catalogue lookup, available/unavailable sourced fields,
photo reuse/credits and explicit Planner handoff. Catalogue geometry/waypoints
remain unavailable; generated plans cannot be labelled the published itinerary.
No Details UI, new facts, endpoint behavior, database, Firebase, gRPC or GPS is
implemented in M2A. No billable calls, commits, pushes or environment edits.

## M2B follow-up

The user subsequently authorized [functional Route Details](ROUTE_DETAILS_M2B_PLAN.md).
The type-only contract is now mounted and Home selection opens Details. The M2A
implementation descriptions above preserve its checkpoint baseline; M2B changes only
the approved flow/handoff, not the navigation architecture. Device smoke acceptance
remains pending; no M2C work is implied.
