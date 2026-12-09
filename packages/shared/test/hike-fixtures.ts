import {buildNavLine, pointOnLine, stepHike, initialHike, type Fix, type HikeEvent, type HikeNotice, type HikeState, type NavLine, type LngLat} from '../src';

// Local metres <-> lon/lat around Ljubljana. All fixtures are synthetic, deterministic and need no network.
const LAT0 = 46.05, LON0 = 14.5, M_PER_DEG_LAT = 111194.9;
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos(LAT0 * Math.PI / 180);
export const lonLat = (x: number, y: number): LngLat => [LON0 + x / M_PER_DEG_LON, LAT0 + y / M_PER_DEG_LAT];

/** Small seeded PRNG (mulberry32) so every run produces the same noise. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return {next, gauss};
}

/** Densifies a polyline in metres (vertex every ≤ step m) so the line behaves like a real trail geometry. */
export function densify(points: readonly (readonly [number, number])[], step = 20): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!, [x1, y1] = points[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push(lonLat(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n));
  }
  return out;
}
const lineFrom = (pts: readonly (readonly [number, number])[], extra: {loop?: boolean; returnSameWay?: boolean; stops?: {along: number; breakMinutes?: number; label?: string}[]} = {}): NavLine => {
  const coords = densify(pts);
  const len = coords.reduce((s, c, i) => i === 0 ? 0 : s + Math.hypot((c[0] - coords[i - 1]![0]) * M_PER_DEG_LON, (c[1] - coords[i - 1]![1]) * M_PER_DEG_LAT), 0);
  const line = buildNavLine({kind: 'ors', coordinates: coords, lengthMeters: len, loop: extra.loop, returnSameWay: extra.returnSameWay,
    waypoints: [{alongMeters: 0, label: null, role: 'start', breakMinutes: 0}, ...(extra.stops ?? []).map(s => ({alongMeters: s.along, label: s.label ?? 'Postanek', role: 'stop' as const, breakMinutes: s.breakMinutes ?? 10})),
      {alongMeters: len, label: null, role: 'end', breakMinutes: 0}]});
  if (!line) throw new Error('fixture line');
  return line;
};

/** 3 km straight east. */
export const straight = () => lineFrom([[0, 0], [3000, 0]]);
/** 1.2 km of switchbacks climbing north, 15 m between the parallel legs (each leg 120 m east–west). */
export function switchbacks() {
  const pts: [number, number][] = [[0, 0]];
  for (let i = 0; i < 10; i++) { const y = (i + 1) * 15; pts.push(i % 2 === 0 ? [120, pts.at(-1)![1]] : [0, pts.at(-1)![1]], i % 2 === 0 ? [120, y] : [0, y]); }
  return lineFrom(pts);
}
/** A 4 km loop (rectangle 1000 × 1000 m) that starts and ends at the same corner. */
export const loop = () => lineFrom([[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]], {loop: true});
/** 3 km out to a turn-around and the same way back (expanded line 6 km). */
export const outAndBack = () => lineFrom([[0, 0], [1500, 0], [3000, 300]], {returnSameWay: true});
/** A figure of eight: the line crosses itself at the centre (0,0). */
export const figureEight = () => lineFrom([[0, 0], [400, 400], [800, 0], [400, -400], [0, 0], [-400, 400], [-800, 0], [-400, -400], [0, 0]]);

export type WalkOptions = {
  from?: number; to?: number; speed?: number; everyS?: number; t0?: number; accuracy?: number; sd?: number; seed?: number;
  /** Lateral offset in metres (positive = left of travel) added to every fix. */
  lateral?: number;
};
/** Fixes for walking the line from along `from` to `to`, with seeded Gaussian noise (sd metres, default = accuracy/2). */
export function walk(line: NavLine, o: WalkOptions = {}): Fix[] {
  const speed = o.speed ?? 1.2, every = o.everyS ?? 5, acc = o.accuracy ?? 8, sd = o.sd ?? acc / 2, g = rng(o.seed ?? 1);
  const from = o.from ?? 0, to = o.to ?? line.lengthMeters, t0 = o.t0 ?? Date.UTC(2026, 6, 15, 7, 0, 0);
  const out: Fix[] = [];
  const dir = Math.sign(to - from) || 1;
  for (let k = 0, along = from; dir * (to - along) >= 0; k++, along = from + dir * speed * every * k) {
    const p = pointOnLine(line, along), q = pointOnLine(line, Math.min(line.lengthMeters, along + 5)), r = pointOnLine(line, Math.max(0, along - 5));
    const dx = (q.longitude - r.longitude) * M_PER_DEG_LON, dy = (q.latitude - r.latitude) * M_PER_DEG_LAT, n = Math.hypot(dx, dy) || 1;
    const lat = (o.lateral ?? 0), nx = -dy / n * lat, ny = dx / n * lat;
    out.push({t: t0 + k * every * 1000, latitude: p.latitude + (g.gauss() * sd + ny) / M_PER_DEG_LAT, longitude: p.longitude + (g.gauss() * sd + nx) / M_PER_DEG_LON,
      accuracyM: acc, speedMps: speed});
  }
  return out;
}
export const T0 = Date.UTC(2026, 6, 15, 7, 0, 0);
export const at = (fixes: Fix[], k: number) => fixes[k]!;
/** A fix displaced by (dx, dy) metres. */
export const shifted = (f: Fix, dx: number, dy: number, patch: Partial<Fix> = {}): Fix => ({...f, latitude: f.latitude + dy / M_PER_DEG_LAT, longitude: f.longitude + dx / M_PER_DEG_LON, ...patch});

/** Runs events through the engine and records every state and notice (deterministic regression traces). */
export function run(line: NavLine, events: readonly HikeEvent[], initial: HikeState = initialHike()) {
  let state = initial; const states: HikeState[] = []; const notices: HikeNotice[] = [];
  for (const e of events) { const r = stepHike(line, state, e); state = r.state; states.push(state); notices.push(...r.notices); }
  return {state, states, notices};
}
export const asEvents = (fixes: Fix[]): HikeEvent[] => fixes.map(fix => ({type: 'fix', fix}));
export const started = (t = T0 - 1000): HikeEvent => ({type: 'start', t});

/** Fixes for walking an arbitrary path given in local metres (e.g. a shortcut that leaves the trail line). */
export function walkXY(points: readonly (readonly [number, number])[], o: Omit<WalkOptions, 'from' | 'to' | 'lateral'> = {}): Fix[] {
  const speed = o.speed ?? 1.2, every = o.everyS ?? 5, acc = o.accuracy ?? 8, sd = o.sd ?? acc / 2, g = rng(o.seed ?? 1), t0 = o.t0 ?? T0;
  const cum = [0]; for (let i = 1; i < points.length; i++) cum.push(cum[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  const out: Fix[] = [];
  for (let k = 0; speed * every * k <= cum.at(-1)!; k++) {
    const d = speed * every * k; let i = 1; while (i < cum.length - 1 && cum[i]! < d) i++;
    const t = (d - cum[i - 1]!) / ((cum[i]! - cum[i - 1]!) || 1);
    const x = points[i - 1]![0] + (points[i]![0] - points[i - 1]![0]) * t, y = points[i - 1]![1] + (points[i]![1] - points[i - 1]![1]) * t;
    const [lon, lat] = lonLat(x + g.gauss() * sd, y + g.gauss() * sd);
    out.push({t: t0 + k * every * 1000, latitude: lat, longitude: lon, accuracyM: acc, speedMps: speed});
  }
  return out;
}
