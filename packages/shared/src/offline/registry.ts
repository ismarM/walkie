import { LayerSourceSchema, type LayerSource } from './sources';

// F8-1: the sources Walkie knows about, WITH their offline status. Nothing here is "approved for production" until its `offline.status` is
// `permitted` with evidence (docs/product/F8_DATA_SOURCES.md). Walkie adds sources by adding entries, never by changing the pack model.
const known = (s: LayerSource) => LayerSourceSchema.parse(s);

/** The OpenStreetMap standard tile server: its usage policy forbids offline/bulk use. Present so the policy check is testable and no one re-adds it by accident. */
export const OSM_STANDARD_TILES = known({
  id: 'osm-standard-tiles', version: 'live', name: 'OpenStreetMap standard tiles (tile.openstreetmap.org)', kind: 'basemap-raster', format: 'png', encoding: null,
  tileSize: 256, minZoom: 0, maxZoom: 19, access: {type: 'xyz', urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'},
  licence: {name: 'ODbL 1.0 (data), tile usage policy applies', url: 'https://operations.osmfoundation.org/policies/tiles/'},
  attribution: '© OpenStreetMap contributors',
  offline: {status: 'forbidden', evidenceUrl: 'https://operations.osmfoundation.org/policies/tiles/', checkedAt: '2026-12-10',
    note: 'The OSMF tile usage policy does not permit offline use or bulk download of tiles.'},
  avgTileBytes: 20_000, maxAgeDays: {aging: 90, stale: 180},
});

/**
 * Mapzen/AWS Terrain Tiles (Terrarium). Used by the F8-0 spike. Slovenia is EU-DEM 30 m / SRTM. Offline status is UNVERIFIED: the dataset is public on
 * AWS Open Data with an attribution licence, but a production app's bulk per-user download is not covered by any statement we found.
 */
export const AWS_TERRAIN_TERRARIUM = known({
  id: 'aws-terrain-terrarium', version: '2020', name: 'Terrain Tiles (Mapzen) on AWS, Terrarium encoding', kind: 'terrain-dem', format: 'png', encoding: 'terrarium',
  tileSize: 256, minZoom: 0, maxZoom: 15, access: {type: 'xyz', urlTemplate: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'},
  licence: {name: 'Mapzen Terrain Tiles attribution terms', url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'},
  attribution: 'Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers; SRTM courtesy of the U.S. Geological Survey. Mapzen Terrain Tiles.',
  offline: {status: 'unverified', evidenceUrl: 'https://github.com/awslabs/open-data-registry/blob/main/datasets/terrain-tiles.yaml', checkedAt: '2026-12-10',
    note: 'Public AWS dataset; no statement found about bulk per-user downloads by a production app. 30 m source over Slovenia; tiles above z12 are oversampled.'},
  avgTileBytes: 120_000, maxAgeDays: {aging: 730, stale: 1825},
});

/**
 * Mapterhorn terrain tiles (Terrarium, 512 px WebP, PMTiles). Over Slovenia built from ARSO 1 m lidar DMR (CC BY 4.0; credit ARSO). Candidate for Walkie-hosted
 * terrain. UNVERIFIED for production: Mapterhorn publishes no terms of its own on mirroring/redistribution (docs/product/F8_DATA_SOURCES.md). Tile size is an
 * assumption from `pmtiles extract --dry-run` (8 MB for an ~8x9 km box at z14).
 */
export const MAPTERHORN_TERRAIN = known({
  id: 'mapterhorn-terrain', version: 'planet-0.0.13', name: 'Mapterhorn terrain (ARSO 1 m lidar DMR over Slovenia)', kind: 'terrain-dem', format: 'webp', encoding: 'terrarium',
  tileSize: 512, minZoom: 0, maxZoom: 17, access: {type: 'pmtiles-range', url: 'https://download.mapterhorn.com/6-34-22.pmtiles'},
  licence: {name: 'CC BY 4.0 (ARSO lidar DMR source)', url: 'https://download.mapterhorn.com/attribution.json'},
  attribution: 'Terrain: Agencija RS za okolje (ARSO), lidar DMR, CC BY 4.0; Mapterhorn',
  offline: {status: 'unverified', evidenceUrl: 'https://mapterhorn.com/attribution', checkedAt: '2026-12-10',
    note: 'Source data licence verified (CC BY 4.0, sharing and adaptation allowed). Mapterhorn itself states no mirroring/redistribution terms: ask before production.'},
  avgTileBytes: 250_000, maxAgeDays: {aging: 730, stale: 1825},
});

/**
 * Protomaps basemap (OpenStreetMap vector tiles, PMTiles). ODbL Produced Work, attribution "© OpenStreetMap contributors". Self-hosting extracts is what the docs
 * recommend over hotlinking; the Tile Usage Policy could not be retrieved, so offline redistribution is UNVERIFIED. No contours, no DEM.
 */
export const PROTOMAPS_BASEMAP = known({
  id: 'protomaps-basemap', version: '20261210', name: 'Protomaps basemap (OpenStreetMap)', kind: 'basemap-vector', format: 'pbf', encoding: null,
  tileSize: 512, minZoom: 0, maxZoom: 15, access: {type: 'pmtiles-range', url: 'https://build.protomaps.com/20261210.pmtiles'},
  licence: {name: 'ODbL 1.0 (OpenStreetMap data); BSD-3-Clause (code and style)', url: 'https://docs.protomaps.com/basemaps/downloads'},
  attribution: '© OpenStreetMap contributors; Protomaps',
  offline: {status: 'unverified', evidenceUrl: 'https://docs.protomaps.com/basemaps/downloads', checkedAt: '2026-12-10',
    note: 'Docs advise copying builds to your own storage instead of hotlinking. Tile Usage Policy/FAQ not retrievable (404); confirm redistribution of extracts with Protomaps.'},
  avgTileBytes: 25_000, maxAgeDays: {aging: 90, stale: 180},
});

export const KNOWN_SOURCES: readonly LayerSource[] = [OSM_STANDARD_TILES, AWS_TERRAIN_TERRARIUM, MAPTERHORN_TERRAIN, PROTOMAPS_BASEMAP];
