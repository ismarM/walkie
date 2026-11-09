import { z } from 'zod';

export const GeoPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const CalendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Expected a valid calendar date.');
export const HikePlanRequestSchema = z.object({start: GeoPointSchema, end: GeoPointSchema, date: CalendarDateSchema})
  .refine(({start, end}) => start.latitude !== end.latitude || start.longitude !== end.longitude, 'Start and end must differ.');
const CoordinateSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const RouteGeometrySchema = z.object({type: z.literal('LineString'), coordinates: z.array(CoordinateSchema).min(2)});
export const PlannedRouteSchema = z.object({
  distanceMeters: z.number().nonnegative(), durationSeconds: z.number().nonnegative(),
  elevationGainMeters: z.number().nonnegative().nullable().optional(), geometry: RouteGeometrySchema,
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
export const HikePlanResponseSchema = z.object({route: PlannedRouteSchema, weather: WeatherResultSchema, pointsOfInterest: PointsOfInterestResultSchema, warnings: z.array(HikingWarningSchema)});
export const ApiErrorSchema = z.object({error: z.object({code: z.enum(['INVALID_REQUEST', 'ROUTE_NOT_FOUND', 'ROUTING_UNAVAILABLE', 'INTERNAL_ERROR', 'PREPARATION_RATE_LIMITED', 'PREPARATION_INVALID_RESPONSE', 'PREPARATION_UNAVAILABLE', 'PREPARATION_TIMEOUT']), message: z.string()})});
export const HealthResponseSchema = z.object({status: z.literal('ok')});
export type GeoPoint = z.infer<typeof GeoPointSchema>;
export type HikePlanRequest = z.infer<typeof HikePlanRequestSchema>;
export type RouteGeometry = z.infer<typeof RouteGeometrySchema>;
export type PlannedRoute = z.infer<typeof PlannedRouteSchema>;
export type WeatherSample = z.infer<typeof WeatherSampleSchema>;
export type WeatherResult = z.infer<typeof WeatherResultSchema>;
export type PointOfInterest = z.infer<typeof PointOfInterestSchema>;
export type PointsOfInterestResult = z.infer<typeof PointsOfInterestResultSchema>;
export type HikingWarning = z.infer<typeof HikingWarningSchema>;
export type HikePlanResponse = z.infer<typeof HikePlanResponseSchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export function toGeoJsonCoordinate(point: GeoPoint): [number, number] { return [point.longitude, point.latitude]; }
