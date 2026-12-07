import { z } from 'zod';
import { HikingAreaSchema, HomeRegionSchema } from '../hiker-profile';
import { MAX_TRAIL_VERTICES } from '../trail/pipeline';

// F6C catalogue file formats (docs/product/F6C_CATALOGUE_DISCOVERY.md §6-§8). Validated in the build, in tests and,
// from C3, on the device before a downloaded file is trusted.
export const CATALOGUE_FORMAT = 1 as const;

const Text = (max: number) => z.string().trim().min(1).max(max);
export const RouteIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);
const Meters = z.number().finite().nonnegative();
const Lat = z.number().min(-90).max(90), Lon = z.number().min(-180).max(180);
const Url = z.string().url().max(300);
const DateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Hash = z.string().regex(/^[0-9a-f]{28}$/);
export const PointSchema = z.strictObject({latitude: Lat, longitude: Lon});

export const ROUTE_STATUSES = ['reviewed', 'checked', 'unreviewed'] as const;
export const RouteStatusSchema = z.enum(ROUTE_STATUSES);
export const DESTINATION_KINDS = ['peak', 'hut', 'shelter', 'saddle', 'pass', 'lake', 'viewpoint', 'waterfall', 'cave', 'castle', 'church', 'place', 'loop'] as const;
export const DestinationKindSchema = z.enum(DESTINATION_KINDS);
export const START_KINDS = ['trailhead', 'parking', 'bus-stop', 'hut', 'shelter', 'pass', 'place', 'road'] as const;

export const DifficultySchema = z.strictObject({
  level: z.enum(['easy', 'demanding', 'very-demanding', 'unknown']),
  basis: z.enum(['sac-scale', 'sac-scale-partial']).nullable(),
  sacScale: z.enum(['T1', 'T2', 'T3', 'T4', 'T5', 'T6']).nullable(),
});
/** DC7: DIN 33466 × 0.75, provisional until validated on independent routes. Never a published figure. */
export const EstimateSchema = z.strictObject({seconds: z.number().int().positive().max(48 * 3600), model: z.literal('din33466-x0.75'), provisional: z.literal(true)});

export const RouteSummarySchema = z.strictObject({
  id: RouteIdSchema, version: z.number().int().positive(), kind: z.literal('osm'), status: RouteStatusSchema,
  name: Text(150), from: Text(100).nullable(), to: Text(100).nullable(), operator: Text(150).nullable(), ref: Text(40).nullable(),
  network: z.enum(['lwn', 'rwn', 'nwn', 'iwn']).nullable(),
  start: PointSchema, end: PointSchema, loop: z.boolean(),
  area: HikingAreaSchema.nullable(), homeRegion: HomeRegionSchema.nullable(),
  distanceMeters: Meters,
  ascentMeters: Meters.nullable(), descentMeters: Meters.nullable(),
  minElevationMeters: z.number().finite().nullable(), maxElevationMeters: z.number().finite().nullable(),
  difficulty: DifficultySchema, estimate: EstimateSchema.nullable(),
  destination: z.strictObject({kind: DestinationKindSchema, name: Text(100).nullable()}),
  startAccess: z.enum(START_KINDS),
  overview: z.string().min(2).max(400),
  keyPointNames: z.array(Text(100)).max(6),
  /** Cautions that keep a route out of ordinary recommendations until a person reviews it. It stays searchable and openable. */
  holds: z.array(z.enum(['road-heavy', 'very-difficult', 'review-flag'])).max(3),
  checkedAt: DateOnly, batch: Text(60), contentHash: Hash,
});
export type RouteSummary = z.infer<typeof RouteSummarySchema>;
export type RouteStatus = z.infer<typeof RouteStatusSchema>;

export const KeyPointSchema = z.strictObject({
  label: Text(100), kind: Text(20), osmId: z.string().regex(/^(node|way|relation)\/\d+$/),
  alongMeters: Meters, latitude: Lat, longitude: Lon,
});
export const CheckSchema = z.strictObject({id: z.enum(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11']), label: Text(120), passed: z.boolean(), detail: Text(400)});

export const RouteDetailSchema = RouteSummarySchema.extend({
  description: z.strictObject({text: Text(600), basis: z.enum(['template', 'osm-tag', 'editorial'])}),
  geometry: z.strictObject({type: z.literal('LineString'),
    coordinates: z.array(z.tuple([Lon, Lat, z.number().finite().nullable()])).min(2).max(MAX_TRAIL_VERTICES)}),
  profile: z.array(z.tuple([Meters, z.number().finite()])).min(2).max(200).nullable(),
  keyPoints: z.array(KeyPointSchema).max(12),
  provenance: z.strictObject({
    osm: z.strictObject({relationId: z.number().int().positive(), version: z.number().int().positive(), timestamp: z.string().datetime(),
      url: Url, wayCount: z.number().int().positive(), assembly: z.enum(['member-order', 'geometry-order'])}),
    osmBase: z.string().datetime(), licence: z.strictObject({name: Text(80), url: Url}), attribution: Text(200),
    elevation: z.strictObject({dataset: Text(120), provider: Text(120), resolutionMeters: z.number().positive(), licence: z.strictObject({name: Text(80), url: Url}),
      attribution: Text(240)}).nullable(),
    municipality: Text(80).nullable(),
    osmTags: z.record(z.string(), z.string()),
  }),
  checks: z.array(CheckSchema).min(1).max(20),
  simplification: z.strictObject({horizontalMeters: z.number().positive(), verticalMeters: z.number().positive(), sourceVertices: z.number().int().positive()}),
});
export type RouteDetail = z.infer<typeof RouteDetailSchema>;

export const ReviewStateSchema = z.enum(['pending', 'passed', 'failed']);
export const ManifestSchema = z.strictObject({
  format: z.literal(CATALOGUE_FORMAT), catalogueVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+$/), osmBase: z.string().datetime(),
  licence: z.strictObject({name: Text(80), url: Url}), attribution: Text(200),
  elevation: z.strictObject({dataset: Text(120), licence: z.strictObject({name: Text(80), url: Url}), attribution: Text(240)}),
  regions: z.strictObject({dataset: Text(160), licence: z.strictObject({name: Text(80), url: Url}), attribution: Text(200)}),
  routeCount: z.number().int().nonnegative(),
  counts: z.strictObject({byStatus: z.record(z.string(), z.number().int()), byArea: z.record(z.string(), z.number().int()), byDifficulty: z.record(z.string(), z.number().int())}),
  batches: z.array(z.strictObject({id: Text(60), area: HikingAreaSchema, routes: z.number().int().nonnegative(), review: z.strictObject({
    state: ReviewStateSchema, sampleIds: z.array(RouteIdSchema), reviewer: Text(80).nullable(), reviewedAt: DateOnly.nullable()})})),
  files: z.strictObject({index: z.strictObject({path: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+\/index\.json$/), sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().positive()}),
    routes: z.strictObject({pattern: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+\/routes\/\{id\}\.json$/), count: z.number().int().nonnegative()}),
    /** The ODbL derived-database export (one GeoJSON file). Not read by the app; published for reuse and to honour share-alike (DC12). */
    export: z.strictObject({path: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+\/catalogue\.geojson$/), sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().positive()}).optional()}),
});
export type CatalogueManifest = z.infer<typeof ManifestSchema>;
/** Integrity of every detail file, so the index (itself pinned by the manifest hash) vouches for each download. */
export const DetailDigestSchema = z.strictObject({sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().positive()});
export const CatalogueIndexSchema = z.strictObject({
  format: z.literal(CATALOGUE_FORMAT), catalogueVersion: ManifestSchema.shape.catalogueVersion, routes: z.array(RouteSummarySchema),
  details: z.record(RouteIdSchema, DetailDigestSchema),
}).superRefine((index, ctx) => {
  const ids = new Set(index.routes.map(route => route.id));
  if (ids.size !== index.routes.length) ctx.addIssue({code: 'custom', message: 'Duplicate route id in the index.'});
  for (const id of ids) if (!index.details[id]) ctx.addIssue({code: 'custom', message: `No detail digest for ${id}.`});
  for (const id of Object.keys(index.details)) if (!ids.has(id)) ctx.addIssue({code: 'custom', message: `Detail digest for unknown route ${id}.`});
});
export type CatalogueIndex = z.infer<typeof CatalogueIndexSchema>;
