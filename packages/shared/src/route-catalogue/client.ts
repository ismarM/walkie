// F6C C2: transport-agnostic catalogue client — what the app's data layer (C3) wraps. It owns the delivery contract:
// fetch the manifest, verify and validate every file, keep the last good copy, and never apply a partial or failed update.
// All I/O is injected (fetch, storage, hash, clock) so it runs identically in Node tests and on the device.
import { CatalogueIndexSchema, ManifestSchema, RouteDetailSchema, RouteIdSchema, type CatalogueIndex, type CatalogueManifest, type RouteDetail } from './schema';

export interface CatalogueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}
export type CatalogueResponse = {ok: boolean; status: number; text(): Promise<string>};
export type CatalogueFetch = (url: string, init: {signal: AbortSignal; headers: Record<string, string>}) => Promise<CatalogueResponse>;

export type CatalogueErrorCode = 'NETWORK' | 'TIMEOUT' | 'HTTP' | 'INVALID' | 'INTEGRITY' | 'OLDER_VERSION' | 'NOT_FOUND' | 'NEEDS_CONNECTION';
export class CatalogueError extends Error {
  constructor(readonly code: CatalogueErrorCode, message: string) { super(message); this.name = 'CatalogueError'; }
}

export type CatalogueClientOptions = {
  /** Origin and path of the catalogue root, e.g. `https://host/catalogue/v1` (no trailing slash). */
  baseUrl: string;
  fetch: CatalogueFetch;
  store: CatalogueStore;
  /** Hex SHA-256 of a UTF-8 string. Injected because `node:crypto` is not available on the device. */
  sha256: (text: string) => string | Promise<string>;
  now?: () => number;
  timeoutsMs?: {manifest: number; index: number; detail: number};
  /** Detail cache budget in bytes (spec §12: 10 MB). Pinned routes are never evicted. */
  maxDetailBytes?: number;
  /** IDs that must stay cached (favourites, saved plans). */
  pinned?: () => Iterable<string>;
};

export type CatalogueState = {
  /** `fresh`: the server was reached and this is its current catalogue. `stale`: the server could not be used; this is the last good copy. `unavailable`: nothing cached and nothing downloaded. */
  state: 'fresh' | 'stale' | 'unavailable';
  index: CatalogueIndex | null;
  version: string | null;
  /** When the cached catalogue was last confirmed current by the server (ms since epoch). */
  checkedAt: number | null;
  error: {code: CatalogueErrorCode; message: string} | null;
  /** True when a newer catalogue version was installed by this call. */
  updated: boolean;
};
export type RouteResult = {detail: RouteDetail; source: 'cache' | 'network'; version: string; /** The cached copy belongs to an older catalogue version because the newer one could not be fetched. */ outdated: boolean};

const KEY = {manifest: 'manifest', previous: 'previous-version', checked: 'checked-at', lru: 'detail-lru', index: (v: string) => `index@${v}`, detail: (v: string, id: string) => `route@${v}/${id}`};
type LruEntry = {version: string; id: string; bytes: number};

export const DEFAULT_TIMEOUTS = {manifest: 10_000, index: 30_000, detail: 10_000} as const;
export const DEFAULT_MAX_DETAIL_BYTES = 10 * 1024 * 1024;

export function createCatalogueClient(options: CatalogueClientOptions) {
  const {store, baseUrl} = options;
  const now = options.now ?? Date.now;
  const timeouts = options.timeoutsMs ?? DEFAULT_TIMEOUTS;
  const budget = options.maxDetailBytes ?? DEFAULT_MAX_DETAIL_BYTES;
  const inflight = new Map<string, Promise<unknown>>();
  let current: {manifest: CatalogueManifest; index: CatalogueIndex} | null = null;

  async function download(path: string, timeoutMs: number): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await options.fetch(`${baseUrl}/${path}`, {signal: controller.signal, headers: {Accept: 'application/json'}});
      if (!response.ok) throw new CatalogueError(response.status === 404 ? 'NOT_FOUND' : 'HTTP', `${path}: HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      if (error instanceof CatalogueError) throw error;
      throw controller.signal.aborted ? new CatalogueError('TIMEOUT', `${path}: no answer within ${Math.round(timeoutMs / 1000)} s`) : new CatalogueError('NETWORK', `${path}: ${error instanceof Error ? error.message : 'network error'}`);
    } finally { clearTimeout(timer); }
  }
  function parse<T>(schema: {safeParse(value: unknown): {success: true; data: T} | {success: false}}, text: string, what: string): T {
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { throw new CatalogueError('INVALID', `${what} is not valid JSON.`); }
    const result = schema.safeParse(raw);
    if (!result.success) throw new CatalogueError('INVALID', `${what} does not match the catalogue format.`);
    return result.data;
  }
  async function readLocal(): Promise<{manifest: CatalogueManifest; index: CatalogueIndex} | null> {
    try {
      const manifestText = await store.get(KEY.manifest);
      if (!manifestText) return null;
      const manifest = parse(ManifestSchema, manifestText, 'The cached manifest');
      const indexText = await store.get(KEY.index(manifest.catalogueVersion));
      if (!indexText) return null;
      if (await options.sha256(indexText) !== manifest.files.index.sha256) return null;   // a damaged cache is treated as empty, never trusted
      return {manifest, index: parse(CatalogueIndexSchema, indexText, 'The cached index')};
    } catch { return null; }
  }

  async function install(manifest: CatalogueManifest): Promise<CatalogueIndex> {
    const text = await download(manifest.files.index.path, timeouts.index);
    if (utf8Length(text) !== manifest.files.index.bytes || await options.sha256(text) !== manifest.files.index.sha256) {
      throw new CatalogueError('INTEGRITY', 'The downloaded index does not match the manifest hash.');
    }
    const index = parse(CatalogueIndexSchema, text, 'The index');
    if (index.catalogueVersion !== manifest.catalogueVersion || index.routes.length !== manifest.routeCount) throw new CatalogueError('INVALID', 'The index does not belong to the manifest.');
    // Everything is verified. Only now touch the cache, index first, then the pointer: a crash in between leaves the old catalogue intact.
    const before = current?.manifest.catalogueVersion ?? null;
    await store.set(KEY.index(manifest.catalogueVersion), text);
    await store.set(KEY.manifest, JSON.stringify(manifest));
    if (before && before !== manifest.catalogueVersion) {
      const older = await store.get(KEY.previous);
      if (older && older !== before && older !== manifest.catalogueVersion) await store.remove(KEY.index(older));
      await store.set(KEY.previous, before);
    }
    return index;
  }

  /** Check the server and install a newer catalogue when there is one. Never throws: the result says what the app may show. */
  async function sync(): Promise<CatalogueState> {
    if (!current) current = await readLocal();
    const checkedAtText = await store.get(KEY.checked);
    const lastChecked = checkedAtText ? Number(checkedAtText) : null;
    try {
      const manifest = parse(ManifestSchema, await download('manifest.json', timeouts.manifest), 'The manifest');
      if (current && manifest.catalogueVersion < current.manifest.catalogueVersion) throw new CatalogueError('OLDER_VERSION', 'The server offers an older catalogue than the one on this device.');
      let updated = false;
      if (!current || manifest.catalogueVersion !== current.manifest.catalogueVersion || manifest.files.index.sha256 !== current.manifest.files.index.sha256) {
        const index = await install(manifest);
        current = {manifest, index};
        updated = true;
      }
      const checkedAt = now();
      await store.set(KEY.checked, String(checkedAt));
      return {state: 'fresh', index: current.index, version: current.manifest.catalogueVersion, checkedAt, error: null, updated};
    } catch (error) {
      const failure = error instanceof CatalogueError ? error : new CatalogueError('NETWORK', 'The catalogue could not be updated.');
      const error_ = {code: failure.code, message: failure.message};
      if (!current) return {state: 'unavailable', index: null, version: null, checkedAt: null, error: error_, updated: false};
      return {state: 'stale', index: current.index, version: current.manifest.catalogueVersion, checkedAt: lastChecked, error: error_, updated: false};
    }
  }

  /** The cached catalogue without any network use (first paint). */
  async function cached(): Promise<CatalogueState> {
    if (!current) current = await readLocal();
    const checked = await store.get(KEY.checked);
    if (!current) return {state: 'unavailable', index: null, version: null, checkedAt: null, error: null, updated: false};
    return {state: 'stale', index: current.index, version: current.manifest.catalogueVersion, checkedAt: checked ? Number(checked) : null, error: null, updated: false};
  }

  async function lru(): Promise<LruEntry[]> {
    try { const value = JSON.parse((await store.get(KEY.lru)) ?? '[]'); return Array.isArray(value) ? value.filter(e => e && typeof e.id === 'string' && typeof e.version === 'string' && Number.isFinite(e.bytes)) : []; } catch { return []; }
  }
  async function remember(entry: LruEntry) {
    const pinned = new Set(options.pinned?.() ?? []);
    let entries = [...(await lru()).filter(e => !(e.id === entry.id && e.version === entry.version)), entry];   // newest last
    // A newer copy of the same route replaces the older one.
    for (const old of entries.filter(e => e.id === entry.id && e.version < entry.version)) await store.remove(KEY.detail(old.version, old.id));
    entries = entries.filter(e => !(e.id === entry.id && e.version < entry.version));
    let total = entries.reduce((sum, e) => sum + e.bytes, 0);
    for (const victim of [...entries]) {
      if (total <= budget) break;
      if (pinned.has(victim.id) || (victim.id === entry.id && victim.version === entry.version)) continue;
      await store.remove(KEY.detail(victim.version, victim.id));
      entries = entries.filter(e => e !== victim);
      total -= victim.bytes;
    }
    await store.set(KEY.lru, JSON.stringify(entries));
  }
  async function readDetail(version: string, id: string, digest?: {sha256: string; bytes: number}): Promise<RouteDetail | null> {
    const text = await store.get(KEY.detail(version, id));
    if (!text) return null;
    try {
      if (digest && (utf8Length(text) !== digest.bytes || await options.sha256(text) !== digest.sha256)) return null;
      return parse(RouteDetailSchema, text, 'The cached route');
    } catch { return null; }
  }

  /** One route's detail: from the cache when present (and intact), otherwise downloaded, verified against the index and cached. */
  async function getRoute(id: string): Promise<RouteResult> {
    if (!RouteIdSchema.safeParse(id).success) throw new CatalogueError('INVALID', 'Not a catalogue route id.');
    if (!current) current = await readLocal();
    if (!current) throw new CatalogueError('NEEDS_CONNECTION', 'The catalogue has not been downloaded yet.');
    const {manifest, index} = current;
    const version = manifest.catalogueVersion;
    const digest = index.details[id];
    if (!digest) throw new CatalogueError('NOT_FOUND', 'This route is not in the catalogue.');
    const hit = await readDetail(version, id, digest);
    if (hit) { await touch(version, id, digest.bytes).catch(() => undefined); return {detail: hit, source: 'cache', version, outdated: false}; }
    const key = `${version}/${id}`;
    const running = inflight.get(key) as Promise<RouteResult> | undefined;
    if (running) return running;
    const task = (async (): Promise<RouteResult> => {
      try {
        const text = await download(manifest.files.routes.pattern.replace('{id}', id), timeouts.detail);
        if (utf8Length(text) !== digest.bytes || await options.sha256(text) !== digest.sha256) throw new CatalogueError('INTEGRITY', 'The downloaded route does not match the index hash.');
        const detail = parse(RouteDetailSchema, text, 'The route');
        if (detail.id !== id) throw new CatalogueError('INVALID', 'The downloaded route has a different id.');
        await store.set(KEY.detail(version, id), text);
        await remember({version, id, bytes: digest.bytes});
        return {detail, source: 'network', version, outdated: false};
      } catch (error) {
        // Offline fallback: an older cached copy of the same route beats nothing, and is labelled as outdated.
        const older = (await lru()).filter(e => e.id === id && e.version !== version).sort((a, b) => (a.version < b.version ? 1 : -1))[0];
        const old = older ? await readDetail(older.version, id) : null;
        if (old && older) return {detail: old, source: 'cache', version: older.version, outdated: true};
        if (error instanceof CatalogueError && (error.code === 'NETWORK' || error.code === 'TIMEOUT' || error.code === 'HTTP')) throw new CatalogueError('NEEDS_CONNECTION', 'This route needs a connection the first time it is opened.');
        throw error;
      } finally { inflight.delete(key); }
    })();
    inflight.set(key, task);
    return task;
  }
  async function touch(version: string, id: string, bytes: number) { await remember({version, id, bytes}); }

  /** Download details ahead of time (favourites, saved plans). Failures are reported per id, never thrown. */
  async function prefetch(ids: readonly string[]): Promise<{cached: string[]; failed: {id: string; code: CatalogueErrorCode}[]}> {
    const cachedIds: string[] = [], failed: {id: string; code: CatalogueErrorCode}[] = [];
    for (const id of ids) {
      try { await getRoute(id); cachedIds.push(id); } catch (error) { failed.push({id, code: error instanceof CatalogueError ? error.code : 'NETWORK'}); }
    }
    return {cached: cachedIds, failed};
  }

  return {sync, cached, getRoute, prefetch};
}
export type CatalogueClient = ReturnType<typeof createCatalogueClient>;

/** UTF-8 byte length without Node's Buffer (the device runtime has none). */
function utf8Length(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) { bytes += 4; i++; }
    else bytes += 3;
  }
  return bytes;
}
