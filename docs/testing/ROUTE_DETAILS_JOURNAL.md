# Route Details journal redesign — 2026-11-17

Scope: the user's premium redesign brief supersedes prior presentation requirements.
Existing uncommitted application, map, cache and experiment changes were preserved.

## Design and expectation changes

Photo-led introduction, larger unboxed published facts, real one-way itinerary,
map with its own calculated facts and adjacent 3D action, followed by Planner.
Weather/preparation are explicitly disclosed; their association gates are unchanged.
Demo stop/equipment/weather/review fixtures remain in the repository but are no
longer presented on Details. Tests now assert their absence and the real itinerary.
Forecast tests expand the disclosure and retain all numerical/provenance assertions.
The session regression asserts that the disclosure stays open across Planner visits.
Photo/error/description state resets when the selected route ID changes.

## Data findings

The bundled shared catalogue records Lovrenška as 12,900 s, 10,420 m distance,
1,050 m ascent, one-way from Lovrenc na Pohorju. Storžič is 11,100 s, 3,590 m,
1,015 m ascent, one-way from Dom pod Storžičem via Škarjev rob.
The routing adapter takes geometry, summary distance/duration and ascent from the
same ORS feature. Endpoint routing does not establish that the published itinerary
was followed; there is no sourced published geometry to compare against.
Details and 3D prefer the same associated session, otherwise the selected ID's
cached automatic preview. No value or geometry was changed to make numbers match.
The observed 2 h 4 min / 1,162 m is exercised as a synthetic regression fixture,
not claimed as a newly verified live provider result.

RoutePreview tests additionally switch Lovrenška → Storžič with a delayed old
response, assert exact preset requests and separate whole-response caches.
NavigationPreview tests compare Details/3D geometry and calculated statistics,
while separately asserting Lovrenška's published time/ascent.

## Device review (pending)

- Lovrenška and Storžič: top/whole-page screenshots, photo crop, title wrapping,
  published facts and one-way itinerary; 320/390-point widths and large text.
- Automatic map → 3D → Back: same line/statistics, retained scroll/disclosure,
  no new calculation, only one active native map; repeat quickly between routes.
- Favorites/share/source links; Planner replacement Cancel and Confirm; date and
  existing plan retention. Expand weather/preparation; do not generate paid AI.
- VoiceOver order, controls, safe areas and complete route fitting on the map.

No new dependencies, environment edits, live provider calls, commits or pushes.

## Verification results

- PASS `npm run typecheck -w @walkie/mobile` during implementation.
- PASS focused Details/preview/3D UI run (20 tests before added regressions).
- PASS final `npm run verify`: protobuf drift, all strict workspace types,
  30 development tests, 202 API tests, 67 mobile unit tests, 157 mobile UI tests
  across 8 suites, 41 shared tests, API build.
- Initial full run exposed a test that closed a retained disclosure; corrected
  the harness to assert retention. An added metric assertion initially omitted
  existing display prefixes; corrected those strings without changing values.
- PASS `CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-route-journal-export` from apps/mobile.
- PASS `git diff --check`.
- `npx expo install --check` reports existing patch drift: expo 58.0.25 expects
  ~58.0.26, expo-file-system 58.0.13 expects ~58.0.14, jest-expo 58.0.14 expects
  ~58.0.15. Dependencies deliberately unchanged in this presentation task.
- Physical iPhone/Android and live provider geometry verification remain pending.

Files edited in this continuation (other working-tree changes pre-existed):
- apps/mobile/src/screens/RouteDetailsScreen.tsx
- apps/mobile/src/components/RouteDetailsSections.tsx
- apps/mobile/test/RouteDetailsScreen.ui.test.tsx
- apps/mobile/test/RoutePreview.ui.test.tsx
- apps/mobile/test/NavigationPreview.ui.test.tsx
- apps/mobile/test/App.ui.test.tsx
- docs/testing/ROUTE_DETAILS_JOURNAL.md (new)
