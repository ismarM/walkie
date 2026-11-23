import { z } from 'zod';
import { GeoPointSchema, HikePlanRequestSchema, HikePlanResponseSchema } from './contracts';
export const SavedPlanSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: z.string().trim().min(1).max(100),
  routeId: z.string().max(100).nullable(), geometrySource: z.literal('openrouteservice'),
  orderedWaypoints: z.array(GeoPointSchema).length(2),
  departureDateTime: z.string().datetime({offset:true}).nullable(), plannedStops: z.array(z.never()).max(0),
  revision: z.number().int().positive(), lastModified: z.string().datetime(),
  request: HikePlanRequestSchema, results: HikePlanResponseSchema,
}).refine(p => JSON.stringify(p.orderedWaypoints) === JSON.stringify([p.request.start, p.request.end]), 'Waypoints must match inputs');
export type SavedPlan = z.infer<typeof SavedPlanSchema>;
