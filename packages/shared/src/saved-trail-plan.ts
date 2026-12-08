import { z } from 'zod';
import { StoredForecastSchema } from './saved-plan';
import { PacePresetSchema } from './pace';
import { OffsetIsoSchema } from './schedule';
import { DurationModelSchema } from './selected-route';
import { TimeZoneIdSchema, offsetMatchesZone } from './time-zone';
import { MAX_BREAK_MINUTES } from './poi';
import { CatalogueTrailCopySchema, TRAIL_TIME_ZONE, TrailDirectionSchema, TrailStopSchema, buildCatalogueTrailRoute, type TrailPlanResult } from './trail-plan';

// F6b §10: a saved plan on the actual line of a catalogue trail. It is a SEPARATE record shape from the ORS `SavedPlanSchema`
// (discriminated by `geometrySource`), stored in the same plans collection. Builds that do not know it fail to parse it and show
// "Nepodprta različica načrta" instead of crashing (verified in saved-trail-plan.test.ts against the real SavedPlanSchema).
// The plan keeps a full copy of the route geometry: reopening never re-routes, never reads the catalogue, and works offline.
export const MAX_TRAIL_PLAN_PAYLOAD_CHARS = 300_000; // below the 350 000-character record bound used by the store and Firestore rules

export const SavedTrailPlanSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: z.string().trim().min(1).max(100),
  geometrySource: z.literal('catalogue-trail'),
  routeId: z.string().regex(/^[a-z0-9-]{1,64}$/),
  trail: CatalogueTrailCopySchema,
  direction: TrailDirectionSchema, stops: z.array(TrailStopSchema).max(8), includeHighest: z.boolean(),
  turnAroundBreakMinutes: z.number().int().min(0).max(MAX_BREAK_MINUTES),
  departureDateTime: OffsetIsoSchema.nullable(), pace: PacePresetSchema.optional(),
  durationModel: DurationModelSchema.nullable(),
  waypointTimeZones: z.array(TimeZoneIdSchema).min(2).max(10).optional(),
  scheduleForecast: StoredForecastSchema.optional(),
  /** Set when the hiker chose "Obdrži" for a newer catalogue version: the notice is not shown again for this version. */
  keptAgainst: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+$/).optional(),
  revision: z.number().int().positive(), lastModified: z.string().datetime(),
}).superRefine((plan, ctx) => {
  const issue = (message: string) => ctx.addIssue({code: 'custom', message});
  if (plan.routeId !== plan.trail.id) issue('The plan route id is the copied route.');
  if (plan.departureDateTime !== null && !offsetMatchesZone(plan.departureDateTime, TRAIL_TIME_ZONE)) issue('A departure needs the UTC offset of the start time zone.');
  if (plan.direction === 'return-same-way' && plan.trail.loop) issue('A loop has no return.');
});
export type SavedTrailPlan = z.infer<typeof SavedTrailPlanSchema>;

export type StoredPlan = {kind: 'ors'; plan: import('./saved-plan').SavedPlan} | {kind: 'catalogue-trail'; plan: SavedTrailPlan};
/** The snapshot of a saved trail plan. Rebuilt from the stored copy only, so it is identical every time it is reopened. */
export function trailSnapshotOf(plan: SavedTrailPlan, validated?: boolean): TrailPlanResult {
  return buildCatalogueTrailRoute({copy: plan.trail, direction: plan.direction, stops: plan.stops, includeHighest: plan.includeHighest,
    turnAroundBreakMinutes: plan.turnAroundBreakMinutes, ...(validated === undefined ? {} : {validated})});
}
/** Whether a newer or different catalogue entry exists than the one the plan copied. */
export function catalogueChange(plan: SavedTrailPlan, current: {catalogueVersion: string; contentHash: string} | null): 'same' | 'newer' | 'withdrawn' {
  if (current === null) return 'withdrawn';
  return current.contentHash === plan.trail.contentHash ? 'same' : 'newer';
}
