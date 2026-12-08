# F6C verification

## Phase C5 — Map exploration (2026-12-08)

Spec: [F6C](../product/F6C_CATALOGUE_DISCOVERY.md) §25. **Merged as PR #28 after the user's iPhone review ("C5 works as expected on my iPhone", 2026-12-08), merge commit `5ecde0e`.** The user reported the feature as a whole; individual cases of the plan below were not itemised. Branch `feat/f6c-c5-map-exploration`.
iPhone steps: [F6C_C5_IPHONE.md](F6C_C5_IPHONE.md). C4 is merged (`47d8bda`) on the user's approval; no individual iPhone case of C4 is recorded as passed; for C5 the user reported that it works as expected on the iPhone (overall, not per case). C6 is not started. Nothing is deployed.

### What was verified (Jest and unit tests only)

| Behaviour | Evidence |
|---|---|
| Clustering: every route in exactly one marker at every zoom, merges when zoomed out, splits when zoomed in, one pin per route when close, viewport-limited, deterministic, region framing | `f6c-map-cluster.test.ts` (over the committed 118 routes) |
| List ⇄ map keep one search/filter state and the same results | `DiscoverMap.ui.test.tsx` |
| Map shows each browsable route exactly once; held routes absent unless searched, then with their caution | `DiscoverMap.ui.test.tsx` |
| Cluster tap zooms and splits; pin tap previews (Nepregledano, difficulty, measured figures, no time, line drawn), heart saves, Details opens | `DiscoverMap.ui.test.tsx` |
| Near me: no location call until the button is pressed; a fix filters by radius, sorts nearest, labels rows; radius change; denied, blocked, outside, timeout explained; chip removal restores | `DiscoverMap.ui.test.tsx`, `discover-data.test.ts` |
| Offline: map from the device cache with the base-map note; an inactive screen releases the native map | `DiscoverMap.ui.test.tsx` |
| Personalised: F5P reason in the preview | `DiscoverMap.ui.test.tsx` |
| Real `App`: Home → Raziskuj → map → search → pin → Details → back to the same map and preview; Domov stays selected | `CatalogueApp.ui.test.tsx` |
| All earlier behaviour | the full pre-existing suites pass |

### Commands run and results (C5)

| Command | Result |
|---|---|
| `npm run verify` | **exit 0**: grpc:check, trails:check, `catalogue:check ok — 124 files`, typecheck ×3, 43 tooling, 111 API, **98 mobile unit** (was 97), **219 mobile UI** (was 208), **212 shared** (was 207), API build |

### Not verified (C5)

- **Everything native**: the real `MapView`, marker rendering and tap handling, pinch-zoom smoothness with up to 118 markers, cluster feel, the iOS permission prompt, the user dot, memory with several maps in the stack. Jest mocks the map and the location module.
- Apple Maps behaviour offline (Walkie does not cache tiles).
- Whether the pin colours and the preview card are understandable and uncluttered.

---

## Phase C4 — Home & Discover (2026-12-08)

Spec: [F6C](../product/F6C_CATALOGUE_DISCOVERY.md) §24. **Merged as PR #27 on the user's approval (2026-12-08), merge commit `47d8bda`.** The user approved the merge; no individual case of the [iPhone plan](F6C_C4_IPHONE.md) was reported, so none is recorded here as passed. Branch `feat/f6c-c4-home-discover`.
iPhone steps: [F6C_C4_IPHONE.md](F6C_C4_IPHONE.md). C3 is merged (`8c89652`) and iPhone-approved. C5–C6 are not started. Nothing is deployed.

### What was verified

| Behaviour | Evidence |
|---|---|
| Collections obey their stated rule, contain no held route, and a collection opens Raziskuj on exactly its routes | `f6c-collections.test.ts`, `discover-data.test.ts` (over the committed 118 routes) |
| Raziskuj: browsing hides held routes, text search finds them with their caution, toggle shows them | `Discover.ui.test.tsx` |
| Filters (area, difficulty, length, measured ascent, destination, loop, region), removable chips, count, "n routes without elevation hidden" note, clear | `Discover.ui.test.tsx`, `discover-data.test.ts` |
| Sorts: shortest, longest, least/most ascent, name, recommended (F5P); no time sort or filter | `Discover.ui.test.tsx`, `discover-data.test.ts`, `f6c-collections.test.ts` |
| Rows and rails: unreviewed chip, honest difficulty, measured figures, route trace, no walking time, never "verified" | `Discover.ui.test.tsx`, `CatalogueMobile.ui.test.tsx` |
| Cached / stale / unavailable / loading states with retry | `Discover.ui.test.tsx` |
| Real `App`: Home entry → Raziskuj (area preset) → filter → Details → back keeps the filters → Domov tab selected → collection opens its list | `CatalogueApp.ui.test.tsx` |
| The route trace draws every one of the 118 overviews inside its box | `discover-data.test.ts` |
| Navigation accepts only a known area/collection and a short query | `discover-data.test.ts` |
| All earlier behaviour: the pre-existing UI suite passes (four routes, favourites, planner, onboarding, C3 flows) | full suite |

### Commands run and results (C4)

| Command | Result |
|---|---|
| `npm run typecheck` | clean (one test-only TypeScript error found and fixed on the first `verify`) |
| `npm run verify` | **exit 0**: grpc:check, trails:check, `catalogue:check ok — 124 files`, typecheck ×3, 43 tooling, 111 API, **97 mobile unit** (was 90), **208 mobile UI** (was 198), **207 shared** (was 202), API build |

### Not verified (C4)

- **Anything on a real iPhone**: layout, density, scroll smoothness of the rails and the 100-row list, Dynamic Type, safe areas. The trace uses small rotated Views (≤ 25 per card); whether that stays smooth with ~40 cards on Home is a device question.
- Which collections are useful: they are rules over the data, chosen for plausibility, not tested on users.
- Planner, saved plans and photos for catalogue routes (out of scope), map exploration (C5).

---

## Phase C3 — Mobile catalogue integration (2026-12-08)

Spec: [F6C](../product/F6C_CATALOGUE_DISCOVERY.md) §23. **iPhone-tested and approved by the user (2026-12-08); merged as PR #26, merge commit `8c89652`.** Branch `feat/f6c-c3-mobile-catalogue`.
iPhone steps: [F6C_C3_IPHONE.md](F6C_C3_IPHONE.md). C1 (#24) and C2 (#25) are merged (`3fc325c`, `adbc894`). C4–C6 are not started. Nothing is deployed.

### What was verified

| Behaviour | Evidence |
|---|---|
| Catalogue fetched from the dev endpoint, verified, cached as files, reopened after a restart with no network, an opened route works offline, an unopened one asks for a connection | `CatalogueApp.ui.test.tsx` (real `App`, real provider, shared client and file store; only the network is a fake server serving the committed files) and `catalogue-data.test.ts` |
| First paint from the device cache; calm dated note; "more routes load when a connection is available" | `CatalogueMobile.ui.test.tsx`, `catalogue-data.test.ts` (note rules) |
| The four bundled routes and all existing screens unchanged | the full pre-existing UI suite passes unmodified (184 tests) |
| Home section: at most four ranked routes, all "Nepregledano", no walking time, held routes never recommended but searchable with their reason | `CatalogueMobile.ui.test.tsx` |
| F5P personalisation: a preferred area promotes its routes with the reason; at most three of one area | `CatalogueMobile.ui.test.tsx`, `f6c-catalogue-query.test.ts` |
| Favourites: catalogue ids saved, listed, kept when withdrawn, removable; stored ids validated | `favorites.test.ts`, `CatalogueMobile.ui.test.tsx` |
| Details: states (loading, needs connection, no longer listed, outdated copy), hold notice, no elevation → no ascent or profile, never "verified" | `CatalogueMobile.ui.test.tsx` |
| 3D shows the opened route's own line with an unreviewed caption | `catalogue-data.test.ts`, `CatalogueApp.ui.test.tsx` |
| On-device SHA-256 equals `node:crypto` on the committed index and on all padding boundaries | `f6c-sha256.test.ts` |
| Holds rule and ODbL export | `f6c-catalogue-compose.test.ts`, `f6c-catalogue-release.test.ts`, `catalogue-static.test.ts` |
| Navigation accepts `source: 'catalogue'` and refuses unknown sources | `navigation.test.ts` |

### Release `catalogue/v1/2026-12-06.2` (118 routes, 124 files)

`holds` added to every summary: 15 routes held (road-heavy 6, very-difficult 7, review-flag 2). `catalogue.geojson` added (707 KB, pinned in the manifest).
The previous `.1` release was never published and was removed. The routes, their figures and their `unreviewed` status are otherwise unchanged.

### Commands run and results (C3)

| Command | Result |
|---|---|
| `npx jest --runInBand` (mobile UI), before and after the changes | 184 → **198** pass (14 new), 25 suites |
| `npm run verify` | **exit 0**: grpc:check, trails:check, `catalogue:check ok — 124 files`, typecheck ×3, 43 tooling, **111 API**, **90 mobile unit**, **198 mobile UI**, **202 shared**, API build |

### Not verified (C3)

- ~~Anything on a real iPhone~~ — the user ran the iPhone plan and reported that everything works as expected (2026-12-08). Dynamic Type extremes and other devices were not separately reported.
- A real static host (none exists); the dev endpoint over the tunnel is what the device test uses.
- Planner/preparation for catalogue routes (not built), saved plans with catalogue routes, offline map tiles.
- That the 15 held routes are the right 15: the rule is mechanical and awaits a human reviewer.

---

## Phase C2 — Static catalogue distribution (2026-12-07)

Spec: [F6C](../product/F6C_CATALOGUE_DISCOVERY.md) §22. Branch `feat/f6c-c2-catalogue-distribution` (draft PR, stacked on the C1 PR #24).
Contract: [API_CONTRACT.md](../API_CONTRACT.md#static-catalogue-files--f6c-c2). Hosting and publishing: [CATALOGUE_HOSTING.md](../CATALOGUE_HOSTING.md).
C2 only; C3–C6 are not started. **No mobile screen changed, nothing was deployed, no paid service was created.**

### What C2 delivers

| Item | Where | Tests |
|---|---|---|
| Delivery contract: manifest → index → details, with a SHA-256 for the index in the manifest and for every detail in the index | `schema.ts`, `scripts/catalogue/release.ts` (committed with the C1 follow-ups), `API_CONTRACT.md` | release test pins every detail by hash (committed data) |
| Read-only static serving of the committed files with `Cache-Control` (manifest 300 s revalidate; versioned files immutable), ETag/304, HEAD, 405 for other methods, 404 for anything undocumented (listing, review sheets, traversal, other versions) | `apps/api/src/catalogue/static.ts`, mounted in `app.ts` | `apps/api/test/catalogue-static.test.ts` (9) |
| Transport-agnostic client: sync, integrity and schema checks, atomic install, previous-version fallback, rollback protection, detail cache with LRU budget and pinned routes, outdated-copy fallback, request de-duplication, prefetch | `packages/shared/src/route-catalogue/client.ts` | `f6c-catalogue-client.test.ts` (18) and an end-to-end test against the real HTTP server (stop the server, the client keeps working) |
| On-device search, filters, sorts, nearby and personalised ranking (F5P rules, diversity window) | `packages/shared/src/route-catalogue/query.ts` | `f6c-catalogue-query.test.ts` (13) |
| Size budgets as tests (committed with the C1 follow-ups) | `f6c-catalogue-release.test.ts` | summary, index (raw and gzip projected to 1 000 routes), detail, release, manifest |
| Hosting and publishing procedure; no deployment | `docs/CATALOGUE_HOSTING.md` | n/a |

### C1 follow-ups

They are recorded in the C1 section below ("Phase C1 follow-ups"), with the 118-route release table and the review record [F6C_REVIEW_C1.md](F6C_REVIEW_C1.md).

### Commands run and results (C2)

| Command | Result |
|---|---|
| `npm run typecheck` (api, mobile, shared) | clean |
| `tsx --test` shared | 195 pass (31 new in this phase: 13 query/ranking, 18 client) |
| `tsx --test` API | 110 pass (9 new: static serving, and the client against a real HTTP server) |
| `npm run verify` | **exit 0**: grpc:check, trails:check, `catalogue:check ok — 123 files`, typecheck ×3, 43 tooling, **110 API**, 81 mobile unit, 184 mobile UI, **195 shared**, API build |

The end-to-end test starts the real Express app on a random port, runs the shared client against it (sync, open a route), stops the server, and shows
that a new client with the same cache still serves the catalogue as `stale` with a `NETWORK` error.

### Not verified (C2)

- Any real hosting: no deployment was made, so the `Cache-Control` table was tested only against the dev API, not against Firebase, Cloudflare or GCS.
- The client on a device: it is pure TypeScript with injected `fetch`, storage and hashing; the device adapters (`expo-file-system`, a SHA-256 implementation) belong to C3.
- `rankCatalogue` and `queryCatalogue` on a real profile: unit tests only. Marker clustering (`clusterMarkers`) is not written; it ships with the map in C5.
- Human review, and the provisional walking time on independent routes.

---

## Phase C1 follow-ups (2026-12-07, after the user's C1 review)

Same branch and PR (#24). Review record: [F6C_REVIEW_C1.md](F6C_REVIEW_C1.md). Spec §22.

- Route direction: the name vote also looks for a named place within 600 m. This fixed `Stara Fužina – Pl. Blatce` and exposed three more
  mis-oriented routes that had been published with a church as destination; they are now rejected, not repaired.
- Long-distance stages and educational paths stay only when they stand alone (named ends or a loop): new rejection `long-distance-fragment` (4 relations).
- Home region: municipality from the OSM boundary, region from the Eurostat LAU–NUTS table (212 municipalities, CC BY 4.0); 118 of 118 routes have one.
- Review samples: desk-checked against the live OSM API and the data; **no batch is signed, every route stays `unreviewed`.**
- DC7: acceptance gate for the provisional walking time (`duration-validation.ts`, `npm run catalogue:validate-duration`) with an **empty** reference set.
  The time stays provisional; it has not been validated.
- The index now pins every detail file by SHA-256 (`details`), so a downloaded route can be verified; the 1 000-route size budget was restated from the measurement (spec §12).
- The OSM extraction was re-run from the pinned PBF with the municipality boundaries added; it again produced 951 relations (reproducible).

### Release `catalogue/v1/2026-12-06.1` after the follow-ups (118 routes, 123 files, 1.6 MB)

| | Julijske Alpe | Pohorje–Kozjak | All |
|---|---|---|---|
| Published | 66 | 52 | **118** (was 124) |
| Status | `unreviewed` | `unreviewed` | 118 unreviewed, 0 checked |
| Measured ascent | 62 | 51 | 113 (5 without elevation) |
| Difficulty from `sac_scale` | 54 | 2 | 56 known, **62 `unknown`** |
| Length 1–5 / 5–10 / 10–15 / 15–35 km | 29 / 29 / 4 / 4 | 31 / 15 / 6 / 0 | 60 / 44 / 10 / 4 |
| Destination | peak 46, place 11, lake 3, saddle 3, loop 2, viewpoint 1 | peak 28, church 5, hut 5, place 5, loop 5, saddle 3, lake 1 | peak 74, place 16, loops 7, church 5, hut 5, saddle 6, lake 4, viewpoint 1 |
| Home region (start) | gorenjska 34, goriska 32 | podravska 22, savinjska 17, koroska 13 | 5 regions, all 118 routes |
| Operators | 18 | 9 | 27 |

Funnel: 951 relations → 833 rejected, 118 published. New or changed reasons: `long-distance-fragment` 4, `end-not-destination` 142, `start-not-reachable` 74, `duplicate` 2.

Sizes: manifest 2.2 KB; index 136 KB (39 KB gzip, 1.16 KB per route); per-route details 4–60 KB; whole release 1.6 MB. Projected at 1 000 routes:
index 1.2 MB raw, 330 KB gzip.

### Commands run and results (C1 follow-ups)

| Command | Result |
|---|---|
| `osm_extract.py` (re-run, municipality boundaries added) | 951 relations again; 559 municipality boundaries read, those near the boxes kept |
| `tsx scripts/build-catalogue.ts prepare` | 118 published, 833 rejected (3 min 12 s) |
| `tsx scripts/build-catalogue.ts build` / `check` | 123 files; `catalogue:check ok` |
| `npm run verify` | **exit 0**: grpc:check, trails:check, catalogue:check, typecheck ×3, 43 tooling, 101 API, 81 mobile unit, 184 mobile UI, **164 shared** (was 149), API build |

New tests in this step (15 shared): long-distance stage and fragment rule, village-name orientation, municipality → region (5), the DC7 gate (4), home-region and digest checks over the committed release, size budgets.

### Not verified

- Human review of the samples; the line on a map for any route.
- The provisional walking time on independent routes (DC7): the gate exists, the reference data does not.

---

## Phase C1 — Catalogue data pipeline (2026-12-07)

> The route counts in this section are the original C1 run (124 routes). The follow-up rebuild above supersedes them (118 routes, same sources and checks plus the fixes listed there).

Spec: [F6C](../product/F6C_CATALOGUE_DISCOVERY.md) §21. Branch `feat/f6c-c1-catalogue-pipeline` (draft PR, stacked on the C0 docs PR #23).
Data register and reproduction steps: [data/catalogue/README.md](../../data/catalogue/README.md). C1 only; C2–C6 are not started.
No mobile screen, API endpoint, gRPC wire form or saved-plan format changed.

### Inputs (all outside the repository, pinned)

| Input | Value |
|---|---|
| OSM | Geofabrik `slovenia-latest.osm.pbf`, replication timestamp **2026-12-06T21:21:20Z**, 315 MB; SHA-256 in `data/catalogue/rejections.json` |
| Extraction | `scripts/catalogue/osm_extract.py` (pyosmium 4.3.2), boxes Julijske Alpe 13.30,46.10–14.30,46.60 and Pohorje–Kozjak 14.90,46.30–15.85,46.75 → 951 hiking relations, 22 285 member ways, 13 207 features, 74 926 road ways |
| Elevation | GURS DMV 5 m, quadrants SZ (782 750 344 B) and SV (1 257 171 528 B), SHA-256 pinned in `batches.json` (≈ 2.1 GB, approved) |

### Result: `catalogue/v1/2026-12-06.1` (124 routes, 129 files, 1.9 MB)

| | Julijske Alpe | Pohorje–Kozjak | All |
|---|---|---|---|
| Published (hard checks passed) | 70 | 54 | **124** |
| Status | `unreviewed` (batch sign-off pending) | `unreviewed` | 124 unreviewed, 0 checked |
| Measured ascent / elevation usable | 66 | 53 | 119 (5 without elevation) |
| Difficulty from `sac_scale` | 55 (T1 3, T2–T3 36, T4+ 16) | 2 | 57 known, **67 `unknown`** |
| Length 1–5 / 5–10 / 10–15 / 15–35 km | 32 / 29 / 5 / 4 | 31 / 16 / 7 / 0 | 63 / 45 / 12 / 4 |
| Destination | peak 46, place 11, church 4, lake 3, saddle 3, loop 2, viewpoint 1 | peak 28, church 6, hut 6, place 5, loop 5, saddle 3, lake 1 | peak 74, place 16, church 10, loops 7, hut 6, saddle 6, lake 4, viewpoint 1 |
| Operators (distinct) | 20 | 9 | 29 |

Funnel: 951 relations extracted → 827 rejected, 124 published. Reasons: assembly-branching 160, end-not-destination 137,
incomplete-geometry 130, outside-batch-area 97, no-name 81, start-not-reachable 75, length-out-of-range 45, assembly-gap 25,
outside-slovenia 23, via-ferrata 19, restricted-access 18, road-walk 8, duplicate 4, not-hiking-network 3, self-overlap 2.
Every rejection has its check id and reason in `report.json` and `data/catalogue/rejections.json`.

Quality observations from reading the output (not just the counts):
- Orientation first came out wrong for 10 routes (a descent published under an ascent's name). The published "A – B" name now decides
  the direction; a regression test covers it. One known case remains (`Stara Fužina – Pl. Blatce`, descending), because its
  destination name matches no OSM feature.
- Five routes have no elevation (DMV has no data beyond the border, or a spot-height mismatch beyond 15 m); they show no ascent and no time.
- Two long-distance stages are included (Via Alpina Purple A2, Alpe Adria Trail E26). Whether stages belong is a review decision.
- The review sample is 7 routes (Julijske Alpe) and 6 (Pohorje–Kozjak), see `catalogue/v1/2026-12-06.1/review-<batch>.md`.
  **No human review has been done, so no route is `checked`.**

### Commands run and results

| Command | Result |
|---|---|
| `python3 -m venv /tmp/…/venv && pip install osmium` | pyosmium 4.3.2 |
| `tsx scripts/build-catalogue.ts fetch-pbf` / `fetch-dmv` | Used equivalent `curl` downloads in this session (same URLs, same files); the script versions were not exercised, only type-checked |
| `osm_extract.py` | wrote the extract, 951 relations |
| `tsx scripts/build-catalogue.ts prepare` (3 runs while fixing orientation, gap filling and ordering) | final: 124 published, 827 rejected |
| `tsx scripts/build-catalogue.ts build` / `check` | 129 files; `catalogue:check ok` |
| `npm run verify` | **exit 0** (grpc:check, trails:check, catalogue:check, typecheck ×3, 43 tooling, 101 API, 81 mobile unit, 184 mobile UI, **149 shared**, API build) |

New tests (64 in shared): `f6c-catalogue-core` (22: assembly, simplification, polyline, difficulty, duration, names, spatial, gap filling),
`f6c-catalogue-candidates` (13: every rejection reason, orientation, loops, duplicates), `f6c-catalogue-compose` (12: figures, C8 degradation,
stale samples, orientation, review sample/state), `f6c-dmv` (4: D96/TM to 1 cm against PROJ, ZIP reader, bilinear sampling, local maximum),
`f6c-catalogue-release` (13: synthetic release build, reproducibility, sign-off logic, and 7 checks over the **committed** release).

### Acceptance (spec §14, C1 scope)

| AC | Status |
|---|---|
| AC1 source, licence, snapshot, checks per route | Met (test over every committed route) |
| AC2 deterministic build, `--check` | Met (`catalogue:check` in `verify`) |
| AC3 every rejected relation with its reason | Met (extracted = published + rejected, each once) |
| AC4 no invented figure; nulls stay null | Met for the data (measured only; `estimate` only with measured ascent and flagged provisional) |
| AC5 batch sample, named reviewer | **Sample drawn; review not done** |
| AC6 no excluded source | Met (OSM and GURS only) |
| AC7–AC17 | Not in C1 (API and app phases) |
| AC18 `verify` passes; no new runtime dependency | Met. Build-time only: pyosmium (Python, `scripts/catalogue/requirements.txt`) |

### Not verified

- Human review of the sample, and any on-device behaviour (nothing in the app changed).
- `fetch-pbf` and `fetch-dmv` as scripts (files were fetched with `curl`; SHA-256 checks in the script follow the same pins).
- Route correctness against the ground: automated checks prove structure, not that a path is currently passable.
- The provisional walking time on independent routes (DC7).
