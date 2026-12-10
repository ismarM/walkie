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
