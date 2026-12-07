import { cumulativeMeters, haversineMeters, type LngLat } from '../geo';
import { chainWays, JOIN_TOLERANCE_METERS, MAX_TRAIL_VERTICES } from '../trail/pipeline';
import type { LonLat } from './types';

// Pure line assembly and simplification for catalogue routes. No gap is ever bridged and a line is never extended.
export type Assembly =
  | {status: 'ok'; line: LonLat[]; method: 'member-order' | 'geometry-order'}
  | {status: 'gap' | 'branching' | 'empty'; detail: string};

const d = (a: LngLat, b: LngLat) => haversineMeters({latitude: a[1], longitude: a[0]}, {latitude: b[1], longitude: b[0]});

/**
 * Joins relation member ways into one line. First in member order (F6 V2). If member order is broken, the ways are
 * re-ordered by geometry, but only when they form ONE simple path (or loop): no branches, no gaps.
 */
export function assembleLine(ways: readonly {id: number; coordinates: readonly LngLat[]}[], tolerance = JOIN_TOLERANCE_METERS): Assembly {
  const usable = ways.filter(way => way.coordinates.length >= 2);
  if (!usable.length) return {status: 'empty', detail: 'No member way has geometry.'};
  const chained = chainWays(usable, tolerance);
  if (chained.segments.length === 1) return {status: 'ok', line: chained.segments[0]!.map(p => [p[0], p[1]] as LonLat), method: 'member-order'};

  // Geometric re-ordering: cluster endpoints, require a simple path.
  const ends: {way: number; end: 0 | 1; p: LngLat}[] = [];
  usable.forEach((way, i) => { ends.push({way: i, end: 0, p: way.coordinates[0]!}, {way: i, end: 1, p: way.coordinates.at(-1)!}); });
  const parent = ends.map((_, i) => i);
  const find = (x: number): number => parent[x] === x ? x : (parent[x] = find(parent[x]!));
  for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) {
    if (find(a) !== find(b) && d(ends[a]!.p, ends[b]!.p) <= tolerance) parent[find(a)] = find(b);
  }
  const incident = new Map<number, number[]>();
  ends.forEach((_, i) => { const c = find(i); incident.set(c, [...(incident.get(c) ?? []), i]); });
  if ([...incident.values()].some(list => list.length > 2)) return {status: 'branching', detail: `${[...incident.values()].filter(l => l.length > 2).length} junction(s) join more than two member ends.`};
  // Connectivity of ways through clusters.
  const wayParent = usable.map((_, i) => i);
  const wf = (x: number): number => wayParent[x] === x ? x : (wayParent[x] = wf(wayParent[x]!));
  for (const list of incident.values()) if (list.length === 2) wayParent[wf(ends[list[0]!]!.way)] = wf(ends[list[1]!]!.way);
  const components = new Set(usable.map((_, i) => wf(i))).size;
  if (components > 1) return {status: 'gap', detail: `${components} separate pieces after re-ordering.`};
  const open = [...incident.entries()].filter(([, list]) => list.length === 1);
  if (open.length !== 0 && open.length !== 2) return {status: 'branching', detail: `${open.length} loose ends.`};

  const used = new Set<number>();
  const line: LonLat[] = [];
  let endIndex = open.length ? open[0]![1][0]! : 0;           // start at a loose end (or anywhere on a loop)
  let wayIndex = ends[endIndex]!.way;
  let reversed = ends[endIndex]!.end === 1;
  while (!used.has(wayIndex)) {
    used.add(wayIndex);
    const coords = usable[wayIndex]!.coordinates.map(p => [p[0], p[1]] as LonLat);
    const oriented = reversed ? [...coords].reverse() : coords;
    if (line.length && d(line.at(-1)!, oriented[0]!) < 0.5) line.push(...oriented.slice(1)); else line.push(...oriented);
    const outEnd = ends.findIndex(e => e.way === wayIndex && e.end === (reversed ? 0 : 1));
    const next = incident.get(find(outEnd))!.find(i => i !== outEnd);
    if (next === undefined) break;
    wayIndex = ends[next]!.way; reversed = ends[next]!.end === 1; endIndex = next;
  }
  if (used.size !== usable.length) return {status: 'gap', detail: 'Re-ordering did not reach every member way.'};
  return {status: 'ok', line, method: 'geometry-order'};
}

const R = 6371008.8;
const rad = Math.PI / 180;
/** Douglas–Peucker over horizontal distance AND elevation deviation; both limits must hold for a vertex to be dropped. */
export function simplify3d(points: readonly [number, number, number | null][], horizontal = 2.5, vertical = 3): [number, number, number | null][] {
  if (points.length <= 2) return points.map(p => [...p]);
  const origin = points[0]!;
  const cos = Math.cos(origin[1] * rad);
  const xy = points.map(p => [(p[0] - origin[0]) * rad * R * cos, (p[1] - origin[1]) * rad * R] as const);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = xy[a]!, [bx, by] = xy[b]!;
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let worst = 0, index = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i]!;
      const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (len * len))) : 0;
      const h = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      const ea = points[a]![2], eb = points[b]![2], ep = points[i]![2];
      const v = ea === null || eb === null || ep === null ? 0 : Math.abs(ep - (ea + (eb - ea) * t));
      const score = Math.max(h / horizontal, v / vertical);
      if (score > worst) { worst = score; index = i; }
    }
    if (worst > 1 && index > 0) { keep[index] = 1; stack.push([a, index], [index, b]); }
  }
  return points.filter((_, i) => keep[i]).map(p => [...p] as [number, number, number | null]);
}

/** Simplifies with growing tolerance until the vertex limit holds (F4 POI discovery needs ≤ 3993). */
export function simplifyWithinLimit(points: readonly [number, number, number | null][], limit = MAX_TRAIL_VERTICES) {
  let horizontal = 2.5, vertical = 3, result = simplify3d(points, horizontal, vertical);
  while (result.length > limit) { horizontal *= 1.5; vertical *= 1.5; result = simplify3d(points, horizontal, vertical); }
  return {points: result, horizontal, vertical};
}

// --- Encoded polyline (precision 5) for the ≤ 48-point overview used by cards and the map -------------------------
function encodeValue(value: number): string {
  let v = Math.round(value) << 1; if (value < 0) v = ~v;
  let out = '';
  while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
  return out + String.fromCharCode(v + 63);
}
export function encodePolyline(points: readonly LngLat[]): string {
  let lat = 0, lon = 0, out = '';
  for (const [x, y] of points) {
    const la = Math.round(y * 1e5), lo = Math.round(x * 1e5);
    out += encodeValue(la - lat) + encodeValue(lo - lon); lat = la; lon = lo;
  }
  return out;
}
export function decodePolyline(text: string): LonLat[] {
  const out: LonLat[] = [];
  let index = 0, lat = 0, lon = 0;
  const next = () => {
    let result = 0, shift = 0, byte: number;
    do { byte = text.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20 && index <= text.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < text.length) { lat += next(); lon += next(); out.push([lon / 1e5, lat / 1e5]); }
  return out;
}
/** `count` points evenly spaced along the line (first and last included). */
export function overviewPoints(line: readonly LngLat[], count = 48): LonLat[] {
  const along = cumulativeMeters(line), total = along.at(-1) ?? 0;
  if (line.length <= count || total === 0) return line.map(p => [p[0], p[1]] as LonLat);
  const out: LonLat[] = []; let j = 0;
  for (let k = 0; k < count; k++) {
    const target = total * k / (count - 1);
    while (j < line.length - 2 && along[j + 1]! < target) j++;
    const span = along[j + 1]! - along[j]!, t = span ? Math.min(1, Math.max(0, (target - along[j]!) / span)) : 0;
    out.push([line[j]![0] + (line[j + 1]![0] - line[j]![0]) * t, line[j]![1] + (line[j + 1]![1] - line[j]![1]) * t]);
  }
  return out;
}
