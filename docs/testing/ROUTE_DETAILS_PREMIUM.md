# Premium Route Details continuation — 2026-11-15

The current user brief supersedes M2B/M2C's prohibition on demo presentation and
selection-triggered requests. Demo content is now explicitly authorized; it must
remain labelled and isolated from routing, session state, navigation and AI.

## Existing handoff and completion

Present on arrival: typed demo fixtures; independent preview hook; route-ID 3D
contracts/App resolver; remote callback; visual section components not yet integrated;
Apple Maps changes and isolated expo-maps experiment (dependency/plugin included);
initial 3D regression suite. These were preserved and completed.

Completed: integrated photo hero, demo chips, functional share/favorite controls,
sourced stats, 3D/edit actions, automatic map, demo timeline, weather/equipment and
read-only reviews. Source disclosures, licensed photos and safety warnings remain.
Details retains its component/scroll/disclosure state across 3D visits. Planner's
native map unmounts while Details/3D is active, restoring its last region and session
markers/geometry on return. Session inputs, date, revisions, preparation ownership
and replacement confirmation remain independent of previews.

Cache identity includes API origin, route ID, exact endpoints and local calendar
date. Concurrent consumers share requests; successful reopening reuses the cache;
errors allow explicit retry; obsolete responses cannot replace the selected route.
A valid associated session calculation takes priority without another request.

## Real/demo boundaries and limitations

- Verified: existing catalogue facts, licensed photographs and sourced endpoints.
- Calculated: real ORS preview geometry, API weather/POIs. Maps explicitly distinguish
  calculations from published trails. Header statistics remain sourced catalogue data.
- Demo: characteristics, milestone names/times/elevations, equipment, ratings/reviews,
  fallback weather in route-details-demo.ts. Each section has Demo podatki labels;
  fallback weather explicitly says it is not a live forecast. No fixture coordinates.
- Previews and demo values never populate Planner or AI. Real associated forecasts
  take priority and retain date/source/daily-maxima semantics. Real preparation stays
  in the existing Preparation screen; Details equipment is explicitly sample content.
- No GPS tracking, new service, backend response fabrication or Home redesign.
- Native pixels, scroll/camera retention, accessibility and real service availability
  require device review. Bundles do not establish a native build or device acceptance.
- Preserved expo-maps dependency supports the isolated experiment; it needs an iOS
  development build with that module. The existing Apple Maps preview remains intact.

## Acceptance mapping and specification corrections

NavigationPreview.ui.test.tsx retains Planner/3D geometry, metrics, markers, return,
reopen, replacement, 2D/3D and empty-state assertions. Premium D1 covers automatic
Details → 3D → Back, disclosure retention, a single native map and no session writes.
Premium D2 covers delayed obsolete results, errors/retry and route-specific geometry.
RoutePreview.ui.test.tsx covers concurrent deduplication, cached reopening, endpoint
invalidation, unsupported presets and associated-plan request suppression.
RouteDetailsScreen.ui.test.tsx retains sourced/missing facts, forecasts, licenses,
errors and adaptive layout and now asserts demo timeline/reviews/labels.
App.ui.test.tsx retains session/AI/replacement/stale-result assertions.

Approved expectation changes: Planner entry is labelled Uredi pot. Demo chips and
reviews are now expected with labels instead of prohibited. Native map identity
changes after Details while state/marker/result/preparation assertions remain;
ordinary Home-tab identity remains. Two fitting tests now emit mapReady for the
remounted native boundary before layout, preserving their coordinate/count assertions.
Legacy session tests mock the separate API preview alias so automatic previews do
not consume session response queues; new journey tests exercise the real hook/cache.

## Verification (Linux, 2026-11-15)

- PASS: npm run verify (protobuf drift, strict types, development tests, all workspace
  tests, API build). Mobile UI: 154 tests in 8 suites.
- PASS: npm run typecheck, separately.
- PASS: npx expo install --check (apps/mobile): dependencies up to date.
- PASS: CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-premium-export (apps/mobile). Final-source repeat also passed at /tmp/walkie-premium-export-final.
- PASS: git diff --check.
- PENDING: physical iPhone/Android visual and native map checks below.

No commit, push, merge, environment/secret edit, live provider test or paid Mistral
request. Earlier intermediate failures were fixed; no tests were skipped.

## Physical iPhone screenshot review (pending)

1. Open Lovrenška jezera. Check hero crop, safe areas, stats, labelled demo sections
   and automatically loaded map. Screenshot the top and the scrolled content.
2. Scroll/open a disclosure, enter 3D and return. Confirm the same route and retained
   scroll/disclosure state, with no repeated calculation.
3. Choose Uredi pot, verify sourced endpoint pins/date, then calculate explicitly.
   Move the map, enter 3D and return; check markers, geometry, stats and viewport.
4. Open Storžič; confirm its own content/geometry. Cancel replacement of an existing
   Planner session, verify preservation, then test confirmed replacement separately.
5. Check associated forecast date/maxima and explicit AI-preparation entry without
   generating paid output. Test favorites, share, source and photo-license links.
6. Check large text/VoiceOver and the original Apple Maps 3D. The separate expo-maps
   experiment requires a suitable development build. Android native review pending.

## Exact working-tree files

Handoff files preserved/finished:
- apps/mobile/App.tsx
- apps/mobile/app.json
- apps/mobile/package.json
- apps/mobile/src/catalogue/RemoteRouteDetails.tsx
- apps/mobile/src/navigation.ts
- apps/mobile/src/screens/NavigationPreviewScreen.tsx
- apps/mobile/src/screens/TerrainExperimentScreen.tsx
- apps/mobile/src/components/RouteDetailsSections.tsx
- apps/mobile/src/route-details-demo.ts
- apps/mobile/src/use-route-preview.ts
- apps/mobile/test/NavigationPreview.ui.test.tsx
- package-lock.json

Additional completion files:
- apps/mobile/src/api.ts
- apps/mobile/src/screens/PlannerScreen.tsx
- apps/mobile/src/screens/RouteDetailsScreen.tsx
- apps/mobile/test/App.ui.test.tsx
- apps/mobile/test/Catalogue.ui.test.tsx
- apps/mobile/test/RouteDetailsScreen.ui.test.tsx
- apps/mobile/test/RoutePreview.ui.test.tsx
- docs/testing/ROUTE_DETAILS_PREMIUM.md
