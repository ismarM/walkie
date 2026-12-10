import { z } from 'zod';
import { PackIdSchema } from './manifest';
import type { PackManifest } from './manifest';

// F8-1: the per-account pack index (spec §4.1, AC5, AC15). Pure, versioned, validated. One index per account; an operation on another account's
// index is rejected, so an account switch can never expose or delete another account's packs.
const Id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const PackStatusSchema = z.enum(['downloading', 'complete', 'deleting']);
export type PackStatus = z.infer<typeof PackStatusSchema>;
export const PackEntrySchema = z.strictObject({
  packId: PackIdSchema, planId: Id, name: z.string().trim().min(1).max(100).nullable(), status: PackStatusSchema,
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(), lastOpenedAt: z.string().datetime().nullable(),
  tileCount: z.number().int().nonnegative(), totalBytes: z.number().int().nonnegative(),
  /** SHA-256 of the manifest text for a complete pack (detects a replaced/corrupt manifest); null while downloading. */
  manifestSha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
}).refine(e => (e.status === 'complete') === (e.manifestSha256 !== null) || e.status === 'deleting', 'Only a complete pack has a manifest hash');
export type PackEntry = z.infer<typeof PackEntrySchema>;
export const PackIndexSchema = z.strictObject({schemaVersion: z.literal(1), uid: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/), packs: z.array(PackEntrySchema).max(500)})
  .refine(i => new Set(i.packs.map(p => p.packId)).size === i.packs.length, 'Duplicate packId')
  // One pack per saved plan (spec D7): at most one complete and one downloading (a replacement in progress) per plan.
  .refine(i => ['complete', 'downloading'].every(st => { const ids = i.packs.filter(p => p.status === st).map(p => p.planId); return new Set(ids).size === ids.length; }), 'More than one pack per plan');
export type PackIndex = z.infer<typeof PackIndexSchema>;

export const emptyIndex = (uid: string): PackIndex => PackIndexSchema.parse({schemaVersion: 1, uid, packs: []});
export type ParsedIndex = {ok: true; index: PackIndex} | {ok: false; error: string};
export function parseIndex(raw: unknown, expectedUid: string): ParsedIndex {
  const r = PackIndexSchema.safeParse(raw);
  if (!r.success) return {ok: false, error: r.error.issues[0]?.message ?? 'invalid index'};
  // A file that names another account is NEVER used for this account (a copied or misplaced file must not expose someone else's packs).
  if (r.data.uid !== expectedUid) return {ok: false, error: 'index belongs to another account'};
  return {ok: true, index: r.data};
}

export class WrongAccountError extends Error { constructor() { super('Pack belongs to another account.'); this.name = 'WrongAccountError'; } }
const find = (i: PackIndex, id: string) => i.packs.find(p => p.packId === id) ?? null;
export const getPack = find;
export function upsertPack(index: PackIndex, uid: string, entry: PackEntry): PackIndex {
  if (index.uid !== uid) throw new WrongAccountError();
  const packs = index.packs.some(p => p.packId === entry.packId) ? index.packs.map(p => (p.packId === entry.packId ? entry : p)) : [...index.packs, entry];
  return PackIndexSchema.parse({...index, packs});
}
export function removePack(index: PackIndex, uid: string, packId: string): PackIndex {
  if (index.uid !== uid) throw new WrongAccountError();
  return {...index, packs: index.packs.filter(p => p.packId !== packId)};
}
export const markOpened = (index: PackIndex, uid: string, packId: string, at: string): PackIndex => {
  if (index.uid !== uid) throw new WrongAccountError();
  const e = find(index, packId);
  return e && e.status === 'complete' ? upsertPack(index, uid, {...e, lastOpenedAt: at, updatedAt: at}) : index;
};
/** One pack per saved plan (spec D7). */
export const packForPlan = (index: PackIndex, planId: string) => index.packs.find(p => p.planId === planId && p.status !== 'deleting') ?? null;
export const completePacks = (index: PackIndex) => index.packs.filter(p => p.status === 'complete');

/** The index entry and the manifest it points to must describe the same pack (a swapped or edited manifest is detected). */
export const entryMatchesManifest = (entry: PackEntry, manifest: PackManifest, uid: string, manifestSha256: string) =>
  entry.status === 'complete' && manifest.uid === uid && manifest.packId === entry.packId && manifest.planId === entry.planId && manifest.tileCount === entry.tileCount
  && manifest.totalBytes === entry.totalBytes && entry.manifestSha256 === manifestSha256;
