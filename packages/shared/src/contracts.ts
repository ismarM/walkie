import { z } from 'zod';
import { TimeZoneIdSchema } from './time-zone';

export const GeoPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const CalendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Expected a valid calendar date.');
const samePoint = (a: {latitude: number; longitude: number}, b: {latitude: number; longitude: number}) =>
  a.latitude === b.latitude && a.longitude === b.longitude;
const EndpointRequestSchema = z.object({start: GeoPointSchema, end: GeoPointSchema, date: CalendarDateSchema});
// F3: at most 8 intermediate points, so a route has 2..10 ordered points in total.
export const MAX_VIA_POINTS = 8;
/** Two-point request used where intermediate points are not supported (preparation). */
export const EndpointHikeRequestSchema = EndpointRequestSchema
  .refine(({start, end}) => !samePoint(start, end), 'Start and end must differ.');
// UI6: a route may end where it started, but only over a point in between; two equal neighbours cannot be routed.
export const HikePlanRequestSchema = EndpointRequestSchema.extend({via: z.array(GeoPointSchema).max(MAX_VIA_POINTS).optional()})
  .refine(request => orderedRequestPoints(request).every((point, index, all) => index === 0 || !samePoint(point, all[index - 1]!)),
    'Consecutive points must differ.');
// UI6: "Nova pot" recalculates after every change and shows neither the daily weather nor the points of interest of this answer.
// The flag belongs to the request only: HikePlanRequestSchema drops it, so it is never stored in a plan.
export const PlanOptionsSchema = z.object({routeOnly: z.boolean().optional()});
/** Routing order: start, every via point in order, end. */
export function orderedRequestPoints(request: {start: GeoPoint; end: GeoPoint; via?: GeoPoint[] | undefined}): GeoPoint[] {
  return [request.start, ...(request.via ?? []), request.end];
}
const CoordinateSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const RouteGeometrySchema = z.object({type: z.literal('LineString'), coordinates: z.array(CoordinateSchema).min(2)});
// One leg per pair of consecutive requested points; indices refer to geometry vertices.
export const RouteLegSchema = z.object({
  distanceMeters: z.number().finite().nonnegative(), durationSeconds: z.number().finite().nonnegative(),
  startIndex: z.number().int().nonnegative(), endIndex: z.number().int().nonnegative(),
});
export const PlannedRouteSchema = z.object({
  distanceMeters: z.number().nonnegative(), durationSeconds: z.number().nonnegative(),
  elevationGainMeters: z.number().nonnegative().nullable().optional(), geometry: RouteGeometrySchema,
  legs: z.array(RouteLegSchema).min(1).max(MAX_VIA_POINTS + 1).optional(),
}).superRefine((route, ctx) => {
  if (!route.legs?.length) return;
  const last = route.geometry.coordinates.length - 1;
  const valid = route.legs.every((leg, index, legs) => leg.startIndex <= leg.endIndex && leg.endIndex <= last &&
    (index === 0 ? leg.startIndex === 0 : leg.startIndex === legs[index - 1]!.endIndex)) &&
    route.legs[route.legs.length - 1]!.endIndex === last;
  if (!valid) ctx.addIssue({code: 'custom', path: ['legs'], message: 'Legs must be contiguous and cover the geometry.'});
});
export const WeatherSampleSchema = GeoPointSchema.extend({date: CalendarDateSchema, temperatureC: z.number(), precipitationProbability: z.number().min(0).max(100), windSpeedKmh: z.number().nonnegative()});
export const WeatherResultSchema = z.discriminatedUnion('status', [
  z.object({status: z.literal('available'), samples: z.array(WeatherSampleSchema)}),
  z.object({status: z.literal('unavailable'), samples: z.array(WeatherSampleSchema).max(0)}),
]);
export const PointOfInterestSchema = GeoPointSchema.extend({id: z.string(), name: z.string(), type: z.enum(['mountain_hut', 'drinking_water', 'shelter', 'viewpoint'])});
export const PointsOfInterestResultSchema = z.discriminatedUnion('status', [
  z.object({status: z.literal('available'), items: z.array(PointOfInterestSchema)}),
  z.object({status: z.literal('unavailable'), items: z.array(PointOfInterestSchema).max(0)}),
]);
export const HikingWarningSchema = z.object({code: z.string(), severity: z.enum(['info', 'warning']), message: z.string()});
// F5 (additive): IANA zone of every ordered point (start, via…, end), resolved from coordinates on the server.
export const HikePlanResponseSchema = z.object({route: PlannedRouteSchema, weather: WeatherResultSchema, pointsOfInterest: PointsOfInterestResultSchema, warnings: z.array(HikingWarningSchema),
  waypointTimeZones: z.array(TimeZoneIdSchema).min(2).max(MAX_VIA_POINTS + 2).optional()});
export const ApiErrorSchema = z.object({error: z.object({code: z.enum(['INVALID_REQUEST', 'ROUTE_NOT_FOUND', 'ROUTING_UNAVAILABLE', 'ROUTING_RATE_LIMITED', 'INTERNAL_ERROR',
  // F5R: forecast rate limit. PREPARATION_RATE_LIMITED is the pre-F5R name, still accepted from an older API.
  'FORECAST_RATE_LIMITED', 'PREPARATION_RATE_LIMITED', 'FORECAST_UNAVAILABLE', 'PLACES_RATE_LIMITED', 'PLACES_UNAVAILABLE', 'MAP_RATE_LIMITED']), message: z.string()})});
export const HealthResponseSchema = z.object({status: z.literal('ok')});
export type GeoPoint = z.infer<typeof GeoPointSchema>;
export type HikePlanRequest = z.infer<typeof HikePlanRequestSchema>;
export type RouteGeometry = z.infer<typeof RouteGeometrySchema>;
export type PlannedRoute = z.infer<typeof PlannedRouteSchema>;
export type RouteLeg = z.infer<typeof RouteLegSchema>;
export type WeatherSample = z.infer<typeof WeatherSampleSchema>;
export type WeatherResult = z.infer<typeof WeatherResultSchema>;
export type PointOfInterest = z.infer<typeof PointOfInterestSchema>;
export type PointsOfInterestResult = z.infer<typeof PointsOfInterestResultSchema>;
export type HikingWarning = z.infer<typeof HikingWarningSchema>;
export type HikePlanResponse = z.infer<typeof HikePlanResponseSchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export function toGeoJsonCoordinate(point: GeoPoint): [number, number] { return [point.longitude, point.latitude]; }
