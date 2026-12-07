import { z } from 'zod';
import { ChecklistItemIdSchema, type ChecklistItemId } from './preparation';

// F5R: device-local packing checklist progress of saved plans (per account), keyed by saved-plan ID.
// Pure helpers; the mobile app owns the storage.
export const MAX_PACKING_PLANS = 200;
export const PackingPlanIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const PackingEntrySchema = z.strictObject({items: z.array(ChecklistItemIdSchema).max(30), updatedAt: z.string().datetime()});
export type PackingEntry = z.infer<typeof PackingEntrySchema>;
export type PackingMap = Record<string, PackingEntry>;

const unique = (items: ChecklistItemId[]) => [...new Set(items)];

/** Unknown or damaged data is dropped entry by entry; it never blocks the checklist. */
export function parsePackingMap(raw: string | null): PackingMap {
  if (!raw) return {};
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return {}; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: PackingMap = {};
  for (const [id, entry] of Object.entries(value)) {
    const parsed = PackingEntrySchema.safeParse(entry);
    if (PackingPlanIdSchema.safeParse(id).success && parsed.success) out[id] = {items: unique(parsed.data.items), updatedAt: parsed.data.updatedAt};
  }
  return prunePackingMap(out);
}
/** Keeps the most recently used plans. */
export function prunePackingMap(map: PackingMap, limit = MAX_PACKING_PLANS): PackingMap {
  const entries = Object.entries(map);
  if (entries.length <= limit) return map;
  return Object.fromEntries(entries.sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt)).slice(0, limit));
}
export function setPackingEntry(map: PackingMap, planId: string, items: ChecklistItemId[], now: Date): PackingMap {
  if (!PackingPlanIdSchema.safeParse(planId).success) return map;
  return prunePackingMap({...map, [planId]: {items: unique(items), updatedAt: now.toISOString()}});
}
