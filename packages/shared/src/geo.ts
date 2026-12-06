import type { GeoPoint } from './contracts';

// Pure geometry helpers shared by the API (POI corridor filter) and mobile (stop
// insertion). Coordinates are GeoJSON [longitude, latitude].
const rad = (n: number) => n * Math.PI / 180;
export const EARTH_RADIUS_METERS = 6371000;
export type LngLat = readonly [number, number];

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}
const toPoint = ([longitude, latitude]: LngLat): GeoPoint => ({latitude, longitude});

/** Cumulative geodesic distance at every vertex (first = 0). */
export function cumulativeMeters(coordinates: readonly LngLat[]): number[] {
  const result = [0];
  for (let i = 1; i < coordinates.length; i++) result.push(result[i - 1]! + haversineMeters(toPoint(coordinates[i - 1]!), toPoint(coordinates[i]!)));
  return result;
}
export const lineLengthMeters = (coordinates: readonly LngLat[]) => cumulativeMeters(coordinates).at(-1) ?? 0;

export type SegmentProjection = {segmentIndex: number; distanceMeters: number; alongMeters: number; fraction: number};

/**
 * Projects a point onto every segment using a local tangent plane centred on the point
 * (accurate for the short distances of a hiking corridor).
 */
export function projectOnSegments(point: GeoPoint, coordinates: readonly LngLat[], cumulative = cumulativeMeters(coordinates)): SegmentProjection[] {
  const cos = Math.cos(rad(point.latitude));
  const xy = ([lon, lat]: LngLat) => [EARTH_RADIUS_METERS * rad(lon - point.longitude) * cos, EARTH_RADIUS_METERS * rad(lat - point.latitude)] as const;
  const result: SegmentProjection[] = [];
  for (let i = 1; i < coordinates.length; i++) {
    const [ax, ay] = xy(coordinates[i - 1]!); const [bx, by] = xy(coordinates[i]!);
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const distance = Math.hypot(ax + t * dx, ay + t * dy);
    const length = cumulative[i]! - cumulative[i - 1]!;
    result.push({segmentIndex: i - 1, distanceMeters: distance < 1e-9 ? 0 : distance, alongMeters: cumulative[i - 1]! + t * length, fraction: t});
  }
  return result;
}

/** Nearest position of a point on the line (first one on ties). */
export function nearestOnLine(point: GeoPoint, coordinates: readonly LngLat[], cumulative?: number[]): SegmentProjection {
  const all = projectOnSegments(point, coordinates, cumulative);
  if (!all.length) return {segmentIndex: 0, distanceMeters: haversineMeters(point, toPoint(coordinates[0]!)), alongMeters: 0, fraction: 0};
  return all.reduce((best, next) => next.distanceMeters < best.distanceMeters ? next : best);
}

/**
 * Distinct passes of the line near a point (loops, out-and-back, self-crossings):
 * segments within `withinMeters`, grouped into runs separated by at least
 * `separationMeters` along the line; each pass is its closest projection.
 */
export function passesNear(point: GeoPoint, coordinates: readonly LngLat[], withinMeters: number, separationMeters = 1000): SegmentProjection[] {
  const near = projectOnSegments(point, coordinates).filter(p => p.distanceMeters <= withinMeters);
  const passes: SegmentProjection[][] = [];
  for (const projection of near) {
    const current = passes.at(-1);
    const last = current?.at(-1);
    if (current && last && projection.alongMeters - last.alongMeters < separationMeters) current.push(projection);
    else passes.push([projection]);
  }
  return passes.map(group => group.reduce((best, next) => next.distanceMeters < best.distanceMeters ? next : best));
}
