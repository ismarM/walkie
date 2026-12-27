import { HikePlanRequestSchema, MAX_VIA_POINTS, SavedPlanSchema, orderedRequestPoints,
  type GeoPoint, type HikePlanRequest, type PointLabel, type HikePlanResponse, type PlannedStop, type SavedPlan } from '@walkie/shared';
import { poiCategoryLabels, newRouteStrings } from './strings';
import { savedScheduleFields, type PlanScheduleState } from './plan-schedule';

// "Nova pot" domain (F3, UI6). Pure and UI-free: the ordered `points` array is the
// single source of truth; roles (start / via / finish) are derived from position.
export const MAX_ROUTE_POINTS = MAX_VIA_POINTS + 2;
/** F5S: `label` is the display-only name of a searched place. It is NOT part of any fingerprint (draftFingerprint ignores it). */
export type DraftPoint = {id: string; point: GeoPoint; label?: PointLabel};
export type PointRole = 'start' | 'via' | 'end';
export type CalculatedRoute = {fingerprint: string; request: HikePlanRequest; plan: HikePlanResponse};
/** The saved plan this draft was opened from or last saved as. */
export type DraftOrigin = {id: string; name: string; revision: number};
/** F4: a planned stop attached to a draft point by ID, so reordering keeps it attached. */
export type StopPoi = NonNullable<PlannedStop['poi']>;
export type DraftStop = {pointId: string; breakMinutes: number; source: 'user' | 'openstreetmap'; poi?: StopPoi};
/** `routeId`: the photo route whose sourced points these are. It is dropped with the first change of points. */
export type RouteDraft = {points: DraftPoint[]; date: string; calculated: CalculatedRoute | null; origin: DraftOrigin | null; stops: DraftStop[]; routeId: string | null};

export const emptyDraft = (date: string): RouteDraft => ({points: [], date, calculated: null, origin: null, stops: [], routeId: null});

export function pointRole(index: number, count: number): PointRole {
  return index === 0 ? 'start' : index === count - 1 && count > 1 ? 'end' : 'via';
}

/** UI6: 1st = start, 2nd = end, every later point is the new end, so the numbers follow the order of taps. */
export function addPoint(draft: RouteDraft, point: GeoPoint, id: string, label?: PointLabel): RouteDraft {
  return insertPoint(draft, draft.points.length, point, id, label);
}
/** Puts a point before the one now at `index`. Returns the same draft at the point limit. */
export function insertPoint(draft: RouteDraft, index: number, point: GeoPoint, id: string, label?: PointLabel): RouteDraft {
  if (draft.points.length >= MAX_ROUTE_POINTS || index < 0 || index > draft.points.length) return draft;
  return {...draft, points: [...draft.points.slice(0, index), {id, point, ...(label ? {label} : {})}, ...draft.points.slice(index)]};
}
/** Replaces the location (and label) of one point. The stop attached to the old point is removed with it. */
export function replacePoint(draft: RouteDraft, index: number, point: GeoPoint, id: string, label?: PointLabel): RouteDraft {
  if (index < 0 || index >= draft.points.length) return draft;
  const old = draft.points[index]!.id;
  const points = draft.points.map((entry, position) => position === index ? {id, point, ...(label ? {label} : {})} : entry);
  return {...draft, points, stops: draft.stops.filter(stop => stop.pointId !== old)};
}
export function movePoint(draft: RouteDraft, from: number, to: number): RouteDraft {
  const count = draft.points.length;
  if (from === to || from < 0 || from >= count || to < 0 || to >= count) return draft;
  const points = [...draft.points];
  points.splice(to, 0, ...points.splice(from, 1));
  return {...draft, points};
}
export function removePoint(draft: RouteDraft, index: number): RouteDraft {
  if (index < 0 || index >= draft.points.length) return draft;
  const removed = draft.points[index]!.id;
  return {...draft, points: draft.points.filter((_, position) => position !== index), stops: draft.stops.filter(stop => stop.pointId !== removed)};
}
/** One change of points that "Razveljavi" can take back. `accepted` marks a stop added from "Ob poti". */
export type PointsBefore = Pick<RouteDraft, 'points' | 'stops' | 'routeId'>;
/** Restores the points of a step. A break changed since then on a point that is still here is kept; a removed point gets its own back. */
export function restorePoints(draft: RouteDraft, before: PointsBefore): RouteDraft {
  const here = new Set(draft.points.map(entry => entry.id));
  const stops = before.points.flatMap(({id}) => (here.has(id) ? draft.stops : before.stops).filter(stop => stop.pointId === id));
  return {...draft, points: before.points, stops, routeId: before.routeId};
}
/** Positions of the first two neighbouring points at the same place, which cannot be routed. */
export function equalNeighbours(draft: RouteDraft): [number, number] | null {
  const index = draft.points.findIndex(({point}, i) => i > 0 && point.latitude === draft.points[i - 1]!.point.latitude && point.longitude === draft.points[i - 1]!.point.longitude);
  return index < 0 ? null : [index - 1, index];
}

/** Identity of routing inputs: coordinates and their order. IDs are irrelevant. F5: the date is NOT part of route
 * identity (changing the departure never reroutes); the parameter is kept for call-site compatibility. */
export function draftFingerprint(points: DraftPoint[], _date?: string): string {
  return JSON.stringify(points.map(({point}) => [point.latitude, point.longitude]));
}
export function draftRequest(draft: RouteDraft): HikePlanRequest | null {
  if (draft.points.length < 2) return null;
  const [first, ...rest] = draft.points;
  const last = rest.pop()!;
  const parsed = HikePlanRequestSchema.safeParse({start: first!.point, end: last.point, date: draft.date,
    ...(rest.length ? {via: rest.map(entry => entry.point)} : {})});
  return parsed.success ? parsed.data : null;
}
/** The calculation that matches the current points, or null if none / stale. */
export function currentResult(draft: RouteDraft): CalculatedRoute | null {
  const calculated = draft.calculated;
  return calculated && calculated.fingerprint === draftFingerprint(draft.points, draft.date) ? calculated : null;
}
export const isStale = (draft: RouteDraft) => draft.calculated !== null && currentResult(draft) === null;

/** Builds the F2 saved plan. Editing keeps the ID and bumps the revision; a copy starts at revision 1. */
export function toSavedPlan(draft: RouteDraft, name: string, mode: 'save' | 'copy', now: Date, newId: () => string, schedule?: PlanScheduleState): SavedPlan | null {
  const result = currentResult(draft);
  if (!result) return null;
  const update = mode === 'save' && draft.origin !== null;
  const parsed = SavedPlanSchema.safeParse({
    id: update ? draft.origin!.id : newId(), name, editor: 'create',
    routeId: draft.routeId, geometrySource: 'openrouteservice',
    orderedWaypoints: orderedRequestPoints(result.request),
    departureDateTime: null, plannedStops: plannedStops(draft),
    ...(draft.points.some(entry => entry.label) ? {waypointLabels: draft.points.map(entry => entry.label ?? null)} : {}),
    revision: update ? draft.origin!.revision + 1 : 1, lastModified: now.toISOString(),
    request: result.request, results: result.plan,
    ...(schedule ? savedScheduleFields(schedule, {results: result.plan}) : {}),
  });
  return parsed.success ? parsed.data : null;
}

/** Stop label: OSM name, else category, else the point's role. Never invented. */
export function stopLabel(stop: DraftStop, index: number): string {
  return stop.poi ? stop.poi.name ?? poiCategoryLabels[stop.poi.category] : newRouteStrings.via(index);
}
/** Stops that apply to the current points: only intermediate points; user stops need a break. */
export function activeStops(draft: RouteDraft): {stop: DraftStop; index: number}[] {
  return draft.points.flatMap((point, index) => {
    const stop = draft.stops.find(entry => entry.pointId === point.id);
    return stop && index > 0 && index < draft.points.length - 1 && (stop.poi || stop.breakMinutes > 0) ? [{stop, index}] : [];
  });
}
export const totalBreakMinutes = (draft: RouteDraft) => activeStops(draft).reduce((sum, {stop}) => sum + stop.breakMinutes, 0);
export function plannedStops(draft: RouteDraft): PlannedStop[] {
  return activeStops(draft).map(({stop, index}) => ({id: `stop-${stop.pointId}`.slice(0, 100), waypointIndex: index,
    breakMinutes: stop.breakMinutes, label: stopLabel(stop, index).slice(0, 100), source: stop.source, ...(stop.poi ? {poi: stop.poi} : {})}));
}

/** Reopens a saved plan, also one that the old Planner stored (UI6 §5), with its stored result as current — no routing call. */
export function draftFromSaved(saved: SavedPlan, ids: (index: number) => string): RouteDraft {
  const points = orderedRequestPoints(saved.request).map((point, index) => {
    const label = saved.waypointLabels?.[index];
    return {id: ids(index), point, ...(label ? {label} : {})};
  });
  const stops = saved.plannedStops.map(stop => ({pointId: points[stop.waypointIndex]!.id, breakMinutes: stop.breakMinutes,
    source: stop.source, ...(stop.poi ? {poi: stop.poi} : {})}));
  return {points, date: saved.request.date, stops, routeId: saved.routeId,
    calculated: {fingerprint: draftFingerprint(points, saved.request.date), request: saved.request, plan: saved.results},
    origin: {id: saved.id, name: saved.name, revision: saved.revision}};
}
