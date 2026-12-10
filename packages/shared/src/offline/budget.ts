// F8-1: storage budgeting with shared-tile deduplication (spec D5, AC2, AC15). Pure.
// Tiles are identified by `layerKey/z/x/y`; the SAME tile used by several packs is stored once and counted once toward the total budget.
export type Budgets = {totalBytes: number; perPackBytes: number};
/** Provisional (spec D5); F8-0b/F8-2 measurements may change them. */
export const DEFAULT_BUDGETS: Budgets = {totalBytes: 500 * 1024 * 1024, perPackBytes: 120 * 1024 * 1024};
/** Never fill the phone: keep this much free after a download (the larger of 200 MB and 5 % of the disk). */
export const freeSpaceReserve = (diskTotalBytes: number) => Math.max(200 * 1024 * 1024, Math.floor(diskTotalBytes * 0.05));

export type TileBytes = ReadonlyMap<string, number>;
/** What one existing pack references (a complete pack's manifest, or a downloading pack's journal). */
export type PackRefs = {packId: string; tiles: TileBytes; lastOpenedAt: string | null; createdAt: string; status: 'complete' | 'downloading' | 'deleting'};

/** Bytes occupied on disk by a set of packs: each distinct tile counted once. */
export function usedBytes(packs: readonly Pick<PackRefs, 'tiles'>[]): number {
  const seen = new Map<string, number>();
  for (const p of packs) for (const [k, b] of p.tiles) if (!seen.has(k)) seen.set(k, b);
  let sum = 0; for (const b of seen.values()) sum += b;
  return sum;
}

export type BudgetReason = 'pack-too-large' | 'total-exceeded' | 'insufficient-free-space';
export type BudgetCheck = {ok: boolean; reasons: BudgetReason[]; packBytes: number; newBytes: number; totalAfter: number; freeAfter: number | null};
/**
 * Can this pack be added? `candidate` maps every tile of the new pack to its (estimated or actual) size. `packBytes` is the pack's own full size (what the
 * user sees); `newBytes` only what is not already stored by another pack (what the disk actually pays).
 */
export function checkBudget(input: {budgets?: Budgets; existing: readonly Pick<PackRefs, 'packId' | 'tiles'>[]; candidate: TileBytes; replacingPackId?: string;
  freeDiskBytes?: number; diskTotalBytes?: number}): BudgetCheck {
  const budgets = input.budgets ?? DEFAULT_BUDGETS;
  const others = input.existing.filter(p => p.packId !== input.replacingPackId);
  // Total after: the union of the remaining packs and the new one (the replaced pack's tiles are gone). Disk cost: only tiles on NO pack yet, the replaced pack
  // included, because its files are still on disk while the new pack downloads and are not freed before it completes.
  const stored = new Map<string, number>(); for (const p of others) for (const [k, b] of p.tiles) if (!stored.has(k)) stored.set(k, b);
  const onDisk = new Set(stored.keys()); for (const p of input.existing) for (const k of p.tiles.keys()) onDisk.add(k);
  let packBytes = 0, newBytes = 0, newTotalBytes = 0;
  for (const [k, b] of input.candidate) { packBytes += b; if (!stored.has(k)) newTotalBytes += b; if (!onDisk.has(k)) newBytes += b; }
  const totalAfter = usedBytes(others) + newTotalBytes;
  const reasons: BudgetReason[] = [];
  if (packBytes > budgets.perPackBytes) reasons.push('pack-too-large');
  if (totalAfter > budgets.totalBytes) reasons.push('total-exceeded');
  let freeAfter: number | null = null;
  if (input.freeDiskBytes !== undefined) {
    freeAfter = input.freeDiskBytes - newBytes;
    if (freeAfter < freeSpaceReserve(input.diskTotalBytes ?? 0)) reasons.push('insufficient-free-space');
  }
  return {ok: reasons.length === 0, reasons, packBytes, newBytes, totalAfter, freeAfter};
}

export type DeletionPlan = {packId: string; deleteTiles: string[]; keepTiles: string[]; freedBytes: number};
/**
 * Which tiles may be deleted when a pack is removed: only those NO other pack references. Downloading packs (journals) count as references, so a tile
 * a half-finished pack needs is never deleted under it. The target pack itself is never counted as its own dependent.
 */
export function planDeletion(packId: string, all: readonly Pick<PackRefs, 'packId' | 'tiles'>[]): DeletionPlan {
  if (new Set(all.map(p => p.packId)).size !== all.length) throw new Error('planDeletion: duplicate pack ids (refusing to guess which tiles are safe to delete)');
  const target = all.find(p => p.packId === packId);
  if (!target) return {packId, deleteTiles: [], keepTiles: [], freedBytes: 0};
  const needed = new Set<string>();
  for (const p of all) if (p.packId !== packId) for (const k of p.tiles.keys()) needed.add(k);
  const deleteTiles: string[] = [], keepTiles: string[] = []; let freedBytes = 0;
  for (const [k, b] of [...target.tiles].sort(([a], [c]) => (a < c ? -1 : a > c ? 1 : 0))) { if (needed.has(k)) keepTiles.push(k); else { deleteTiles.push(k); freedBytes += b; } }
  return {packId, deleteTiles, keepTiles, freedBytes};
}

/** Tiles on disk that no pack references (leftovers of a crash). Safe to delete only once every journal is read. */
export const orphanTiles = (onDisk: Iterable<string>, packs: readonly Pick<PackRefs, 'tiles'>[]): string[] => {
  const referenced = new Set<string>(); for (const p of packs) for (const k of p.tiles.keys()) referenced.add(k);
  return [...onDisk].filter(k => !referenced.has(k)).sort();
};

/**
 * Packs to delete (least recently opened first) to make `needBytes` of room, counting only bytes that would really be freed (shared tiles stay).
 * Packs in `protectedPackIds` (e.g. the active hike) and non-complete packs are never proposed.
 */
export function evictionOrder(packs: readonly PackRefs[], needBytes: number, protectedPackIds: ReadonlySet<string> = new Set()): {packIds: string[]; freedBytes: number; enough: boolean} {
  const order = packs.filter(p => p.status === 'complete' && !protectedPackIds.has(p.packId))
    .sort((a, b) => Date.parse(a.lastOpenedAt ?? a.createdAt) - Date.parse(b.lastOpenedAt ?? b.createdAt) || (a.packId < b.packId ? -1 : a.packId > b.packId ? 1 : 0));
  let remaining = [...packs], freed = 0; const chosen: string[] = [];
  for (const p of order) {
    if (freed >= needBytes) break;
    freed += planDeletion(p.packId, remaining).freedBytes; chosen.push(p.packId);
    remaining = remaining.filter(r => r.packId !== p.packId);
  }
  return {packIds: chosen, freedBytes: freed, enough: freed >= needBytes};
}
