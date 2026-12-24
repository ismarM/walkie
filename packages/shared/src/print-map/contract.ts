import { z } from 'zod';
import { POI_BOUNDS } from '../poi';

// UI3 — the map on the exported PDF (docs/product/UI3_IZVOZ_PDF.md §3 and §6). Shared by the API, the catalogue script and the app.
/** Slovenia with a border buffer, the same box as POI discovery. */
export const MAP_AREA_BOUNDS = POI_BOUNDS;
export const MAP_AREA_MAX_SIDE_PX = 2400;
export const MAP_AREA_MAX_PIXELS = 3_600_000;
/** Roads and paths are prepared and cached in Web Mercator tiles of this zoom (≈ 3.4 km wide in Slovenia). */
export const FEATURE_TILE_ZOOM = 13;
export const FEATURE_MAX_TILES = 24;
/** Coordinates travel as whole numbers of 1e-5 degrees (≈ 1 m). */
export const COORDINATE_SCALE = 1e5;

export type MapFrame = {west: number; south: number; east: number; north: number};
export const MapAreaRequestSchema = z.strictObject({
  west: z.number().min(MAP_AREA_BOUNDS.minLongitude).max(MAP_AREA_BOUNDS.maxLongitude),
  south: z.number().min(MAP_AREA_BOUNDS.minLatitude).max(MAP_AREA_BOUNDS.maxLatitude),
  east: z.number().min(MAP_AREA_BOUNDS.minLongitude).max(MAP_AREA_BOUNDS.maxLongitude),
  north: z.number().min(MAP_AREA_BOUNDS.minLatitude).max(MAP_AREA_BOUNDS.maxLatitude),
  width: z.number().int().min(100).max(MAP_AREA_MAX_SIDE_PX),
  height: z.number().int().min(100).max(MAP_AREA_MAX_SIDE_PX),
  /** false for the small overview map, which has no roads. */
  features: z.boolean(),
}).refine(area => area.east - area.west >= 0.002 && area.north - area.south >= 0.002, 'The area is too small or inverted.')
  .refine(area => area.width * area.height <= MAP_AREA_MAX_PIXELS, 'The picture is too large.');
export type MapAreaRequest = z.infer<typeof MapAreaRequestSchema>;

/**
 * `trail`: a path that belongs to a hiking route in OpenStreetMap; `path`: any other path; `marked`: the part of a road or
 * track that a hiking route uses (drawn on top of it).
 */
export const LineKindSchema = z.enum(['major', 'road', 'service', 'track', 'trail', 'path', 'ferrata', 'marked', 'river', 'stream', 'cliff', 'lift', 'rail']);
export type LineKind = z.infer<typeof LineKindSchema>;
export const AreaKindSchema = z.enum(['forest', 'rock', 'water', 'building']);
export type AreaKind = z.infer<typeof AreaKindSchema>;
export const PointKindSchema = z.enum(['signpost', 'parking', 'drinking', 'town', 'village', 'hamlet']);
export type PointKind = z.infer<typeof PointKindSchema>;

/** One line or ring: [lon, lat, Δlon, Δlat, …] in 1e-5 degrees. */
const PackedSchema = z.array(z.number().int());
export const MapFeaturesSchema = z.strictObject({
  lines: z.partialRecord(LineKindSchema, z.array(PackedSchema)),
  /** Each area is a list of rings, filled with the even-odd rule. */
  areas: z.partialRecord(AreaKindSchema, z.array(z.array(PackedSchema))),
  points: z.array(z.tuple([PointKindSchema, z.number().int(), z.number().int(), z.string().max(120).nullable()])),
});
export type MapFeatures = z.infer<typeof MapFeaturesSchema>;

export const MapNameSchema = z.strictObject({
  name: z.string().min(1).max(200), kind: z.enum(['peak', 'hut', 'pass', 'lake']),
  latitude: z.number(), longitude: z.number(), elevationMeters: z.number().int().nullable(),
});
export type MapName = z.infer<typeof MapNameSchema>;

export const MapReliefSchema = z.strictObject({
  /** Transparent PNG with shading and contour lines, linear in Web Mercator like the frame. */
  png: z.string().min(1), contourMeters: z.number().int().positive(),
  /** Places for contour heights: longitude, latitude, metres, angle in degrees. */
  labels: z.array(z.tuple([z.number(), z.number(), z.number().int(), z.number()])),
});
export type MapRelief = z.infer<typeof MapReliefSchema>;

export const MapAreaResponseSchema = z.strictObject({
  relief: MapReliefSchema.nullable(),
  /** null = could not be loaded; also null when the request did not ask for them. */
  features: MapFeaturesSchema.nullable(),
  names: z.array(MapNameSchema),
});
export type MapAreaResponse = z.infer<typeof MapAreaResponseSchema>;

/** Credits required by the sources; every page with a map shows them. */
export const MAP_CREDITS = {
  osm: '© OpenStreetMap contributors (ODbL)',
  relief: 'Terrain Tiles (Mapzen): EU-DEM/Copernicus, offene Daten Österreichs, SRTM',
} as const;
