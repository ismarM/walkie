import { offline } from '@walkie/shared';

// F8-2: where things live inside one account's root. Every identifier that becomes a path segment is validated here, so no manifest, journal or message
// can make the store read or write outside its directory.
const ID = /^[a-zA-Z0-9_-]{1,100}$/;
export class UnsafePathError extends Error { constructor(what: string) { super(`Unsafe ${what}`); this.name = 'UnsafePathError'; } }
export const safeId = (id: string, what = 'id') => { if (!ID.test(id)) throw new UnsafePathError(what); return id; };
export const INDEX_PATH = 'index.json';
export const TILES_DIR = 'tiles';
export const PACKS_DIR = 'packs';
export const manifestPath = (packId: string) => `${PACKS_DIR}/${safeId(packId, 'packId')}/manifest.json`;
export const journalPath = (packId: string) => `${PACKS_DIR}/${safeId(packId, 'packId')}/journal.json`;
export const packDir = (packId: string) => `${PACKS_DIR}/${safeId(packId, 'packId')}`;
export function tilePath(layerKey: string, tile: {z: number; x: number; y: number}, format: offline.TileFormat): string {
  if (!offline.LAYER_KEY_PATTERN.test(layerKey)) throw new UnsafePathError('layerKey');
  if (!offline.isValidTile(tile)) throw new UnsafePathError('tile');
  return `${TILES_DIR}/${layerKey}/${tile.z}/${tile.x}/${tile.y}.${offline.TILE_EXTENSION[format]}`;
}
/** `layerKey/z/x/y` (a tile reference) -> its file path, given the layer's format. */
export function refPath(ref: string, format: offline.TileFormat): string {
  const i = ref.indexOf('/');
  const tile = i > 0 ? offline.parseTileKey(ref.slice(i + 1)) : null;
  if (!tile) throw new UnsafePathError('tile reference');
  return tilePath(ref.slice(0, i), tile, format);
}
/** Inverse of `tilePath` for a file found on disk; null for anything that is not a tile file of this layout. */
export function refOfTilePath(path: string): {ref: string; format: offline.TileFormat} | null {
  const m = /^tiles\/([^/]+)\/(\d{1,2})\/(\d{1,8})\/(\d{1,8})\.(png|jpg|webp|pbf)$/.exec(path);
  if (!m || !offline.LAYER_KEY_PATTERN.test(m[1]!)) return null;
  if (!offline.parseTileKey(`${m[2]}/${m[3]}/${m[4]}`)) return null;
  const format = (Object.entries(offline.TILE_EXTENSION).find(([, ext]) => ext === m[5]) ?? [])[0] as offline.TileFormat | undefined;
  return format ? {ref: `${m[1]}/${m[2]}/${m[3]}/${m[4]}`, format} : null;
}
