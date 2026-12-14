# F8-0 — Technical feasibility report (offline interactive 3D navigation)

Status: **spike report, 2026-12-10. Throwaway branch `spike/f8-0-offline-3d-feasibility`, draft PR, not to be merged without approval.** Nothing of F8-1…F8-5 is implemented.
Evidence labels used throughout: **[M]** measured by me in this spike (command given), **[S]** from a primary source I read (link), **[I]** inferred, **[?]** not verified (and why).
**No iPhone was available to me: every on-device statement is [I] or [?].** The iPhone protocol is `F8_0_IPHONE_TEST.md`.

## 1. Recommendation

**STAGED (conditional go), decided by an iPhone gate — not a plain go, not a no-go.**

* The offline data pipeline, the 3D rendering style (terrain, draped route, moving marker) and the fallback ladder **work end to end on a desktop Chromium with the network blocked** [M, §5].
  That removes the biggest unknowns that did not need a phone (data licence/size, DEM fidelity, engine API, draping, protocol design).
* The deciding questions — WKWebView/WebGL fps, memory, thermal, battery, bridge speed, background behaviour — have **zero device evidence** [?]. A go on that basis would be an assumption.
* **No native engine can deliver 3D terrain today** (§2), so the only candidate that can meet R-3D on Expo without writing a renderer is the MapLibre GL JS WebView hybrid (candidate **E**). It is the *prime candidate*, not yet the chosen architecture.
* Proposed path: **F8-1 (domain) and F8-2 (storage/downloader) are engine-independent and can start now**; **F8-3/F8-4 (engine integration) wait for the iPhone gate** (§6, floors in §A). If the gate fails, D12 applies (2D first) and 3D is re-evaluated when MapLibre Native ships terrain (§2) or via a native module (D).
* Still open and **not solved by this spike**: a licensed *offline 2D basemap with paths and names* (the spike's 2D is a hillshade only), and a terrain source finer than 30 m for steep Alpine relief (§4).

## 2. Architecture comparison (spec §3.3 candidates)

| Cand. | Offline from device storage | Interactive 3D terrain + draped route | 2D fallback by same engine | Failure isolation | Expo / deps | Verdict |
|---|---|---|---|---|---|---|
| **A** MapKit via `expo-maps` | **Expected no** [I]: tiles/terrain come from Apple's online service; no app-accessible offline region or custom tile source (existing experiment code comments; not tested on a device) | Yes online (iOS 17+, realistic elevation), gesture-only tilt, no programmatic camera | No | In-process | none new | **Dropped** (only a device check could resurrect it) |
| **B** MapLibre Native (`@maplibre/maplibre-react-native` 11.5.2, peer `expo >= 54`) | Yes for 2D: PMTiles via `pmtiles://file://…` [S: [MapLibre Native PMTiles docs, Android](https://maplibre.org/maplibre-native/android/examples/data/PMTiles/)]; offline-pack API does not cover PMTiles | **No. 3D terrain is not released in MapLibre Native**: [style-spec support table](https://maplibre.org/maplibre-style-spec/terrain/) marks it unsupported on Android and iOS; [issue #252](https://github.com/maplibre/maplibre-native/issues/252) is open (updated 2026-11-20); [PR #4190 "Terrain 3D"](https://github.com/maplibre/maplibre-native/pull/4190) is open (updated 2026-12-10); [issue #5036](https://github.com/maplibre/maplibre-native/issues/5036) by the branch lead: "far from production ready" [S, read via `gh` 2026-12-10]. Latest native releases: ios-v7.1.0 (2026-11-25), android-v13.8.0 | Yes | In-process (a native crash takes the app and F7 tracking down) | new native module, dev-build rebuild | **Not usable for 3D now.** Strong 2D candidate; watch #4190 |
| **C** Mapbox (`@rnmapbox/maps` 10.3.19) | Offline packs exist, but [Mapbox terms forbid preloaded/bundled/redistributed offline data; data must be fetched from Mapbox servers; tile-pack cap 750](https://docs.mapbox.com/ios/maps/guides/offline/concepts/) [S] | Yes (native terrain) | Yes | In-process | token + account, proprietary, usage pricing | **Rejected**: data cannot be our own licensed/local packs; conflicts with spec principle 1 and AC1 |
| **D** Custom renderer / native module | By construction | Possible, large effort (heightmap mesh, draping, camera, tiles, memory) | Own work | In-process unless isolated | native code | **Last resort** if E fails the gate |
| **E** Hybrid: **MapLibre GL JS 5.24.1 in a `react-native-webview` 14.0.1 WKWebView**, tiles served from RN via a message bridge | **Yes, proven on desktop** [M]: page loads with zero network requests; every tile read from local files through a `walkie://` protocol | **Yes** [M]: `raster-dem` terrain (Terrarium), hillshade, route and walked line draped, marker moves | **Yes** (same page: terrain off, pitch 0) | **Better than in-process** [I]: WKWebView renders in a separate WebContent process; a WebGL/memory kill terminates the page, not the app (`onContentProcessDidTerminate` is wired to the fallback). Needs a device test | `react-native-webview` (Expo-pinned, native → EAS rebuild); `maplibre-gl` BSD-3 inlined, no network | **Prime candidate. Conditional on the iPhone gate** |
| **F** MapKit raster overlay (`react-native-maps` `LocalTile`) | `AIRMapLocalTile*` exists in the iOS source of the installed 1.29.11 [M: file listing] | No | 2D only | In-process | none | Possible 2D layer *next to* E; not built (needs a basemap raster set first) |

Why E is not already "chosen": it is a WebGL page, so fps/memory/thermal on an iPhone are the whole risk, and **hybrid means two engines** if 2D is ever MapKit/MapLibre Native (spec R6).
The spike also built the engine-independent last rung (§3): a native line-only canvas that does not need the WebView.

## 3. What was built (all under `apps/mobile/src/offline-spike/`, deletable as a unit)

| File | Purpose |
|---|---|
| `tiles.ts`, `pack.ts`, `pack-downloader.ts` | Pure tile math, corridor planning, pack manifest, and a **minimal** foreground fetcher with injected I/O (resume, retry/backoff, `Retry-After`, PNG validation, manifest written last/atomically). *Spike-only; not the F8-2 downloader.* |
| `native-pack-files.ts` | expo-file-system adapter (`Paths.document/walkie-spike-f8/…`) |
| `viewer-page.ts`, `protocol.ts` | The self-contained MapLibre page and the validated RN↔WebView message protocol |
| `fixture-route.ts`, `replay.ts` | Real committed verified-trail geometry (Storžič, Lovrenška jezera) + seeded walker; replay through a **private** copy of the pure F7 engine (`stepHike`/`viewOf`) |
| `view-mode.ts`, `LineOnlyCanvas.tsx`, `OfflineSpikeScreen.tsx` | Fallback ladder (3D → 2D → line-only), native line canvas, dev screen with HUD, replay, forced failures |
| `scripts/f8-spike/*` | Viewer asset generator; Node pack builder (measurements); desktop offline verification harness |

Reached only in `__DEV__` from the existing 3D preview (one extra button in `NavigationPreviewScreen`). The fixtures are *synthetic fixes around real geometry*; a real recorded F7 hike can be replayed through `replayFrames` once exported (not done: none is committed).

**Isolation from F7 (requirement 6).** (1) `offline-spike-isolation.test.ts` fails if any spike file imports the F7 controller, provider, store, files, background task, location, keep-awake or task-manager modules; (2) replay runs on deep-frozen inputs and cannot touch a caller's engine state (tested); (3) the WebView receives only display data and its messages are validated (`parseViewerEvent`), and it can never call into F7; (4) the screen starts no tracking and requests no permission. The one edit outside the directory is the dev-only button.

## 4. Terrain data: source, licence, format, size, quality

| Source | Licence / permission | Format | Resolution (Slovenia) | Verdict |
|---|---|---|---|---|
| **Terrain Tiles (Mapzen) on AWS Open Data**, `elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` | [AWS registry entry](https://github.com/awslabs/open-data-registry/blob/main/datasets/terrain-tiles.yaml): public dataset, licence = [attribution document](https://github.com/tilezen/joerd/blob/master/docs/attribution.md): attribution **required** (here "Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers", SRTM/USGS) [S]. No key. **Not verified: whether a production app doing bulk per-user corridor downloads is acceptable; no rate limit is documented** [?] | 256 px PNG, Terrarium RGB encoding, z0–15 | Slovenia = **EU-DEM 30 m** (listed for Slovenia in [data-sources](https://github.com/tilezen/joerd/blob/master/docs/data-sources.md)); above z12 only oversampled | **Good enough to prove the pipeline, probably too coarse for steep Alpine terrain** |
| **Copernicus DEM GLO-30** | Free licence incl. commercial use; attribution notice required, modified-data notice required [S: [licence PDF](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) as quoted in search results; I did not read the full text] | GeoTIFF (we would tile it ourselves) | 30 m | Same fidelity as above; gives a clean licence if Walkie hosts its own tiles |
| **GURS lidar DMR (1 m) / DTK** | GURS data are public information under **CC BY 4.0** [S: [GURS access page](https://www.e-prostor.gov.si/en/access-to-geodetic-data/)]. **DMR-specific licence/format/endpoint [?]**: the metadata record for the DMR was not retrieved, and **every request to `ipi.eprostor.gov.si` from my environment returned HTTP 407 (egress blocked), so no GURS service was verified** | likely ASCII/GeoTIFF per 1 km sheet [?] | 1 m (lidar) — best candidate for real Alpine detail | **Must be probed from your machine** (commands in §8). Production would resample to Terrarium tiles ourselves |
| OSM-based 2D basemap | ODbL; OSMF tile servers forbid offline use (spec §3.1); Protomaps PMTiles route unverified | PMTiles (vector) | n/a | **Unsolved in this spike** |

**Measured pack sizes [M]** (`npx tsx scripts/f8-spike/build-pack.ts <route> <dir> 1500 8-14`, real downloads, 1.5 km corridor):

| Route | Length | Tiles z8–14 | Size z8–14 | Tiles z8–12 | ≈ Size z8–12 |
|---|---|---|---|---|---|
| Storžič (Alps; summit ≈ 2132 m by published height) | 3.5 km | 21 | **2.63 MB** | 8 | ≈ 1.1 MB |
| Lovrenška jezera (Pohorje) | 10.2 km | 49 | **5.56 MB** | 10 | ≈ 1.3 MB |
| Measurement-only line Mojstrana→Triglav (a straight line between two real points; **not a route**) | 11.8 km | 56 | **6.85 MB** | 10 | ≈ 1.4 MB |

Average ≈ 110–122 KiB per Terrarium PNG tile; z13–14 are 58–80 % of the bytes and add only oversampled data over a 30 m DEM. **Terrain is a small part of a pack; D5's provisional 120 MB per pack is not threatened by terrain**
(a 2D basemap and imagery would dominate; not measured). A finer DEM (e.g. 5 m lidar-derived) would multiply the byte count for the same corridor — to be measured in F8-0b/F8-2 with GURS data.

**Fidelity [M, desktop engine decoding the offline tiles].** Against the repository's *verified* trail elevations (Lovrenška jezera, 61 samples along the line): DEM mean absolute error **5–12 m, max 18–38 m** (value depends on the DEM zoom the engine had loaded; start 483 m vs 482.4 m, end 1523 m vs 1524 m).
Storžič summit: DEM **2068–2070 m vs the published 2132 m (−62…−64 m; the 2132 m is general knowledge, the repository holds no elevation for this trail: its elevation status is `pending`)**: a 30 m DEM flattens steep summits. The renders also show **terracing on steep slopes** (integer-metre source quantised over a 30 m grid), visible in `f8-0/storzic-3d-fit.jpg`. For hiking use this is acceptable context, not a substitute for the hiker's judgement; the on-screen limits text says so.

**Backup/free space.** `Paths.availableDiskSpace` exists and is used. **`expo-file-system` has no "exclude from iCloud backup" API** [M: searched the package]: large re-downloadable packs would be backed up (risk R8) unless Walkie adds a tiny native module/config or stores packs in a purgeable location. Open item for F8-2.
Download permission/time: 126 tiles over three routes took 1.4–2.4 s each from this machine; no throttling seen [M]; the production policy is still [?].

## 5. Prototype results

### 5.1 Automated, no device [M]

Command: `F8_TOOLS=/tmp/f8-tools F8_CHROME=<chromium> npx tsx scripts/f8-spike/verify-viewer.ts <route> <packDir> <outDir>` (Playwright-core in a scratch directory, not a repo dependency; software-GL Chromium 159, context **`offline: true`**, every non-`file:`/`data:`/`blob:` request recorded and required to be empty).

| Check | Lovrenška jezera | Storžič |
|---|---|---|
| Page ready, **external requests = 0** | pass | pass |
| Tiles served from local pack through the bridge | 12 | 24 |
| 3D terrain active; DEM elevation at start/end (÷ exaggeration) | 483 / 1523 m (verified 482.4 / 1524) | 1128 / 2070 m |
| Route layer rendered (query rendered features) and visibly draped (screenshots) | pass | pass |
| Marker follows 40+ replayed F7-engine frames; last marker = last frame | pass | pass |
| Walked line follows `alongMeters` | pass | pass |
| 3D → 2D: terrain off, pitch 0; back to 3D | pass | pass |
| Missing tile → `tile-miss` event | pass | pass |
| Forced WebGL context loss → `context-lost` event | pass | pass |
| Page sends no malformed messages (harness fails on any rejected message); the validator itself is unit-tested, not exercised here | pass | pass |

Screenshots (50 % JPEG): `f8-0/lovrenska-jezera-3d.jpg` (draped route + marker), `f8-0/storzic-3d-fit.jpg` (Alpine terrain, draped route), `f8-0/storzic-2d.jpg` (2D fallback).
**FPS in this harness (software GL, 1.7–30 fps with a 30 fps cap) says nothing about an iPhone.**

Findings from the desktop work that change the design: (1) fit-to-route framing ignores terrain — a route behind a ridge or off-screen; the page now views from behind the start along the route (bearing start→end), pitch 50, and still needs real camera logic; (2) native **circle layers drifted visibly off the draped route** on steep terrain, so the position marker is a *draped polygon* (constant screen radius, recomputed on zoom) — trade-off: it is foreshortened at high pitch; (3) MapLibre advises separate sources for terrain and hillshade (two bridge reads per tile); (4) `queryTerrainElevation` returns the exaggerated height.

### 5.2 Unit/UI tests [M]

`npm run verify` (grpc:check, trails:check, catalogue:check, typecheck, `test:dev`, `npm test`, `build:api`) → **exit 0** on this branch. Passed in the first full run (before the review fixes): `test:dev` 43, `@walkie/api` 116, `@walkie/mobile` unit **220** and UI (jest) **263**, `@walkie/shared` 343; 0 failures. New spike tests: `offline-spike-{tiles,view-mode,pack,protocol,isolation}.test.ts` (34 tests: tile math checked against an independent implementation, corridor coverage, downloader failure/resume/retry/corruption/cancel, mode policy for every §4.1 trigger, message validation, F7 isolation) and `OfflineSpike.ui.test.tsx` (5 tests: line-only without pack, 3D with pack, tile bridge, forced failures, manual re-enable, malformed messages).
One test expectation of mine was wrong at first (tile indices written from memory); I replaced them with values from an independent calculation, not by weakening an assertion.

After the review fixes `npm run verify` was re-run: **exit 0** (test:dev 43, api 116, mobile unit 222, mobile UI 265, shared 343; the spike now has 36 unit + 7 UI tests).

### 5.4 Independent review (fresh agent, read-only) and what I changed

Findings fixed in the follow-up commit: crash-loop flag was never cleared on a clean close (T9 would have passed after any exit) — now removed on unmount, UI-tested both ways; the page's initial mode/position was never pushed after `ready` (2D start would still show 3D, remount lost the marker) — now pushed on `ready` and queued in the page until `load`; one tile miss latched 2D even for tiles outside the corridor, which the mesh requests normally — only manifest-listed tiles latch now; isolation test did not catch multi-line imports and one test could not fail — scanner rewritten, tautology removed; tile writes are now temp+move; `Retry-After` capped at 60 s; empty plan rejected; manifest validated (`parseManifest`); download is cancelled on unmount; the page has a strict CSP (`connect-src blob: data:` — enforced "local files only"); speed labels fixed (x5/x10/x60); harness now fails on missing tile-miss/walked/2D/engine-error.
Not changed: the report's stated limit that the isolation claim rests on a static scan plus code inspection, not on a runtime sandbox.

### 5.3 What cannot be known without the iPhone [?]

WKWebView loading a ~1.1 MB inline page and a blob worker; WebGL2 availability and fps; the base64 `injectJavaScript` bridge cost per tile (`bridge … ms avg` in the HUD); memory of app + WebContent; thermal state over 30 min; battery per 30 min; background/lock-screen behaviour; whether a content-process kill really leaves the app and F7 alive; VoiceOver. The spike screen measures what it can (page-side fps and worst frame, tile counts, bridge latency, tile misses); memory/thermal need Xcode.

## A. Proposed numeric floors (to be confirmed or changed by the iPhone baseline)

All are **proposals**; D10 sets the final values from your measurements. Reference device = your iPhone (model/iOS to be recorded; set "minimum device" as the oldest model that passes).

| Metric | Proposed floor / target | How measured |
|---|---|---|
| Frame rate in 3D (rotate, zoom, replay) | median **≥ 30 fps**, p5 ≥ 20; fallback if **< 15 fps for 6 s** (as implemented in the spike) | HUD (page rAF) + Xcode Metal/Core Animation |
| Time to first 3D frame (viewer start → `ready`) | ≤ 4 s warm, ≤ 8 s after cold start | log timestamps |
| Tile bridge latency | avg ≤ 25 ms, p95 ≤ 80 ms | HUD `bridge ms avg` |
| Memory (app + WebContent) | peak ≤ **500 MB**, no jetsam in 30 min | Xcode Memory gauge / Instruments |
| Thermal | `thermalState` ≤ *fair* for 30 min at 25 °C; **fallback at *serious*** | Xcode Energy gauge |
| Battery | 3D ≤ **+6 percentage points per 30 min** vs the F7 2D screen at 50 % brightness; 3D not default in a hike if above | manual protocol in the iPhone doc |
| Terrain pack | ≤ 8 MB per typical plan at 30 m source (measured 2.6–6.9 MB at z8–14, 1.5 km buffer) | `build-pack.ts` |
| Fallback | any §4.1 trigger → 2D or line-only in **< 1 s**, with notice, F7 untouched | iPhone T6–T9 |

## 6. Remaining risks (ordered)

1. **iPhone performance/thermal/battery of WebGL terrain** — unknown; decides E. Mitigation: gate before F8-3/F8-4; D if it fails.
2. **WKWebView specifics**: inline page size, blob worker, WebGL context loss when backgrounded, content-process termination semantics, no thermal/memory API from the page (a small native module may be needed for thermal state; `AppState` `memoryWarning` is already used).
3. **No licensed offline 2D basemap** (paths, names) — not solved; GURS DTK/Protomaps unverified. Without it, "2D fallback" is hillshade + route only.
4. **Terrain fidelity**: 30 m EU-DEM flattens Alpine summits (−64 m on Storžič) and shows terracing; GURS lidar needs a verified licence/format and a tiling pipeline, and will increase pack size.
5. **Terrain Tiles redistribution/rate terms** for production-scale download unverified; Walkie-hosted regional packs (Model B) avoid it but need hosting and a build pipeline.
6. **iCloud backup exclusion** needs native code (R8).
7. **Two engines** if 2D is later native (R6) vs keeping 2D inside the same page (current spike).
8. Dependency/maintenance: MapLibre GL JS major versions move fast (6.x is ESM-only with a separate worker; the spike pins 5.24.1 UMD); `react-native-webview` is an Expo-pinned dependency but the generated 1 MB asset must come from a build step, not from git.
9. Cold start fully offline needs a Release/preview build (Metro is not reachable offline in a development build); not testable in this spike.
10. The replay uses synthetic noise on real geometry; real hikes (GPS jitter, off-route) may stress the marker/walked line differently.

## 7. Dependencies added (AGENTS.md rule 14)

| Dependency | Where | Purpose / impact |
|---|---|---|
| `react-native-webview` 14.0.1 (Expo-bundled version, `expo/bundledNativeModules.json`) | `apps/mobile` dependencies | Hosts the WebGL terrain page. **Native module → a new EAS development build is required.** |
| `maplibre-gl` 5.24.1 (BSD-3-Clause) | `apps/mobile` devDependencies | Source of the inlined page script (built by `scripts/f8-spike/build-viewer-assets.mjs` into a git-ignored file; not bundled twice). Its licence notice must ship in F8 credits |
| `playwright-core` | **not** a repo dependency; scratch dir `/tmp/f8-tools` | Desktop verification harness only |

If the spike is rejected, revert `apps/mobile/package.json`, `package-lock.json`, the `.gitignore` line and delete `offline-spike/`, `scripts/f8-spike/`, the tests and this report's screenshots.

## 8. Commands for you (things I could not do)

```sh
# GURS (blocked from my environment, HTTP 407): record status, size, licence/terms and the tile matrix
curl -sS -m 30 -o /tmp/gurs-wmts.xml -w '%{http_code} %{size_download}\n' 'https://ipi.eprostor.gov.si/wmts-si-gurs-dts/wmts?SERVICE=WMTS&REQUEST=GetCapabilities'
grep -io 'accessconstraints[^<]*<[^>]*>[^<]*\|fees[^<]*<[^>]*>[^<]*' /tmp/gurs-wmts.xml | head
# the DMR (lidar) metadata record, to read licence and download format:  https://eprostor.gov.si/imps/ (search "DMR")
```

## 9. Proposed updates to the open decisions (for your approval; the spec is not edited by this PR)

| # | Proposal |
|---|---|
| D1 | **Prime candidate: E (MapLibre GL JS in WKWebView, tiles via the RN bridge)**, gated by the iPhone test; B for 2D only after terrain ships natively; A and C dropped. Terrain data: **Walkie-hosted regional packs** built from a licensed DEM (Copernicus GLO-30 now, GURS lidar if its terms allow) — not the AWS tiles at runtime. Basemap: undecided |
| D3 | Terrain z8–z12 for a 30 m DEM (z13–14 add oversampled bytes only); corridor 1.5 km stays; final after the DEM decision |
| D4 | `expo-network` not needed for the spike; decide in F8-2 |
| D5 | Terrain does not endanger 120 MB/pack; budget decided once the basemap is sized |
| D10 | Floors in §A pending your iPhone numbers; record the reference model |
| D12 | **Do not stage yet.** Decide after the iPhone gate: pass → F8-3/F8-4 with E; fail → 2D first (staged) and re-evaluate native terrain |
