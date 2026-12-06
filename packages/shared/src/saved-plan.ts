import { z } from 'zod';
import { GeoPointSchema, HikePlanRequestSchema, HikePlanResponseSchema, MAX_VIA_POINTS, orderedRequestPoints } from './contracts';
import { FINGERPRINT_PATTERN } from './fingerprint';
import { ScheduleWeatherSchema } from './forecast';
import { PacePresetSchema } from './pace';
import { PreparationNoticeCodeSchema, PreparationSuggestionsSchema } from './preparation';
import { planTimeZones } from './selected-route';
import { TimeZoneIdSchema, offsetMatchesZone } from './time-zone';
import { PointLabelSchema } from './places';
import { BREAK_STEP_MINUTES, MAX_BREAK_MINUTES, PoiCategorySchema, PoiLocationKindSchema } from './poi';
// F4: a planned stop on an intermediate point. Candidates (RoutePoi) are never stored
// as stops implicitly; a stop records only what the user explicitly chose.
export const PlannedStopSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  waypointIndex: z.number().int().min(1).max(MAX_VIA_POINTS),
  breakMinutes: z.number().int().min(0).max(MAX_BREAK_MINUTES).refine(value => value % BREAK_STEP_MINUTES === 0, 'Break must be a multiple of 5 minutes.'),
  label: z.string().trim().min(1).max(100),
  source: z.enum(['user', 'openstreetmap']),
  poi: z.object({
    id: z.string().regex(/^osm-(node|way|relation)-\d+$/), osmType: z.enum(['node', 'way', 'relation']), osmId: z.number().int().positive(),
    category: PoiCategorySchema, name: z.string().min(1).max(200).nullable(), locationKind: PoiLocationKindSchema,
    distanceFromRouteMeters: z.number().finite().nonnegative(), retrievedAt: z.string().datetime(),
    snapOffsetMeters: z.number().finite().nonnegative().nullable(),
  }).strict().optional(),
}).strict().refine(stop => (stop.source === 'openstreetmap') === (stop.poi !== undefined), 'OSM stops need POI provenance.');
export type PlannedStop = z.infer<typeof PlannedStopSchema>;
// F5: the last AI advice with the fingerprints it was generated for. Outdated is derived locally.
export const StoredPreparationSchema = z.strictObject({
  routeFingerprint: z.string().regex(FINGERPRINT_PATTERN), scheduleFingerprint: z.string().min(1).max(64).nullable(),
  weatherFingerprint: z.string().min(1).max(64).nullable(), preferencesFingerprint: z.string().min(1).max(64),
  generatedAt: z.string().datetime(), source: z.enum(['mock', 'mistral']),
  suggestions: PreparationSuggestionsSchema, noticeCodes: z.array(PreparationNoticeCodeSchema).max(6),
});
export type StoredPreparation = z.infer<typeof StoredPreparationSchema>;
// The last hourly forecast with the fingerprints of the route and schedule it was retrieved for.
export const StoredForecastSchema = z.strictObject({
  routeFingerprint: z.string().regex(FINGERPRINT_PATTERN), scheduleFingerprint: z.string().min(1).max(64).nullable(), weather: ScheduleWeatherSchema,
});
export type StoredForecast = z.infer<typeof StoredForecastSchema>;
export const SavedPlanSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: z.string().trim().min(1).max(100),
  routeId: z.string().max(100).nullable(), geometrySource: z.literal('openrouteservice'),
  orderedWaypoints: z.array(GeoPointSchema).min(2).max(MAX_VIA_POINTS + 2),
  // F3: which editor reopens the plan. Absent on F2 records, meaning the existing Planner.
  editor: z.enum(['planner', 'create']).optional(),
  departureDateTime: z.string().datetime({offset:true}).nullable(), plannedStops: z.array(PlannedStopSchema).max(MAX_VIA_POINTS),
  revision: z.number().int().positive(), lastModified: z.string().datetime(),
  request: HikePlanRequestSchema, results: HikePlanResponseSchema,
  // F5 (all optional so F2–F4 records still parse): destination zones, per-hike pace override, last hourly forecast and advice.
  waypointTimeZones: z.array(TimeZoneIdSchema).min(2).max(MAX_VIA_POINTS + 2).optional(),
  // F5S: display-only waypoint names, one entry (or null) per ordered waypoint. Never part of route identity.
  waypointLabels: z.array(PointLabelSchema.nullable()).min(2).max(MAX_VIA_POINTS + 2).optional(),
  pace: PacePresetSchema.optional(), scheduleForecast: StoredForecastSchema.optional(), preparation: StoredPreparationSchema.optional(),
}).refine(p => JSON.stringify(p.orderedWaypoints) === JSON.stringify(orderedRequestPoints(p.request)), 'Waypoints must match inputs')
  .refine(p => p.waypointLabels === undefined || p.waypointLabels.length === p.orderedWaypoints.length, 'One label entry per waypoint')
  .refine(p => p.editor === 'create' || !p.request.via?.length, 'Only Create plans have intermediate points')
  .refine(p => p.editor === 'create' || p.plannedStops.length === 0, 'Only Create plans have stops')
  .refine(p => p.plannedStops.every(stop => stop.waypointIndex < p.orderedWaypoints.length - 1), 'Stops must be on intermediate points')
  .refine(p => new Set(p.plannedStops.map(stop => stop.waypointIndex)).size === p.plannedStops.length, 'One stop per point')
  .refine(p => {
    if (p.departureDateTime === null) return true;
    const zones = planTimeZones(p);
    return zones !== null && zones.length === p.orderedWaypoints.length && offsetMatchesZone(p.departureDateTime, zones[0]!);
  }, 'A departure needs the start point time zone and a matching UTC offset')
  .refine(p => !p.results.route.legs || p.results.route.legs.length === p.orderedWaypoints.length - 1, 'One leg per pair of points');
export type SavedPlan = z.infer<typeof SavedPlanSchema>;
