import { z } from 'zod';
import { GeoPointSchema, MAX_VIA_POINTS, orderedRequestPoints, type HikePlanRequest, type HikePlanResponse } from './contracts';
import { FINGERPRINT_PATTERN, fingerprintOf } from './fingerprint';
import { paceFactor, type PacePreset } from './pace';
import { BREAK_STEP_MINUTES, MAX_BREAK_MINUTES, PoiCategorySchema } from './poi';
import type { PlannedStop } from './saved-plan';
import { TimeZoneIdSchema } from './time-zone';

// F5 R1–R8: ONE authoritative route. Geometry and statistics come from the same provider
// (ORS now, verified GPX in F6). Published catalogue facts are never merged into it.
export const MAX_ROUTE_WAYPOINTS = MAX_VIA_POINTS + 2;

/** `elevationMeters` (F6b D7): the measured height of a catalogue-trail waypoint. When present the forecast asks Open-Meteo for that height instead of its coarse grid-cell height (Krn: 1143 m grid vs 2244 m measured = ~4.5 °C). Absent for ORS routes. */
export const SnapshotWaypointSchema = GeoPointSchema.extend({timeZone: TimeZoneIdSchema.nullable(), elevationMeters: z.number().finite().min(-100).max(3000).optional()}).strict();
export const SnapshotStopSchema = z.strictObject({
  waypointIndex: z.number().int().min(1).max(MAX_VIA_POINTS),
  label: z.string().trim().min(1).max(100),
  breakMinutes: z.number().int().min(0).max(MAX_BREAK_MINUTES).refine(value => value % BREAK_STEP_MINUTES === 0),
  source: z.enum(['user', 'openstreetmap']),
  category: PoiCategorySchema.optional(),
});
export const CatalogueSourceSchema = z.strictObject({
  routeId: z.string().regex(/^[a-z0-9-]{1,64}$/), catalogueVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+$/),
  relationVersion: z.number().int().positive(), contentHash: z.string().regex(/^[0-9a-f]{28}$/),
  direction: z.enum(['one-way', 'return-same-way']),
});
/** Which timing model produced the leg durations. `ors` is the provider estimate; the Walkie models are `walkie-din33466` (v1, failed validation, kept so older payloads parse) and `walkie-additive` (v2, F6b §7). */
export const DurationModelSchema = z.discriminatedUnion('id', [
  z.strictObject({id: z.literal('ors')}),
  z.strictObject({id: z.literal('walkie-din33466'), version: z.number().int().positive(), calibration: z.number().positive().max(2)}),
  z.strictObject({id: z.literal('walkie-additive'), version: z.number().int().positive(), minutesPerKm: z.number().positive().max(60),
    minutesPerAscent100: z.number().positive().max(60), minutesPerDescent100: z.number().nonnegative().max(60)}),
]);
export type DurationModel = z.infer<typeof DurationModelSchema>;
export const SelectedRouteSnapshotSchema = z.strictObject({
  fingerprint: z.string().regex(FINGERPRINT_PATTERN),
  geometryOrigin: z.enum(['ors', 'verified-gpx', 'catalogue-osm']),
  publishedRouteId: z.string().max(100).nullable(),
  matchStatus: z.enum(['not_applicable', 'not_verified', 'verified']),
  waypoints: z.array(SnapshotWaypointSchema).min(2).max(MAX_ROUTE_WAYPOINTS),
  legs: z.array(z.strictObject({
    distanceMeters: z.number().finite().nonnegative(), durationSeconds: z.number().finite().nonnegative().nullable(),
  })).min(1).max(MAX_VIA_POINTS + 1),
  stats: z.strictObject({
    distanceMeters: z.number().finite().nonnegative(),
    elevationGainMeters: z.number().finite().nonnegative().nullable(),
    providerDurationSeconds: z.number().finite().nonnegative().nullable(),
    statsSource: z.enum(['ors', 'gpx-geometry', 'catalogue-geometry']),
  }),
  // F6b: where a catalogue trail came from, and which model produced its leg durations (both optional, so F5/F6 snapshots still parse).
  catalogue: CatalogueSourceSchema.optional(),
  durationModel: DurationModelSchema.nullable().optional(),
  stops: z.array(SnapshotStopSchema).max(MAX_VIA_POINTS),
}).superRefine((route, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({code: 'custom', path: [path], message});
  if (route.legs.length !== route.waypoints.length - 1) issue('legs', 'One leg per pair of waypoints.');
  const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, 0.001 * Math.max(a, b));
  if (!close(route.legs.reduce((sum, leg) => sum + leg.distanceMeters, 0), route.stats.distanceMeters)) issue('legs', 'Leg distances must add up to the route distance.');
  const durations = route.legs.map(leg => leg.durationSeconds);
  if (durations.every((value): value is number => value !== null)) {
    if (route.stats.providerDurationSeconds === null || !close(durations.reduce((sum, value) => sum + value, 0), route.stats.providerDurationSeconds)) {
      issue('legs', 'Leg durations must add up to the provider duration.');
    }
  } else if (route.stats.providerDurationSeconds !== null) issue('stats', 'Duration needs a duration for every leg.');
  if (route.geometryOrigin === 'ors' && route.stats.statsSource !== 'ors') issue('stats', 'ORS geometry carries ORS statistics.');
  if (route.geometryOrigin === 'verified-gpx' && route.stats.statsSource !== 'gpx-geometry') issue('stats', 'GPX geometry carries GPX-derived statistics.');
  if (route.geometryOrigin === 'catalogue-osm') {
    if (route.stats.statsSource !== 'catalogue-geometry') issue('stats', 'Catalogue geometry carries catalogue-derived statistics.');
    if (!route.catalogue) issue('catalogue', 'A catalogue route names its catalogue source.');
    if (route.matchStatus !== 'not_verified') issue('matchStatus', 'A catalogue route is never verified.');
    if (route.durationModel?.id === 'ors') issue('durationModel', 'A catalogue route has no ORS estimate.');
    if (route.durationModel == null && durations.some(value => value !== null)) issue('durationModel', 'Durations need the model that produced them.');
  } else {
    if (route.stats.statsSource === 'catalogue-geometry') issue('stats', 'Only catalogue routes carry catalogue statistics.');
    if (route.catalogue) issue('catalogue', 'Only catalogue routes carry a catalogue source.');
    if (route.durationModel && route.durationModel.id !== 'ors') issue('durationModel', 'Only catalogue routes use the Walkie model.');
  }
  if (route.matchStatus === 'verified' && route.geometryOrigin !== 'verified-gpx') issue('matchStatus', 'Only verified GPX can be verified.');
  const indices = route.stops.map(stop => stop.waypointIndex);
  if (new Set(indices).size !== indices.length || indices.some(index => index < 1 || index > route.waypoints.length - 2)) issue('stops', 'Stops sit once on intermediate waypoints.');
});
export type SelectedRouteSnapshot = z.infer<typeof SelectedRouteSnapshotSchema>;

/** Identity of this exact line: full geometry, leg boundaries and durations, ordered waypoints.
 * Date, time, pace, breaks and time zones are deliberately excluded. */
export function routeFingerprint(coordinates: number[][], legs: {startIndex: number; endIndex: number; distanceMeters: number; durationSeconds: number}[] | undefined,
  waypoints: {latitude: number; longitude: number}[]): string {
  return fingerprintOf({c: coordinates, l: (legs ?? []).map(leg => [leg.startIndex, leg.endIndex, leg.distanceMeters, leg.durationSeconds]),
    w: waypoints.map(point => [point.latitude, point.longitude])});
}

export function planTimeZones(plan: {waypointTimeZones?: string[] | undefined; results: {waypointTimeZones?: string[] | undefined}}): string[] | null {
  return plan.waypointTimeZones ?? plan.results.waypointTimeZones ?? null;
}

/** Builds the selected-route snapshot from a calculated plan. Null when inconsistent (never guesses). */
export function buildSelectedRoute(input: {request: HikePlanRequest; plan: HikePlanResponse; stops?: PlannedStop[];
  publishedRouteId?: string | null; waypointTimeZones?: string[] | null}): SelectedRouteSnapshot | null {
  const points = orderedRequestPoints(input.request);
  const route = input.plan.route;
  const legs = route.legs ?? (points.length === 2 ? [{startIndex: 0, endIndex: route.geometry.coordinates.length - 1,
    distanceMeters: route.distanceMeters, durationSeconds: route.durationSeconds}] : undefined);
  if (!legs) return null;
  const zones = input.waypointTimeZones ?? input.plan.waypointTimeZones ?? null;
  const published = input.publishedRouteId ?? null;
  const parsed = SelectedRouteSnapshotSchema.safeParse({
    fingerprint: routeFingerprint(route.geometry.coordinates, legs, points),
    geometryOrigin: 'ors', publishedRouteId: published, matchStatus: published ? 'not_verified' : 'not_applicable',
    waypoints: points.map((point, index) => ({latitude: point.latitude, longitude: point.longitude,
      timeZone: zones && zones.length === points.length ? zones[index]! : null})),
    legs: legs.map(leg => ({distanceMeters: leg.distanceMeters, durationSeconds: leg.durationSeconds})),
    stats: {distanceMeters: route.distanceMeters, elevationGainMeters: route.elevationGainMeters ?? null,
      providerDurationSeconds: route.durationSeconds, statsSource: 'ors'},
    stops: (input.stops ?? []).map(stop => ({waypointIndex: stop.waypointIndex, label: stop.label, breakMinutes: stop.breakMinutes,
      source: stop.source, ...(stop.poi ? {category: stop.poi.category} : {})})),
  });
  return parsed.success ? parsed.data : null;
}

/** R3: the one place every surface obtains distance, ascent and duration. */
export const ROUTE_FIGURE_LABELS = {
  walkingTime: 'Predviden čas hoje', baseline: 'Ocena poti (ORS)', published: 'Po viru', approximate: 'približno',
} as const;
export function routeFigures(route: {distanceMeters: number; elevationGainMeters?: number | null | undefined; durationSeconds?: number | null | undefined},
  pace: PacePreset | null | undefined = null) {
  const factor = paceFactor(pace ?? 'standard');
  const baseline = route.durationSeconds ?? null;
  return {distanceMeters: route.distanceMeters, elevationGainMeters: route.elevationGainMeters ?? null,
    providerDurationSeconds: baseline, factor, walkingSeconds: baseline === null ? null : baseline * factor};
}
