import { corridorTiles, estimatePack, lineBounds, tileKey, type LngLat, type PackEstimate, type TileId } from './tiles';

// Spike pack model: ONE terrain layer (Terrarium-encoded elevation PNG tiles) for one route corridor. The 2D fallback layer is the hillshade
// the viewer derives from the same tiles, so "terrain complete" implies "flat layer complete" in the spike. Real F8 packs add a basemap.
export const TERRAIN_SOURCE = {
  id: 'aws-terrain-tiles-terrarium',
  name: 'Terrain Tiles (Mapzen / AWS Open Data), Terrarium encoding',
  urlTemplate: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  // Over Slovenia the data is EU-DEM (30 m, Copernicus) / SRTM: see docs/testing/F8_0_FEASIBILITY_REPORT.md §4.
  resolutionNote: 'about 30 m source resolution in Slovenia; tiles above z12 are oversampled',
  licenceUrl: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
  attribution: 'Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers; SRTM courtesy of the U.S. Geological Survey. Mapzen Terrain Tiles.',
} as const;
export const TERRAIN_MAX_ZOOM = 14; // data exists up to z15; above z12 it is only oversampled in Slovenia (measured in the report)

export type PackPlan = {packId: string; routeId: string; bufferM: number; zooms: number[]; tiles: TileId[]; bounds: [number, number, number, number]};
export function planPack(routeId: string, line: readonly LngLat[], opts: {bufferM?: number; zooms?: number[]} = {}): PackPlan {
  const bufferM = opts.bufferM ?? 1500, zooms = opts.zooms ?? [8, 9, 10, 11, 12];
  if (zooms.some(z => z > TERRAIN_MAX_ZOOM)) throw new Error(`Terrain source has no data above z${TERRAIN_MAX_ZOOM}`);
  return {packId: `spike-${routeId}`, routeId, bufferM, zooms, tiles: corridorTiles(line, bufferM, zooms), bounds: lineBounds(line)};
}
export const terrainUrl = (t: TileId) => TERRAIN_SOURCE.urlTemplate.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y));
export const terrainPath = (t: TileId) => `terrain/${tileKey(t)}.png`;
export const estimateTerrain = (plan: PackPlan, avgBytes = 120_000): PackEstimate => estimatePack(plan.tiles, avgBytes);

export type PackManifest = {
  schemaVersion: 1; packId: string; routeId: string; createdAt: string; bufferM: number; zooms: number[];
  source: Pick<typeof TERRAIN_SOURCE, 'id' | 'name' | 'urlTemplate' | 'resolutionNote' | 'licenceUrl' | 'attribution'>;
  tiles: {z: number; x: number; y: number; bytes: number}[]; totalBytes: number; bounds: [number, number, number, number];
};

/** Validates a manifest read from device storage (it is untrusted input: files can be corrupt or edited). Throws on anything unexpected. */
export function parseManifest(raw: unknown): PackManifest {
  const o = raw as Partial<PackManifest> | null;
  const int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
  if (!o || o.schemaVersion !== 1 || typeof o.packId !== 'string' || !/^[a-z0-9-]{1,60}$/.test(o.packId) || !Array.isArray(o.zooms) || !o.zooms.length || !o.zooms.every(z => int(z, 0, TERRAIN_MAX_ZOOM))
    || !Array.isArray(o.tiles) || !o.tiles.length || o.tiles.length > 5000 || !o.tiles.every(t => t && int(t.z, 0, TERRAIN_MAX_ZOOM) && int(t.x, 0, 2 ** 22) && int(t.y, 0, 2 ** 22) && int(t.bytes, 1, 5_000_000))
    || !o.source || typeof o.source.attribution !== 'string' || !Array.isArray(o.bounds) || o.bounds.length !== 4) throw new Error('invalid pack manifest');
  return o as PackManifest;
}
