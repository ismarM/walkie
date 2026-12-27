# Walkie: current architecture

Code snapshot: F4 branch, 2026-12-06. This describes implemented behavior, not
future roadmap proposals. Mandatory sign-in and F2 persistence supersede the
original brief's no-auth/no-database scope.

## Components and connections

- **Mobile (`apps/mobile`)**: React Native, Expo SDK 58, TypeScript, React
  Navigation. `App.tsx` mounts authentication, account stores and retained screens.
  Native maps use Expo Maps; the 3D view is a preview, not GPS navigation.
- **API (`apps/api`)**: Node/Express 5 integration server. `src/app.ts` exposes
  JSON REST and the catalogue's binary gRPC-Web transport on the same origin.
  It has no user database, Firebase Admin integration or authenticated endpoints.
- **Shared (`packages/shared`)**: Zod request/response and saved-plan schemas,
  sourced catalogue records, protobuf definitions/generated types. Both apps use
  these contracts; external responses are validated before use.
- **Firebase**: mobile connects directly to Firebase Auth and Firestore over
  HTTPS. These requests do not pass through Walkie's API or development tunnels.
- **Providers**: only the API calls ORS, Open-Meteo and Overpass. The private ORS
  credential stays on the API. No fabricated routing fallback. F5R removed the Mistral
  (generative AI) integration; it is preserved at tag `walkie-ai-final`.

## State ownership

| Owner | State and lifetime |
|---|---|
| `auth/AuthProvider.tsx`, `auth/firebase.ts` | Sole identity owner. Firebase JS Auth persists its session through AsyncStorage. Native Google Sign-In supplies a credential to Firebase; email/password also exists. Sign-in is mandatory. |
| `App.tsx` / React Navigation | Screen history and retained screen hosts. Account UID keys the protected subtree; account changes remount planning/navigation state. |
| `use-route-draft.ts`, `route-draft.ts` | The one planning session behind "Nova pot" (UI6): ordered points, current/stale calculation, the last 10 results, undo steps, link to a photo route, saving; F4 candidates, detour proposal, stops and breaks. Memory only until explicitly saved. |
| `use-auto-calculate.ts` | UI6: decides only **when** that session calculates by itself (1 s after the last change, at most one start every 3 s, never after an error). |
| `use-route-preview.ts` | Independent ORS catalogue-preview cache and in-flight requests. It does not own the result of "Nova pot" and is cleared across authentication boundaries. |
| `PlansStoreProvider`, `saved/use-records.ts` | One plans store per UID. AsyncStorage records + pending outbox survive restarts; direct Firestore reads/transactions synchronize them. Favorites use the same record mechanism through `FavoritesProvider`. |
| `profile/` (`HikerProfileProvider`, `ProfileGate`, `WalkingStyleScreen`, `ProfileScreen`, `about.ts`, `cloud.ts`) | F5P hiker profile per UID: Firestore `users/{uid}/profile/hiker` (typed, rule-validated fields) + AsyncStorage cache with pending write. `ProfileGate` in `AuthGate` shows "Kako hodiš?" only on a definitive "no record"; errors never block. Seeds new plans (`usePlanSeed`), the order of Home (`rankRoutes`, `suggestRoutes`) and the first map of "Nova pot" (`startingArea`). `homeRegion` stays in the format and is always null since UI7. `about.ts` holds "Zasebnost" and "Viri in licence": change it together with the code that it describes. |
| `account/` | UI7 "Izbriši račun". `AuthProvider` confirms the identity, then `AuthGate` closes the whole app while `cloud-records.ts` deletes the documents in transactions, Firebase deletes the account and `local-data.ts` deletes the data on the phone. A mark in AsyncStorage finishes the last part at the next start. New per-account data must be added in both files. |
| `saved/cloud.ts`, `firestore.rules` | `users/{uid}/plans` and `users/{uid}/favorites`. Version comparison prevents silent cross-device overwrites; rules restrict access by UID. Deleted records use tombstones; payload is serialized validated plan data. |

Firestore is configured for `europe-west3` (F2 setup); Firebase JS SDK selects
it by project configuration, not by a Walkie backend connection. Public Firebase
client configuration is bundled; it is not a service-account credential.

## Route-planning data flow

1. "Nova pot" validates the points. It supports 2–10 ordered points; only equal
   neighbours are refused, so a round route is valid. Mobile `src/api.ts` sends `POST /api/hikes/plan` to the bundled
   `EXPO_PUBLIC_API_URL`, with `start`, `end`, `date`, `routeOnly: true` (UI6) and
   optional `via` (at most 8).
The API URL is specifically inlined by `apps/mobile/babel.config.js` from the
launcher environment. This avoids SDK 58 development dotenv HMR overriding the
fresh tunnel origin with a stale `.env` value; other public settings retain Expo
behavior.

2. API validates the shared contract. `routing/ors.ts` calls
   `https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson`,
   using server-side `ORS_API_KEY`, ordered `[longitude, latitude]` coordinates
   and `elevation: true`. Its deadline is 20 seconds.
3. API validates/normalizes distance, ORS duration, ascent, geometry and route
   legs. There is no `/api/v2` Walkie endpoint or route snapshot registry.
4. After routing, unless `routeOnly` is set (the app always sets it), `enrichment.ts` requests weather and legacy POIs concurrently,
   each bounded to 8 seconds. Weather samples start/middle/end with Open-Meteo
   daily values for today through six days ahead (Ljubljana dates). Legacy POIs
   use a 500 m corridor and skip routes over 100 km or 500 vertices.
5. Enrichment failure returns an unavailable section; it does not discard the
   route. Routing failure returns a safe 404/503 error. `warnings` is currently
   an empty array in ordinary planning. The mobile deadline is 35 seconds.
6. Mobile validates the full response, rejects obsolete results and renders the
   calculation. Saving stores the result snapshot; reopening does not reroute.

F4 discovery is separate: `poi-api.ts` → `POST /api/hikes/pois` →
`poi-discovery.ts` → Overpass. Current geometry is limited to 3993 vertices and
100 km; queries use chunks of at most 12.5 km, padded bounding boxes and exact
300 m post-filtering. Complete/partial/unavailable/empty are distinct. The API
has a bounded in-memory complete-result cache, not persistent route storage.
`OVERPASS_URL` can select up to three HTTPS instances; the default is
`overpass-api.de`. Discovery has a 40 s total budget; mobile allows 45 s.

Adding a candidate creates a proposal through the same planning endpoint with
an inserted via point. Accept replaces the draft calculation and selected stops;
failure/reject retains the previous plan. Accepting a stop keeps previously found
candidates, with distances/order recalculated locally. The UI distinguishes the
original search coverage from the changed route; new discovery is optional. Undo
also restores candidate state; manual point edits invalidate it. Break edits do
not call ORS. Proximity
never proves access, opening hours or potable water.

## Other existing flows and boundaries

Home's bundled catalogue and backend catalogue share `packages/shared/src/catalogue.ts`.
Explicit remote catalogue actions use Connect-ES / `expo/fetch` gRPC-Web for list,
search, details and streaming. It is not native HTTP/2 gRPC.

F5 schedule and preparation work on the exact selected route. The app sends a stateless
route snapshot (waypoints with IANA zones, legs, totals, F4 stops, fingerprint — no
geometry) and the departure to `POST /api/hikes/forecast` (free: schedule + hourly
Open-Meteo at each ETA + sunrise/sunset). The endpoint receives no router, so preparation
can never recalculate geometry. F5R: the clothing and packing checklist is computed on the
device by the pure `buildPreparationChecklist` (`packages/shared/src/preparation.ts`) from the
snapshot, schedule and current forecast; there is no AI endpoint ([F5R spec](product/F5R_DETERMINISTIC_PREPARATION.md)).
`packages/shared` owns the pure schedule
(`computeSchedule`), time-zone, pace, fingerprint and `SelectedRoute`/`routeFigures`
modules used by mobile and API; zones come from the offline `@photostructure/tz-lookup`
resolver (`apps/api/src/timezone`). See [F5 spec](product/F5_SMART_PREPARATION.md).
F5S location search: `POST /api/places/search` (`apps/api/src/places`) merges a bundled OSM gazetteer
(`apps/api/data/places-si.json`, 13.7k Slovenian peaks/huts/passes/lakes/localities) with the ORS Pelias geocoder (called only when local
results are thin, for address-like queries or on explicit request), with an in-memory 1 h cache and quota guard. Mobile `use-place-search.ts`
(debounce, cancellation) feeds `PlaceSearch.tsx`; choosing a result only edits points (`route-draft.ts` `addPoint`/`replacePoint`, labels are not
part of any fingerprint). Every change of points keeps the displayed route as stale until the new calculation arrives. Optional one-shot "my location" uses
`expo-location` in the foreground only. See [F5S spec](product/LOCATION_SEARCH.md).
UI3 PDF export: `apps/mobile/src/export` draws the plan and its map pages as SVG on the phone (`pages.ts`, `map-drawing.ts`, pure functions fed
by `preparePlan`), shows them in a WebView without scripts and makes the PDF from the same HTML (`export-native.ts`, loaded only when the build
has the native packages). `POST /api/hikes/map-area` (`apps/api/src/print-map`) returns relief drawn from Terrain Tiles heights and OpenStreetMap
features, from `catalogue/print-map` for catalogue routes or from Overpass with a 24 h memory cache for other areas. Only an area is sent, never the
route. Public Overpass servers fail often, so list up to three in `OVERPASS_URL`. See [UI3 spec](product/UI3_IZVOZ_PDF.md).
UI4 "Vse poti": `packages/shared/src/route-catalogue/listed-routes.ts` turns the bundled photo routes and the catalogue index into one `ListedRoute` and
holds search, filters, order and the walking time. The list, map, Home and "Shranjene" all use it; everything runs on the phone. In code the screen
is still called `discover`. The gRPC catalogue is a separate screen opened from Profil. See [UI4 spec](product/UI4_VSE_POTI.md).
UI5 route details: one `screens/RouteDetailsScreen.tsx` for every route. `route-info.ts` (pure) turns a photo route, a catalogue entry or a loaded
catalogue route into one `RouteInfo`; `catalogue/PhotoRouteDetails.tsx`, `CatalogueRouteDetails.tsx` and `RemoteRouteDetails.tsx` only load the data.
Descriptions, checks, sources and licences are in `components/RouteInfoSheet.tsx`. See [UI5 spec](product/UI5_PODROBNOSTI_POTI.md).
UI6 "Nova pot": one `screens/NewRouteScreen.tsx` replaced the Planner and Create screens. Its sheets are in `components/NewRouteSheets.tsx`, the
list with drag handles in `RoutePointList.tsx`, and the geometry of taps, visibility and dragging in `new-route-map.ts` (pure). `App.tsx` asks one
question before any entry replaces unfinished work (`replaceDraft`). Plans of the old Planner (no `editor` field) open in the same session and are
saved with `editor: 'create'` under the same ID. See [UI6 spec](product/UI6_NOVA_POT.md).
UI7 sign-in and Profil: `auth/AuthScreens.tsx` has the welcome and the three e-mail screens, `profile/WalkingStyleScreen.tsx` the four questions (first
run and later changes), `profile/ProfileScreen.tsx` the account. See [UI7 spec](product/UI7_VSTOP_IN_PROFIL.md).
F6 verified trails: `packages/shared/src/trail/` holds the schema, a pure build/verification pipeline and the
generated, bundled trails (`VERIFIED_TRAILS`, currently Lovrenška jezera and Storžič), built by `scripts/build-trails.ts`
from committed OSM/elevation sources in `data/trails/` (`npm run trails:check` in `verify`). Route Details and 3D show a
route's verified trail instead of requesting the ORS auto-preview. Since UI5 `trail/plan-copy.ts` makes it a trail plan like a catalogue route:
same time model, same saved format, no route request and no connection needed. See [F6 spec](product/F6_VERIFIED_GPX.md).
Foreground GPS navigation, GPX import/export and PDF export are not current working features.

Automated tests mock external services/native boundaries. They prove contracts
and state behavior, not iPhone map rendering or live-provider availability.
See [device runbook](testing/DEVICE_RUN.md) and [current status](product/NEXT_STEPS.md).
