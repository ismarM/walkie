import { z } from 'zod';
import { GeoPointSchema, HikePlanRequestSchema, HikePlanResponseSchema, MAX_VIA_POINTS, orderedRequestPoints } from './contracts';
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
export const SavedPlanSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: z.string().trim().min(1).max(100),
  routeId: z.string().max(100).nullable(), geometrySource: z.literal('openrouteservice'),
  orderedWaypoints: z.array(GeoPointSchema).min(2).max(MAX_VIA_POINTS + 2),
  // F3: which editor reopens the plan. Absent on F2 records, meaning the existing Planner.
  editor: z.enum(['planner', 'create']).optional(),
  departureDateTime: z.string().datetime({offset:true}).nullable(), plannedStops: z.array(PlannedStopSchema).max(MAX_VIA_POINTS),
  revision: z.number().int().positive(), lastModified: z.string().datetime(),
  request: HikePlanRequestSchema, results: HikePlanResponseSchema,
}).refine(p => JSON.stringify(p.orderedWaypoints) === JSON.stringify(orderedRequestPoints(p.request)), 'Waypoints must match inputs')
  .refine(p => p.editor === 'create' || !p.request.via?.length, 'Only Create plans have intermediate points')
  .refine(p => p.editor === 'create' || p.plannedStops.length === 0, 'Only Create plans have stops')
  .refine(p => p.plannedStops.every(stop => stop.waypointIndex < p.orderedWaypoints.length - 1), 'Stops must be on intermediate points')
  .refine(p => new Set(p.plannedStops.map(stop => stop.waypointIndex)).size === p.plannedStops.length, 'One stop per point')
  .refine(p => !p.results.route.legs || p.results.route.legs.length === p.orderedWaypoints.length - 1, 'One leg per pair of points');
export type SavedPlan = z.infer<typeof SavedPlanSchema>;
