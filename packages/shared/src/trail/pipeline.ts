import { cumulativeMeters, haversineMeters, nearestOnLine, type LngLat } from '../geo';

// F6 trail pipeline: pure, deterministic functions used by the build script
// (scripts/build-trails.ts) and the tests. No I/O, no clock. Coordinates are GeoJSON
// [longitude, latitude]. Gaps are never bridged and lines are never extended.

export const JOIN_TOLERANCE_METERS = 15;   // V2: member ends closer than this are joined
export const DENSIFY_STEP_METERS = 25;     // elevation sampling spacing
export const SMOOTHING_WINDOW_METERS = 75; // moving average along the line
export const ASCENT_THRESHOLD_METERS = 10; // threshold accumulator (§5.3)
export const MAX_TRAIL_VERTICES = 3993;    // V8, keeps F4 POI discovery usable

const point = ([longitude, latitude]: LngLat) => ({latitude, longitude});
const distance = (a: LngLat, b: LngLat) => haversineMeters(point(a), point(b));

export type ChainResult = {segments: LngLat[][]; gaps: {afterWay: number; meters: number}[]};

/**
 * Joins relation member ways in member order, reversing a way when its far end is the
 * closer one. The first way is oriented towards the second. A member whose nearer end is
 * further than `tolerance` from the current end starts a new segment (a gap).
 */
export function chainWays(ways: readonly {id: number; coordinates: readonly LngLat[]}[], tolerance = JOIN_TOLERANCE_METERS): ChainResult {
  const segments: LngLat[][] = [];
  const gaps: ChainResult['gaps'] = [];
  let current: LngLat[] | null = null;
  ways.forEach((way, index) => {
    let line = [...way.coordinates];
    if (line.length < 2) return;
    if (!current) {
      const next = ways[index + 1]?.coordinates;
      if (next && next.length) {
        const toEnd = Math.min(distance(line.at(-1)!, next[0]!), distance(line.at(-1)!, next.at(-1)!));
        const toStart = Math.min(distance(line[0]!, next[0]!), distance(line[0]!, next.at(-1)!));
        if (toStart < toEnd) line = line.reverse();
      }
      current = line;
      return;
    }
    const end = current.at(-1)!;
    const forward = distance(end, line[0]!), backward = distance(end, line.at(-1)!);
    const nearest = Math.min(forward, backward);
    if (nearest > tolerance) {
      segments.push(current);
      gaps.push({afterWay: ways[index - 1]!.id, meters: nearest});
      current = line;
      return;
    }
    const oriented = forward <= backward ? line : line.reverse();
    current.push(...(nearest < 0.5 ? oriented.slice(1) : oriented));
  });
  if (current) segments.push(current);
  return {segments, gaps};
}

/** V3 trimming: removes the part before the projection of `at`; never extends the line. */
export function trimStartAt(line: readonly LngLat[], at: {latitude: number; longitude: number}): {line: LngLat[]; removedMeters: number; offsetMeters: number} {
  const projection = nearestOnLine(at, line);
  const i = projection.segmentIndex;
  const a = line[i]!, b = line[i + 1]!;
  const t = projection.fraction;
  const cut: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const rest = line.slice(i + 1);
  const trimmed = t >= 1 - 1e-9 ? rest : [cut, ...rest];
  return {line: trimmed.map(round6), removedMeters: projection.alongMeters, offsetMeters: projection.distanceMeters};
}

const round6 = ([lon, lat]: LngLat): LngLat => [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];

/** Inserts points so no step exceeds `step` metres. Every original vertex is kept. */
export function densify(line: readonly LngLat[], step = DENSIFY_STEP_METERS): LngLat[] {
  const out: LngLat[] = [round6(line[0]!)];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const parts = Math.max(1, Math.ceil(distance(a, b) / step));
    for (let k = 1; k <= parts; k++) out.push(round6([a[0] + (b[0] - a[0]) * k / parts, a[1] + (b[1] - a[1]) * k / parts]));
  }
  return out;
}

/** Centred moving average over `window` metres of along-line distance. */
export function smoothAlong(values: readonly number[], along: readonly number[], window = SMOOTHING_WINDOW_METERS): number[] {
  const half = window / 2;
  let from = 0, to = 0, sum = 0;
  return values.map((_, i) => {
    while (to < values.length && along[to]! <= along[i]! + half) sum += values[to++]!;
    while (along[from]! < along[i]! - half) sum -= values[from++]!;
    return sum / (to - from);
  });
}

/** Ascent/descent counted only in steps of at least `threshold` metres, so DEM noise is not summed. */
export function thresholdClimb(values: readonly number[], threshold = ASCENT_THRESHOLD_METERS): {ascent: number; descent: number} {
  let ascent = 0, descent = 0, base = values[0] ?? 0;
  for (const value of values) {
    if (value - base >= threshold) { ascent += value - base; base = value; }
    else if (base - value >= threshold) { descent += base - value; base = value; }
  }
  return {ascent, descent};
}

/** Even along-distance downsampling of a profile to at most `max` points (first and last kept). */
export function downsampleProfile(along: readonly number[], values: readonly number[], max = 200): [number, number][] {
  const total = along.at(-1) ?? 0;
  if (values.length <= max) return values.map((value, i) => [Math.round(along[i]!), Math.round(value)]);
  const out: [number, number][] = [];
  let j = 0;
  for (let k = 0; k < max; k++) {
    const target = total * k / (max - 1);
    while (j < along.length - 1 && along[j + 1]! <= target) j++;
    out.push([Math.round(along[j]!), Math.round(values[j]!)]);
  }
  return out;
}

export const lineMeters = (line: readonly LngLat[]) => cumulativeMeters(line).at(-1) ?? 0;
export { distance as lngLatDistance };
