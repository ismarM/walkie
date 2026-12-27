import { haversineMeters, type GeoPoint } from '@walkie/shared';
import type { DraftPoint } from './route-draft';

// Pure helpers behind the map and the list of "Nova pot" (UI6 §3).
export type MapRegion = GeoPoint & {latitudeDelta: number; longitudeDelta: number};
/** A finger covers about this many points around the spot it hits. */
export const TAP_RADIUS = 20;
const METERS_PER_DEGREE = 111320;

/** Metres on the ground under `TAP_RADIUS` screen points of a map `height` points high. */
export const tapMeters = (region: Pick<MapRegion, 'latitudeDelta'>, height: number) => TAP_RADIUS * region.latitudeDelta * METERS_PER_DEGREE / Math.max(1, height);
/** The nearest route point under the finger. A tap on a pin can reach the map as an ordinary tap as well. */
export function pointUnderTap(points: readonly DraftPoint[], tap: GeoPoint, withinMeters: number): number | null {
  const distances = points.map(entry => haversineMeters(entry.point, tap)), nearest = Math.min(...distances);
  return points.length && nearest <= withinMeters ? distances.indexOf(nearest) : null;
}
/** Whether every coordinate lies inside the visible region. */
export const inView = (coordinates: readonly GeoPoint[], region: MapRegion) => coordinates.every(({latitude, longitude}) =>
  Math.abs(latitude - region.latitude) <= region.latitudeDelta / 2 && Math.abs(longitude - region.longitude) <= region.longitudeDelta / 2);

export type RowLayout = {y: number; height: number};
/** The row a dragged row is dropped on: the number of other rows whose middle is above the dragged one's middle. */
export function dropIndex(rows: readonly (RowLayout | undefined)[], from: number, dy: number): number {
  const dragged = rows[from];
  if (!dragged) return from;
  const middle = dragged.y + dragged.height / 2 + dy;
  return rows.filter((row, i) => row && i !== from && row.y + row.height / 2 < middle).length;
}
