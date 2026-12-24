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

const MAPTERHORN_COMMON = {
  kind: 'terrain-dem', format: 'webp', encoding: 'terrarium', tileSize: 512,
  licence: {name: 'CC BY 4.0 (ARSO lidar DMR source over Slovenia)', url: 'https://download.mapterhorn.com/attribution.json'},
  attribution: 'Terrain: Agencija RS za okolje (ARSO), lidar DMR, CC BY 4.0; Mapterhorn',
  offline: {status: 'unverified', evidenceUrl: 'https://mapterhorn.com/faq', checkedAt: '2026-12-14',
    note: 'Mapterhorn FAQ: offline storage is allowed "to the best of our knowledge"; self-hosting PMTiles allowed; commercial use intended. Not a written permission and silent on download.mapterhorn.com limits: confirm.'},
  avgTileBytes: 170_000, maxAgeDays: {aging: 730, stale: 1825},
} as const;
/**
 * Mapterhorn terrain, zoom 13-17: one regional archive covering lon 11.25-16.875, lat 45.09-48.92 (includes all of Slovenia). Terrarium, 512 px WebP.
 * Real corridor tiles measured at ~164 kB (2026-12-14). URLs are NOT versioned (the dataset is 0.0.13): the `etag` pin is what detects a replaced archive.
 */
export const MAPTERHORN_TERRAIN = known({
  ...MAPTERHORN_COMMON, id: 'mapterhorn-terrain', version: 'z13-17-0.0.13', name: 'Mapterhorn terrain z13-17 (ARSO 1 m lidar DMR over Slovenia)', minZoom: 13, maxZoom: 17,
  access: {type: 'pmtiles-range', url: 'https://download.mapterhorn.com/6-34-22.pmtiles'},
});
/** Mapterhorn terrain, zoom 0-12, worldwide (planet.pmtiles, 355 GB; only ranges are read). Combine with MAPTERHORN_TERRAIN for a full pyramid. */
export const MAPTERHORN_TERRAIN_PLANET = known({
  ...MAPTERHORN_COMMON, id: 'mapterhorn-terrain-planet', version: 'z0-12-0.0.13', name: 'Mapterhorn terrain z0-12 (planet)', minZoom: 0, maxZoom: 12,
  access: {type: 'pmtiles-range', url: 'https://download.mapterhorn.com/planet.pmtiles'},
});

/**
 * Protomaps basemap (OpenStreetMap vector tiles, PMTiles). ODbL Produced Work, attribution "© OpenStreetMap contributors". Self-hosting extracts is what the docs
 * recommend over hotlinking; the Tile Usage Policy could not be retrieved, so offline redistribution is UNVERIFIED. No contours, no DEM.
 */
export const PROTOMAPS_BASEMAP = known({
  id: 'protomaps-basemap', version: '20261224', name: 'Protomaps basemap (OpenStreetMap)', kind: 'basemap-vector', format: 'pbf', encoding: null,
  tileSize: 512, minZoom: 0, maxZoom: 15, access: {type: 'pmtiles-range', url: 'https://build.protomaps.com/20261224.pmtiles'},
  licence: {name: 'ODbL 1.0 (OpenStreetMap data); BSD-3-Clause (code and style)', url: 'https://docs.protomaps.com/basemaps/downloads'},
  attribution: '© OpenStreetMap contributors; Protomaps',
  offline: {status: 'unverified', evidenceUrl: 'https://docs.protomaps.com/basemaps/downloads', checkedAt: '2026-12-10',
    note: 'Builds are kept ~1 week, no `latest` alias: a dated URL WILL vanish; host extracts. Docs advise copying builds to your own storage instead of hotlinking. Tile Usage Policy/FAQ not retrievable (404); confirm redistribution of extracts with Protomaps.'},
  avgTileBytes: 25_000, maxAgeDays: {aging: 90, stale: 180},
});

export const KNOWN_SOURCES: readonly LayerSource[] = [OSM_STANDARD_TILES, AWS_TERRAIN_TERRARIUM, MAPTERHORN_TERRAIN, MAPTERHORN_TERRAIN_PLANET, PROTOMAPS_BASEMAP];
