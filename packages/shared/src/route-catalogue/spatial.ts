import type { LonLat } from './types';

// Small pure spatial helpers (local equirectangular distances, accurate to well under 1 % at these ranges).
const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON_EQ = 111320;
export function approxMeters(a: readonly [number, number], b: readonly [number, number]): number {
  const dy = (b[1] - a[1]) * M_PER_DEG_LAT;
  const dx = (b[0] - a[0]) * M_PER_DEG_LON_EQ * Math.cos((a[1] + b[1]) / 2 * Math.PI / 180);
  return Math.hypot(dx, dy);
}

/** Grid of points for "anything within N metres" queries. */
export class PointGrid<T> {
  private cells = new Map<string, {p: LonLat; item: T}[]>();
  constructor(private readonly cell = 0.002) {}
  private key(x: number, y: number) { return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`; }
  add(p: LonLat, item: T) {
    const k = this.key(p[0], p[1]);
    const list = this.cells.get(k);
    if (list) list.push({p, item}); else this.cells.set(k, [{p, item}]);
  }
  near(p: LonLat, meters: number): {item: T; meters: number}[] {
    const reach = Math.ceil(meters / (this.cell * M_PER_DEG_LAT)) + 1;
    const cx = Math.floor(p[0] / this.cell), cy = Math.floor(p[1] / this.cell);
    const out: {item: T; meters: number}[] = [];
    for (let x = cx - reach; x <= cx + reach; x++) for (let y = cy - reach; y <= cy + reach; y++) {
      for (const entry of this.cells.get(`${x},${y}`) ?? []) {
        const d = approxMeters(p, entry.p);
        if (d <= meters) out.push({item: entry.item, meters: d});
      }
    }
    return out.sort((a, b) => a.meters - b.meters);
  }
}

/** Points along a polyline at most `step` metres apart (vertices included). */
export function samplePolyline(line: readonly LonLat[], step: number): LonLat[] {
  const out: LonLat[] = [];
  for (let i = 0; i < line.length; i++) {
    out.push(line[i]!);
    if (i + 1 < line.length) {
      const a = line[i]!, b = line[i + 1]!;
      const parts = Math.floor(approxMeters(a, b) / step);
      for (let k = 1; k <= parts; k++) out.push([a[0] + (b[0] - a[0]) * k / (parts + 1), a[1] + (b[1] - a[1]) * k / (parts + 1)]);
    }
  }
  return out;
}

/** Joins boundary ways that share exact end coordinates into closed rings (open leftovers are dropped). */
export function assembleRings(ways: readonly LonLat[][]): LonLat[][] {
  const key = (p: LonLat) => `${p[0]},${p[1]}`;
  const pool = ways.map(w => [...w]);
  const rings: LonLat[][] = [];
  while (pool.length) {
    let ring = pool.pop()!;
    let progressed = true;
    while (progressed && key(ring[0]!) !== key(ring.at(-1)!)) {
      progressed = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i]!;
        const end = key(ring.at(-1)!);
        if (key(w[0]!) === end) ring = [...ring, ...w.slice(1)];
        else if (key(w.at(-1)!) === end) ring = [...ring, ...[...w].reverse().slice(1)];
        else continue;
        pool.splice(i, 1); progressed = true; break;
      }
    }
    if (key(ring[0]!) === key(ring.at(-1)!) && ring.length > 3) rings.push(ring);
  }
  return rings;
}

/** Even-odd point-in-polygon over one or more rings. */
export function inRings(p: readonly [number, number], rings: readonly (readonly LonLat[])[]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
