import { offline, verifiedTrail } from '@walkie/shared';
import type { TileFetcher, TileResponse } from '../src/offline/fetcher';
import { OfflinePackService, type ServiceDeps } from '../src/offline/service';
import { withJsonRecovery } from '../src/offline/files';
import { memoryFiles, type MemoryStore } from '../src/offline/memory-files';

export const UID = 'user1';
const src = (id: string, extra: Partial<offline.LayerSource> = {}): offline.LayerSource => ({...offline.AWS_TERRAIN_TERRARIUM, id, version: 'v1', name: `Test ${id}`, offline: {...offline.AWS_TERRAIN_TERRARIUM.offline, status: 'permitted'},
  access: {type: 'xyz', urlTemplate: `https://tiles.example.invalid/${id}/{z}/{x}/{y}.png`}, avgTileBytes: 2000, ...extra});
export const TERRAIN = src('test-terrain'), BASEMAP = src('test-basemap', {kind: 'basemap-raster', encoding: null, format: 'png', avgTileBytes: 1500});
export const line = (id = 'storzic') => verifiedTrail(id)!.geometry.coordinates.map(c => [c[0]!, c[1]!] as const);
export const planOf = (planId: string, ln = line(), layers = [{source: TERRAIN, zooms: [10, 11, 12]}], uid = UID, extra: object = {}) =>
  offline.planPack({planId, uid, line: ln, layers, mode: 'production', ...extra});
export const reqOf = (plan: offline.PackPlan, ln = line()) => ({plan, routeHash: offline.routeHash(ln), name: `Plan ${plan.planId}`});

/** A valid PNG-looking tile whose content depends only on its identity (so every run and every pack gets the same bytes for the same tile). */
export function tileBytes(key: string, size = 300): Uint8Array {
  const b = new Uint8Array(size); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let h = 2166136261; for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  for (let i = 8; i < size; i++) { h = Math.imul(h ^ i, 16777619); b[i] = h & 255; }
  return b;
}
export type FetchLog = {calls: string[]; byRef: Map<string, number>};
/** Deterministic fake network. `script` can fail specific calls. */
export function fakeFetcher(opts: {size?: number; script?: (n: number, ref: string) => TileResponse | 'throw' | 'hang' | null} = {}): {fetch: TileFetcher; log: FetchLog; inFlightMax: () => number} {
  const log: FetchLog = {calls: [], byRef: new Map()}; let n = 0, inflight = 0, max = 0;
  const fetch: TileFetcher = async ({source, tile, signal}) => {
    const ref = `${offline.layerKey(source)}/${tile.z}/${tile.x}/${tile.y}`; const mine = ++n; log.calls.push(ref); log.byRef.set(ref, (log.byRef.get(ref) ?? 0) + 1);
    inflight++; max = Math.max(max, inflight);
    try {
      await Promise.resolve();
      const s = opts.script?.(mine, ref) ?? null;
      if (s === 'throw') throw new Error('network down');
      if (s === 'hang') await new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
      else if (s) return s;
      return {status: 200, bytes: tileBytes(ref, opts.size)};
    } finally { inflight--; }
  };
  return {fetch, log, inFlightMax: () => max};
}
export type Harness = ReturnType<typeof harness>;
export function harness(o: {store?: MemoryStore; uid?: string; fetcher?: ReturnType<typeof fakeFetcher>; budgets?: offline.Budgets; totalBytes?: number; crashAt?: () => number | null; deps?: Partial<ServiceDeps>; reserved?: number; failWritesAfter?: number} = {}) {
  const store = o.store ?? new Map(), uid = o.uid ?? UID, fetcher = o.fetcher ?? fakeFetcher();
  const raw = memoryFiles({store, prefix: `${uid}/`, totalBytes: o.totalBytes, reservedBytes: o.reserved, crashAt: o.crashAt, failWritesAfter: o.failWritesAfter}), files = withJsonRecovery(raw);
  const service = new OfflinePackService({uid, files, fetcher: fetcher.fetch, mode: 'production', budgets: o.budgets, sleep: async () => {}, now: () => new Date('2026-12-10T10:00:00.000Z'), concurrency: 3, journalEvery: 2, ...o.deps});
  const run = async (plan: offline.PackPlan, ln = line(), opts: {replacePackId?: string; signal?: AbortSignal} = {}) => {
    const prep = await service.prepare(plan, {replacePackId: opts.replacePackId});
    return service.download(reqOf(plan, ln), prep, {confirmed: true, signal: opts.signal});
  };
  return {store, files: Object.assign(files, {ops: raw.ops, used: raw.used, store}), service, fetcher, run, uid};
}
