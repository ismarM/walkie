# F8 — map-data sources (terrain and basemap evaluated separately)

Status: **research, 2026-12-10. Nothing here is approved for production.** Every source in `packages/shared/src/offline/registry.ts` carries `offline.status` (`permitted` | `unverified` | `forbidden`);
a test fails if any is flipped to `permitted` without this document being updated. Pack code is independent of provider and renderer: a source is data (`LayerSource`), tiles are addressed `layerKey/z/x/y`.
Legend: **VERIFIED** = primary source read; **UNVERIFIED** = secondary/snippet; **NOT REACHABLE** = fetch failed. Page text was relayed by a fetch tool (summarised), raw bytes only where stated.

## Decision summary (proposal, needs your approval; D1 data part)

| Need | Proposed source | Why | Blocking question |
|---|---|---|---|
| **Terrain** | **Mapterhorn** terrain (Terrarium, 512 px WebP, PMTiles), which over Slovenia is built from **ARSO 1 m lidar DMR, CC BY 4.0**; Walkie hosts its own extracts | Real Alpine detail (the F8-0 spike's 30 m EU-DEM flattened Storžič by 64 m); licence of the *source data* verified with explicit sharing/adaptation/commercial wording; sizes affordable (below) | Mapterhorn states no mirroring terms: ask (questions §4) |
| **Basemap** | **Protomaps** PMTiles (OSM, z0-15), self-hosted extracts | ODbL Produced Work + OSM attribution; docs recommend copying to own storage; contains paths, peaks, landuse, names | Usage policy not retrievable: ask. **No contours** (derive from our DEM) |
| GURS | **Not selected yet** | Terms are CC BY 4.0 (verified) but services were NOT REACHABLE from here and the new lidar DMR has no stated licence | Questions to GURS §4 |

## 1. Terrain elevation

| Source | Resolution (Slovenia) | Format | Licence / attribution | Offline redistribution | Size | Status |
|---|---|---|---|---|---|---|
| **Mapterhorn** | 1 m source (ARSO lidar); tiles z0-12 in planet file, z13-17 in `6-34-22.pmtiles` | Terrarium RGB, 512 px WebP, PMTiles | Slovenia source: CC BY 4.0, producer ARSO (VERIFIED: `attribution.json`, ARSO terms copy in the mapterhorn repo). Mapterhorn's own terms: none found | **UNVERIFIED** (no statement) | `pmtiles extract --dry-run`, ~8x9 km box near Triglav: **8 MB z14, 29 MB z15, 104 MB z17**; whole Slovenia 1.7 GB z14, 6.9 GB z15, 28 GB z17 | Source licence VERIFIED; redistribution UNVERIFIED |
| **ARSO lidar DMR 1 m** (direct) | 1 m | ASCII `.asc` (third party: XY swapped, EPSG:3794) | CC BY 4.0 (same ARSO text) | Allowed with credit (via the ARSO text) | 1 km tiles, large; needs our own tiling pipeline | Server returned 503 on HEAD; direct route UNVERIFIED |
| **GURS DMV 5 / 12.5 / 25 / 100** | 5 m (2011-2014) and coarser | ASCII `.xyz` sheets 3000x2250 m, EPSG:3794 | CC BY 4.0; credit "Geodetska uprava Republike Slovenije, vrsta podatka in čas…"; sharing **and** adaptation allowed, commercial use allowed (VERIFIED, e-prostor general-terms page) | Yes per general terms | not stated | VERIFIED but old (about 2014) |
| **GURS new lidar DMR** (2023-2025 scan) | not stated | `.laz` (DMR, GKOT, DMP), `.tif` for hillshade | **No licence stated on the page read** | UNVERIFIED | 1 km sheets, up to 10 per download via the 3D viewer; **no bulk API found** | Existence VERIFIED (gov.si, 2026-06-03); licence UNVERIFIED |
| AWS Terrain Tiles (F8-0 spike) | 30 m (EU-DEM) | Terrarium PNG 256 | attribution licence | UNVERIFIED | 2.6-6.9 MB per corridor at z8-14 (measured) | Spike only |
| Protomaps | **No DEM, no contours** (VERIFIED layers page) | | | | | n/a |

Not researched in depth: Copernicus GLO-30 (a 30 m fallback with a free licence; see the F8-0 report).

## 2. Basemap

| Source | Content | Format | Licence / attribution | Offline redistribution | Size | Status |
|---|---|---|---|---|---|---|
| **Protomaps basemap** | z0-15 vector: `roads` incl. `path`/cycleway/steps, `pois` incl. `peak`, landuse (forest/park/meadow), places, water, `name:*` localisation. **No contour lines.** | PMTiles (MVT) | ODbL Produced Work, "© OpenStreetMap contributors" required; code/style BSD-3 (VERIFIED, docs) | Docs: hotlinking discouraged, copy to your own storage. **Usage policy/FAQ returned 404**: redistribution of extracts UNVERIFIED | Daily build 20261210 is 140 GB; **Slovenia z0-15 = 634 MB** (z0-14 350 MB); a corridor-sized box **4-8 MB** (`pmtiles extract --dry-run`) | Licence VERIFIED; policy UNVERIFIED |
| **GURS WMTS (DTS)** `ipi.eprostor.gov.si/gwc-si-gurs-dts/service/wmts` | orthophoto, lidar shading, base/topographic maps (DTK50 listed) | raster tiles, EPSG:3794 (tile matrix set not on the record) | CC BY 4.0, "other restrictions → general terms" (VERIFIED record); credit as above | per general terms yes; **rate limits / bulk prefetch not stated** | n/a | **NOT REACHABLE (HTTP 407 from this environment, twice; no bypass attempted)** |
| **GURS DOF orthophoto** | 0.25/0.5 m RGB, newest 2023-2025 | TIFF (JGP), WMS | CC BY 4.0, no limitations | yes per terms | huge; needs re-encoding | record VERIFIED, hosts NOT REACHABLE |
| GURS DTK25 / vector topo / marked trails | DTK25 only behind a token (`geohub.gov.si` → "Token Required"); no vector hiking dataset found | | | | | UNVERIFIED (ask) |
| OSM standard tiles | | | | **Forbidden** (OSMF policy) | | excluded, enforced in code (`assertOfflinePermitted`) |

GURS general terms (e-prostor.gov.si/dostopi/javni-dostop): CC BY 4.0; commercial and non-commercial use with the source cited; "Dovoljeno je tako deljenje kot predelovanje podatkov" (sharing and adapting allowed); data "as is", no liability, GURS may change terms with notice. No rate limits mentioned. The `General_terms.pdf` file itself was not opened.

## 3. Consequences for the architecture (not decided)

* The two preferred sources are **PMTiles archives**, not per-tile files. The pack model (tile = `layerKey/z/x/y`) is unchanged; the **tile access type** is data (`xyz` | `pmtiles-range` | `hosted-pack`). F8-2 implements `xyz`; a **`pmtiles-range` reader** (HTTP range requests, v3 directories, **gzip-compressed directories → needs a decompression dependency such as `fflate`**) is the next piece and needs your approval as a dependency.
* Whether Walkie hosts extracts (static files, no backend) or devices range-read provider archives directly is a **hosting/terms** decision (questions §4). Self-hosting is the documented recommendation of Protomaps and avoids per-user load on third parties.
* Contours are not in either source: derive from the DEM later or skip (hillshade is available from the terrain layer).
* Budgets: a corridor is small (terrain z14 about 8 MB, basemap about 4-8 MB); the 120 MB per pack budget is not at risk unless z17 terrain (about 100 MB) or imagery is chosen.

## 4. Questions to send (drafts)

**GURS (info.gurs@gov.si):** (1) does CC BY 4.0 cover derived re-projected/re-tiled/re-encoded tiles hosted by us and distributed to app users offline, and is any attribution string required beyond "Geodetska uprava Republike Slovenije, vrsta podatka in čas…"? (2) rate limits / fair use of `gwc-si-gurs-dts` and the WMS, and is corridor prefetching of tens of thousands of tiles per user acceptable or must we mirror bulk downloads? Which tile matrix and zooms exist in EPSG:3857? (3) which elevation product is the intended open DMR (2023-2025 lidar): resolution, format, **licence**, bulk/WCS access beyond 10 sheets, update cadence? (4) is DTK25/DTK50 raster open with WMTS access; any open vector topographic dataset with marked hiking trails? (5) is `ipi.eprostor.gov.si` available from foreign/mobile/cloud IPs (we saw HTTP 407)?
**Protomaps (support@protomaps.com):** (1) may an app mirror bbox/region extracts of `build.protomaps.com` (z0-15) to its own static host and ship them to end users offline under ODbL + OSM attribution only; naming/branding rules? (2) is scheduled server-side `pmtiles extract` against the public build acceptable, at what rate? (3) where is the Tile Usage Policy and does it limit offline caching of `api.protomaps.com`? (4) plans for contours/hillshade or a zoom above 15?
**Mapterhorn:** (1) terms for hosting derived extracts on our CDN and shipping them to users; the required per-source credit text for ARSO; (2) versioning/retention of planet builds and update cadence for Slovenia; (3) will the Slovenia source move to the 2023-2025 lidar?

## 5. What I opened

Mapterhorn: mapterhorn.com, /attribution, /data-access, download.mapterhorn.com/{attribution,download_urls,mirrorstatus}.json, the mapterhorn GitHub repo and its `source-catalog/si` licence PDF; Protomaps: docs.protomaps.com (downloads, layers, maplibre, pmtiles/cli), protomaps.com/api, maps.protomaps.com/builds, build-metadata.protomaps.dev, range requests against `build.protomaps.com/20261210.pmtiles`; GURS: eprostor.gov.si metadata records `4ac9a90e…`, `6b84ac7e…`, `1e0f54cf…`, the e-prostor DMV and general-terms pages, the gov.si lidar news item, opendem.info (Slovenia). Failed: `ipi.eprostor.gov.si` (407), `storitve.eprostor.gov.si` WMTS (503), `gis.arso.gov.si/lidar/dmr1/` (503), `geohub.gov.si` topo service (token), `protomaps.com/faq` (404).

## 6. Update 2026-12-14 — PMTiles reader findings (read live from the archives)

Verified by reading the real archives with the F8 PMTiles reader (`scripts/f8-pmtiles/smoke.ts`, `e2e.ts`) and by fetching the vendors' pages.

### Mapterhorn (terrain)
| Fact | Evidence |
|---|---|
| Two archives are needed. `planet.pmtiles` = z0-12 worldwide (355 GB); `6-34-22.pmtiles` = z13-17 for lon 11.25-16.875 / lat 45.09-48.92 (contains all of Slovenia, 166 GB). | `download_urls.json`; header read by our reader (type webp, z13-17, bounds as stated) |
| Terrarium, 512 px WebP, no tile compression, gzip directories. Real corridor tiles: **163.6 kB average** (13 tiles z13-14, Storžič). | e2e run |
| URLs are **not versioned** (dataset 0.0.13). Replacement is detected by the registry's optional `etag` pin plus `If-Match`. | `planet-0.0.13.pmtiles` → 404 |
| FAQ: offline storage and caching "is in accordance with the source data licenses to the best of our knowledge"; self-hosting PMTiles allowed; "commercial and non-commercial purposes" is the goal; no licence of its own on the aggregate; tiles.mapterhorn.com has no rate limit, bulk → use `pmtiles extract`. | https://mapterhorn.com/faq |
| Slovenia source: ARSO DMR, CC BY 4.0, 1 m. | https://download.mapterhorn.com/attribution.json |
| Contact: GitHub Discussions on mapterhorn/mapterhorn (CONTRIBUTING.md). | |
Status stays **unverified**: the FAQ is a best-effort statement, not written permission, and says nothing on limits for `download.mapterhorn.com`.

### Protomaps (basemap)
| Fact | Evidence |
|---|---|
| Real archive read: MVT, gzip tiles, z0-15, **23.4 kB/tile** (50 corridor tiles z10-15, Storžič). | e2e run |
| Licence: tilesets ODbL, OSM attribution; code BSD-3; Natural Earth public domain. "Web maps and native apps … must visibly attribute © OpenStreetMap". | README, LICENSE_DATA.md |
| Builds are kept ~1 week; no `latest` alias → **a dated URL vanishes**. Docs: hotlinking "discouraged", copy to your own storage. | docs.protomaps.com/basemaps/downloads |
| No usage policy / FAQ found; nothing says extracts may or may not be stored on end-user devices. Contact: GitHub Discussions on protomaps/basemaps. | |
Status stays **unverified**; production needs Walkie-hosted extracts.

### GURS
Lidar download exists as 1 km sheets (LAZ/TIF, ≤10 per request), no tile service; CC BY 4.0 on DMR1 metadata is a search-result claim only. Not selected.

### Enquiries
Texts are in §4. They have **not been sent** (no sending channel on behalf of the project owner; public GitHub Discussions would publish the project). Send from the project owner's account.
