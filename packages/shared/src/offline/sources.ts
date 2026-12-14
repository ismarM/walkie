import { z } from 'zod';

// F8-1: a map-data layer source, independent of any renderer and any provider. A pack holds tiles of one or more layers; each layer records
// exactly where its data came from, under which licence, and whether offline storage of it is allowed (spec AC1/AC14).
const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/);
const Version = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,30}$/);
const Url = z.string().url().max(500);
const Text = (max: number) => z.string().trim().min(1).max(max);

export const LayerKindSchema = z.enum(['terrain-dem', 'basemap-raster', 'basemap-vector', 'imagery']);
export const TileFormatSchema = z.enum(['png', 'jpeg', 'webp', 'pbf']);
export type TileFormat = z.infer<typeof TileFormatSchema>;
export const OfflineStatusSchema = z.enum(['permitted', 'unverified', 'forbidden']);
export type OfflineStatus = z.infer<typeof OfflineStatusSchema>;

/** How tiles are obtained. Only `xyz` is implemented by the F8-2 downloader; the others are reserved so adding a provider never changes the pack model. */
export const TileAccessSchema = z.discriminatedUnion('type', [
  z.strictObject({type: z.literal('xyz'), urlTemplate: Url.refine(u => ['{z}', '{x}', '{y}'].every(t => u.includes(t)), 'URL template needs {z}, {x} and {y}')}),
  z.strictObject({type: z.literal('pmtiles-range'), url: Url, etag: z.string().min(1).max(200).optional()}),
  z.strictObject({type: z.literal('hosted-pack'), manifestUrl: Url}),
]);

export const LayerSourceSchema = z.strictObject({
  id: Slug, version: Version, name: Text(120), kind: LayerKindSchema, format: TileFormatSchema,
  /** 'terrarium' / 'mapbox' for elevation tiles; null otherwise. */
  encoding: z.enum(['terrarium', 'mapbox']).nullable(),
  tileSize: z.union([z.literal(256), z.literal(512)]), minZoom: z.number().int().min(0).max(22), maxZoom: z.number().int().min(0).max(22),
  access: TileAccessSchema,
  licence: z.strictObject({name: Text(80), url: Url}),
  /** Text that must be visible whenever the layer is shown. */
  attribution: Text(400),
  offline: z.strictObject({status: OfflineStatusSchema, evidenceUrl: Url, checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: Text(300)}),
  /** Typical stored size of one tile, used for estimates only (a measurement or a documented assumption). */
  avgTileBytes: z.number().int().min(1).max(5_000_000),
  /** Age at which the pack's data is shown as ageing / stale (spec AC16). */
  maxAgeDays: z.strictObject({aging: z.number().int().positive(), stale: z.number().int().positive()}),
}).refine(s => s.minZoom <= s.maxZoom, 'minZoom must not exceed maxZoom')
  .refine(s => s.maxAgeDays.aging <= s.maxAgeDays.stale, 'aging must not exceed stale')
  .refine(s => (s.kind === 'terrain-dem') === (s.encoding !== null), 'Only elevation layers have an encoding');
export type LayerSource = z.infer<typeof LayerSourceSchema>;

/** Identity of a layer's tile namespace. A new source version is a NEW namespace, so old and new tiles are never confused or shared. */
export const layerKey = (s: Pick<LayerSource, 'id' | 'version'>) => `${s.id}@${s.version}`;
export const LAYER_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,40}@[A-Za-z0-9][A-Za-z0-9._-]{0,30}$/;
export const TILE_EXTENSION: Record<TileFormat, string> = {png: 'png', jpeg: 'jpg', webp: 'webp', pbf: 'pbf'};

export class OfflineNotPermittedError extends Error {
  constructor(readonly sourceId: string, readonly status: OfflineStatus) {
    super(status === 'forbidden' ? `Offline storage of "${sourceId}" is forbidden by its terms.` : `Offline storage of "${sourceId}" has not been verified as permitted.`);
    this.name = 'OfflineNotPermittedError';
  }
}
/**
 * AC1: a source whose terms forbid offline use can never be stored; an unverified one only in development (spike, tests), never in a production pack.
 */
export function assertOfflinePermitted(source: Pick<LayerSource, 'id' | 'offline'>, mode: 'production' | 'development'): void {
  const status = source.offline.status;
  if (status === 'forbidden' || (status === 'unverified' && mode === 'production')) throw new OfflineNotPermittedError(source.id, status);
}

/** Zoom levels of a layer that a requested range can actually use. */
export const usableZooms = (source: Pick<LayerSource, 'minZoom' | 'maxZoom'>, zooms: readonly number[]) =>
  [...new Set(zooms)].filter(z => z >= source.minZoom && z <= source.maxZoom).sort((a, b) => a - b);
