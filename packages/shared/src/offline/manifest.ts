import { z } from 'zod';
import { sha256Hex } from '../route-catalogue/sha256';
import { LayerSourceSchema, assertOfflinePermitted, layerKey } from './sources';
import { isValidTile, compareTiles, type TileId } from './tiles';
import { tileRef } from './plan';

// F8-1: the pack manifest (spec §4.1). It is written LAST and renamed into place by the downloader, so its presence means every listed tile
// was fetched and verified. NOTE: `layers[].source.access` is descriptive; a re-download must take the access URL from Walkie's own source registry by layerKey,
// never from a manifest read off the device (a tampered file must not redirect downloads). It is self-describing: layers, sources, licences, per-tile size and SHA-256.
export const SHA256_PATTERN = /^[0-9a-f]{64}$/;
export const MAX_PACK_TILES = 60_000;
const Id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
/** Pack ids become directory names: lowercase only, so two ids can never collide on a case-insensitive file system. */
export const PackIdSchema = z.string().regex(/^[a-z0-9_-]{1,100}$/);
/** Compact tuple per tile: [z, x, y, bytes, sha256]. */
const TileEntrySchema = z.tuple([z.number().int().min(0).max(22), z.number().int().min(0), z.number().int().min(0), z.number().int().min(1).max(50_000_000), z.string().regex(SHA256_PATTERN)]);
export type TileEntry = z.infer<typeof TileEntrySchema>;

export const ManifestLayerSchema = z.strictObject({layerKey: z.string(), source: LayerSourceSchema, zooms: z.array(z.number().int().min(0).max(22)).min(1).max(23), tiles: z.array(TileEntrySchema).min(1).max(MAX_PACK_TILES)});
export const PackManifestSchema = z.strictObject({
  schemaVersion: z.literal(1), packId: PackIdSchema, planId: Id, uid: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  /** SHA-256 of the route line the pack was built for: lets the app tell that a plan changed after download. */
  routeHash: z.string().regex(SHA256_PATTERN), createdAt: z.string().datetime(), bufferM: z.number().min(0).max(50_000),
  bounds: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  layers: z.array(ManifestLayerSchema).min(1).max(8), tileCount: z.number().int().positive().max(MAX_PACK_TILES), totalBytes: z.number().int().positive(),
}).superRefine((m, ctx) => {
  const bad = (message: string) => ctx.addIssue({code: 'custom', message});
  const keys = new Set<string>(); let count = 0, bytes = 0;
  for (const l of m.layers) {
    if (l.layerKey !== layerKey(l.source)) bad(`layerKey ${l.layerKey} does not match its source`);
    if (keys.has(l.layerKey)) bad(`duplicate layer ${l.layerKey}`);
    keys.add(l.layerKey);
    if (!l.zooms.every(z => z >= l.source.minZoom && z <= l.source.maxZoom)) bad(`zoom outside the source range in ${l.layerKey}`);
    if (new Set(l.zooms).size !== l.zooms.length) bad(`duplicate zoom in ${l.layerKey}`);
    if (!l.zooms.every(z => l.tiles.some(t => t[0] === z))) bad(`a listed zoom has no tiles in ${l.layerKey}`);
    const seen = new Set<string>();
    for (const [z, x, y, b] of l.tiles) {
      if (!isValidTile({z, x, y})) bad(`invalid tile ${z}/${x}/${y} in ${l.layerKey}`);
      if (!l.zooms.includes(z)) bad(`tile zoom ${z} not listed in ${l.layerKey}`);
      const k = `${z}/${x}/${y}`; if (seen.has(k)) bad(`duplicate tile ${k} in ${l.layerKey}`); seen.add(k);
      bytes += b;
    }
    count += l.tiles.length;
  }
  if (m.bounds[0] > m.bounds[2] || m.bounds[1] > m.bounds[3]) bad('bounds must be west, south, east, north');
  if (count !== m.tileCount) bad('tileCount does not match the tiles');
  if (bytes !== m.totalBytes) bad('totalBytes does not match the tiles');
  if (m.layers.some(l => l.source.offline.status === 'forbidden')) bad('a forbidden source cannot appear in a pack');
});
export type PackManifest = z.infer<typeof PackManifestSchema>;

export type ParsedManifest = {ok: true; manifest: PackManifest} | {ok: false; error: string};
export function parseManifest(raw: unknown): ParsedManifest {
  const r = PackManifestSchema.safeParse(raw);
  return r.success ? {ok: true, manifest: r.data} : {ok: false, error: r.error.issues[0]?.message ?? 'invalid manifest'};
}

/** Stable hash of a route line (rounded to ~1 cm), so a plan edit is detectable. */
export const routeHash = (line: readonly (readonly [number, number])[]) => sha256Hex(line.map(([lon, lat]) => `${(Math.round(lon * 1e7) / 1e7 + 0).toFixed(7)},${(Math.round(lat * 1e7) / 1e7 + 0).toFixed(7)}`).join(';'));

export type VerifiedTile = {layerKey: string; tile: TileId; bytes: number; sha256: string};
export function buildManifest(input: {mode?: 'production' | 'development'; packId: string; planId: string; uid: string; routeHash: string; createdAt: string; bufferM: number; bounds: [number, number, number, number];
  layers: {source: z.infer<typeof LayerSourceSchema>; zooms: number[]; tiles: readonly {tile: TileId; bytes: number; sha256: string}[]}[]}): PackManifest {
  for (const l of input.layers) assertOfflinePermitted(l.source, input.mode ?? 'production');
  const layers = input.layers.map(l => ({layerKey: layerKey(l.source), source: l.source, zooms: [...l.zooms].sort((a, b) => a - b),
    tiles: [...l.tiles].sort((a, b) => compareTiles(a.tile, b.tile)).map(t => [t.tile.z, t.tile.x, t.tile.y, t.bytes, t.sha256] as TileEntry)}));
  const tileCount = layers.reduce((s, l) => s + l.tiles.length, 0), totalBytes = layers.reduce((s, l) => s + l.tiles.reduce((a, t) => a + t[3], 0), 0);
  return PackManifestSchema.parse({schemaVersion: 1, packId: input.packId, planId: input.planId, uid: input.uid, routeHash: input.routeHash, createdAt: input.createdAt, bufferM: input.bufferM,
    bounds: input.bounds, layers, tileCount, totalBytes});
}
/** Every tile of the pack as `layerKey/z/x/y` with its size and hash. */
export const manifestTiles = (m: PackManifest): {ref: string; bytes: number; sha256: string}[] =>
  m.layers.flatMap(l => l.tiles.map(([z, x, y, bytes, sha256]) => ({ref: tileRef(l.layerKey, {z, x, y}), bytes, sha256})));
