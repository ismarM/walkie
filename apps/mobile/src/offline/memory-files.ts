import { TMP_SUFFIX, type OfflineFiles } from './files';

// In-memory OfflineFiles for tests (and nothing else): a Map with the same atomic-write contract, a disk-space model and fault injection
// (`crashAt` throws at the n-th mutating operation, leaving the files exactly as a killed process would).
export class SimulatedCrash extends Error { constructor(readonly op: number, readonly what: string) { super(`simulated crash at operation ${op} (${what})`); this.name = 'SimulatedCrash'; } }
export type MemoryStore = Map<string, Uint8Array | string>;
export function memoryFiles(opts: {store?: MemoryStore; prefix?: string; totalBytes?: number; reservedBytes?: number; crashAt?: () => number | null; onOp?: (what: string, path: string) => void; failWritesAfter?: number; /** Model iOS `move(overwrite)`: remove the target, THEN move (default true, the pessimistic case). */ splitRename?: boolean} = {}): OfflineFiles & {store: MemoryStore; ops(): number; used(): number} {
  const store = opts.store ?? new Map(), prefix = opts.prefix ?? '', k = (p: string) => `${prefix}${p}`;
  let ops = 0, writes = 0, dead: SimulatedCrash | null = null;   // after the crash the process is gone: NO later operation may change the files
  const bytes = (v: Uint8Array | string) => (typeof v === 'string' ? new TextEncoder().encode(v).length : v.length);
  const used = () => { let s = 0; for (const [key, v] of store) if (key.startsWith(prefix)) s += bytes(v); return s; };
  const mutate = (what: string, path: string) => {
    if (dead) throw dead;
    ops++; opts.onOp?.(what, path);
    const at = opts.crashAt?.(); if (at != null && ops === at) { dead = new SimulatedCrash(ops, `${what} ${path}`); throw dead; }
  };
  const clone = (v: Uint8Array | string) => (typeof v === 'string' ? v : v.slice());
  return {
    store, ops: () => ops, used,
    async read(p) { const v = store.get(k(p)); return v === undefined ? null : typeof v === 'string' ? new TextEncoder().encode(v) : v.slice(); },
    async readText(p) { const v = store.get(k(p)); return v === undefined ? null : typeof v === 'string' ? v : new TextDecoder().decode(v); },
    async writeAtomic(p, data) {
      const tmp = k(p + TMP_SUFFIX);
      if (opts.totalBytes !== undefined && used() + bytes(data) + (opts.reservedBytes ?? 0) > opts.totalBytes) throw new Error('ENOSPC: no space left on device');
      if (opts.failWritesAfter !== undefined && ++writes > opts.failWritesAfter) throw new Error('ENOSPC: no space left on device');
      mutate('write-tmp', p); store.set(tmp, clone(data));
      if ((opts.splitRename ?? true) && store.has(k(p))) { mutate('remove-target', p); store.delete(k(p)); }
      mutate('rename', p); store.set(k(p), store.get(tmp)!); store.delete(tmp);
    },
    async rename(from, to) { mutate('rename', to); const v = store.get(k(from)); if (v === undefined) throw new Error('ENOENT'); store.set(k(to), v); store.delete(k(from)); },
    async exists(p) { return store.has(k(p)); },
    async size(p) { const v = store.get(k(p)); return v === undefined ? null : bytes(v); },
    async remove(p) { mutate('remove', p); store.delete(k(p)); },
    async removeTree(p) { mutate('remove-tree', p); for (const key of [...store.keys()]) if (key.startsWith(k(p.endsWith('/') ? p : p + '/')) || key === k(p)) store.delete(key); },
    async listFiles(dir) { const base = k(dir.endsWith('/') ? dir : dir + '/'); return [...store.keys()].filter(key => key.startsWith(base)).map(key => key.slice(prefix.length)).sort(); },
    diskSpace() { const total = opts.totalBytes ?? 64_000_000_000; return {totalBytes: total, availableBytes: Math.max(0, total - used() - (opts.reservedBytes ?? 0))}; },
  };
}
