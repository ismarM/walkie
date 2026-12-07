# Catalogue data (F6C) — sources, register and how to reproduce

The Walkie route catalogue is **generated** from OpenStreetMap hiking relations and the Slovenian national height
model. This directory holds the small, reviewable inputs; the large raw datasets stay **outside** Git.
Specification: [F6C spec](../../docs/product/F6C_CATALOGUE_DISCOVERY.md). Verification:
[F6C verification](../../docs/testing/F6C_VERIFICATION.md). Evidence for the choices: [C0 study](../../docs/testing/F6C_SOURCE_STUDY.md).

| Path | Content | Committed |
|---|---|---|
| `batches.json` | Pilot areas (editorial polygons), batches, thresholds, review rules, release revision, DEM description and pinned ZIP checksums | yes |
| `sources/<batch>.json.gz` | For every **published** route: the relation, its member ways, nearby features, the road/place evidence for the start and end, and the DMV elevation samples. This is everything `build` needs, so the release can be rebuilt offline | yes |
| `municipality-regions.json` | The 212 Slovenian municipalities with their statistical region (Eurostat LAU–NUTS table, CC BY 4.0); built by `scripts/catalogue/municipality_regions.py` | yes |
| `validation/duration-reference.json` | Independent reference times for validating the provisional walking time (empty until an approved source is chosen) | yes |
| `rejections.json` | Every relation that was **not** published, with the failed check and the reason; plus the PBF file name and SHA-256 and the funnel counts | yes |
| `reviews/<batch>.json` | A human batch sign-off (absent until a reviewer signs) | yes, when signed |
| `../../catalogue/v1/` | The generated release: `manifest.json`, `<version>/index.json`, `<version>/routes/<id>.json`, `<version>/report.json`, `<version>/review-<batch>.md` | yes |
| `~/.cache/walkie-catalogue/osm/` | `slovenia-latest.osm.pbf` (≈ 315 MB) and the raw extract (≈ 60 MB gz) | **no** |
| `~/.cache/walkie-catalogue/dmv/` | GURS DMV 5 m quadrant ZIPs (≈ 2.1 GB for the pilot areas) and a sheet index | **no** |

Set `WALKIE_CATALOGUE_CACHE` to use another cache directory.

## Reproduce

Prerequisites: Node 24.22.2 (`.nvmrc`), `npm install --include=dev`, Python 3.10+ with `pyosmium`:

```sh
python3 -m venv .venv-catalogue && .venv-catalogue/bin/pip install -r scripts/catalogue/requirements.txt
```

Manual steps (network, large files):

```sh
npx tsx scripts/build-catalogue.ts fetch-pbf     # Geofabrik slovenia-latest.osm.pbf
npx tsx scripts/build-catalogue.ts fetch-dmv     # GURS DMV 5 m, quadrants SZ + SV; SHA-256 is verified against batches.json
npx tsx scripts/build-catalogue.ts extract       # PBF -> raw extract (pyosmium): relations touching a batch box, features, roads, municipality boundaries
npx tsx scripts/build-catalogue.ts prepare       # evaluate, de-duplicate, sample elevation -> sources/ and rejections.json
npx tsx scripts/build-catalogue.ts build         # sources -> catalogue/v1/<version>/   (offline)
```

`npm run catalogue:build` and `npm run catalogue:check` run the offline step. `check` is part of `npm run verify` and fails
when the committed release is not the exact build of the committed sources, reviews and rejections.

**Reproducibility.** `slovenia-latest.osm.pbf` changes daily and Geofabrik does not keep old files, so the PBF is pinned by
its SHA-256 (in `rejections.json`) and the durable record is the committed `sources/`. A later `prepare` on a newer PBF produces a
new release (a new `osmBase`), reviewed as a diff. The build has no clock, no network and no randomness.

## What "published" means in this release

A route is published only when it passed every hard check of spec §5.3 (C1–C6, C10, C11): a named, continuous, non-branching OSM
hiking relation that starts in Slovenia, is 1–35 km, has no via ferrata, restricted access, road walking or self-overlap, **and**
is a standalone hike (a reachable start and a real destination or a loop). Soft checks (C7 difficulty tags, C8 elevation, C9 age) do
not remove a route; they remove the figure they protect and say so in the route's `checks`.

`status` is `unreviewed` until a named person signs the seeded sample of the batch (`reviews/<batch>.json`, template in
`catalogue/v1/<version>/review-<batch>.md`). It is never set by the build alone. Neither level means safe, open, currently
passable or suitable for the user.

## Licences and attribution

- **Geometry, names, tags, places, difficulty tags:** © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  `sources/`, `rejections.json` and `catalogue/v1/` are derived databases and stay under ODbL with this attribution. Every route
  record carries it; the app must show it wherever catalogue data appears. The share-alike offer of the served dataset is decision DC12 (the single-file export is still open).
- **Elevation:** Geodetska uprava RS, Digitalni model višin DMV 5 m (2007–2016), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
  (GURS General Terms 2020). Only values sampled along routes are committed, never the grids.
- **Statistical region of each route's start:** the municipality comes from the OSM boundary (ODbL); its region from the Eurostat LAU–NUTS correspondence table (© European Union – Eurostat, CC BY 4.0, `municipality-regions.json`, rebuilt with `scripts/catalogue/municipality_regions.py` from `EU-27-LAU-2023-NUTS-2021.xlsx`, SHA-256 recorded in the file). A start outside every known Slovenian municipality gets no region.
- **Area polygons, templates, thresholds:** the project's own work (proposed CC BY 4.0).
- **Provisional walking time:** DIN 33466 × 0.75, a calibration against published Slovenian times (C0 study §3). Not validated on independent routes; never shown as a published time.

Pinned DMV files (SHA-256, from `batches.json`): `DMV0050_SZ.ZIP` 782 750 344 bytes `6338a1d0…5711b6`, `DMV0050_SV.ZIP` 1 257 171 528 bytes `1e4c2115…2b0e9`.

## Known limitations

- The two area polygons are **approximate editorial outlines**, not official delineations; a route near a border may carry the wrong area.
- `homeRegion` comes from the Eurostat LAU–NUTS table (2023 municipalities); a municipality created or renamed later would get no region until the table is refreshed.
- Pohorje routes almost never carry `sac_scale`; their difficulty is `unknown` rather than guessed.
- The DMV 5 m model dates from 2007–2016 aerial imagery; a short gap with no data is interpolated only up to 100 m and ≤ 5 % of a line, otherwise the route has no elevation.
