// Pure slippy-map tile math and corridor planning for the F8-0 spike. No I/O, no React, no network.
export type LngLat = readonly [number, number];
export type TileId = {z: number; x: number; y: number};

const MAX_LAT = 85.0511287798;
const M_PER_DEG_LAT = 111_194.9;

export const tileCount = (z: number) => 2 ** z;
export function lonToTileX(lon: number, z: number): number {
  const n = tileCount(z);
  return Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)));
}
export function latToTileY(lat: number, z: number): number {
  const n = tileCount(z);
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)), rad = (clamped * Math.PI) / 180;
  return Math.min(n - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)));
}
/** Edge length of one tile in metres at a latitude. */
export const tileEdgeMeters = (z: number, lat: number) => (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / tileCount(z);
export const tileKey = ({z, x, y}: TileId) => `${z}/${x}/${y}`;
export function tileBounds({z, x, y}: TileId): {west: number; south: number; east: number; north: number} {
  const n = tileCount(z);
  const lon = (px: number) => (px / n) * 360 - 180;
  const lat = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / n))) * 180) / Math.PI;
  return {west: lon(x), east: lon(x + 1), north: lat(y), south: lat(y + 1)};
}

/** Validates a [lon, lat] line; returns false for anything a real route cannot be. */
export const isValidLine = (line: readonly LngLat[]) =>
  line.length >= 2 && line.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[1]) <= 90 && Math.abs(p[0]) <= 180);

/**
 * Every tile whose area lies within `bufferM` metres of the line (bounding-box approximation per sample, so slightly generous), per zoom.
 * The line is sampled at least every half tile edge at each zoom so no tile along it is skipped.
 */
export function corridorTiles(line: readonly LngLat[], bufferM: number, zooms: readonly number[]): TileId[] {
  if (!isValidLine(line)) throw new Error('corridorTiles: invalid line');
  if (!(bufferM >= 0)) throw new Error('corridorTiles: negative buffer');
  const seen = new Set<string>(), out: TileId[] = [];
  for (const z of [...zooms].sort((a, b) => a - b)) {
    if (!Number.isInteger(z) || z < 0 || z > 22) throw new Error(`corridorTiles: invalid zoom ${z}`);
    const add = (lon: number, lat: number) => {
      const dLat = bufferM / M_PER_DEG_LAT, dLon = bufferM / (M_PER_DEG_LAT * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
      const x0 = lonToTileX(lon - dLon, z), x1 = lonToTileX(lon + dLon, z), y0 = latToTileY(lat + dLat, z), y1 = latToTileY(lat - dLat, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const k = `${z}/${x}/${y}`;
        if (!seen.has(k)) { seen.add(k); out.push({z, x, y}); }
      }
    };
    for (let i = 0; i < line.length; i++) {
      const [lon, lat] = line[i]!;
      add(lon, lat);
      if (i === 0) continue;
      const [pl, pa] = line[i - 1]!;
      const metres = Math.hypot((lon - pl) * M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180), (lat - pa) * M_PER_DEG_LAT);
      const steps = Math.ceil(metres / Math.max(1, tileEdgeMeters(z, lat) / 2));
      for (let s = 1; s < steps; s++) add(pl + ((lon - pl) * s) / steps, pa + ((lat - pa) * s) / steps);
    }
  }
  return out;
}

export function lineBounds(line: readonly LngLat[]): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of line) { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); }
  return [w, s, e, n];
}
export const lineLengthMeters = (line: readonly LngLat[]) => line.reduce((sum, [lon, lat], i) => {
  if (i === 0) return 0;
  const [pl, pa] = line[i - 1]!;
  return sum + Math.hypot((lon - pl) * M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180), (lat - pa) * M_PER_DEG_LAT);
}, 0);

export type PackEstimate = {tiles: number; perZoom: Record<number, number>; bytes: number};
export function estimatePack(tiles: readonly TileId[], avgBytesPerTile: number): PackEstimate {
  const perZoom: Record<number, number> = {};
  for (const t of tiles) perZoom[t.z] = (perZoom[t.z] ?? 0) + 1;
  return {tiles: tiles.length, perZoom, bytes: Math.round(tiles.length * avgBytesPerTile)};
}
