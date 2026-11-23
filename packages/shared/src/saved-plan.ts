import { z } from 'zod';
import { GeoPointSchema, HikePlanRequestSchema, HikePlanResponseSchema, MAX_VIA_POINTS, orderedRequestPoints } from './contracts';
export const SavedPlanSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: z.string().trim().min(1).max(100),
  routeId: z.string().max(100).nullable(), geometrySource: z.literal('openrouteservice'),
  orderedWaypoints: z.array(GeoPointSchema).min(2).max(MAX_VIA_POINTS + 2),
  // F3: which editor reopens the plan. Absent on F2 records, meaning the existing Planner.
  editor: z.enum(['planner', 'create']).optional(),
  departureDateTime: z.string().datetime({offset:true}).nullable(), plannedStops: z.array(z.never()).max(0),
  revision: z.number().int().positive(), lastModified: z.string().datetime(),
  request: HikePlanRequestSchema, results: HikePlanResponseSchema,
}).refine(p => JSON.stringify(p.orderedWaypoints) === JSON.stringify(orderedRequestPoints(p.request)), 'Waypoints must match inputs')
  .refine(p => p.editor === 'create' || !p.request.via?.length, 'Only Create plans have intermediate points')
  .refine(p => !p.results.route.legs || p.results.route.legs.length === p.orderedWaypoints.length - 1, 'One leg per pair of points');
export type SavedPlan = z.infer<typeof SavedPlanSchema>;
