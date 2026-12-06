import { z } from 'zod';
import { GeoPointSchema } from './contracts';

// F4 — POI discovery along a calculated route (POST /api/hikes/pois).
// Proposed product bounds (docs/product/F4_POI_STOPS.md), not provider guarantees.
export const POI_CORRIDOR_METERS = 300;
export const POI_CHUNK_VERTICES = 500;
export const POI_MAX_CHUNKS = 8;
/** Adjacent chunks share their boundary vertex, so 8 chunks cover 8·499+1 vertices. */
export const POI_MAX_VERTICES = (POI_CHUNK_VERTICES - 1) * POI_MAX_CHUNKS + 1;
export const POI_MAX_LENGTH_METERS = 100_000;
/** Chunks are cut by length so each bounding-box query stays small; 100 km → ≤8 chunks. */
export const POI_CHUNK_METERS = POI_MAX_LENGTH_METERS / POI_MAX_CHUNKS;
export const POI_MAX_ITEMS = 300;
export const POI_QUERY_VERSION = 'f4-2';
/** Slovenia with a border buffer (D9). */
export const POI_BOUNDS = {minLatitude: 45.2, maxLatitude: 47.1, minLongitude: 13.2, maxLongitude: 16.8} as const;

export const PoiCategorySchema = z.enum(['mountain_hut', 'wilderness_hut', 'shelter', 'viewpoint', 'drinking_water', 'spring', 'bench', 'picnic_site']);
export type PoiCategory = z.infer<typeof PoiCategorySchema>;
export const OPTIONAL_POI_CATEGORIES: readonly PoiCategory[] = ['bench', 'picnic_site'];

const BoundedCoordinateSchema = z.tuple([
  z.number().finite().min(POI_BOUNDS.minLongitude).max(POI_BOUNDS.maxLongitude),
  z.number().finite().min(POI_BOUNDS.minLatitude).max(POI_BOUNDS.maxLatitude),
]);
export const RoutePoisRequestSchema = z.object({
  geometry: z.object({type: z.literal('LineString'), coordinates: z.array(BoundedCoordinateSchema).min(2).max(POI_MAX_VERTICES)}).strict(),
  includeOptional: z.boolean().optional(),
}).strict();
export type RoutePoisRequest = z.infer<typeof RoutePoisRequestSchema>;

export const PoiLocationKindSchema = z.enum(['node', 'area_centre']);
export const RoutePoiSchema = GeoPointSchema.extend({
  id: z.string().regex(/^osm-(node|way|relation)-\d+$/),
  osmType: z.enum(['node', 'way', 'relation']), osmId: z.number().int().positive(),
  category: PoiCategorySchema, name: z.string().min(1).max(200).nullable(),
  locationKind: PoiLocationKindSchema,
  distanceFromRouteMeters: z.number().finite().nonnegative(),
  alongRouteMeters: z.number().finite().nonnegative(),
  shelterType: z.string().max(40).optional(),
  elevationMeters: z.number().finite().optional(),
});
export type RoutePoi = z.infer<typeof RoutePoiSchema>;

export const PoiReasonSchema = z.enum(['too_long', 'provider_error', 'timeout', 'invalid_response', 'too_many_results']);
export type PoiReason = z.infer<typeof PoiReasonSchema>;
export const RoutePoisResponseSchema = z.object({
  status: z.enum(['complete', 'partial', 'unavailable']),
  reason: PoiReasonSchema.nullable(),
  coverage: z.object({coveredMeters: z.number().finite().nonnegative(), totalMeters: z.number().finite().nonnegative(),
    chunks: z.number().int().nonnegative(), coveredChunks: z.number().int().nonnegative()}),
  corridorMeters: z.number().positive(),
  retrievedAt: z.string().datetime(),
  source: z.literal('openstreetmap'),
  attribution: z.literal('© OpenStreetMap contributors'),
  queryVersion: z.string().min(1).max(20),
  items: z.array(RoutePoiSchema).max(POI_MAX_ITEMS),
}).superRefine((value, ctx) => {
  const issue = (message: string) => ctx.addIssue({code: 'custom', message});
  if (value.status === 'complete' && value.reason !== null) issue('A complete result has no reason.');
  if (value.status !== 'complete' && value.reason === null) issue('Partial and unavailable results need a reason.');
  if (value.status === 'unavailable' && value.items.length) issue('Unavailable results have no items.');
  if (value.coverage.coveredChunks > value.coverage.chunks) issue('Covered chunks exceed chunks.');
  if (new Set(value.items.map(item => item.id)).size !== value.items.length) issue('Duplicate POI.');
});
export type RoutePoisResponse = z.infer<typeof RoutePoisResponseSchema>;

/** D4 default planned break for a stop created from a candidate. */
export function defaultBreakMinutes(category: PoiCategory): number {
  return category === 'mountain_hut' || category === 'wilderness_hut' ? 15
    : category === 'drinking_water' || category === 'spring' ? 5 : 10;
}
export const BREAK_STEP_MINUTES = 5;
export const MAX_BREAK_MINUTES = 240;
