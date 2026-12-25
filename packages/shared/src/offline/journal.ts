import { z } from 'zod';
import { LayerSourceSchema, layerKey } from './sources';
import { PackIdSchema, SHA256_PATTERN } from './manifest';
import { parseTileKey } from './tiles';

// F8-2 (pure part): the download journal of a pack that is not complete yet. It records which tiles are safely on disk (size + SHA-256) so a download can resume,
// and it is the reference that protects those tiles from deletion by another pack's removal. It is NOT a manifest: a pack with only a journal is "nepopolno".
const Id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const JournalSchema = z.strictObject({
  schemaVersion: z.literal(1), packId: PackIdSchema, planId: Id, uid: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/), name: z.string().trim().min(1).max(100).nullable(),
  createdAt: z.string().datetime(), bufferM: z.number().min(0).max(50_000), routeHash: z.string().regex(SHA256_PATTERN), replacesPackId: PackIdSchema.nullable(),
  bounds: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  layers: z.array(z.strictObject({source: LayerSourceSchema, zooms: z.array(z.number().int().min(0).max(22)).min(1).max(23)})).min(1).max(8),
  plannedTiles: z.number().int().positive().max(60_000),
  /** `layerKey/z/x/y` -> [bytes, sha256] of every tile already verified on disk. */
  tiles: z.record(z.string(), z.tuple([z.number().int().min(1).max(50_000_000), z.string().regex(SHA256_PATTERN)])),
}).superRefine((j, ctx) => {
  const layers = new Map(j.layers.map(l => [layerKey(l.source), l]));
  if (layers.size !== j.layers.length) ctx.addIssue({code: 'custom', message: 'duplicate layer'});
  for (const ref of Object.keys(j.tiles)) {
    const i = ref.indexOf('/'), layer = i > 0 ? layers.get(ref.slice(0, i)) : undefined, tile = i > 0 ? parseTileKey(ref.slice(i + 1)) : null;
    if (!layer || !tile || !layer.zooms.includes(tile.z)) ctx.addIssue({code: 'custom', message: `journal tile ${ref} does not belong to the plan`});
  }
  if (Object.keys(j.tiles).length > j.plannedTiles) ctx.addIssue({code: 'custom', message: 'more tiles than planned'});
});
export type Journal = z.infer<typeof JournalSchema>;
export const parseJournal = (raw: unknown, expectedUid: string): {ok: true; journal: Journal} | {ok: false; error: string} => {
  const r = JournalSchema.safeParse(raw);
  if (!r.success) return {ok: false, error: r.error.issues[0]?.message ?? 'invalid journal'};
  return r.data.uid === expectedUid ? {ok: true, journal: r.data} : {ok: false, error: 'journal belongs to another account'};
};
export const journalRefs = (j: Journal): Map<string, number> => new Map(Object.entries(j.tiles).map(([ref, [bytes]]) => [ref, bytes] as [string, number]));
