// F8-1: pure slippy-map (Web Mercator, XYZ) tile maths. No I/O, no dependencies on any map engine or data provider.
export type TileId = {z: number; x: number; y: number};
export const MAX_ZOOM = 22;
const MAX_LAT = 85.0511287798;

export const tileCount = (z: number) => 2 ** z;
export const isValidTile = (t: TileId) => Number.isInteger(t.z) && t.z >= 0 && t.z <= MAX_ZOOM && Number.isInteger(t.x) && Number.isInteger(t.y)
  && t.x >= 0 && t.y >= 0 && t.x < 2 ** t.z && t.y < 2 ** t.z;
export function lonToTileX(lon: number, z: number): number {
  const n = tileCount(z);
  return Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)));
}
export function latToTileY(lat: number, z: number): number {
  const n = tileCount(z), clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)), rad = (clamped * Math.PI) / 180;
  return Math.min(n - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)));
}
export const tileEdgeMeters = (z: number, lat: number) => (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / tileCount(z);
export type TileBounds = {west: number; south: number; east: number; north: number};
export function tileBounds({z, x, y}: TileId): TileBounds {
  const n = tileCount(z), lon = (px: number) => (px / n) * 360 - 180, lat = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / n))) * 180) / Math.PI;
  return {west: lon(x), east: lon(x + 1), north: lat(y), south: lat(y + 1)};
}
/** Stable textual identity of a tile inside one layer: `z/x/y`. */
export const tileKey = ({z, x, y}: TileId) => `${z}/${x}/${y}`;
export function parseTileKey(key: string): TileId | null {
  const m = /^(\d{1,2})\/(\d{1,8})\/(\d{1,8})$/.exec(key);
  if (!m) return null;
  const t = {z: Number(m[1]), x: Number(m[2]), y: Number(m[3])};
  return isValidTile(t) ? t : null;
}
/** Canonical order: zoom, then x, then y (deterministic manifests and download order). */
export const compareTiles = (a: TileId, b: TileId) => a.z - b.z || a.x - b.x || a.y - b.y;
