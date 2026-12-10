# F8 — Offline Maps

Status: **specification draft for approval. Nothing is implemented, no dependency is added, no PR other than this document exists.** Rev. 1, 2026-12-10. Follows F7 (live GPS navigation, merged; the user's overall iPhone approval on 2026-12-10 is recorded in [F7 §17c](F7_LIVE_GPS_NAVIGATION.md)). The roadmap deferred the offline-map provider decision to F8 ([ROADMAP](ROADMAP.md)); this document makes the recommendation and lists the decisions the user must take.

## 0. Summary and recommendation

**Recommended approach (Approach A):** keep the existing Apple MapKit maps (`react-native-maps`) and add a **raster topographic tile layer** that is read from tiles stored on the device. Tiles are downloaded **per saved plan, as a corridor around the route** (not "all of Slovenia"), from a source whose licence explicitly allows offline use. The first candidate source is the **Slovenian state topographic map (GURS, CC BY 4.0)**; if the F8-0 spike finds its technical or contractual terms unsuitable, the fallback is **self-hosted tiles derived from OpenStreetMap data** (ODbL) served from Walkie's own static hosting. `tile.openstreetmap.org` and any provider that does not allow offline use are **excluded**.

Why this fits Walkie: no new map engine, no change to planning, catalogue, saved plans, ORS or the F7 hike screen except one extra layer; the stack already ships `react-native-maps` 1.29.11, whose tile overlays document **Apple Maps** support for local tile files (`LocalTile`), an on-disk tile cache (`UrlTile.tileCachePath`), an offline-only mode (`offlineMode`, which also scales lower-zoom tiles up to four levels) and replacing the base map (`shouldReplaceMapContent`) (read from the installed `src/MapUrlTile.tsx` and `src/MapLocalTile.tsx`; **device behaviour is unverified** and is the first thing F8-0 tests).

**Not recommended for F8:** migrating to a vector engine (MapLibre) with PMTiles/MBTiles. It is the more flexible long-term design but changes every map screen, needs a new native module and development build, and the current MapLibre-RN offline-pack and local-PMTiles story could not be confirmed (§3). It stays an option for a later milestone.

## 1. Goal and principles

A hiker can download the map for a **saved plan** while online, then plan view, plan details and the **F7 hike screen** show a usable topographic map with **no signal**, with honest limits.

Principles: (1) licensed sources only, attribution always visible, licence recorded per pack; (2) the user controls storage: sizes are estimated before download, there is a hard budget, everything is deletable; (3) never present a partial, stale or missing map as complete; (4) no background downloading (F7's background mode is only for an active hike); (5) the pure logic (tile math, corridor, budgets, manifests, eviction) lives in `packages/shared` and is fully testable without a device; (6) planning, catalogue, saved plans, ORS and F7 behaviour are unchanged when no pack exists.

## 2. What exists and what F8 reuses (inspected on `main` at `1bd9683`)

| Area | Fact | F8 use |
|---|---|---|
| Maps | `react-native-maps` (Apple MapKit, `standard`) in Planner, Create route, Route details, Discover, Verified trail, Navigation preview, and the F7 `HikeMap`. `expo-maps` is used for the 3D terrain experiment. | One reusable offline layer component; no engine change. |
| Saved plans | Self-contained (`StoredPlan`: line, stops, timing); reopen never re-routes, works offline. | The pack is keyed to a plan; plan data needs no change. |
| F7 hike | Works in airplane mode for line, figures and position; shows the honest note "Zemljevid brez povezave ni na voljo (načrtovano v F8)" when tiles are missing. | F8 removes the note where a complete pack covers the position. |
| Local storage | Device-local versioned zod records and atomic file writes in `Paths.document` (`apps/mobile/src/hike/hike-files.ts`, `hike-store.ts`). | Same pattern for the pack index. |
| Static hosting | Immutable files plus a small manifest with hashes ([CATALOGUE_HOSTING](../CATALOGUE_HOSTING.md)). | Reusable if packs are hosted by Walkie (Model B, §4.2). |
| Attribution | `© OpenStreetMap contributors` strings exist for POIs/search. | Extended with the tile-source attribution. |
| Not present | No network-state library (`expo-network` / NetInfo), no map engine other than MapKit, no tile code. | Decisions D4 and D1. |

## 3. Research

| Option | Offline mechanism | Licence / terms | Fit |
|---|---|---|---|
| **A. MapKit + raster tile overlay** (`UrlTile` cache/offline, `LocalTile`) on the current stack | Tiles stored as files `{z}/{x}/{y}` in the app's document directory | Depends on the tile source (below) | **Recommended**: smallest change, no new native module |
| B. MapLibre Native (RN) with downloaded vector tiles/PMTiles | MapLibre offline regions or local pack files | Data ODbL (OSM) or similar; engine BSD | More capable (styling, 3D later) but replaces the map layer everywhere. The RN offline-pack API and local `pmtiles://` file support were **not confirmed**: MapLibre Native handles `pmtiles://` with a **fully qualified URL**, and the docs state PMTiles sources do **not** support offline-pack download/caching. Needs its own spike. |
| C. Apple MapKit offline | none: MapKit has no app-accessible offline region API | n/a | Not possible |
| D. Bundle one large Slovenia raster/vector pack in the app or as an on-demand download | one big file | depends | Large (hundreds of MB to GB at hiking zoom), update cost high; kept only as the Model B variant "regional packs" |

**Tile sources:**

- **OpenStreetMap standard tiles (`tile.openstreetmap.org`)**: the OSMF tile usage policy states offline use is **not permitted** and treats "download country/city for offline use" as prohibited bulk download; vector tiles are subject to the same rule. **Excluded.**
- **GURS (Geodetska uprava RS) state topographic maps (DTK)**: published as free public WMTS services; GURS states its public data is offered under **CC BY 4.0** (attribution required, commercial use allowed), and lists DTK as raster and vector open data. Promising for a Slovenia-only hiking app (official 1:25,000 / 1:50,000 cartography). **Unverified:** the exact WMTS endpoint and tile matrix, per-client fair-use or rate limits, whether bulk corridor fetching is acceptable, and the visual quality at hiking zooms. F8-0 checks all of them and asks GURS if the terms are unclear.
- **Protomaps PMTiles / OSM extracts**: code BSD-3, design CC0, tiles ODbL with visible attribution "© OpenStreetMap" (offline distribution obligations beyond attribution should be confirmed with the provider, support@protomaps.com). Basis of the fallback.
- **Commercial providers (MapTiler, Stadia, Thunderforest, ...)**: only with written confirmation that offline caching is allowed and at a cost the project accepts; not recommended before D1 is answered.

Sources: [OSMF tile usage policy](https://operations.osmfoundation.org/policies/tiles/), [OSM wiki: using OpenStreetMap offline](https://wiki.openstreetmap.org/wiki/Offline), [GURS access to geodetic data](https://www.e-prostor.gov.si/en/access-to-geodetic-data/), [GURS WMS/WMTS metadata](https://eprostor.gov.si/imps/srv/api/records/a1af8b13-2a5d-45d3-ae50-62069a2d2713), [Protomaps downloads and attribution](https://docs.protomaps.com/basemaps/downloads), [MapLibre Native PMTiles (Android docs)](https://maplibre.org/maplibre-native/android/examples/data/PMTiles/), [MapLibre React Native setup](https://maplibre.org/maplibre-react-native/docs/setup/expo), `react-native-maps@1.29.11` source (`MapUrlTile.tsx`, `MapLocalTile.tsx`).

## 4. Recommended design

### 4.1 Scope of a pack

One pack = the tiles that cover **one saved plan's corridor**: the route line buffered by **1.5 km** (stops and the start/end included), zoom levels **12–16** (16 shows trails and huts clearly; 17 is optional and off by default). Rough size model, to be validated in F8-0: at latitude 46° a tile edge is about 27.8 km / 2^z (z14 ≈ 1.7 km, z16 ≈ 0.43 km). A 10 km route with a 3 km wide corridor covers on the order of 200–400 tiles over z12–16 including edge overhead; at an assumed 30–60 KB per raster tile that is **roughly 10–25 MB** per typical plan. These are estimates, not measurements; F8-0 replaces them with real numbers for three sample routes (the catalogue has 118).

### 4.2 Distribution models (decision D1)

- **Model A (recommended if GURS terms allow): device-side corridor download** from the licensed WMTS endpoint, a few hundred tiles per plan, comparable to ordinary browsing. No Walkie hosting cost; no redistribution.
- **Model B (fallback): Walkie-hosted packs** (per plan is impossible to prebuild, so prebuilt **regional packs** by hiking area, with a manifest and per-file hashes like the catalogue). Needs a tile build pipeline, hosting and egress budget; gives control over size, updates and integrity.

### 4.3 Domain (pure, in `packages/shared/src/offline/`)

`tileForPoint`, `corridorTiles(line, bufferM, zooms)` (deduplicated, capped), `estimatePack(tiles, avgBytes)`, `packManifest` (zod: id, planId, uid, sourceId, sourceVersion, zooms, tile count, bytes, bounds, createdAt, licence and attribution text), budget rules (per-pack cap 120 MB or 6,000 tiles, total cap 500 MB, free-space margin), `evictionOrder`, `staleness(createdAt, now)`. No I/O; deterministic fixtures (straight, loop, out-and-back, switchbacks from the F7 fixtures).

### 4.4 Storage and downloader (mobile, F8-2)

- Files under `Paths.document/walkie-maps/<packId>/{z}/{x}/{y}` (the layout `UrlTile.tileCachePath` expects), a versioned pack index per account written atomically (F7 store pattern). Documents directory, not the OS-purgeable cache; **whether the data should be excluded from iCloud backup** (large, re-downloadable; Apple expects that) must be checked in F8-0 for `expo-file-system`.
- Foreground downloader only: bounded concurrency (4–6), idempotent per tile (resume after interruption), retry with backoff, honours HTTP 429/`Retry-After`, an identifying `User-Agent`, cancel, progress. A pack becomes **complete** only after all tiles are verified and the manifest is renamed into place; an interrupted pack is shown as "nepopolno" and never used as complete.
- Estimate and explicit confirmation before any download (size, tile count, "uporablja mobilne podatke, če niste na Wi-Fi"). Wi-Fi-only needs a network-state module (D4).
- Delete one pack, delete all, "Prostor: X od 500 MB". Deleting a plan offers to delete its pack. Packs and index are per account (the plan association is private).

### 4.5 Display and fallbacks (F8-3/F8-4)

One component `OfflineTileLayer` mounted by the Plan/saved-plan map and `HikeMap` when a complete pack exists for the plan: `UrlTile` with `offlineMode`, `tileCachePath`, `maximumZ` 16 and `shouldReplaceMapContent` so the topographic layer is shown instead of Apple tiles. The user can switch back to Apple Maps ("Zemljevid: Topografski (brez povezave) / Apple"). Rules: layer present only for a complete, non-corrupt pack; outside the corridor or above/below the zoom range the Apple map or a plain canvas with the F7 note is shown; tiles beyond zoom 16 are scaled (library behaviour, up to four levels) and labelled "povečava"; a missing or unreadable tile is skipped, never fabricated. The pack's age is shown ("Prenos: pred 3 meseci") with "Posodobi". A screenshot or export is never presented as offline navigation (unchanged rule).

### 4.6 Attribution and licence

Visible on the map whenever the layer is shown ("Vir: GURS, CC BY 4.0" or "© OpenStreetMap contributors" for the fallback), a credits screen, and the licence text stored in each pack manifest. No Walkie derivative database is redistributed beyond what the licence allows.

### 4.7 Offline trail navigation

F7 already navigates offline from the plan's line. F8 adds the map layer and, if D6 is approved, a **forecast snapshot with its timestamp** and the preparation checklist copy in the pack (the original roadmap scope), shown as "stanje ob <čas>" and never as current weather.

## 5. Phases (each its own checkpoint; none started)

| Phase | Content | Gate |
|---|---|---|
| **F8-0 Spike** (throwaway branch, device) | On the user's iPhone with airplane mode: `UrlTile`/`LocalTile` rendering from files on Apple Maps (`offlineMode`, `shouldReplaceMapContent`, scaling, memory), GURS WMTS endpoint/tile format/size/rate limits and terms (contact GURS if unclear), real tile sizes for three sample plans, backup-exclusion API, free-space API. Output: a short report that fixes zoom range, corridor width, budgets and settles D1 and D3 | Report only; nothing merged |
| **F8-1 Domain** | `packages/shared/src/offline/*` with tests | `npm run verify`, own PR |
| **F8-2 Storage and downloader** | pack store, downloader, budget, resume, corruption handling (fake files and fake network) | Tests, own PR |
| **F8-3 UI** | download from a saved plan, progress, storage management screen, strings (Slovenian), attribution | iPhone checkpoint 1, draft PR |
| **F8-4 Map and hike integration** | `OfflineTileLayer` in plan and hike maps, fallbacks, F7 note removal where covered | iPhone checkpoint 2 (airplane-mode hike) |
| **F8-5 Hardening** | fuzz/chaos tests like F7-5, battery and storage checks, optional forecast snapshot (D6), docs | Final review |

New dependencies: none expected for Model A on `react-native-maps` (possibly `expo-network` for D4, decided in F8-0). A new EAS development build is needed only if a native module is added.

## 6. Acceptance criteria

- AC1 No offline use of any source that forbids it; the source, version and licence are recorded in every pack manifest and attribution is visible with the layer.
- AC2 A size and tile-count estimate and explicit confirmation precede every download; the total budget and per-pack cap can never be exceeded; low free space blocks the download with a clear message.
- AC3 Interrupted, cancelled, failed or corrupt downloads never produce a pack presented as complete and never leave unusable partial data behind unnoticed; a retry resumes.
- AC4 In airplane mode, a plan with a complete pack shows the topographic layer in the plan view and the F7 hike screen; outside coverage the fallback and honest note appear.
- AC5 Deleting a pack, a plan or all packs frees the storage; packs are per account; sign-out does not expose them to another account.
- AC6 With no pack, every existing screen behaves exactly as before (planning, catalogue, saved plans, ORS, F7 hike).
- AC7 No background downloads; the F7 background mode is unaffected.
- AC8 Accessibility: all new controls have roles and names (test as in F7-5); copy is hedged and free of guarantee words.
- AC9 Pure domain logic has deterministic tests (tile math known values, corridor on all fixture lines, budgets, eviction, manifests) and the downloader is tested with injected files and network.

## 7. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | GURS terms or rate limits do not allow corridor downloads, or quality at z15-16 is poor | F8-0 first; fallback Model B with OSM-derived tiles; commercial source only with written permission |
| R2 | `UrlTile` offline/cache behaviour on Apple Maps differs from the documentation | F8-0 on a physical iPhone before any UI work |
| R3 | Storage use and iCloud backup of re-downloadable data | budget, backup exclusion (F8-0 check), visible usage |
| R4 | Stale maps look current | pack age shown, "Posodobi", attribution/version recorded |
| R5 | Blank tiles look like a bug | explicit notes and fallbacks (§4.5) |
| R6 | Raster layer replaces Apple map and hides POIs/labels the user expects | explicit layer switch (D2) |
| R7 | Model B hosting and egress cost | decided in D1 with numbers from F8-0 |

## 8. Decisions requiring approval

| # | Decision | Recommendation |
|---|---|---|
| **D1** | Tile source and distribution model | **GURS DTK, device-side corridor download (Model A)**, if F8-0 confirms the terms; else Model B with OSM-derived tiles. Never `tile.openstreetmap.org`. |
| **D2** | Map layer behaviour | Explicit switch "Topografski (brez povezave) / Apple"; the topographic layer is the default during a hike when a complete pack exists. |
| **D3** | Zoom range and corridor | z12–16, 1.5 km buffer (z17 optional); final values from F8-0 measurements. |
| **D4** | Network-state dependency (`expo-network`) for a Wi-Fi-only option and an "offline" indicator | Add only if F8-0 shows it is cheap; otherwise confirmation prompt with the size estimate only. |
| **D5** | Storage budget | 500 MB total, 120 MB per pack, free-space margin 1 GB. |
| **D6** | Include the forecast snapshot and checklist copy in the pack | Yes, as a late phase (F8-5), always timestamped. |
| **D7** | Pack scope | One pack per saved plan (corridor); no whole-region download in v1. |
| **D8** | Vector/MapLibre migration | Not in F8; revisit with a spike before F10 (3D terrain). |
| **D9** | PR structure | F8-0 spike throwaway; F8-1 and F8-2 own PRs; F8-3+F8-4 one draft feature PR until the iPhone review; F8-5 own PR. |

## 9. Out of scope

Whole-country downloads, offline routing (ORS needs the network), offline search/geocoding, vector basemap migration, 3D/terrain offline (F10), background downloading, sharing packs between users, social features, any backend or database not already approved.

## 10. Documentation to update at implementation

ROADMAP and NEXT_STEPS (status), ARCHITECTURE (offline layer, storage), TESTING, API_CONTRACT only if Model B hosting adds files, a verification document per phase, the credits/attribution text.
