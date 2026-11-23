import { HikePlanRequestSchema, MAX_VIA_POINTS, SavedPlanSchema, orderedRequestPoints,
  type GeoPoint, type HikePlanRequest, type HikePlanResponse, type SavedPlan } from '@walkie/shared';

// F3 "Ustvari svojo pot" domain. Pure and UI-free: the ordered `points` array is the
// single source of truth; roles (start / via / finish) are derived from position.
export const MAX_ROUTE_POINTS = MAX_VIA_POINTS + 2;
export type DraftPoint = {id: string; point: GeoPoint};
export type PointRole = 'start' | 'via' | 'end';
export type CalculatedRoute = {fingerprint: string; points: DraftPoint[]; request: HikePlanRequest; plan: HikePlanResponse};
/** The saved plan this draft was opened from or last saved as. */
export type DraftOrigin = {id: string; name: string; revision: number; routeId: string | null; departureDateTime: string | null};
export type RouteDraft = {points: DraftPoint[]; date: string; calculated: CalculatedRoute | null; origin: DraftOrigin | null};

export const emptyDraft = (date: string): RouteDraft => ({points: [], date, calculated: null, origin: null});

export function pointRole(index: number, count: number): PointRole {
  return index === 0 ? 'start' : index === count - 1 && count > 1 ? 'end' : 'via';
}

/** 1st tap = start, 2nd = finish, later taps insert a via point before the finish. */
export function addPoint(draft: RouteDraft, point: GeoPoint, id: string): RouteDraft {
  if (draft.points.length >= MAX_ROUTE_POINTS) return draft;
  const entry = {id, point};
  const points = draft.points.length < 2 ? [...draft.points, entry]
    : [...draft.points.slice(0, -1), entry, draft.points[draft.points.length - 1]!];
  return {...draft, points};
}
export function movePoint(draft: RouteDraft, index: number, delta: -1 | 1): RouteDraft {
  const target = index + delta;
  if (index < 0 || index >= draft.points.length || target < 0 || target >= draft.points.length) return draft;
  const points = [...draft.points];
  [points[index], points[target]] = [points[target]!, points[index]!];
  return {...draft, points};
}
export function removePoint(draft: RouteDraft, index: number): RouteDraft {
  if (index < 0 || index >= draft.points.length) return draft;
  return {...draft, points: draft.points.filter((_, position) => position !== index)};
}
export const clearPoints = (draft: RouteDraft): RouteDraft => ({...draft, points: []});
/** Restores the exact points of the last successful calculation. */
export function revertToCalculated(draft: RouteDraft): RouteDraft {
  return draft.calculated ? {...draft, points: draft.calculated.points} : draft;
}

/** Identity of routing inputs: coordinates, their order and the date. IDs are irrelevant. */
export function draftFingerprint(points: DraftPoint[], date: string): string {
  return JSON.stringify([date, points.map(({point}) => [point.latitude, point.longitude])]);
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
export function toSavedPlan(draft: RouteDraft, name: string, mode: 'save' | 'copy', now: Date, newId: () => string): SavedPlan | null {
  const result = currentResult(draft);
  if (!result) return null;
  const update = mode === 'save' && draft.origin !== null;
  const parsed = SavedPlanSchema.safeParse({
    id: update ? draft.origin!.id : newId(), name, editor: 'create',
    routeId: draft.origin?.routeId ?? null, geometrySource: 'openrouteservice',
    orderedWaypoints: orderedRequestPoints(result.request),
    departureDateTime: draft.origin?.departureDateTime ?? null, plannedStops: [],
    revision: update ? draft.origin!.revision + 1 : 1, lastModified: now.toISOString(),
    request: result.request, results: result.plan,
  });
  return parsed.success ? parsed.data : null;
}

/** Reopens a saved plan with its stored result as current — no routing call. */
export function draftFromSaved(saved: SavedPlan, ids: (index: number) => string): RouteDraft {
  const points = orderedRequestPoints(saved.request).map((point, index) => ({id: ids(index), point}));
  return {points, date: saved.request.date,
    calculated: {fingerprint: draftFingerprint(points, saved.request.date), points, request: saved.request, plan: saved.results},
    origin: {id: saved.id, name: saved.name, revision: saved.revision, routeId: saved.routeId, departureDateTime: saved.departureDateTime}};
}
