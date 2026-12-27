# Verified trails — source register (F6)

Each directory holds the committed, reviewable sources of one verified trail. The app never calls
these services; `npm run trails:build` turns the sources into
`packages/shared/src/trail/data/<routeId>.ts`, and `npm run trails:check` (part of `npm run verify`)
fails when the committed output is not the exact build of these sources.

| File | Content |
|---|---|
| `config.json` | Curation: pinned OSM relation and version, published itinerary, trailhead (and whether to trim at it), destination (point or area), key points, points the line must avoid, spot heights, elevation status, thresholds, review note |
| `overpass.json` | Pinned OSM data (`out geom meta`) for the relation and every referenced element |
| `elevation.json` | DEM samples on the 25 m densified line (only when elevation is verified) |

Refresh (manual curation, network): `npx tsx scripts/build-trails.ts --fetch-osm <id>` and
`--fetch-elevation <id>`. For a GURS dataset the second command reads the sheets that the catalogue build has already
downloaded to `~/.cache/walkie-catalogue/dmv`; it makes no request. A changed relation version fails the build until the config is re-reviewed.

Definition of "verified": [F6 spec §4](../../docs/product/F6_VERIFIED_GPX.md#4-what-verified-means).
Evidence: [F6a source investigation](../../docs/testing/F6A_SOURCE_INVESTIGATION.md). Verification never
means safe, open, currently passable or officially endorsed.

## Licences

- **Geometry:** © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). `overpass.json`
  files and the generated trail modules are derived databases and stay under ODbL with this attribution, which the app
  shows in Route Details and 3D.
- **Elevation (Lovrenška):** EU-DEM v1.1 (25 m) via [OpenTopoData](https://www.opentopodata.org/datasets/eudem/).
  "Produced using Copernicus data and information funded by the European Union – EU-DEM layers."
  [Copernicus data policy](https://land.copernicus.eu/en/data-policy).
- **Elevation (Storžič):** "Geodetska uprava RS, Digitalni model višin DMV 5 m (2007–2016), CC BY 4.0"
  ([licence](https://creativecommons.org/licenses/by/4.0/)). Only the 257 samples on the line are committed, not the model.

## Register

| Route | Version | Source (pinned) | Itinerary verified against | Elevation | Review |
|---|---|---|---|---|---|
| `lovrenska-jezera` | 1 | [OSM relation 1675080](https://www.openstreetmap.org/relation/1675080) v13 (2024-04-05); destination area [relation 2346714](https://www.openstreetmap.org/relation/2346714) | [Hribi.net, pohodnik38](https://www.hribi.net/izlet/lovrenc_na_pohorju_lovrenska_jezera/4/514/4912) | Verified: EU-DEM 25 m, retrieved 2026-12-06; ascent 1 053 m vs 1 050 m published; spot heights 482/493, 1165/1165, 1388/1391 m | 2026-12-06, desk review (AI-assisted), trimmed 504 m at the published trailhead (D11) |
| `storzic` | 2 | [OSM relation 16114976](https://www.openstreetmap.org/relation/16114976) v2 (2024-04-05), operator PD Tržič | [Hribi.net, čez Škarjev rob](https://www.hribi.net/izlet/dom_pod_storzicem_storzic_cez_skarjev_rob/3/85/229) | Verified: GURS DMV 5 m, sampled 2026-12-27; ascent 1 010 m vs 1 015 m published; summit 2130/2132 m. (Version 1 had no heights: 25/90 m models put the summit 66–77 m too low.) | 2026-12-06, desk review (AI-assisted); heights added 2026-12-27 |

Not verified (no trail bundled): **Ojstrica** — start section unresolved (D15: field/photo check of the waymarked
footpath); **Piramida** — no specific published itinerary (D16: editorial choice + own dated recording).

Every check result (V1–V9) is stored inside the generated trail module (`checks`) and shown in the app.
