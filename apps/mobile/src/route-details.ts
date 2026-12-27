import { GeoPointSchema, type GeoPoint } from '@walkie/shared';
import { homeRoutes, type HomeRoute } from './home-routes';

export function resolveRouteDetails(routeId: unknown) {
  if (typeof routeId !== 'string') return null;
  const route = homeRoutes.find(item => item.id === routeId);
  if (!route) return null;
  return {route, geometry: {status: 'unavailable', reason: 'not-sourced'},
    waypoints: {status: 'unavailable', reason: 'not-sourced'}} as const;
}
export type PublishedRouteDetails = NonNullable<ReturnType<typeof resolveRouteDetails>>;

const samePoint = (a: GeoPoint, b: GeoPoint) => a.latitude === b.latitude && a.longitude === b.longitude;

export function supportedPreset(route: HomeRoute) {
  if (!route.preset || !GeoPointSchema.safeParse(route.preset.start).success ||
      !GeoPointSchema.safeParse(route.preset.end).success || samePoint(route.preset.start, route.preset.end)) return null;
  return route.preset;
}
