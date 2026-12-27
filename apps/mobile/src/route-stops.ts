import { BREAK_STEP_MINUTES, MAX_BREAK_MINUTES, POI_CORRIDOR_METERS, haversineMeters, nearestOnLine, passesNear,
  type GeoPoint, type PlannedRoute, type RoutePoi } from '@walkie/shared';
import { MAX_ROUTE_POINTS, currentResult, type DraftPoint, type DraftStop, type RouteDraft, type StopPoi } from './route-draft';

// F4 pure stop logic: where a candidate is inserted, what changes, how far the
// calculated route stays from it. No UI, no network.

/** Above this routing offset the stop is labelled as not reached (routing tolerance, not access). */
export const SNAP_WARNING_METERS = 30;

/** Reposition known candidates without claiming any new discovery or dropping
 * candidates that the revised route no longer passes within the search corridor. */
export function candidatesForRoute(items: readonly RoutePoi[], route: PlannedRoute): RoutePoi[] {
  return items.map(poi => {
    const nearest = nearestOnLine(poi, route.geometry.coordinates);
    return {...poi, distanceFromRouteMeters: nearest.distanceMeters, alongRouteMeters: nearest.alongMeters};
  }).sort((a, b) => a.alongRouteMeters - b.alongRouteMeters || a.id.localeCompare(b.id));
}

export type InsertionOption = {insertAt: number; afterIndex: number; alongMeters: number};

/**
 * UI6: where a tap on the line puts a new point: the leg under the finger. More than one option only where the
 * route passes there several times; none when the tap is farther than `withinMeters` from the line.
 */
export function lineTapOptions(draft: RouteDraft, point: GeoPoint, withinMeters: number): InsertionOption[] {
  const result = currentResult(draft);
  return result && passesNear(point, result.plan.route.geometry.coordinates, withinMeters).length ? insertionOptions(draft, point, withinMeters) : [];
}
/**
 * Where a candidate can be inserted into the ordered points of the current result:
 * before the end point of the leg whose geometry passes closest. Loops / out-and-back
 * routes can pass the candidate more than once; then several options are returned and
 * the user chooses — the app never guesses silently.
 */
export function insertionOptions(draft: RouteDraft, poi: Pick<RoutePoi, 'latitude' | 'longitude'>, corridorMeters?: number): InsertionOption[] {
  const result = currentResult(draft);
  if (!result || draft.points.length >= MAX_ROUTE_POINTS) return [];
  const route = result.plan.route;
  const coordinates = route.geometry.coordinates;
  const last = coordinates.length - 1;
  const legs = route.legs?.length === draft.points.length - 1 ? route.legs : [{startIndex: 0, endIndex: last}];
  const nearest = nearestOnLine(poi, coordinates);
  const passes = passesNear(poi, coordinates, corridorMeters ?? Math.max(POI_CORRIDOR_METERS, nearest.distanceMeters + 50));
  const options = new Map<number, InsertionOption>();
  for (const pass of passes.length ? passes : [nearest]) {
    let leg = legs.findIndex(entry => pass.segmentIndex >= entry.startIndex && pass.segmentIndex < entry.endIndex);
    if (leg < 0) leg = legs.length - 1;
    const option = {insertAt: leg + 1, afterIndex: leg, alongMeters: pass.alongMeters};
    if (!options.has(option.insertAt)) options.set(option.insertAt, option);
  }
  return [...options.values()].sort((a, b) => a.alongMeters - b.alongMeters);
}

export function withInsertedPoint(points: DraftPoint[], insertAt: number, entry: DraftPoint): DraftPoint[] {
  return [...points.slice(0, insertAt), entry, ...points.slice(insertAt)];
}

export type RouteDelta = {distanceMeters: number; durationSeconds: number; ascentMeters: number | null};
export function routeDelta(before: PlannedRoute, after: PlannedRoute): RouteDelta {
  const ascent = before.elevationGainMeters == null || after.elevationGainMeters == null ? null : after.elevationGainMeters - before.elevationGainMeters;
  return {distanceMeters: after.distanceMeters - before.distanceMeters, durationSeconds: after.durationSeconds - before.durationSeconds, ascentMeters: ascent};
}

/**
 * Straight-line distance between the requested point and the geometry vertex where the
 * router attached it (ORS way_points → leg boundary). Null without leg data.
 */
export function snapOffsetMeters(route: PlannedRoute, pointIndex: number, target: Pick<RoutePoi, 'latitude' | 'longitude'>): number | null {
  const leg = route.legs?.[pointIndex - 1];
  const vertex = leg ? route.geometry.coordinates[leg.endIndex] : undefined;
  if (!vertex) return null;
  return Math.round(haversineMeters({latitude: vertex[1], longitude: vertex[0]}, target));
}

export function stopFromPoi(pointId: string, poi: RoutePoi, retrievedAt: string, snapOffset: number | null, breakMinutes: number): DraftStop {
  const provenance: StopPoi = {id: poi.id, osmType: poi.osmType, osmId: poi.osmId, category: poi.category, name: poi.name,
    locationKind: poi.locationKind, distanceFromRouteMeters: poi.distanceFromRouteMeters, retrievedAt, snapOffsetMeters: snapOffset};
  return {pointId, breakMinutes, source: 'openstreetmap', poi: provenance};
}

export function clampBreak(minutes: number): number {
  const stepped = Math.round(minutes / BREAK_STEP_MINUTES) * BREAK_STEP_MINUTES;
  return Math.min(MAX_BREAK_MINUTES, Math.max(0, stepped));
}
/** Sets a break on a point: creates a user stop on demand, drops an empty user stop. */
export function setBreak(draft: RouteDraft, pointId: string, minutes: number): RouteDraft {
  const index = draft.points.findIndex(point => point.id === pointId);
  if (index <= 0 || index >= draft.points.length - 1) return draft;
  const value = clampBreak(minutes);
  const existing = draft.stops.find(stop => stop.pointId === pointId);
  if (!existing) return value > 0 ? {...draft, stops: [...draft.stops, {pointId, breakMinutes: value, source: 'user'}]} : draft;
  if (existing.source === 'user' && value === 0) return {...draft, stops: draft.stops.filter(stop => stop !== existing)};
  return {...draft, stops: draft.stops.map(stop => stop === existing ? {...stop, breakMinutes: value} : stop)};
}
