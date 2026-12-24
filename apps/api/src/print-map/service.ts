import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { FEATURE_MAX_TILES, FEATURE_TILE_ZOOM, MapFeaturesSchema, mergeFeatures, tilesInFrame, inFrame, type MapAreaRequest, type MapAreaResponse, type MapFeatures, type MapFrame, type MapName, type TileXY } from '@walkie/shared';
import dataset from '../../data/places-si.json';
import { findCatalogueRoot } from '../catalogue/static';
import { fetchMapTiles } from './overpass';
import { createHeightTiles, drawRelief, type HeightTiles } from './relief';

// UI3: everything the app needs to draw one map picture of the PDF. The request holds only an area and a picture size.
export type PreparedTiles = {has: (key: string) => boolean; load: (key: string) => Promise<MapFeatures>};
const NONE: PreparedTiles = {has: () => false, load: async () => { throw new Error('not_prepared'); }};

/** Map data stored with the catalogue (scripts/build-print-map.ts). */
export function preparedTiles(root: string | null = findCatalogueRoot()): PreparedTiles {
  const dir = root && join(root, 'print-map/v1');
  if (!dir || !existsSync(join(dir, 'manifest.json'))) return NONE;
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as {format: number; zoom: number; tiles: string[]};
  if (manifest.format !== 1 || manifest.zoom !== FEATURE_TILE_ZOOM) return NONE;
  const keys = new Set(manifest.tiles);
  return {has: key => keys.has(key), load: async key => MapFeaturesSchema.parse(JSON.parse(gunzipSync(await readFile(join(dir, String(manifest.zoom), `${key}.json.gz`))).toString('utf8')))};
}

type PlaceRow = [id: string, name: string, kind: string, latitude: number, longitude: number, elevation: number | null, alt: string[]];
const NAME_KINDS = new Set(['peak', 'hut', 'pass', 'lake']);
const RANK: Record<string, number> = {hut: 0, peak: 1, pass: 2, lake: 3};
const MAX_NAMES = 250;
export function namesInFrame(frame: MapFrame, rows = (dataset as unknown as {rows: PlaceRow[]}).rows): MapName[] {
  return rows.filter(([, , kind, latitude, longitude]) => NAME_KINDS.has(kind) && inFrame(frame, [longitude, latitude]))
    .sort((a, b) => RANK[a[2]]! - RANK[b[2]]! || (b[5] ?? 0) - (a[5] ?? 0)).slice(0, MAX_NAMES)
    .map(([, name, kind, latitude, longitude, elevation]) => ({name, kind: kind as MapName['kind'], latitude, longitude, elevationMeters: elevation === null ? null : Math.round(elevation)}));
}

export type MapArea = (request: MapAreaRequest) => Promise<MapAreaResponse>;
type Options = {prepared?: PreparedTiles; fetchTiles?: (tiles: readonly TileXY[]) => Promise<Map<string, MapFeatures>>; heights?: HeightTiles; clock?: () => number; cacheTtlMs?: number; cacheTiles?: number};
export function createMapArea({prepared = preparedTiles(), fetchTiles = tiles => fetchMapTiles(tiles), heights = createHeightTiles(), clock = Date.now,
  cacheTtlMs = 24 * 60 * 60 * 1000, cacheTiles = 60}: Options = {}): MapArea {
  const cache = new Map<string, {expires: number; features: MapFeatures}>();
  const pending = new Map<string, Promise<Map<string, MapFeatures>>>();

  async function features(frame: MapFrame): Promise<MapFeatures | null> {
    const tiles = tilesInFrame(frame, FEATURE_TILE_ZOOM);
    if (tiles.length > FEATURE_MAX_TILES) return null;
    const found = new Map<string, MapFeatures>(), missing: TileXY[] = [];
    for (const tile of tiles) {
      const key = `${tile.x}/${tile.y}`, cached = cache.get(key);
      if (cached && cached.expires > clock()) found.set(key, cached.features);
      else if (prepared.has(key)) { try { found.set(key, await prepared.load(key)); } catch { missing.push(tile); } }
      else missing.push(tile);
    }
    if (missing.length) {
      const id = missing.map(tile => `${tile.x}/${tile.y}`).join(' ');
      let request = pending.get(id);
      if (!request) { request = fetchTiles(missing).finally(() => pending.delete(id)); pending.set(id, request); }
      for (const [key, value] of await request) {
        found.set(key, value); cache.delete(key); cache.set(key, {expires: clock() + cacheTtlMs, features: value});
        while (cache.size > cacheTiles) cache.delete(cache.keys().next().value!);
      }
    }
    // All or nothing: a hole in the map would look like a place without paths.
    return tiles.every(tile => found.has(`${tile.x}/${tile.y}`)) ? mergeFeatures(tiles.map(tile => found.get(`${tile.x}/${tile.y}`)!)) : null;
  }
  return async ({width, height, features: wanted, ...frame}) => {
    const failed = (part: string) => (error: unknown) => { console.warn('Walkie map area incomplete', {part, reason: error instanceof Error ? error.message.slice(0, 80) : 'unknown'}); return null; };
    const [relief, roads] = await Promise.all([drawRelief(frame, width, height, heights).catch(failed('relief')), wanted ? features(frame).catch(failed('features')) : null]);
    return {relief, features: roads, names: namesInFrame(frame)};
  };
}
