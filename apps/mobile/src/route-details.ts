import { GeoPointSchema, HikePlanRequestSchema, type PacePreset, type GeoPoint, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';
import { homeRoutes, type HomeRoute } from './home-routes';

export function resolveRouteDetails(routeId: unknown) {
  if (typeof routeId !== 'string') return null;
  const route = homeRoutes.find(item => item.id === routeId);
  if (!route) return null;
  return {route, geometry: {status: 'unavailable', reason: 'not-sourced'},
    waypoints: {status: 'unavailable', reason: 'not-sourced'}} as const;
}
export type PublishedRouteDetails = NonNullable<ReturnType<typeof resolveRouteDetails>>;

export type PlanningReference = {
  selectedRoute: HomeRoute | null;
  start: GeoPoint | null; end: GeoPoint | null; date: string;
  plan: HikePlanResponse | null; plannedHike: HikePlanRequest | null;
  planRevision: number; loading: boolean;
  // F5: pace of the same selected route, so every surface shows the same walking time.
  schedule?: {state: {pace: PacePreset | null}};
};
const samePoint = (a: GeoPoint | null, b: GeoPoint | null) => a !== null && b !== null &&
  a.latitude === b.latitude && a.longitude === b.longitude;

export function supportedPreset(route: HomeRoute) {
  if (!route.preset || !GeoPointSchema.safeParse(route.preset.start).success ||
      !GeoPointSchema.safeParse(route.preset.end).success || samePoint(route.preset.start, route.preset.end)) return null;
  return route.preset;
}

export function plannerHandoff(route: HomeRoute, session: PlanningReference): 'manual' | 'resume' | 'apply' | 'confirm' {
  const preset = supportedPreset(route);
  if (!preset) return 'manual';
  if (session.selectedRoute?.id === route.id && samePoint(session.start, preset.start) && samePoint(session.end, preset.end)) return 'resume';
  return session.start || session.end || session.plan || session.loading ? 'confirm' : 'apply';
}

export function associatedRoutePlan(routeId: string, session: PlanningReference) {
  if (session.selectedRoute?.id !== routeId || !supportedPreset(session.selectedRoute) ||
      !session.plan || !session.plannedHike || session.loading || !Number.isSafeInteger(session.planRevision) || session.planRevision < 0 ||
      !HikePlanRequestSchema.safeParse({start: session.start, end: session.end, date: session.date}).success ||
      session.date !== session.plannedHike.date || !samePoint(session.start, session.plannedHike.start) ||
      !samePoint(session.end, session.plannedHike.end)) return null;
  return {routeId, revision: session.planRevision, hike: session.plannedHike, plan: session.plan, pace: session.schedule?.state.pace ?? null};
}
export type AssociatedRoutePlan = Omit<NonNullable<ReturnType<typeof associatedRoutePlan>>, 'pace'> & {pace?: PacePreset | null};

// Captured by replacement confirmation, then checked against the current session.
export function planningSelectionKey(session: PlanningReference) {
  return JSON.stringify([session.planRevision, session.start, session.end, session.date, session.selectedRoute?.id]);
}
