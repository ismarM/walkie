import { offline } from '@walkie/shared';
import { PackError } from './errors';
import { assertDownloadable, type TileFetcher } from './fetcher';
import type { OfflineFiles } from './files';
import { defaultHasher, looksLikeTile, MAX_TILE_BYTES, type Hasher } from './integrity';
import { journalPath, packDir, refPath, tilePath } from './layout';
import { Mutex } from './mutex';
import { PackStore } from './store';

// F8-2: the offline pack service of ONE account. Foreground only (no background tasks, no app-lifecycle hooks: a suspended app simply stops and the journal resumes it).
// Order of every state change is crash-safe: tile (atomic) -> journal -> ... -> manifest (atomic) -> index -> journal removed. See reconcile() for the recovery rules.
export type ServiceDeps = {
  uid: string; files: OfflineFiles; fetcher: TileFetcher; mode: 'production' | 'development'; budgets?: offline.Budgets; hash?: Hasher;
  now?: () => Date; sleep?: (ms: number) => Promise<void>; concurrency?: number; maxAttempts?: number; journalEvery?: number;
  /** Access kinds the injected fetcher can serve (default: xyz only). */ supportedAccess?: readonly string[];
};
export type Progress = {phase: 'preparing' | 'downloading' | 'finalizing' | 'done'; totalTiles: number; doneTiles: number; reusedTiles: number; fetchedTiles: number; bytesDownloaded: number; packBytes: number; newBytes: number};
export type Preparation = {
  planId: string; estimate: offline.PackEstimate; budget: offline.BudgetCheck; canStart: boolean;
  /** AC2: nothing is downloaded until the caller passes `confirmed: true` after showing the user this estimate. */
  requiresConfirmation: true; resumable: boolean; replacesPackId: string | null;
};
export type DownloadRequest = {plan: offline.PackPlan; routeHash: string; name: string | null};
export type DownloadOptions = {confirmed: boolean; signal?: AbortSignal; onProgress?: (p: Progress) => void};
export type VerifyReport = {ok: boolean; checked: number; problems: {ref: string; problem: 'missing' | 'size' | 'hash' | 'format'}[]; manifestOk: boolean};
export type ReconcileReport = {promoted: string[]; droppedEntries: string[]; adoptedDirs: string[]; finishedDeletions: string[]; orphanTilesDeleted: number; tmpFilesDeleted: number; indexRebuilt: boolean};

const enc = (s: string) => new TextEncoder().encode(s);
const MAX_RETRY_AFTER_S = 60;
export const packIdFor = (planId: string, hash: Hasher = defaultHasher, suffix = '') => `pk-${hash(enc(planId)).slice(0, 16)}${suffix}`;

export class OfflinePackService {
  readonly store: PackStore;
  private readonly lock = new Mutex();
  private readonly active = new Map<string, {planId: string; refs: Set<string>; controller: AbortController; done: Promise<void>}>();
  private reconciled = false;
  private readonly d: Required<Omit<ServiceDeps, 'budgets'>> & {budgets: offline.Budgets};
  constructor(deps: ServiceDeps) {
    this.d = {...deps, budgets: deps.budgets ?? offline.DEFAULT_BUDGETS, hash: deps.hash ?? defaultHasher, now: deps.now ?? (() => new Date()), supportedAccess: deps.supportedAccess ?? ['xyz'], sleep: deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms))),
      concurrency: Math.max(1, deps.concurrency ?? 4), maxAttempts: Math.max(1, deps.maxAttempts ?? 3), journalEvery: Math.max(1, deps.journalEvery ?? 10)};
    this.store = new PackStore(deps.uid, deps.files, this.d.hash);
  }
  private get files() { return this.d.files; }
  private activeRefs(except?: string) { const m = new Map<string, ReadonlySet<string>>(); for (const [id, a] of this.active) if (id !== except) m.set(id, a.refs); return m; }

  /** Startup recovery runs once before the first write (a corrupt index must never be overwritten by an empty one). Idempotent; explicit reconcile() is also allowed while idle. */
  private async ready() { if (!this.reconciled) { await this.reconcile(); } }

  list() { return this.lock.run(async () => (await this.store.loadIndex()).packs); }
  usage() { return this.lock.run(async () => ({...(await this.store.usage()), budgets: this.d.budgets, ...this.d.files.diskSpace()})); }
  async markOpened(packId: string) { await this.ready(); return this.lock.run(async () => { const i = await this.store.loadIndex(); await this.store.writeIndex(offline.markOpened(i, this.d.uid, packId, this.d.now().toISOString())); }); }

  // ---------------------------------------------------------------------------------------------------------------------------------- prepare
  /** Estimate and budget decision for the confirmation screen. Reads state only; downloads nothing. */
  prepare(plan: offline.PackPlan, opts: {replacePackId?: string} = {}): Promise<Preparation> {
    return this.lock.run(async () => {
      this.assertPlan(plan);
      const index = await this.store.loadIndex(), refs = await this.store.loadRefs(index, this.activeRefs());
      const stored = new Set(refs.flatMap(r => [...r.tiles.keys()]));
      const estimate = offline.estimatePack(plan, stored), replaces = opts.replacePackId ?? null;
      const candidate = new Map<string, number>();
      for (const l of plan.layers) for (const t of l.tiles) candidate.set(offline.tileRef(l.layerKey, t), Math.ceil(l.source.avgTileBytes * offline.ESTIMATE_SAFETY_FACTOR));
      const disk = this.d.files.diskSpace();
      const budget = offline.checkBudget({budgets: this.d.budgets, existing: refs, candidate, replacingPackId: replaces ?? undefined, freeDiskBytes: disk.availableBytes, diskTotalBytes: disk.totalBytes});
      const resumable = index.packs.some(p => p.planId === plan.planId && p.status === 'downloading');
      return {planId: plan.planId, estimate, budget, canStart: budget.ok, requiresConfirmation: true, resumable, replacesPackId: replaces};
    });
  }
  private assertPlan(plan: offline.PackPlan) {
    if (plan.uid !== this.d.uid) throw new offline.WrongAccountError();
    for (const l of plan.layers) offline.assertOfflinePermitted(l.source, this.d.mode);   // AC1, before any request
    assertDownloadable(plan.layers.map(l => l.source), this.d.supportedAccess);
  }

  // -------------------------------------------------------------------------------------------------------------------------------- download
  async download(req: DownloadRequest, prep: Preparation, opts: DownloadOptions): Promise<offline.PackManifest> {
    if (!opts.confirmed) throw new PackError('not-confirmed', 'The user has not confirmed the download.');
    const {plan} = req;
    if (prep.planId !== plan.planId) throw new PackError('plan-mismatch', 'The confirmation belongs to another plan.');
    this.assertPlan(plan);
    await this.ready();
    const controller = new AbortController(), link = () => controller.abort();
    if (opts.signal?.aborted) controller.abort(); else opts.signal?.addEventListener('abort', link);
    let packId = '', resolveDone: () => void = () => {};
    const done = new Promise<void>(r => { resolveDone = r; });
    const run = (async () => {
      const setup = await this.lock.run(() => this.begin(req, prep, controller, done, id => { packId = id; }));
      return this.transfer(req, setup, controller, opts);
    })();
    const start = run.finally(() => { opts.signal?.removeEventListener('abort', link); if (packId) this.active.delete(packId); resolveDone(); });
    start.catch(() => undefined);
    return start;
  }

  /** Under the lock: decides pack id (resume / replace / new), re-checks the budget against current state, writes the journal and the 'downloading' index entry. */
  private async begin(req: DownloadRequest, prep: Preparation, controller: AbortController, done: Promise<void>, setId: (id: string) => void) {
    const {plan} = req, now = this.d.now().toISOString();
    // One download at a time: budgets and free space are then a single ledger (parallel downloads could each spend the whole remainder).
    if (this.active.size > 0) throw new PackError('busy', 'Another download is already running.');
    let index = await this.store.loadIndex();
    const complete = index.packs.find(p => p.planId === plan.planId && p.status === 'complete') ?? null;
    let entry = index.packs.find(p => p.planId === plan.planId && p.status === 'downloading') ?? null;
    let journal = entry ? await this.store.readJournal(entry.packId) : null;
    // A journal only resumes the SAME work: same route, layers, zooms, buffer and tile count. Anything else starts again (its tiles are still adopted if valid).
    const same = (j: offline.Journal) => j.routeHash === req.routeHash && j.bufferM === plan.bufferM && j.plannedTiles === plan.tileCount
      && j.layers.length === plan.layers.length && j.layers.every((l, i) => offline.layerKey(l.source) === plan.layers[i]!.layerKey && JSON.stringify(l.zooms) === JSON.stringify(plan.layers[i]!.zooms));
    const stale = !!entry && (!journal || !same(journal));
    if (stale) { journal = null; }
    const replaces = complete && prep.replacesPackId === complete.packId ? complete.packId : null;
    if (complete && !replaces) throw new PackError('plan-mismatch', 'This plan already has a pack; replace or delete it first.');
    const packId = (stale ? null : entry?.packId) ?? packIdFor(plan.planId, this.d.hash, complete ? `-${this.d.now().getTime().toString(36)}` : '');
    const planned = new Set(plan.layers.flatMap(l => l.tiles.map(t => offline.tileRef(l.layerKey, t))));
    // Budget is decided again here, from the CURRENT state (the confirmation may be stale); actual bytes are enforced tile by tile in transfer().
    const refsOthers = (await this.store.loadRefs(index, this.activeRefs())).filter(r => r.packId !== packId);
    const candidate = new Map<string, number>(); for (const l of plan.layers) for (const t of l.tiles) candidate.set(offline.tileRef(l.layerKey, t), Math.ceil(l.source.avgTileBytes * offline.ESTIMATE_SAFETY_FACTOR));
    const disk = this.d.files.diskSpace();
    const check = offline.checkBudget({budgets: this.d.budgets, existing: refsOthers, candidate, replacingPackId: replaces ?? undefined, freeDiskBytes: disk.availableBytes, diskTotalBytes: disk.totalBytes});
    if (!check.ok && !journal) throw new PackError('budget', `Budget check failed: ${check.reasons.join(', ')}`, false, check);
    if (stale && entry) {
      // Different work: forget the stale journal and entry (only now that the new download is allowed) but KEEP its tile files: the new plan adopts every one that verifies.
      index = offline.removePack(index, this.d.uid, entry.packId); await this.store.writeIndex(index); await this.files.removeTree(packDir(entry.packId)); entry = null;
    }
    if (!journal) {
      journal = {schemaVersion: 1, packId, planId: plan.planId, uid: this.d.uid, name: req.name, createdAt: now, bufferM: plan.bufferM, routeHash: req.routeHash, replacesPackId: replaces,
        bounds: plan.bounds, layers: plan.layers.map(l => ({source: l.source, zooms: l.zooms})), plannedTiles: plan.tileCount, tiles: {}};
      await this.store.writeJournal(journal);   // journal first: an index entry without a journal is dropped by reconcile, a journal without an entry is adopted
    }
    await this.store.writeIndex(offline.upsertPack(index, this.d.uid, {packId, planId: plan.planId, name: req.name, status: 'downloading', createdAt: entry?.createdAt ?? now, updatedAt: now,
      lastOpenedAt: null, tileCount: Object.keys(journal.tiles).length, totalBytes: Object.values(journal.tiles).reduce((s, t) => s + t[0], 0), manifestSha256: null}));
    setId(packId);
    this.active.set(packId, {planId: plan.planId, refs: planned, controller, done});
    return {packId, journal, refs: planned, others: refsOthers, replaces};
  }

  private async transfer(req: DownloadRequest, s: {packId: string; journal: offline.Journal; refs: Set<string>; others: offline.PackRefs[]; replaces: string | null}, controller: AbortController, opts: DownloadOptions) {
    const {plan} = req, {journal, packId} = s, signal = controller.signal;
    const known = new Map<string, {bytes: number; sha: string}>(); // tiles other packs already hold (verified records)
    for (const o of s.others) { if (o.status !== 'complete') continue; const m = await this.store.readManifest(o.packId); if (m) for (const t of offline.manifestTiles(m.manifest)) known.set(t.ref, {bytes: t.bytes, sha: t.sha256}); }
    // A pack being replaced is going away: its bytes are not charged, and its tiles count as new for the budget (they stay on disk only if the new pack needs them).
    const budgetOthers = s.others.filter(o => o.packId !== s.replaces), othersRefs = new Set(budgetOthers.flatMap(o => [...o.tiles.keys()]));
    const usedByOthers = offline.usedBytes(budgetOthers), budgets = this.d.budgets;
    const st = {done: 0, reused: 0, fetched: 0, downloaded: 0, packBytes: 0, newBytes: 0};
    const emit = (phase: Progress['phase']) => opts.onProgress?.({phase, totalTiles: plan.tileCount, doneTiles: st.done, reusedTiles: st.reused, fetchedTiles: st.fetched, bytesDownloaded: st.downloaded, packBytes: st.packBytes, newBytes: st.newBytes});
    let failure: unknown = null, sinceFlush = 0, flushing: Promise<void> = Promise.resolve();
    const fail = (e: unknown) => { if (failure === null) failure = e; controller.abort(); };
    const flush = () => { flushing = flushing.then(() => this.store.writeJournal({...journal, tiles: {...journal.tiles}})); return flushing; };
    // Tiles already in the journal count first (resume); they are verified by size (cheap) and refetched if missing.
    const work: {layer: (typeof plan.layers)[number]; tile: offline.TileId; ref: string}[] = [];
    for (const l of plan.layers) for (const t of l.tiles) work.push({layer: l, tile: t, ref: offline.tileRef(l.layerKey, t)});
    emit('preparing');
    let next = 0;
    const account = (ref: string, bytes: number, fresh: boolean) => {
      // Hard limits, checked synchronously right before a tile is kept: the budget can never be exceeded, also with concurrent workers.
      const isNew = !othersRefs.has(ref), pack = st.packBytes + bytes, total = usedByOthers + st.newBytes + (isNew ? bytes : 0);
      if (pack > budgets.perPackBytes) throw new PackError('budget', 'Pack budget exceeded.', true, {reason: 'pack-too-large'});
      if (total > budgets.totalBytes) throw new PackError('budget', 'Total storage budget exceeded.', true, {reason: 'total-exceeded'});
      if (fresh) { const disk = this.d.files.diskSpace(); if (disk.availableBytes - bytes < offline.freeSpaceReserve(disk.totalBytes)) throw new PackError('disk-full', 'Not enough free space.', true); }
      st.packBytes = pack; if (isNew) st.newBytes += bytes;
    };
    const one = async (w: (typeof work)[number]) => {
      const format = w.layer.source.format, path = tilePath(w.layer.layerKey, w.tile, format), have = journal.tiles[w.ref];
      if (have && (await this.files.size(path)) === have[0]) { account(w.ref, have[0], false); st.reused++; return; }
      delete journal.tiles[w.ref];
      const onDisk = await this.files.read(path);   // a leftover of a crash, or a tile another pack stored: adopt only if it verifies
      if (onDisk && onDisk.length <= MAX_TILE_BYTES && looksLikeTile(format, onDisk)) {
        const sha = this.d.hash(onDisk), k = known.get(w.ref);
        if (!k || (k.sha === sha && k.bytes === onDisk.length)) { account(w.ref, onDisk.length, false); journal.tiles[w.ref] = [onDisk.length, sha]; st.reused++; return; }
      }
      const bytes = await this.fetchTile(w.layer.source, w.tile, signal);
      if (!looksLikeTile(format, bytes) || bytes.length > MAX_TILE_BYTES) throw new PackError('invalid-tile', `Response for ${w.ref} is not a ${format} tile.`, true, {ref: w.ref});
      // A tile another COMPLETE pack records is only ever (re)written with exactly the bytes that pack recorded (repair); different bytes would break that pack.
      const recorded = known.get(w.ref);
      if (recorded && (recorded.sha !== this.d.hash(bytes) || recorded.bytes !== bytes.length)) throw new PackError('integrity', `Shared tile ${w.ref} changed upstream; refusing to overwrite another pack's copy.`, false, {ref: w.ref});
      account(w.ref, bytes.length, true);
      await this.files.writeAtomic(path, bytes);
      journal.tiles[w.ref] = [bytes.length, this.d.hash(bytes)]; st.fetched++; st.downloaded += bytes.length;
    };
    const worker = async () => {
      while (failure === null && next < work.length) {
        if (signal.aborted) break;
        const w = work[next++]!;
        try { await one(w); st.done++; emit('downloading'); if (++sinceFlush >= this.d.journalEvery) { sinceFlush = 0; await flush(); } } catch (e) { fail(e); }
      }
    };
    await Promise.all(Array.from({length: Math.min(this.d.concurrency, work.length)}, worker));
    // Always leave the journal as current as possible, also after failure or cancel (a retry then resumes).
    try { await flush(); } catch (e) { if (failure === null) failure = e; }
    if (failure !== null) {
      const e = failure as Error;
      if (e instanceof PackError || e?.name === 'SimulatedCrash') throw e;
      throw /ENOSPC|no space/i.test(e?.message ?? '') ? new PackError('disk-full', 'The device is out of storage space.', true) : new PackError('network', e?.message ?? 'failed', true);
    }
    if (signal.aborted) throw new PackError('cancelled', 'Download cancelled.', true);
    emit('finalizing');
    return this.lock.run(() => this.finish(req, s, journal, emit));
  }

  private async fetchTile(source: offline.LayerSource, tile: offline.TileId, signal: AbortSignal): Promise<Uint8Array> {
    let last: PackError | null = null;
    for (let attempt = 1; attempt <= this.d.maxAttempts; attempt++) {
      if (signal.aborted) throw new PackError('cancelled', 'Download cancelled.', true);
      try {
        const res = await this.d.fetcher({source, tile, signal});
        if (res.status === 200) return res.bytes;
        if (res.status !== 429 && res.status < 500) throw new PackError('http', `HTTP ${res.status}`, true, {status: res.status});   // 4xx other than 429: do not hammer
        last = new PackError('http', `HTTP ${res.status}`, true, {status: res.status});
        if (attempt < this.d.maxAttempts) await this.d.sleep(res.status === 429 && res.retryAfterS ? Math.min(MAX_RETRY_AFTER_S, res.retryAfterS) * 1000 : 500 * 2 ** (attempt - 1));
      } catch (e) {
        if (e instanceof PackError) throw e;
        if (signal.aborted) throw new PackError('cancelled', 'Download cancelled.', true);
        last = new PackError('network', (e as Error).message, true);
        if (attempt < this.d.maxAttempts) await this.d.sleep(500 * 2 ** (attempt - 1));
      }
    }
    throw last ?? new PackError('network', 'No response', true);
  }

  /** Under the lock: all tiles verified present -> manifest (atomic) -> index 'complete' -> journal removed -> replaced pack deleted. */
  private async finish(req: DownloadRequest, s: {packId: string; replaces: string | null}, journal: offline.Journal, emit: (p: Progress['phase']) => void) {
    const {plan} = req, layers = [];
    for (const l of plan.layers) {
      const tiles = [];
      for (const t of l.tiles) {
        const ref = offline.tileRef(l.layerKey, t), e = journal.tiles[ref];
        if (!e || (await this.files.size(tilePath(l.layerKey, t, l.source.format))) !== e[0]) { delete journal.tiles[ref]; await this.store.writeJournal(journal); throw new PackError('integrity', `Tile ${ref} is missing; retry to resume.`, true, {ref}); }
        tiles.push({tile: t, bytes: e[0], sha256: e[1]});
      }
      layers.push({source: l.source, zooms: l.zooms, tiles});
    }
    // Replacement: what the old pack alone holds is decided BEFORE the switch (the new pack's journal and running tiles count as references).
    let drop: {plan: offline.DeletionPlan; formats: Map<string, offline.TileFormat>} | null = null;
    if (s.replaces) {
      const idx0 = await this.store.loadIndex(), refs = await this.store.loadRefs(idx0, this.activeRefs(s.packId)), target = refs.find(r => r.packId === s.replaces);
      if (target) drop = {plan: offline.planDeletion(s.replaces, [target, ...refs.filter(r => r.packId !== s.replaces && r.status !== 'deleting')]), formats: await this.formatsOf(s.replaces, 'complete')};
    }
    const manifest = offline.buildManifest({mode: this.d.mode, packId: s.packId, planId: plan.planId, uid: this.d.uid, routeHash: req.routeHash, createdAt: journal.createdAt, bufferM: plan.bufferM, bounds: plan.bounds, layers});
    const sha = await this.store.writeManifest(manifest);
    const now = this.d.now().toISOString(); let index = await this.store.loadIndex(); const prev = offline.getPack(index, s.packId);
    if (s.replaces) index = offline.removePack(index, this.d.uid, s.replaces);   // one index write switches the plan from the old pack to the new one
    await this.store.writeIndex(offline.upsertPack(index, this.d.uid, {packId: s.packId, planId: plan.planId, name: req.name, status: 'complete', createdAt: prev?.createdAt ?? now, updatedAt: now, lastOpenedAt: null,
      tileCount: manifest.tileCount, totalBytes: manifest.totalBytes, manifestSha256: sha}));
    await this.files.remove(journalPath(s.packId));
    if (drop && s.replaces) { await this.store.deleteTileFiles(drop.plan.deleteTiles, ref => drop!.formats.get(ref.slice(0, ref.indexOf('/'))) ?? null); await this.files.removeTree(packDir(s.replaces)); }
    emit('done');
    return manifest;
  }

  /** Stops a running download (its journal is kept: "nepopolno", resumable). */
  async cancel(packId: string) { const a = this.active.get(packId); if (a) a.controller.abort(); }
  cancelPlan(planId: string) { for (const [id, a] of this.active) if (a.planId === planId) this.active.get(id)!.controller.abort(); }
  isDownloading(planId: string) { return [...this.active.values()].some(a => a.planId === planId); }

  // --------------------------------------------------------------------------------------------------------------------------------- delete
  async delete(packId: string) {
    await this.ready();
    for (;;) {
      // The check happens under the lock, where begin() registers a download: a delete can never slip between "entry written" and "download registered".
      const a = await this.lock.run(async () => { const run = this.active.get(packId); if (!run) { await this.deleteLocked(packId); return null; } run.controller.abort(); return run; });
      if (!a) return;
      await a.done;   // wait until every worker has stopped writing, then delete
    }
  }
  async deleteAll() { const ids = (await this.list()).map(p => p.packId); for (const id of ids) await this.delete(id); }

  /**
   * Safe deletion: (1) the pack is marked 'deleting' (durable), (2) only tiles NO other pack or running download references are removed, (3) its directory goes,
   * (4) its index entry goes. A crash anywhere is finished by reconcile(). Tiles shared with another pack are never touched.
   */
  private async deleteLocked(packId: string) {
    const index = await this.store.loadIndex(), entry = offline.getPack(index, packId);
    if (!entry) { await this.files.removeTree(packDir(packId)); return {freedBytes: 0, keptShared: 0}; }
    const refs = await this.store.loadRefs(index, this.activeRefs(packId)), target = refs.find(r => r.packId === packId)!;
    const formats = await this.formatsOf(packId, entry.status);
    const others = refs.filter(r => r.packId !== packId && r.status !== 'deleting');
    const plan = offline.planDeletion(packId, [target, ...others]);
    await this.store.writeIndex(offline.upsertPack(index, this.d.uid, {...entry, status: 'deleting', updatedAt: this.d.now().toISOString()}));
    await this.store.deleteTileFiles(plan.deleteTiles, ref => formats.get(ref.slice(0, ref.indexOf('/'))) ?? null);
    await this.files.removeTree(packDir(packId));
    await this.store.writeIndex(offline.removePack(await this.store.loadIndex(), this.d.uid, packId));
    return {freedBytes: plan.freedBytes, keptShared: plan.keepTiles.length};
  }
  private async formatsOf(packId: string, status: offline.PackStatus): Promise<Map<string, offline.TileFormat>> {
    const out = new Map<string, offline.TileFormat>();
    if (status === 'complete' || status === 'deleting') { const m = await this.store.readManifest(packId); for (const l of m?.manifest.layers ?? []) out.set(l.layerKey, l.source.format); }
    if (!out.size) { const j = await this.store.readJournal(packId); for (const l of j?.layers ?? []) out.set(offline.layerKey(l.source), l.source.format); }
    return out;
  }

  // -------------------------------------------------------------------------------------------------------------------------------- verify
  /** Integrity check of a complete pack. Cheap (existence + size) by default; `deep` re-reads and re-hashes every tile. */
  verify(packId: string, opts: {deep?: boolean} = {}): Promise<VerifyReport> {
    return this.lock.run(async () => {
      const index = await this.store.loadIndex(), entry = offline.getPack(index, packId), m = await this.store.readManifest(packId);
      const report: VerifyReport = {ok: false, checked: 0, problems: [], manifestOk: !!m && !!entry && offline.entryMatchesManifest(entry, m.manifest, this.d.uid, m.sha256)};
      if (!m || !report.manifestOk) return report;
      for (const l of m.manifest.layers) for (const [z, x, y, bytes, sha] of l.tiles) {
        const ref = offline.tileRef(l.layerKey, {z, x, y}), path = tilePath(l.layerKey, {z, x, y}, l.source.format); report.checked++;
        const size = await this.files.size(path);
        if (size === null) { report.problems.push({ref, problem: 'missing'}); continue; }
        if (size !== bytes) { report.problems.push({ref, problem: 'size'}); continue; }
        if (opts.deep) { const b = await this.files.read(path); if (!b || !looksLikeTile(l.source.format, b)) report.problems.push({ref, problem: 'format'}); else if (this.d.hash(b) !== sha) report.problems.push({ref, problem: 'hash'}); }
      }
      report.ok = report.problems.length === 0;
      return report;
    });
  }

  // ----------------------------------------------------------------------------------------------------------------------------- reconcile
  /**
   * Startup recovery (call once before any download; running downloads are not considered). Rules, all idempotent:
   * - leftover *.tmp files are deleted; - a pack with a valid manifest is complete even if the index still says 'downloading' (crash after the manifest);
   * - 'complete' with a missing/foreign/altered manifest is dropped; 'downloading' without a valid journal is dropped; 'deleting' is finished;
   * - a pack directory the index does not know is adopted (manifest or journal) or removed; a corrupt index is rebuilt from the directories;
   * - tile files no pack references are deleted (never another pack's tiles: references come from every manifest and journal).
   */
  reconcile(): Promise<ReconcileReport> {
    return this.lock.run(async () => {
      if (this.active.size > 0) throw new PackError('busy', 'Reconcile cannot run while a download is active.');
      const r: ReconcileReport = {promoted: [], droppedEntries: [], adoptedDirs: [], finishedDeletions: [], orphanTilesDeleted: 0, tmpFilesDeleted: 0, indexRebuilt: false};
      // A complete `<name>.json.tmp` next to a MISSING `<name>.json` is a replace that was killed half-way: promote it (the read does that) BEFORE temp files are deleted.
      const tmps = [...(await this.files.listFiles('packs')), ...(await this.files.listFiles('tiles'))].filter(f => f.endsWith('.tmp'));
      if (await this.files.listFiles('.').then(l => l.includes('index.json.tmp')).catch(() => false) || await this.files.exists('index.json.tmp')) tmps.push('index.json.tmp');
      for (const f of tmps) if (f.endsWith('.json.tmp')) await this.files.exists(f.slice(0, -'.tmp'.length));
      for (const f of tmps) if (await this.files.exists(f)) { await this.files.remove(f); r.tmpFilesDeleted++; }
      const read = await this.store.readIndex();
      let index = read && read !== 'corrupt' ? read : offline.emptyIndex(this.d.uid);
      if (read === 'corrupt') r.indexRebuilt = true;
      const now = this.d.now().toISOString();
      for (const e of [...index.packs]) {
        const m = await this.store.readManifest(e.packId), j = await this.store.readJournal(e.packId);
        if (e.status === 'deleting') { await this.finishDeletion(index, e); index = offline.removePack(index, this.d.uid, e.packId); r.finishedDeletions.push(e.packId); continue; }
        if (e.status === 'complete') {
          if (m && offline.entryMatchesManifest(e, m.manifest, this.d.uid, m.sha256)) { await this.files.remove(journalPath(e.packId)); continue; }   // a leftover (even unreadable) journal of a finished pack
          index = offline.removePack(index, this.d.uid, e.packId); await this.files.removeTree(packDir(e.packId)); r.droppedEntries.push(e.packId); continue;
        }
        if (m) {
          // Crash between the manifest and the index switch of a replacement: the finished pack supersedes the old complete pack of the same plan (its unshared tiles become orphans, collected below).
          const old = index.packs.find(p => p.planId === e.planId && p.status === 'complete' && p.packId !== e.packId);
          if (old) { index = offline.removePack(index, this.d.uid, old.packId); await this.files.removeTree(packDir(old.packId)); r.droppedEntries.push(old.packId); }
          index = offline.upsertPack(index, this.d.uid, {...e, status: 'complete', tileCount: m.manifest.tileCount, totalBytes: m.manifest.totalBytes, manifestSha256: m.sha256, updatedAt: now}); await this.files.remove(journalPath(e.packId)); r.promoted.push(e.packId); }
        else if (!j) { index = offline.removePack(index, this.d.uid, e.packId); await this.files.removeTree(packDir(e.packId)); r.droppedEntries.push(e.packId); }
      }
      for (const id of await this.store.packIdsOnDisk()) {
        if (offline.getPack(index, id)) continue;
        const m = await this.store.readManifest(id), j = m ? null : await this.store.readJournal(id);
        if (m && !offline.packForPlan(index, m.manifest.planId)?.status?.startsWith('complete')) {
          index = offline.upsertPack(index, this.d.uid, {packId: id, planId: m.manifest.planId, name: null, status: 'complete', createdAt: m.manifest.createdAt, updatedAt: now, lastOpenedAt: null, tileCount: m.manifest.tileCount, totalBytes: m.manifest.totalBytes, manifestSha256: m.sha256});
          r.adoptedDirs.push(id);
        } else if (j && !index.packs.some(p => p.planId === j.planId && p.status === 'downloading')) {
          index = offline.upsertPack(index, this.d.uid, {packId: id, planId: j.planId, name: j.name, status: 'downloading', createdAt: j.createdAt, updatedAt: now, lastOpenedAt: null, tileCount: Object.keys(j.tiles).length, totalBytes: Object.values(j.tiles).reduce((s, t) => s + t[0], 0), manifestSha256: null});
          r.adoptedDirs.push(id);
        } else { await this.files.removeTree(packDir(id)); }
      }
      await this.store.writeIndex(index);
      this.reconciled = true;
      const refs = await this.store.loadRefs(index), referenced = new Set(refs.flatMap(p => [...p.tiles.keys()]));
      // Unreferenced tiles are leftovers... unless a half-finished pack could still adopt them (same layer and zoom as a downloading journal): those wait for that
      // download to finish or be deleted, so a crash never costs the bandwidth of the tiles written after the last journal flush.
      const adoptable: {layer: string; zooms: Set<number>}[] = [];
      for (const e of index.packs) if (e.status === 'downloading') { const j = await this.store.readJournal(e.packId); for (const l of j?.layers ?? []) adoptable.push({layer: offline.layerKey(l.source), zooms: new Set(l.zooms)}); }
      const onDisk = await this.store.tilesOnDisk();
      for (const ref of offline.orphanTiles(onDisk.keys(), refs)) {
        const f = onDisk.get(ref), t = offline.parseTileKey(ref.slice(ref.indexOf('/') + 1)), layer = ref.slice(0, ref.indexOf('/'));
        if (adoptable.some(a => a.layer === layer && t && a.zooms.has(t.z))) continue;
        if (f && !referenced.has(ref)) { await this.files.remove(refPath(ref, f)); r.orphanTilesDeleted++; }
      }
      return r;
    });
  }
  private async finishDeletion(index: offline.PackIndex, e: offline.PackEntry) {
    const refs = await this.store.loadRefs({...index, packs: index.packs.map(p => (p.packId === e.packId ? {...p, status: e.manifestSha256 ? 'complete' as const : 'downloading' as const} : p))});
    const target = refs.find(r => r.packId === e.packId);
    if (target && target.tiles.size) {
      const formats = await this.formatsOf(e.packId, e.manifestSha256 ? 'complete' : 'downloading');
      const plan = offline.planDeletion(e.packId, [target, ...refs.filter(r => r.packId !== e.packId && r.status !== 'deleting')]);
      await this.store.deleteTileFiles(plan.deleteTiles, ref => formats.get(ref.slice(0, ref.indexOf('/'))) ?? null);
    }
    await this.files.removeTree(packDir(e.packId));
  }
}
