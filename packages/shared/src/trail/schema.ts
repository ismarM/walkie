import { z } from 'zod';
import { MAX_TRAIL_VERTICES } from './pipeline';

// F6: a verified trail = unchanged source geometry of a published itinerary, checked by a
// recorded procedure (docs/product/F6_VERIFIED_GPX.md §4). It never means safe, open or
// currently passable. The walking time is not stored: `verifiedTrailCopy` plans it with the catalogue's validated model (UI5 §4).

const Url = z.string().url().max(300);
const Text = (max: number) => z.string().trim().min(1).max(max);
const Meters = z.number().finite().nonnegative();
export const TrailCoordinateSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().finite().nullable()]);

export const TrailElevationSchema = z.discriminatedUnion('status', [
  z.strictObject({status: z.literal('verified'), dataset: Text(80), provider: Text(80), resolutionMeters: z.number().positive(),
    licence: z.strictObject({name: Text(80), url: Url}), attribution: Text(200), retrievedAt: z.string().datetime()}),
  // Elevation failed or has not passed V9 yet: nothing elevation-derived may be shown (D14).
  z.strictObject({status: z.literal('pending'), reason: Text(300)}),
]);

export const TrailCheckSchema = z.strictObject({id: z.enum(['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V8', 'V9']), label: Text(120),
  passed: z.boolean(), detail: Text(300)});

export const VerifiedTrailSchema = z.strictObject({
  routeId: Text(100), version: z.number().int().positive(),
  geometry: z.strictObject({type: z.literal('LineString'), coordinates: z.array(TrailCoordinateSchema).min(2).max(MAX_TRAIL_VERTICES)}),
  stats: z.strictObject({distanceMeters: Meters, ascentMeters: Meters.nullable(), descentMeters: Meters.nullable(),
    minElevationMeters: z.number().finite().nullable(), maxElevationMeters: z.number().finite().nullable()}),
  profile: z.array(z.tuple([Meters, z.number().finite()])).min(2).max(200).nullable(),
  elevation: TrailElevationSchema,
  keyPoints: z.array(z.strictObject({label: Text(80), kind: Text(20), osmId: z.string().regex(/^(node|way|relation)\/\d+$/), alongMeters: Meters, latitude: z.number(), longitude: z.number()})).max(12),
  trimmedStartMeters: Meters,
  provenance: z.strictObject({
    tier: z.literal('osm'),
    relation: z.strictObject({id: z.number().int().positive(), version: z.number().int().positive(), timestamp: z.string().datetime(),
      name: Text(150), operator: Text(150).nullable(), url: Url, wayCount: z.number().int().positive()}),
    osmBase: z.string().datetime(), licence: z.strictObject({name: Text(80), url: Url}), attribution: Text(200),
    itinerary: z.strictObject({name: Text(150), url: Url}),
    retrievedAt: z.string().datetime(), verifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), review: Text(300),
  }),
  checks: z.array(TrailCheckSchema).min(1).max(20),
  contentHash: z.string().regex(/^[0-9a-f]{28}$/),
}).superRefine((trail, ctx) => {
  const issue = (message: string) => ctx.addIssue({code: 'custom', message});
  if (trail.checks.some(check => !check.passed)) issue('A bundled trail must pass every check.');
  const elevations = trail.geometry.coordinates.map(coordinate => coordinate[2]);
  if (trail.elevation.status === 'pending') {
    if (elevations.some(value => value !== null) || trail.profile !== null || trail.stats.ascentMeters !== null || trail.stats.descentMeters !== null ||
      trail.stats.minElevationMeters !== null || trail.stats.maxElevationMeters !== null) issue('Pending elevation carries no elevation values.');
  } else if (elevations.some(value => value === null) || trail.profile === null || trail.stats.ascentMeters === null) {
    issue('Verified elevation needs elevation on every vertex, a profile and an ascent.');
  }
});
export type VerifiedTrail = z.infer<typeof VerifiedTrailSchema>;
export type TrailCheck = z.infer<typeof TrailCheckSchema>;
