# F8 — Offline Maps and Offline 3D Navigation

Status: **specification rev. 2, merged as the planning baseline on 2026-12-10; decisions D1, D3–D5, D10 and D12 stay open until the F8-0 report. Nothing is implemented, no dependency is added.** Rev. 1 (2026-12-10) proposed a 2D raster offline layer; **rev. 2 (2026-12-10) adds the user's requirement that F8 delivers fully offline, interactive 3D hiking navigation, with a 2D fallback, and leaves the architecture undecided until the F8-0 feasibility spike.** Follows F7 (live GPS navigation, merged; the user's overall iPhone approval on 2026-12-10 is recorded in [F7 §17c](F7_LIVE_GPS_NAVIGATION.md)). The roadmap deferred the offline-map provider decision to F8 ([ROADMAP](ROADMAP.md)).

## 0. Summary

**Requirement (R-3D, user decision 2026-12-10).** After downloading a pack for a saved plan, a hiker can use **interactive 3D terrain navigation with no network**: pitch, rotate and zoom over real relief, the planned route draped on the terrain, and the live F7 position, progress and heading shown on it. If 3D cannot run (unsupported device or OS, missing pack data, low memory or thermal state, engine failure, user choice), the app falls back to an **offline 2D map** and keeps navigating: a 3D failure must never stop or alter F7 tracking.

**Architecture is deliberately NOT decided here.** Rev. 1's proposal (keep Apple MapKit and add a raster tile layer) is kept only as **candidate F in §3.3 (a possible 2D layer)**; it cannot by itself satisfy R-3D. Staging (offline 2D first, 3D later) is an exception that needs the user's explicit approval (D12), not the plan. Whether 3D is delivered by MapLibre Native, Mapbox, a custom renderer, a native module, or something found in the spike is decided after **F8-0**, from measurements on the user's iPhone, against the evaluation criteria in §4. This document therefore specifies the **requirements, the engine-independent parts, the evaluation method, the phases and the decisions**, not an engine.

Constraints that hold whatever the engine: licensed data only with visible attribution (OSM's own tile servers forbid offline use); explicit, bounded storage; no background downloading; the F7 engine remains the single source of truth for position, progress and ETA (the map never changes a figure); planning, catalogue, saved plans, ORS and F7 behave exactly as before when no pack exists; 3D stays a visual aid, not a safety tool, with the existing honesty rules.

## 1. Goal and principles

A hiker can download the map and terrain for a **saved plan** while online, then the plan view, plan details and the **F7 hike screen** show a usable **2D topographic map and an interactive 3D terrain view with no signal**, with honest limits and an automatic 2D fallback.

Principles: (1) licensed sources only, attribution always visible, licence recorded per pack; (2) the user controls storage: sizes are estimated before download, there is a hard budget, everything is deletable; (3) never present a partial, stale or missing map as complete; (4) no background downloading (F7's background mode is only for an active hike); (5) the pure logic (tile math, corridor, budgets, manifests, eviction, 3D/2D mode selection) lives in `packages/shared` and is fully testable without a device; (6) planning, catalogue, saved plans, ORS and F7 behaviour are unchanged when no pack exists.

## 2. What exists and what F8 reuses (inspected on `main` at `1bd9683`)

| Area | Fact | F8 use |
|---|---|---|
| Maps | `react-native-maps` (Apple MapKit, `standard`) in Planner, Create route, Route details, Discover, Verified trail, Navigation preview, and the F7 `HikeMap`. | 2D offline layer component. |
| 3D today | `expo-maps` (SwiftUI MapKit, `AppleMaps`, imagery with realistic elevation, iOS 17+) in `TerrainExperimentScreen`, a development-only **preview**: tilt only by user gestures, no programmatic pitch or heading, and its tiles and terrain come from Apple's online service. The documented capability gap (a continuous polyline over 3D terrain) was the reason for the experiment. | Starting point and evidence for F8-0; **by itself it is not offline** (to be confirmed in the spike). |
| Saved plans | Self-contained (`StoredPlan`: line, stops, timing); reopen never re-routes, works offline. | The pack is keyed to a plan; plan data needs no change. |
| F7 hike | Works in airplane mode for line, figures and position; shows the honest note "Zemljevid brez povezave ni na voljo (načrtovano v F8)" when tiles are missing. | F8 removes the note where a complete pack covers the position. |
| Local storage | Device-local versioned zod records and atomic file writes in `Paths.document` (`apps/mobile/src/hike/hike-files.ts`, `hike-store.ts`). | Same pattern for the pack index. |
| Static hosting | Immutable files plus a small manifest with hashes ([CATALOGUE_HOSTING](../CATALOGUE_HOSTING.md)). | Reusable if packs are hosted by Walkie (Model B, §4.2). |
| Attribution | `© OpenStreetMap contributors` strings exist for POIs/search. | Extended with the tile-source attribution. |
| Not present | No network-state library (`expo-network` / NetInfo), no map engine other than MapKit, no tile code. | Decisions D4 and D1. |

## 3. Research (what is known, and what the spike must establish)

### 3.1 2D data and tile sources

- **OpenStreetMap standard tiles (`tile.openstreetmap.org`)**: the OSMF tile usage policy states offline use is **not permitted** and treats "download country/city for offline use" as prohibited bulk download; the vector tile service has the same rule. **Excluded.**
- **GURS (Geodetska uprava RS) state topographic maps (DTK)**: according to GURS's own pages (read in a web search, **not yet verified against the live services**) the maps are published as free public WMTS services under **CC BY 4.0** (attribution required, commercial use allowed), DTK as raster and vector open data. A candidate for a Slovenia-only hiking app. **Unverified:** the exact endpoint and tile matrix, per-client fair-use or rate limits, whether bulk corridor fetching is acceptable, visual quality at hiking zooms. GURS also publishes other open geodata (orthophoto, elevation); **availability, licence and format of any elevation product for 3D are to be verified, not assumed**.
- **Protomaps PMTiles / OSM extracts** (per Protomaps' published guidelines, unverified by us): code BSD-3, design CC0, tiles ODbL with visible attribution "© OpenStreetMap" (obligations beyond attribution for offline distribution to be confirmed with the provider).
- **Commercial providers (MapTiler, Stadia, Thunderforest, Mapbox, ...)**: only with written confirmation that offline caching is allowed, the limits (tile counts, expiry) and cost accepted by the project.

### 3.2 Terrain (elevation) data for 3D: all candidates unverified

| Candidate | Notes to verify in F8-0 |
|---|---|
| Slovenian national elevation data (lidar-derived models published by GURS/ARSO) | resolution, licence, format and download size per corridor, whether tiles can be derived legally and efficiently |
| Copernicus DEM GLO-30 / SRTM | global, about 30 m; licence and attribution; adequate for steep Alpine relief? |
| Terrain tiles from a provider (raster-dem such as Terrarium/Mapbox-RGB encoding) | licence for offline, encoding, per-corridor size |
| Elevation already in the repository (`data/trails/`, catalogue profiles) | only along lines; not a surface; not sufficient for terrain |

### 3.3 3D engine candidates (hypotheses, not decisions)

| Candidate | What is known | Open questions for F8-0 |
|---|---|---|
| **A. MapKit 3D via `expo-maps` (SwiftUI)** (exists as a preview) | Imagery + realistic elevation on iOS 17+; gesture-only tilt (from the experiment's code comments); data presumably from Apple's online service (inferred, not tested) | Offline is expected to be impossible (no app-accessible offline region or custom tile source for the SwiftUI map); confirm quickly, then drop |
| **B. MapLibre Native (`@maplibre/maplibre-react-native`)** | Not in Expo Go (development build, config plugin); per the package's published metadata, recent versions need the new architecture and Expo 54 or newer (unverified here); per the MapLibre Android documentation (not the React Native binding), the native engine handles `pmtiles://` with fully qualified URLs, the docs say PMTiles sources do not support offline-pack download | Terrain / raster-dem and pitch support in the native engine and the RN binding; local files (MBTiles/PMTiles) for vector, raster and DEM; offline regions; custom layers for the F7 position; performance; licence is permissive |
| **C. Mapbox Maps SDK (`@rnmapbox/maps`)** | Terrain, pitch and offline packs exist in the SDK | Proprietary terms and pricing, offline limits (tile counts, expiry), token handling, whether data sources can be replaced, acceptability for the project |
| **D. Custom renderer** (OpenGL/Metal or a JS 3D library over our own height and imagery tiles) | Full control and full offline by construction | Effort, performance and memory on device, quality of terrain/imagery streaming, maintenance; possibly via a small native module |
| **E. Hybrid** (best 2D engine for the fallback, a separate 3D engine only for the 3D view) | Keeps the 2D fallback independent of the 3D engine, which also supports "3D failure never stops navigation" | Two engines' size, consistency of data and attribution |
| **F. MapKit raster overlay (2D only)** (`react-native-maps` `UrlTile` cache/`offlineMode`/`shouldReplaceMapContent`, `LocalTile`; documented for Apple Maps in the installed 1.29.11 source) | No new native module; cannot render 3D | Real offline behaviour on a device; usable only as the 2D layer next to a separate 3D engine |

**Candidate order and time-box.** Evaluate A first (a quick offline check; expected to be dropped), then B and C, then F as the 2D layer, then D/E only if neither B nor C meets the floors. The spike is time-boxed (proposal: two working weeks); an unfinished candidate is scored as not demonstrated.

**Evaluation criteria for F8-0** (scored per candidate on the user's iPhone, airplane mode): works fully offline from device storage; interactive pitch/rotate/zoom at an agreed frame rate; memory and thermal behaviour over 30 minutes; battery cost versus the F7 2D screen; route draped without z-fighting or gaps; live position and heading from F7 drawn correctly; data licence and attribution compatible with offline storage; pack size per typical plan; Expo/dev-build and EAS compatibility, new dependencies; implementation effort and risk; **fallback to 2D** (can the same engine do it, or is it a hybrid); **failure isolation** (does a native crash or memory kill of the 3D engine take the whole app, and so F7 tracking, down? in-process versus isolated); behaviour in the background and with the screen locked.

Sources: [OSMF tile usage policy](https://operations.osmfoundation.org/policies/tiles/), [OSM wiki: using OpenStreetMap offline](https://wiki.openstreetmap.org/wiki/Offline), [GURS access to geodetic data](https://www.e-prostor.gov.si/en/access-to-geodetic-data/), [GURS WMS/WMTS metadata](https://eprostor.gov.si/imps/srv/api/records/a1af8b13-2a5d-45d3-ae50-62069a2d2713), [Protomaps downloads and attribution](https://docs.protomaps.com/basemaps/downloads), [MapLibre Native PMTiles (Android docs)](https://maplibre.org/maplibre-native/android/examples/data/PMTiles/), [MapLibre React Native setup](https://maplibre.org/maplibre-react-native/docs/setup/expo), `react-native-maps@1.29.11` source (`MapUrlTile.tsx`, `MapLocalTile.tsx`), repository `TerrainExperimentScreen.tsx`.

## 4. Design: what is fixed now, and what the spike decides

### 4.1 Fixed regardless of the engine

**Pack scope.** One pack per saved plan: the route corridor (starting proposal: route buffered by 1.5 km), holding the layers the chosen architecture needs: a 2D basemap, **terrain elevation for 3D**, and imagery or vector styling for 3D, plus a manifest. Zoom range, corridor width, tile format and the DEM resolution are set by F8-0. Rough 2D size model (an estimate to be replaced by measurements; all numbers in this section are provisional and non-binding): at latitude 46° a tile edge is about 27.8 km / 2^z; a 10 km route with a 3 km wide corridor covers roughly 200–400 raster tiles over z12–16 including edge overhead, about 10–25 MB at an assumed 30–60 KB per tile. **3D data is expected to add substantially** (DEM tiles and imagery), so budgets below are provisional.

**Domain (pure, `packages/shared/src/offline/`)**: tile math, `corridorTiles(line, bufferM, zooms)`, pack estimate, pack manifest (zod: id, planId, uid, layers with source id/version/licence/attribution, zooms, tile counts, bytes, bounds, createdAt, integrity hashes), budget rules, eviction order, staleness, and the **view-mode policy** (`chooseViewMode(capabilities, pack, userPreference, health) -> '3d' | '2d' | 'line-only'` with the fallback reasons below). Deterministic tests using the F7 fixture lines.

**Storage and downloader (mobile)**: files under `Paths.document/walkie-maps/<packId>/…`, a versioned per-account pack index written atomically (F7 store pattern); whether re-downloadable data must be excluded from iCloud backup is checked in F8-0. Foreground downloader only: bounded concurrency, idempotent per file (resume), retry with backoff, honours HTTP 429/`Retry-After`, identifying `User-Agent`, cancel, progress; a pack is **complete** only after every file is verified and the manifest is renamed into place; an interrupted pack is "nepopolno" and never used as complete. Estimate and explicit confirmation before any download (size, "uporablja mobilne podatke, če niste na Wi-Fi"); Wi-Fi-only needs a network-state module (D4). Delete one pack, delete all, "Prostor: X od Y MB". Packs are per account.

**3D requirement details (R-3D)**
- Interactive: pitch, rotate, zoom with gestures; recenter on the F7 position; a one-tap return to 2D and back; heading-up optional.
- The planned route is drawn continuously on the terrain; the F7 position, accuracy and walked part are drawn from the F7 snapshot. **The 3D view only displays F7 state; it never feeds back into matching, progress, off-route or ETA.**
- Entirely from device storage after download; no tile, terrain or style request may be needed in airplane mode (tested).
- Honest limits stated on screen: terrain data resolution and date, "3D prikaz je pomoč, ne zamenjava za presojo na terenu", attribution for every layer.

**Fallback ladder (mode policy).** 3D is offered only when the device and OS meet the minimum set by F8-0, a complete pack with terrain exists, and the engine reports healthy. Automatic fallback to **2D offline** (with a one-line notice) on the triggers below. If 2D tiles are also missing: **line-only**, the F7 canvas (route line and figures) with the existing honest note about the missing offline map. Return to 3D is **manual only** (no automatic flip-flopping). F7 tracking, recording and recovery are independent of the map view and continue in every case.

| Trigger | Threshold |
|---|---|
| Engine initialisation failure or reported render error | any occurrence |
| Frame-rate collapse | below the F8-0 floor for a sustained period (values from F8-0) |
| Memory pressure | OS memory warning, or usage above the F8-0 ceiling |
| Thermal pressure | the OS thermal state reaches the level chosen in F8-0 |
| Missing or corrupt terrain/imagery tiles in view | any tile needed for the visible area |
| User choice | immediate |
| **Unclean exit while 3D was active (crash or memory kill)** | the next launch opens in 2D or line-only and F7 recovery runs first (crash-loop guard); 3D is re-enabled manually |

3D rendering stops while the app is in the background or the screen is locked (F7's background tracking is independent of the map).

**Attribution and licence**: visible whenever a layer is shown (e.g. "Vir: GURS, CC BY 4.0", "© OpenStreetMap contributors"), a credits screen, and each pack manifest records every layer's licence text and version.

**Optional pack content** (D6): a forecast snapshot with its timestamp and the checklist copy, shown as "stanje ob <čas>", never as current weather.

### 4.2 Decided by F8-0 (architecture)

The engine for 3D and for 2D (one engine or a hybrid), the data sources and formats (basemap, terrain, imagery), the distribution model (device-side corridor download from a licensed source, or Walkie-hosted regional packs with a manifest and hashes like the catalogue), the zoom range and corridor width, the performance floor and minimum device/OS, and the budgets. Candidate F (§3.3) may serve as the 2D layer if the chosen 3D engine does not also cover 2D; this is not a decision.

### 4.3 Amendments to the F7 specification

F7 stays as built. F8 amends only the map layer of the hike screen: F7's "native 2D map only, no 3D" constraint and its "offline map tiles (F8)" non-goal are superseded by this document (the F7 lines are annotated). The F7 engine, figures, persistence, recovery and the single-source-of-truth rule are unchanged; the existing note about the missing offline map (`hike-strings.ts`) is shown only when no offline 2D layer covers the position; no F7 acceptance criterion is relaxed.

## 5. Phases (each its own checkpoint; none started)

| Phase | Content | Gate |
|---|---|---|
| **F8-0 Feasibility spike** (throwaway branch, device; **decides the architecture**) | On the user's iPhone in airplane mode, for the candidates of §3.3 and the data of §3.1/3.2: a minimal interactive 3D terrain view with a draped route and a moving marker fed by recorded F7 fixtures, from local files only; the same for 2D; terrain/imagery/basemap licence and size per corridor for three sample plans (including a steep Alpine one); GURS endpoint, format, limits and terms (contact GURS if unclear); frame rate, memory, thermal, battery over 30 min; backup-exclusion and free-space APIs; 3D→2D fallback behaviour. Output: a written report with the scored matrix, the chosen architecture and data sources, **numeric floors (frame rate, memory, thermal, battery per 30 min, pack size, minimum device/OS) that F8-4 must meet**, pack budgets, a dependency list with the purpose of each (AGENTS.md rule 14), and updated D1, D3, D4, D5, D10 and D12. **Exit outcome: go (3D architecture chosen), staged (3D not yet feasible: the user decides D12) or no-go (requirement re-planned with the user)** | Report only; the user approves the outcome; nothing merged |
| **F8-1 Domain** | `packages/shared/src/offline/*` incl. view-mode policy, with tests | `npm run verify`, own PR |
| **F8-2 Storage and downloader** | pack store, downloader, budgets, resume, corruption handling (fake files and network) | tests, own PR |
| **F8-3 Map engine integration (2D)** | chosen 2D engine/layer in plan and hike maps, attribution, fallbacks, F7 note removal where covered | iPhone checkpoint 1, draft PR |
| **F8-4 Offline 3D navigation** | the chosen 3D engine, terrain and imagery from packs, route and F7 position display, mode switching and automatic 2D fallback, health monitoring | iPhone checkpoint 2 (airplane-mode 3D hike with forced fallbacks) |
| **F8-5 Download UI, storage management and hardening** | download from a saved plan, progress, storage screen, strings (Slovenian), fuzz/chaos tests like F7-5, battery and storage checks, optional forecast snapshot, docs | final review |

The order of F8-3/F8-4 and whether UI lands earlier is revisited after F8-0. New dependencies and the EAS development build impact are explained in the PR that adds them (AGENTS.md rule 14).

## 6. Acceptance criteria

- AC1 No offline use of any source that forbids it; each layer's source, version and licence are in the pack manifest and attribution is visible with the layer.
- AC2 A size and file-count estimate and explicit confirmation precede every download; the budgets can never be exceeded; low free space blocks the download with a clear message.
- AC3 Interrupted, cancelled, failed or corrupt downloads never produce a pack presented as complete; a retry resumes.
- AC4 **In airplane mode, a plan with a complete pack shows the offline 2D map and the interactive 3D terrain view, in the plan view and in the F7 hike screen**; outside coverage or without 2D tiles the line-only fallback and the honest note appear.
- AC5 Deleting a pack, a plan or all packs frees the storage; packs are per account.
- AC6 With no pack, every existing screen behaves exactly as before (planning, catalogue, saved plans, ORS, F7 hike).
- AC7 No background downloads; the F7 background mode is unaffected.
- AC8 Accessibility: all new controls have roles and names; the 3D view has a text alternative (position, remaining distance), a non-gesture way to rotate/zoom/recenter (VoiceOver), respects Dynamic Type and Reduce Motion (no animated camera flights when set), and a clear way to switch to 2D; copy is hedged and free of guarantee words.
- AC9 Pure domain logic has deterministic tests; the downloader is tested with injected files and network.
- **AC10 3D is fully interactive offline (pitch, rotate, zoom, recenter) at or above the frame-rate floor set by F8-0 on the named reference device, with the route continuous on the terrain and the F7 position/heading correct.**
- **AC11 Every fallback trigger in the table of §4.1 (including an unclean exit during 3D) lands in 2D or line-only with a one-line notice, without losing the F7 hike; verified by tests and by forced failures on the iPhone. A native crash of the 3D engine must not lose recorded F7 data (F7 recovery runs).**
- **AC12 The 3D view never changes any F7 figure, and F7 tracking, recording and recovery behave identically with 3D on, off or failed.**
- **AC13 The measured battery, memory and thermal cost of 3D is recorded and acceptable to the user; 3D is not the default in a hike if it exceeds the agreed budget.**
- AC14 Licences of terrain and imagery data are recorded and compatible with offline storage; attribution covers all visible layers.
- AC15 Overlapping corridors of different plans are de-duplicated or accounted for in the storage budget; an account switch or sign-out never exposes or deletes another account's packs.
- AC16 Pack age and data version are shown; "Posodobi" replaces a pack atomically; staleness thresholds are defined in F8-0/F8-5 and tested.

## 7. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | No engine meets "fully offline interactive 3D" on Expo with acceptable performance, licence and effort | F8-0 scores all candidates before any commitment; custom renderer or native module as the explicit last resort; staged delivery (2D first) only with the user's approval (D12) |
| R2 | Terrain data for Slovenian Alpine relief is too coarse, unlicensed for offline, or too large | F8-0 measures per-corridor size and visual quality on a steep sample; compare sources |
| R3 | GURS terms or rate limits do not allow corridor downloads | F8-0 first; fallback to Walkie-hosted packs from permitted data; commercial source only with written permission |
| R4 | 3D drains battery and heats the phone during a hike | measured in F8-0 and F8-4; 3D off by default in long hikes if over budget; automatic fallback on thermal pressure |
| R5 | Pack size makes downloads impractical | corridor scoping, zoom/DEM resolution trade-offs, hard budgets, visible estimates |
| R6 | Two map engines (hybrid) increase size and inconsistency | evaluate single-engine first; hybrid only if justified by the matrix |
| R7 | Stale terrain or maps look current | pack age and data version shown; "Posodobi" |
| R8 | iCloud backup of large re-downloadable data | exclusion verified in F8-0 |
| R9 | 3D mistaken for navigation authority | text alternatives, stated limits, figures only from F7 |

## 8. Decisions requiring approval

| # | Decision | Recommendation |
|---|---|---|
| **D0 ✔** | **Fully offline interactive 3D hiking navigation is an F8 requirement, with a 2D fallback** | Decided by the user on 2026-12-10; architecture undecided until F8-0. |
| **D1** | Architecture: 3D/2D engines, data sources and distribution model | **Decided after F8-0 from the scored matrix**; until then no engine or dependency is chosen. Never `tile.openstreetmap.org`. |
| **D2** | Layer behaviour | 2D/3D toggle in plan and hike views; the user's choice is remembered per device; automatic fallback per §4.1, return to 3D manual. |
| **D3** | Zoom range, corridor width, DEM resolution | Starting proposal z12–16 and 1.5 km; final values from F8-0. |
| **D4** | Network-state dependency (`expo-network`) for Wi-Fi-only and an offline indicator | Only if F8-0 shows it is cheap; otherwise estimate and confirmation only. |
| **D5** | Storage budgets | Provisional 500 MB total, 120 MB per pack (3D data may force a revision in F8-0). |
| **D6** | Forecast snapshot and checklist copy in the pack | Yes, late (F8-5), always timestamped. |
| **D7** | Pack scope | One pack per saved plan (corridor); no region download in v1. |
| **D8** | Vector/MapLibre | Now an **evaluated candidate** (§3.3), not excluded. |
| **D9** | PR structure | F8-0 throwaway; F8-1 and F8-2 own PRs; F8-3 and F8-4 draft feature PRs until iPhone review; F8-5 own PR. |
| **D10** | Minimum device/OS for 3D and the performance floor | Set from F8-0 measurements on the user's iPhone (and any other available device). |
| **D11** | Roadmap: the former F10 (3D terrain navigation) scope is absorbed by F8 | Yes; F10 stays only as a placeholder for later 3D extras. |
| **D12** | May F8 ship in stages (offline 2D first, 3D at a later checkpoint)? | Only if F8-0 shows 3D needs more time; requires the user's explicit approval at that point. |

## 9. Out of scope

Whole-country downloads, offline routing (ORS needs the network), offline search/geocoding, background downloading, sharing packs between users, social features, any backend or database not already approved, turn-by-turn or voice guidance, and 3D used as a safety tool.

## 10. Documentation to update at implementation

ROADMAP and NEXT_STEPS (status), ARCHITECTURE (map engines, offline layers, storage), TESTING, API_CONTRACT only if hosted packs add files, a verification document per phase, the credits/attribution text, and the F8-0 report.
