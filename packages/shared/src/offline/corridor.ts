import {isValidTile, latToTileY, lonToTileX, MAX_ZOOM, tileBounds, tileEdgeMeters, compareTiles, type TileId} from './tiles';

// F8-1: which tiles lie within `bufferM` metres of a route. Exact (distance between the polyline and the tile rectangle in a local metric plane),
// not a bounding-box guess. Coordinates are GeoJSON [lon, lat]. Deterministic and sorted.
export type LngLat = readonly [number, number];
const M_PER_DEG = 111_194.9;
export const DEFAULT_MAX_CORRIDOR_TILES = 60_000;

export class CorridorError extends Error {
  constructor(readonly code: 'invalid-line' | 'invalid-buffer' | 'invalid-zoom' | 'too-many-tiles', message: string) { super(message); this.name = 'CorridorError'; }
}
export const isValidLine = (line: readonly LngLat[]) =>
  line.length >= 2 && line.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[1]) <= 85 && Math.abs(p[0]) <= 180);

type P = readonly [number, number];
const segPointDist = (a: P, b: P, p: P) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
};
const ccw = (a: P, b: P, c: P) => (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0]);
const segCross = (a: P, b: P, c: P, d: P) => ccw(a, c, d) * ccw(b, c, d) <= 0 && ccw(a, b, c) * ccw(a, b, d) <= 0;
/** Minimal distance between a segment and an axis-aligned rectangle (0 if they touch). Planar metres. */
function segRectDistance(a: P, b: P, r: {x0: number; y0: number; x1: number; y1: number}): number {
  const inside = (p: P) => p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1;
  if (inside(a) || inside(b)) return 0;
  const c: P[] = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const e0 = c[i]!, e1 = c[(i + 1) % 4]!;
    if (segCross(a, b, e0, e1)) return 0;
    best = Math.min(best, segPointDist(e0, e1, a), segPointDist(e0, e1, b), segPointDist(a, b, e0), segPointDist(a, b, e1));
  }
  return best;
}

export function corridorTiles(line: readonly LngLat[], bufferM: number, zooms: readonly number[], opts: {maxTiles?: number} = {}): TileId[] {
  if (!isValidLine(line)) throw new CorridorError('invalid-line', 'The route line is not a valid [lon, lat] polyline.');
  if (!Number.isFinite(bufferM) || bufferM < 0 || bufferM > 50_000) throw new CorridorError('invalid-buffer', 'Buffer must be between 0 and 50 km.');
  const maxTiles = opts.maxTiles ?? DEFAULT_MAX_CORRIDOR_TILES, out: TileId[] = [];
  for (const z of [...new Set(zooms)].sort((a, b) => a - b)) {
    if (!Number.isInteger(z) || z < 0 || z > MAX_ZOOM) throw new CorridorError('invalid-zoom', `Invalid zoom ${z}.`);
    const lat0 = line.reduce((s, p) => s + p[1], 0) / line.length, kx = M_PER_DEG * Math.cos((lat0 * Math.PI) / 180);
    // One local plane per zoom/route: x east, y north, metres from the first vertex. Accurate for a corridor (a few tens of km).
    const plane = (p: LngLat): P => [(p[0] - line[0]![0]) * kx, (p[1] - line[0]![1]) * M_PER_DEG];
    const pts = line.map(plane);
    const candidates = new Set<number>(), n = 2 ** z, keyOf = (x: number, y: number) => x * n + y;
    const mark = (lon: number, lat: number) => {
      const dLat = bufferM / M_PER_DEG, dLon = bufferM / (M_PER_DEG * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
      const x0 = lonToTileX(lon - dLon, z), x1 = lonToTileX(lon + dLon, z), y0 = latToTileY(lat + dLat, z), y1 = latToTileY(lat - dLat, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) candidates.add(keyOf(x, y));
      if (candidates.size > maxTiles * 4) throw new CorridorError('too-many-tiles', `More than ${maxTiles} tiles at zoom ${z}.`);
    };
    for (let i = 0; i < line.length; i++) {
      mark(line[i]![0], line[i]![1]);
      if (i === 0) continue;
      const a = line[i - 1]!, b = line[i]!, metres = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
      const steps = Math.ceil(metres / Math.max(1, tileEdgeMeters(z, b[1]) / 2));
      for (let s = 1; s < steps; s++) mark(a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps);
    }
    for (const key of candidates) {
      const t: TileId = {z, x: Math.floor(key / n), y: key % n};
      const b = tileBounds(t), lo = plane([b.west, b.south]), hi = plane([b.east, b.north]);
      const rect = {x0: Math.min(lo[0], hi[0]), y0: Math.min(lo[1], hi[1]), x1: Math.max(lo[0], hi[0]), y1: Math.max(lo[1], hi[1])};
      let near = false;
      for (let i = 1; i < pts.length && !near; i++) near = segRectDistance(pts[i - 1]!, pts[i]!, rect) <= bufferM;
      if (near) out.push(t);
    }
    if (out.length > maxTiles) throw new CorridorError('too-many-tiles', `More than ${maxTiles} tiles.`);
  }
  return out.filter(isValidTile).sort(compareTiles);
}
export function lineBounds(line: readonly LngLat[]): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of line) { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); }
  return [w, s, e, n];
}
