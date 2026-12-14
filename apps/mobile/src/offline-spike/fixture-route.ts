import { buildNavLine, pointOnLine, verifiedTrail, type Fix, type NavLine } from '@walkie/shared';

// Spike fixtures: REAL committed verified-trail geometry (OSM, ODbL; packages/shared/src/trail/data) plus a deterministic walker.
// The fixes are synthetic (seeded noise around the real line) because no recorded device hike is committed; a real F7 hike file can be
// replayed through the same `replayFrames` once exported from a device (see docs/testing/F8_0_FEASIBILITY_REPORT.md §7).
export const SPIKE_ROUTE_IDS = ['storzic', 'lovrenska-jezera'] as const;
export type SpikeRouteId = (typeof SPIKE_ROUTE_IDS)[number];

export function fixtureLine(routeId: SpikeRouteId): NavLine {
  const trail = verifiedTrail(routeId);
  if (!trail) throw new Error(`Unknown spike route ${routeId}`);
  const line = buildNavLine({kind: 'catalogue-trail', coordinates: trail.geometry.coordinates.map(([lon, lat]) => [lon, lat] as [number, number]),
    lengthMeters: trail.stats.distanceMeters, waypoints: [
      {alongMeters: 0, label: null, role: 'start', breakMinutes: 0}, {alongMeters: trail.stats.distanceMeters, label: null, role: 'end', breakMinutes: 0}],
    profile: trail.profile, ascentTotalMeters: trail.stats.ascentMeters});
  if (!line) throw new Error(`Spike route ${routeId} is not a valid line`);
  return line;
}

const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6D2B79F5) >>> 0;
  let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export type WalkOptions = {speedMps?: number; everyS?: number; accuracyM?: number; seed?: number; t0?: number};
/** Fixes walking the whole line with seeded Gaussian-ish noise (sd = accuracy / 2). Deterministic. */
export function walkFixture(line: NavLine, o: WalkOptions = {}): Fix[] {
  const speed = o.speedMps ?? 0.9, every = o.everyS ?? 5, acc = o.accuracyM ?? 8, t0 = o.t0 ?? Date.UTC(2026, 6, 15, 6, 0, 0), rand = mulberry32(o.seed ?? 7);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const lat0 = line.coordinates[0]![1], mLon = 111_194.9 * Math.cos((lat0 * Math.PI) / 180), mLat = 111_194.9;
  const out: Fix[] = [];
  for (let k = 0, along = 0; along <= line.lengthMeters; k++, along = speed * every * k) {
    const p = pointOnLine(line, along), q = pointOnLine(line, Math.min(line.lengthMeters, along + 5)), r = pointOnLine(line, Math.max(0, along - 5));
    const course = (Math.atan2((q.longitude - r.longitude) * mLon, (q.latitude - r.latitude) * mLat) * 180 / Math.PI + 360) % 360;
    out.push({t: t0 + k * every * 1000, latitude: p.latitude + (gauss() * acc / 2) / mLat, longitude: p.longitude + (gauss() * acc / 2) / mLon,
      accuracyM: acc, speedMps: speed, courseDeg: course});
  }
  return out;
}
