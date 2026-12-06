import { z } from 'zod';
import { GeoPointSchema } from './contracts';
import { POI_BOUNDS } from './poi';

// F5S Location Search contracts. Shared by the API facade and the mobile client.
/** Search is limited to Slovenia plus a border buffer (same box as F4 discovery). */
export const PLACE_BOUNDS = POI_BOUNDS;
export const PLACE_QUERY_MIN = 3;
export const PLACE_QUERY_MAX = 80;
export const PLACE_LIMIT_MAX = 10;
export const PLACE_LIMIT_DEFAULT = 8;
export const PLACE_LABEL_MAX = 100;

export const PlaceKindSchema = z.enum(['peak', 'hut', 'trailhead', 'pass', 'lake', 'place', 'address']);
export type PlaceKind = z.infer<typeof PlaceKindSchema>;
export const PlaceSourceSchema = z.enum(['gazetteer', 'ors']);
export const PlaceAttributionSchema = z.enum(['osm', 'ors']);
export type PlaceAttribution = z.infer<typeof PlaceAttributionSchema>;

/** Characters that are never part of a place query (controls, bidi overrides). */
// eslint-disable-next-line no-control-regex
const FORBIDDEN_QUERY = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
export const inPlaceBounds = (point: {latitude: number; longitude: number}) =>
  point.latitude >= PLACE_BOUNDS.minLatitude && point.latitude <= PLACE_BOUNDS.maxLatitude &&
  point.longitude >= PLACE_BOUNDS.minLongitude && point.longitude <= PLACE_BOUNDS.maxLongitude;

export const PlaceSearchRequestSchema = z.strictObject({
  query: z.string().transform(value => value.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(PLACE_QUERY_MIN).max(PLACE_QUERY_MAX).refine(value => !FORBIDDEN_QUERY.test(value), 'Query contains forbidden characters.')),
  /** Bias only (map centre or last chosen point). An out-of-range or malformed focus is ignored, not an error. */
  focus: GeoPointSchema.optional().catch(undefined),
  limit: z.number().int().min(1).max(PLACE_LIMIT_MAX).default(PLACE_LIMIT_DEFAULT),
  kinds: z.array(PlaceKindSchema).min(1).max(7).optional(),
  /** false = local gazetteer only. */
  includeRemote: z.boolean().default(true),
  /** true = ask the remote provider even when local results suffice (explicit "search addresses and places"). */
  forceRemote: z.boolean().default(false),
});
export type PlaceSearchRequest = z.input<typeof PlaceSearchRequestSchema>;

export const PlaceCandidateSchema = z.strictObject({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  kind: PlaceKindSchema,
  latitude: GeoPointSchema.shape.latitude, longitude: GeoPointSchema.shape.longitude,
  context: z.string().max(200).nullable(),
  elevationMeters: z.number().int().min(0).max(3000).nullable(),
  source: PlaceSourceSchema,
  attribution: PlaceAttributionSchema,
}).refine(place => inPlaceBounds(place), 'Place is outside the search area.');
export type PlaceCandidate = z.infer<typeof PlaceCandidateSchema>;

export const PlaceUnavailableSchema = z.strictObject({provider: z.literal('ors'), reason: z.enum(['timeout', 'rate_limited', 'upstream', 'disabled'])});
export const PlaceSearchResponseSchema = z.strictObject({
  query: z.string(),
  results: z.array(PlaceCandidateSchema).max(PLACE_LIMIT_MAX),
  /** complete = every attempted provider answered; partial = a provider failed (an empty list then means "could not check everything");
   * local_only = no remote provider was asked. */
  coverage: z.enum(['complete', 'partial', 'local_only']),
  unavailable: z.array(PlaceUnavailableSchema).max(2),
  attributions: z.array(PlaceAttributionSchema).max(2),
});
export type PlaceSearchResponse = z.infer<typeof PlaceSearchResponseSchema>;

/** Display-only name of a waypoint. Not part of any route or draft fingerprint. */
export const PointLabelSchema = z.strictObject({
  name: z.string().trim().min(1).max(PLACE_LABEL_MAX),
  kind: z.union([PlaceKindSchema, z.literal('my_location')]),
  source: z.enum(['gazetteer', 'ors', 'device']),
});
export type PointLabel = z.infer<typeof PointLabelSchema>;
export function labelFromPlace(place: Pick<PlaceCandidate, 'name' | 'kind' | 'source'>): PointLabel {
  return {name: place.name.slice(0, PLACE_LABEL_MAX), kind: place.kind, source: place.source};
}
