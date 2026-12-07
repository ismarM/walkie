# F6C verification

## Phase C1 — Catalogue data pipeline (2026-12-07)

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
