import { corridorTiles, lineBounds, type LngLat } from './corridor';
import { assertOfflinePermitted, layerKey, usableZooms, type LayerSource } from './sources';
import { compareTiles, tileKey, type TileId } from './tiles';

// F8-1: the plan of ONE pack: for each requested layer, the tiles to fetch. Pure; the same input always gives the same plan.
export const DEFAULT_BUFFER_M = 1500;
export type LayerRequest = {source: LayerSource; zooms: readonly number[]};
export type PlanLayer = {layerKey: string; source: LayerSource; zooms: number[]; tiles: TileId[]};
export type PackPlan = {planId: string; uid: string; bufferM: number; bounds: [number, number, number, number]; layers: PlanLayer[]; tileCount: number};

/** Hard cap on one pack (must equal the manifest limit, so a plan that downloads can always be written down). */
export const MAX_PLAN_TILES = 60_000;
/**
 * `mode` gates AC1 BEFORE anything is estimated or fetched: a forbidden source never plans; an unverified one only in 'development'.
 */
export function planPack(input: {planId: string; uid: string; line: readonly LngLat[]; layers: readonly LayerRequest[]; mode: 'production' | 'development'; bufferM?: number; maxTiles?: number}): PackPlan {
  const bufferM = input.bufferM ?? DEFAULT_BUFFER_M, seen = new Set<string>();
  for (const l of input.layers) assertOfflinePermitted(l.source, input.mode);
  const layers: PlanLayer[] = input.layers.map(({source, zooms}) => {
    const key = layerKey(source);
    if (seen.has(key)) throw new Error(`Layer ${key} requested twice.`);
    seen.add(key);
    const usable = usableZooms(source, zooms);
    if (!usable.length) throw new Error(`Layer ${key} has no zoom in ${source.minZoom}-${source.maxZoom} among [${zooms.join(', ')}].`);
    return {layerKey: key, source, zooms: usable, tiles: corridorTiles(input.line, bufferM, usable, {maxTiles: input.maxTiles})};
  });
  if (!layers.length) throw new Error('A pack needs at least one layer.');
  const total = layers.reduce((s, l) => s + l.tiles.length, 0);
  if (total > MAX_PLAN_TILES) throw new Error(`A pack is limited to ${MAX_PLAN_TILES} tiles in total (planned ${total}).`);
  return {planId: input.planId, uid: input.uid, bufferM, bounds: lineBounds(input.line), layers, tileCount: layers.reduce((s, l) => s + l.tiles.length, 0)};
}

/** Globally unique, stable key of a tile in a layer: `layerKey/z/x/y`. */
export const tileRef = (layer: string, t: TileId) => `${layer}/${tileKey(t)}`;
export const planTileRefs = (plan: PackPlan): string[] => plan.layers.flatMap(l => [...l.tiles].sort(compareTiles).map(t => tileRef(l.layerKey, t)));

export type PackEstimate = {
  tiles: number; perLayer: {layerKey: string; tiles: number; bytes: number}[];
  /** Expected size using each source's typical tile size. */
  bytes: number;
  /** Conservative size used for gating: 1.5 x expected (estimates are not measurements). */
  upperBytes: number;
  /** Tiles that are not yet stored (shared tiles already on the device are free) and what they cost. */
  newTiles: number; newBytes: number; newUpperBytes: number;
};
export const ESTIMATE_SAFETY_FACTOR = 1.5;
export function estimatePack(plan: PackPlan, stored: ReadonlySet<string> = new Set()): PackEstimate {
  let bytes = 0, newTiles = 0, newBytes = 0;
  const perLayer = plan.layers.map(l => {
    const b = l.tiles.length * l.source.avgTileBytes;
    for (const t of l.tiles) if (!stored.has(tileRef(l.layerKey, t))) { newTiles++; newBytes += l.source.avgTileBytes; }
    bytes += b;
    return {layerKey: l.layerKey, tiles: l.tiles.length, bytes: b};
  });
  return {tiles: plan.tileCount, perLayer, bytes, upperBytes: Math.ceil(bytes * ESTIMATE_SAFETY_FACTOR), newTiles, newBytes, newUpperBytes: Math.ceil(newBytes * ESTIMATE_SAFETY_FACTOR)};
}
