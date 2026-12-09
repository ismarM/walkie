import {cumulativeMeters, type LngLat} from '../geo';

export type NavWaypointRole = 'start' | 'stop' | 'summit' | 'turnaround' | 'end';
export type NavWaypoint = {alongMeters: number; label: string | null; role: NavWaypointRole; breakMinutes: number};
export type NavLine = {
  kind: 'catalogue-trail' | 'ors';
  /** [lon, lat]; for a return-same-way plan the outbound line followed by the same line backwards. */
  coordinates: LngLat[];
  /** Metres at each vertex, scaled so the last value equals `lengthMeters` (the plan's own distance). */
  cumulative: number[];
  lengthMeters: number;
  /** Elevation profile along the (expanded) line, catalogue only. */
  profile: [number, number][] | null;
  waypoints: NavWaypoint[];
  /** Out-and-back: along-distance of the turn-around; the line before it is outbound, after it the return. */
  turnaroundAlongMeters: number | null;
  loop: boolean;
  ascentTotalMeters: number | null;
};

export type NavLineInput = {
  kind: NavLine['kind']; coordinates: readonly LngLat[]; lengthMeters: number;
  /** Waypoints with `alongMeters` measured on the INPUT line (one way). */
  waypoints: readonly NavWaypoint[]; loop?: boolean; returnSameWay?: boolean;
  profile?: readonly (readonly [number, number])[] | null; ascentTotalMeters?: number | null;
};

const dedupe = (coords: readonly LngLat[]) => coords.filter((c, i) => i === 0 || c[0] !== coords[i - 1]![0] || c[1] !== coords[i - 1]![1]);

/**
 * The one line the engine knows (spec §5.1). Vertex distances are scaled to the authoritative length so positions agree with
 * the plan's waypoints and profile. A return-same-way plan is expanded: along-distances after the turn-around run from L to 2L.
 */
export function buildNavLine(input: NavLineInput): NavLine | null {
  const coords = dedupe(input.coordinates);
  if (coords.length < 2 || !(input.lengthMeters > 0)) return null;
  if (coords.some(c => !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || Math.abs(c[1]) > 90 || Math.abs(c[0]) > 180)) return null;
  const raw = cumulativeMeters(coords);
  const rawLength = raw.at(-1) ?? 0;
  if (!(rawLength > 0)) return null;
  const scale = input.lengthMeters / rawLength;
  const oneWay = raw.map(v => v * scale);
  const L = input.lengthMeters;
  const back = input.returnSameWay === true && !input.loop;
  const coordinates = back ? [...coords, ...coords.slice(0, -1).reverse()] : [...coords];
  const cumulative = back ? [...oneWay, ...oneWay.slice(0, -1).reverse().map(v => 2 * L - v)] : oneWay;
  const profile = input.profile && input.profile.length ? input.profile.map(([a, e]) => [a, e] as [number, number]) : null;
  const expandedProfile = profile && back ? [...profile, ...[...profile].reverse().map(([a, e]) => [2 * L - a, e] as [number, number])] : profile;
  const waypoints = input.waypoints.map(w => ({...w})).sort((a, b) => a.alongMeters - b.alongMeters);
  return {kind: input.kind, coordinates, cumulative, lengthMeters: back ? 2 * L : L, profile: expandedProfile, waypoints,
    turnaroundAlongMeters: back ? L : null, loop: input.loop === true, ascentTotalMeters: input.ascentTotalMeters ?? null};
}

/** Position on the line at an along-distance (clamped). */
export function pointOnLine(line: NavLine, along: number): {longitude: number; latitude: number} {
  const target = Math.max(0, Math.min(line.lengthMeters, along));
  const c = line.cumulative; let lo = 1, hi = c.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid]! < target) lo = mid + 1; else hi = mid; }
  const span = c[lo]! - c[lo - 1]!, t = span > 0 ? (target - c[lo - 1]!) / span : 0;
  const [x0, y0] = line.coordinates[lo - 1]!, [x1, y1] = line.coordinates[lo]!;
  return {longitude: x0 + (x1 - x0) * t, latitude: y0 + (y1 - y0) * t};
}

/** Index of the first vertex with cumulative ≥ along (binary search). */
export function vertexAtOrAfter(line: NavLine, along: number): number {
  const c = line.cumulative; let lo = 0, hi = c.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid]! < along) lo = mid + 1; else hi = mid; }
  return lo;
}
