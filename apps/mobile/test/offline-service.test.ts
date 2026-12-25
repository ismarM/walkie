import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { offline } from '@walkie/shared';
import { PackError } from '../src/offline/errors';
import { SimulatedCrash } from '../src/offline/memory-files';
import type { Progress } from '../src/offline/service';
import { BASEMAP, TERRAIN, UID, fakeFetcher, harness, line, planOf, reqOf, tileBytes } from './offline-helpers';

const tileFiles = (store: Map<string, unknown>, uid = UID) => [...store.keys()].filter(k => k.startsWith(`${uid}/tiles/`));
const tmpFiles = (store: Map<string, unknown>) => [...store.keys()].filter(k => k.endsWith('.tmp'));
const code = async (p: Promise<unknown>) => { try { await p; return 'none'; } catch (e) { return e instanceof PackError ? e.code : (e as Error).name; } };

describe('F8-2 download: happy path (AC2, AC3, AC9)', () => {
  it('estimate, explicit confirmation, progress, integrity-verified tiles, manifest last, journal gone', async () => {
    const h = harness(), plan = planOf('p1'), prep = await h.service.prepare(plan);
    assert.ok(prep.canStart && prep.requiresConfirmation && prep.estimate.tiles === plan.tileCount && !prep.resumable);
    assert.equal(await code(h.service.download(reqOf(plan), prep, {confirmed: false})), 'not-confirmed'); assert.equal(h.fetcher.log.calls.length, 0); assert.equal(h.store.size, 0);
    const progress: Progress[] = [];
    const m = await h.service.download(reqOf(plan), prep, {confirmed: true, onProgress: p => progress.push(p)});
    assert.equal(m.tileCount, plan.tileCount); assert.equal(h.fetcher.log.calls.length, plan.tileCount); assert.ok(h.fetcher.inFlightMax() <= 3);
    const done = progress.map(p => p.doneTiles); assert.deepEqual(done, [...done].sort((a, b) => a - b)); assert.equal(progress.at(-1)!.phase, 'done'); assert.equal(progress.at(-1)!.doneTiles, plan.tileCount);
    const index = await h.service.list(); assert.equal(index.length, 1); assert.equal(index[0]!.status, 'complete'); assert.equal(index[0]!.tileCount, plan.tileCount);
    assert.ok(!h.store.has(`${UID}/packs/${m.packId}/journal.json`)); assert.equal(tmpFiles(h.store).length, 0);
    for (const t of offline.manifestTiles(m)) assert.equal(t.sha256, createHash('sha256').update(tileBytes(t.ref)).digest('hex'));
    const v = await h.service.verify(m.packId, {deep: true}); assert.ok(v.ok && v.manifestOk && v.checked === plan.tileCount);
    const u = await h.service.usage(); assert.equal(u.usedBytes, m.totalBytes); assert.equal(u.packs, 1);
  });
  it('AC1: forbidden/unverified sources and unsupported access types fail before any request', async () => {
    const h = harness(), dev = offline.planPack({planId: 'x', uid: UID, line: line(), layers: [{source: offline.AWS_TERRAIN_TERRARIUM, zooms: [10]}], mode: 'development'});
    assert.equal(await code(h.service.prepare(dev)), 'OfflineNotPermittedError');   // service runs in production mode
    const pm = {...TERRAIN, id: 'pm', access: {type: 'pmtiles-range' as const, url: 'https://x.invalid/a.pmtiles'}};
    assert.equal(await code(h.service.prepare(planOf('y', line(), [{source: pm, zooms: [10]}]))), 'unsupported-source');
    assert.equal(h.fetcher.log.calls.length, 0);
  });
  it('a pack of two layers (terrain + basemap) downloads and verifies', async () => {
    const h = harness(), m = await h.run(planOf('two', line(), [{source: TERRAIN, zooms: [10, 11]}, {source: BASEMAP, zooms: [11, 12]}]));
    assert.equal(m.layers.length, 2); assert.ok((await h.service.verify(m.packId, {deep: true})).ok);
  });
  it('wrong-account plan is rejected; a stale confirmation for another plan is rejected; a second download of the same plan is busy', async () => {
    const h = harness(), plan = planOf('p1'), other = planOf('p2'), prep = await h.service.prepare(plan);
    assert.equal(await code(h.service.prepare(planOf('p1', line(), [{source: TERRAIN, zooms: [10]}], 'someone-else'))), 'WrongAccountError');
    assert.equal(await code(h.service.download(reqOf(other), prep, {confirmed: true})), 'plan-mismatch');
    const slow = fakeFetcher({script: n => (n === 1 ? 'hang' : null)}), h2 = harness({fetcher: slow}), ac = new AbortController();
    const first = h2.run(plan, line(), {signal: ac.signal}); await new Promise(r => setTimeout(r, 20));
    assert.equal(await code(h2.run(plan)), 'busy'); ac.abort(); assert.equal(await code(first), 'cancelled');
  });
});

describe('F8-2 failures, retries, cancellation, resume (AC3)', () => {
  it('retries network errors and 5xx with backoff, honours a capped Retry-After on 429, never stores the failed attempts', async () => {
    const sleeps: number[] = [];
    const f = fakeFetcher({script: n => (n === 1 ? 'throw' : n === 2 ? {status: 503, bytes: new Uint8Array()} : n === 3 ? {status: 429, bytes: new Uint8Array(), retryAfterS: 99999} : null)});
    const h = harness({fetcher: f, deps: {sleep: async ms => { sleeps.push(ms); }, concurrency: 1, maxAttempts: 5}});
    const m = await h.run(planOf('r1')); assert.ok(m.tileCount > 0); assert.deepEqual(sleeps.slice(0, 3), [500, 1000, 60_000]);
  });
  it('HTTP 404, an HTML error page, a truncated PNG: the pack fails, nothing invalid is stored, no manifest, journal kept', async () => {
    for (const bad of [{status: 404, bytes: new Uint8Array()}, {status: 200, bytes: new TextEncoder().encode('<html>error</html>'.repeat(20))}, {status: 200, bytes: tileBytes('x', 20)}]) {
      const h = harness({fetcher: fakeFetcher({script: n => (n === 2 ? bad : null)}), deps: {concurrency: 1}});
      const plan = planOf('bad'); const c = await code(h.run(plan)); assert.ok(c === 'http' || c === 'invalid-tile', c);
      const [e] = await h.service.list(); assert.equal(e!.status, 'downloading'); assert.ok(!h.store.has(`${UID}/packs/${e!.packId}/manifest.json`)); assert.ok(h.store.has(`${UID}/packs/${e!.packId}/journal.json`));
      for (const k of tileFiles(h.store)) assert.ok((h.store.get(k) as Uint8Array).length === 300, 'only valid tiles on disk');
    }
  });
  it('cancel mid-way keeps a resumable journal; resuming fetches ONLY the missing tiles and completes', async () => {
    const plan = planOf('c1', line('lovrenska-jezera')), ac = new AbortController();
    const f = fakeFetcher({script: n => { if (n === 4) ac.abort(); return null; }}), h = harness({fetcher: f, deps: {concurrency: 1, journalEvery: 1}});
    assert.equal(await code(h.run(plan, line('lovrenska-jezera'), {signal: ac.signal})), 'cancelled');
    const [e] = await h.service.list(); assert.equal(e!.status, 'downloading'); const fetchedBefore = new Set(f.log.calls);
    assert.ok(fetchedBefore.size >= 3 && fetchedBefore.size < plan.tileCount);
    const prep = await h.service.prepare(plan); assert.equal(prep.resumable, true);
    const m = await h.service.download(reqOf(plan, line('lovrenska-jezera')), prep, {confirmed: true});
    assert.equal(m.tileCount, plan.tileCount); for (const [ref, n] of f.log.byRef) assert.ok(n <= (ref === [...f.log.calls][3] ? 2 : 1), `${ref} fetched ${n} times`);
    assert.ok((await h.service.verify(m.packId, {deep: true})).ok); assert.equal((await h.service.list()).length, 1);
  });
  it('a changed route does not resume an old journal (fresh start) but still adopts valid tiles already on disk', async () => {
    const ac = new AbortController(), f = fakeFetcher({script: n => { if (n === 3) ac.abort(); return null; }}), h = harness({fetcher: f, deps: {concurrency: 1}});
    const plan = planOf('c2'); await code(h.run(plan, line(), {signal: ac.signal}));
    const changed = line().map((c, i) => (i === 5 ? [c[0] + 1e-5, c[1]] as const : c)), plan2 = planOf('c2', changed);
    const m = await h.run(plan2, changed); assert.equal(m.tileCount, plan2.tileCount); assert.equal((await h.service.list()).length, 1);
    assert.ok([...f.log.byRef.values()].every(n => n === 1));   // nothing fetched twice: tiles from the abandoned journal were adopted
  });
  it('out of space: ENOSPC from the file system becomes a resumable disk-full error', async () => {
    const h = harness({deps: {concurrency: 1}, failWritesAfter: 6});
    assert.equal(await code(h.run(planOf('full'))), 'disk-full');
    const [e] = await h.service.list(); assert.equal(e?.status, 'downloading'); assert.ok(!h.store.has(`${UID}/packs/${e!.packId}/manifest.json`));
    const h2 = harness({store: h.store}); const m = await h2.run(planOf('full')); assert.ok((await h2.service.verify(m.packId, {deep: true})).ok);   // space is back: resumes
  });
  it('a device that reports too little free space blocks the start with insufficient-free-space', async () => {
    const h = harness({totalBytes: 2500}), prep = await h.service.prepare(planOf('full')); assert.deepEqual(prep.budget.reasons, ['insufficient-free-space']);
    assert.equal(await code(h.service.download(reqOf(planOf('full')), prep, {confirmed: true})), 'budget'); assert.equal(h.fetcher.log.calls.length, 0);
  });
});

describe('F8-2 budgets can never be exceeded (AC2)', () => {
  const MB = 1024 * 1024;
  it('estimate over the per-pack or total budget blocks the start with reasons, before any fetch', async () => {
    const h = harness({budgets: {totalBytes: 100 * MB, perPackBytes: 1000}}), plan = planOf('b1'), prep = await h.service.prepare(plan);
    assert.equal(prep.canStart, false); assert.deepEqual(prep.budget.reasons, ['pack-too-large']);
    assert.equal(await code(h.service.download(reqOf(plan), prep, {confirmed: true})), 'budget'); assert.equal(h.fetcher.log.calls.length, 0); assert.equal((await h.service.list()).length, 0);
    const h2 = harness({budgets: {totalBytes: 1000, perPackBytes: 100 * MB}}); assert.deepEqual((await h2.service.prepare(plan)).budget.reasons, ['total-exceeded']);
  });
  it('actual bytes are enforced tile by tile: an estimate that was too small still cannot exceed the budget (concurrent workers too)', async () => {
    const plan = planOf('b2'), per = 5 * 300 + 100;   // estimates say ~3000/tile so the start is allowed, but the real tiles are 300 bytes: budget holds 5
    const h = harness({budgets: {totalBytes: 100 * MB, perPackBytes: 1_000_000}, fetcher: fakeFetcher({size: 300}), deps: {concurrency: 4}});
    const tight = harness({budgets: {totalBytes: 100 * MB, perPackBytes: per}, fetcher: fakeFetcher({size: 300}), deps: {concurrency: 4}});
    const p2 = await tight.service.prepare({...plan, layers: plan.layers.map(l => ({...l, source: {...l.source, avgTileBytes: 10}}))});
    assert.ok(p2.canStart);
    const c = await code(tight.service.download(reqOf({...plan, layers: plan.layers.map(l => ({...l, source: {...l.source, avgTileBytes: 10}}))}), p2, {confirmed: true}));
    assert.equal(c, 'budget');
    const bytes = tileFiles(tight.store).reduce((s, k) => s + (tight.store.get(k) as Uint8Array).length, 0); assert.ok(bytes <= per, `${bytes} bytes on disk vs budget ${per}`);
    void h;
  });
  it('total budget counts shared tiles once: a second pack that reuses every tile of the first always fits', async () => {
    const plan = planOf('s1'), h = harness({budgets: {totalBytes: 0, perPackBytes: 100 * MB}});   // total 0 would block any new bytes
    assert.deepEqual((await h.service.prepare(plan)).budget.reasons.includes('total-exceeded'), true);
    const big = harness({budgets: {totalBytes: 30_000, perPackBytes: 100 * MB}}); const a = await big.run(planOf('s1'));
    const b = await big.run(planOf('s2')); assert.equal(b.tileCount, a.tileCount);
  });
});

describe('F8-2 shared tiles and safe deletion (AC5)', () => {
  it('a second pack over the same corridor fetches nothing, counts once in usage, and each delete keeps what the other needs', async () => {
    const h = harness(), a = await h.run(planOf('a')), calls = h.fetcher.log.calls.length, b = await h.run(planOf('b'));
    assert.equal(h.fetcher.log.calls.length, calls); assert.equal((await h.service.usage()).usedBytes, a.totalBytes); assert.equal((await h.service.usage()).packs, 2);
    await h.service.delete(a.packId); assert.equal(tileFiles(h.store).length, a.tileCount); assert.ok((await h.service.verify(b.packId, {deep: true})).ok);
    await h.service.delete(b.packId); assert.equal(tileFiles(h.store).length, 0); assert.equal((await h.service.list()).length, 0); assert.equal([...h.store.keys()].filter(k => k.includes('/packs/')).length, 0);
  });
  it('partial overlap: deleting one pack removes only its own tiles', async () => {
    const h = harness(), l1 = line('lovrenska-jezera'), l2 = l1.slice(0, Math.floor(l1.length / 2));
    const a = await h.run(planOf('a', l1), l1), b = await h.run(planOf('b', l2, [{source: TERRAIN, zooms: [10, 11, 12]}]), l2);
    const bRefs = new Set(offline.manifestTiles(b).map(t => t.ref)), aOnly = offline.manifestTiles(a).filter(t => !bRefs.has(t.ref)).length;
    assert.ok(aOnly > 0); await h.service.delete(a.packId);
    assert.equal(tileFiles(h.store).length, b.tileCount); assert.ok((await h.service.verify(b.packId, {deep: true})).ok);
  });
  it('tiles a half-finished (downloading) pack already holds survive the deletion of the complete pack that shares them', async () => {
    const h = harness({deps: {concurrency: 1}}), a = await h.run(planOf('a'));
    const ac = new AbortController(); const f2 = fakeFetcher({script: n => { if (n === 1) ac.abort(); return null; }});
    const h2 = harness({store: h.store, fetcher: f2, deps: {concurrency: 1, journalEvery: 1}});
    const lb = line().slice(0, 40), planB = planOf('b', lb, [{source: TERRAIN, zooms: [10, 11, 12]}]);
    // b's tiles are a subset of a's: all adopted from disk without fetching; cancel it before it completes by aborting at once
    ac.abort(); assert.equal(await code(h2.run(planB, lb, {signal: ac.signal})), 'cancelled');
    await h2.service.delete(a.packId);
    const index = await h2.service.list(); assert.deepEqual(index.map(p => p.status), ['downloading']);
    const journal = await h2.service.store.readJournal(index[0]!.packId); const kept = tileFiles(h.store).length;
    assert.ok(kept >= Object.keys(journal?.tiles ?? {}).length);
    const prep = await h2.service.prepare(planB); const mB = await h2.service.download(reqOf(planB, lb), prep, {confirmed: true}); assert.ok((await h2.service.verify(mB.packId, {deep: true})).ok);
  });
  it('a RUNNING download protects the tiles it needs from a concurrent delete of another pack', async () => {
    const h = harness(), a = await h.run(planOf('a'));
    const slow = fakeFetcher({script: (n, ref) => (n === 1 ? 'hang' : null)}), hb = harness({store: h.store, fetcher: slow, deps: {concurrency: 1}});
    const planB = planOf('b', line(), [{source: TERRAIN, zooms: [10, 11, 12]}, {source: BASEMAP, zooms: [12]}]), ac = new AbortController();
    const run = hb.run(planB, line(), {signal: ac.signal}); await new Promise(r => setTimeout(r, 30));
    await hb.service.delete(a.packId);                  // a is gone, but b's planned terrain tiles must stay
    assert.equal(tileFiles(h.store).filter(k => k.includes('test-terrain')).length, a.tileCount);
    ac.abort(); await code(run);
  });
  it('deleting a pack that is downloading cancels it first and removes its journal and unshared tiles', async () => {
    const f = fakeFetcher({script: n => (n === 2 ? 'hang' : null)}), h = harness({fetcher: f, deps: {concurrency: 1}});
    const run = h.run(planOf('d1')); await new Promise(r => setTimeout(r, 30));
    const [e] = await h.service.list(); await h.service.delete(e!.packId); assert.equal(await code(run), 'cancelled');
    assert.equal((await h.service.list()).length, 0); assert.equal(tileFiles(h.store).length, 0); assert.equal([...h.store.keys()].filter(k => k.includes('/packs/')).length, 0);
  });
  it('deleteAll empties the account, deleting an unknown pack is a no-op', async () => {
    const h = harness(); await h.run(planOf('a')); await h.run(planOf('b', line('lovrenska-jezera')), ); 
    await h.service.delete('pk-unknown'); await h.service.deleteAll(); assert.equal((await h.service.list()).length, 0); assert.equal(tileFiles(h.store).length, 0);
  });
});

describe('F8-2 replace ("Posodobi") keeps the old pack until the new one is complete', () => {
  it('success: old pack removed after the new manifest exists, shared tiles kept; failure: old pack stays complete and usable', async () => {
    const h = harness(), l1 = line('lovrenska-jezera'), a = await h.run(planOf('p', l1), l1);
    const l2 = l1.slice(0, l1.length - 30), planNew = planOf('p', l2, [{source: TERRAIN, zooms: [10, 11, 12]}, {source: BASEMAP, zooms: [12]}]);
    const f = fakeFetcher({script: n => (n === 1 ? 'throw' : null)}), hf = harness({store: h.store, fetcher: f, deps: {concurrency: 1, maxAttempts: 1}});
    assert.equal(await code(hf.run(planNew, l2, {replacePackId: a.packId})), 'network');   // the new layer needs the network: it fails
    assert.ok((await hf.service.verify(a.packId, {deep: true})).ok); assert.deepEqual((await hf.service.list()).map(p => p.status).sort(), ['complete', 'downloading']);
    const m = await h.run(planNew, l2, {replacePackId: a.packId});
    const idx = await h.service.list(); assert.equal(idx.length, 1); assert.equal(idx[0]!.packId, m.packId); assert.notEqual(m.packId, a.packId);
    assert.ok((await h.service.verify(m.packId, {deep: true})).ok); assert.equal(await h.service.store.readManifest(a.packId), null);
    const refs = new Set(offline.manifestTiles(m).map(t => t.ref)); assert.equal(tileFiles(h.store).length, refs.size);   // the old pack's own tiles are gone, shared ones stay
  });
  it('a second pack for a plan that already has one is refused unless it replaces it (one pack per plan)', async () => {
    const h = harness(); const a = await h.run(planOf('p')); const prep = await h.service.prepare(planOf('p'));
    assert.equal(await code(h.service.download(reqOf(planOf('p')), prep, {confirmed: true})), 'plan-mismatch'); assert.equal((await h.service.list()).length, 1); void a;
  });
});

describe('F8-2 integrity verification', () => {
  it('detects missing, truncated and altered tiles; shallow checks size, deep checks bytes and hash', async () => {
    const h = harness(), m = await h.run(planOf('v')), files = tileFiles(h.store);
    assert.ok((await h.service.verify(m.packId, {deep: true})).ok);
    h.store.delete(files[0]!); h.store.set(files[1]!, (h.store.get(files[1]!) as Uint8Array).slice(0, 100));
    const b = (h.store.get(files[2]!) as Uint8Array).slice(); b[200] ^= 1; h.store.set(files[2]!, b);
    const shallow = await h.service.verify(m.packId), deep = await h.service.verify(m.packId, {deep: true});
    assert.deepEqual(shallow.problems.map(p => p.problem).sort(), ['missing', 'size']); assert.deepEqual(deep.problems.map(p => p.problem).sort(), ['hash', 'missing', 'size']); assert.equal(deep.ok, false);
  });
  it('a swapped or edited manifest is detected through the index hash', async () => {
    const h = harness(), m = await h.run(planOf('v')), path = `${UID}/packs/${m.packId}/manifest.json`;
    h.store.set(path, (h.store.get(path) as string).replace('"bufferM":1500', '"bufferM":1499')); assert.equal((await h.service.verify(m.packId)).manifestOk, false);
  });
});

describe('F8-2 account isolation (AC15)', () => {
  it('two accounts on one device never see or delete each other\'s packs or tiles', async () => {
    const store = new Map(), a = harness({store, uid: 'alice'}), b = harness({store, uid: 'bob'});
    const ma = await a.run(planOf('p1', line(), undefined, 'alice')), mb = await b.run(planOf('p1', line(), undefined, 'bob'));
    assert.equal((await a.service.list()).length, 1); assert.equal((await b.service.list()).length, 1);
    await a.service.deleteAll(); assert.equal(tileFiles(store, 'alice').length, 0); assert.equal(tileFiles(store, 'bob').length, mb.tileCount); assert.ok((await b.service.verify(mb.packId, {deep: true})).ok); void ma;
  });
  it('another account\'s index or manifest copied into this account\'s directory is never used', async () => {
    const store = new Map(), a = harness({store, uid: 'alice'}), ma = await a.run(planOf('p1', line(), undefined, 'alice')), b = harness({store, uid: 'bob'});
    for (const [k, v] of [...store]) if (k.startsWith('alice/') && !k.includes('/tiles/')) store.set(k.replace('alice/', 'bob/'), v);
    assert.equal(await b.service.store.readIndex(), 'corrupt'); assert.equal(await b.service.store.readManifest(ma.packId), null);
    const r = await b.service.reconcile(); assert.equal(r.indexRebuilt, true); assert.equal((await b.service.list()).length, 0);
    assert.ok((await a.service.verify(ma.packId, {deep: true})).ok);   // alice untouched
  });
});

describe('F8-2 reconcile (startup recovery)', () => {
  it('removes temp files, drops dangling entries, adopts unknown directories, rebuilds a corrupt index, collects orphan tiles but keeps referenced ones', async () => {
    const h = harness(), m = await h.run(planOf('keep')), ghost = await h.run(planOf('gone', line('lovrenska-jezera')), ).catch(() => null);
    void ghost;
    h.store.set(`${UID}/tiles/x@1/1/0/0.png.tmp`, new Uint8Array(3)); h.store.set(`${UID}/index.json.tmp`, '{}'); h.store.set(`${UID}/tiles/test-terrain@v1/12/1/1.png`, tileBytes('orphan'));
    h.store.set(`${UID}/index.json`, '{not json');
    const r = await h.service.reconcile();
    assert.equal(r.indexRebuilt, true); assert.ok(r.tmpFilesDeleted >= 2); assert.ok(r.orphanTilesDeleted >= 1); assert.ok(r.adoptedDirs.includes(m.packId));
    assert.ok(!h.store.has(`${UID}/tiles/test-terrain@v1/12/1/1.png`)); assert.ok((await h.service.verify(m.packId, {deep: true})).ok);
    assert.equal(tmpFiles(h.store).length, 0);
  });
  it('a complete index entry whose manifest is gone or altered is dropped; a downloading entry without a journal is dropped', async () => {
    const h = harness(), m = await h.run(planOf('a')); h.store.delete(`${UID}/packs/${m.packId}/manifest.json`);
    const idx = await h.service.store.loadIndex(); await h.service.store.writeIndex(offline.upsertPack(idx, UID, {packId: 'pk-nojournal', planId: 'zz', name: null, status: 'downloading', createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z', lastOpenedAt: null, tileCount: 0, totalBytes: 0, manifestSha256: null}));
    const r = await h.service.reconcile(); assert.deepEqual(r.droppedEntries.sort(), [m.packId, 'pk-nojournal'].sort()); assert.equal((await h.service.list()).length, 0); assert.equal(tileFiles(h.store).length, 0);
  });
  it('is idempotent', async () => {
    const h = harness(); await h.run(planOf('a')); await h.service.reconcile(); const snap = JSON.stringify([...h.store].map(([k, v]) => [k, typeof v === 'string' ? v : v.length]).sort());
    await h.service.reconcile(); assert.equal(JSON.stringify([...h.store].map(([k, v]) => [k, typeof v === 'string' ? v : v.length]).sort()), snap);
  });
});

/** Crash at EVERY mutating operation of a download and of a deletion; recovery must always reach a consistent state and complete without refetching what is safe on disk. */
describe('F8-2 crash safety: killed at every file operation (AC3, atomic writes)', () => {
  const consistent = async (h: ReturnType<typeof harness>) => {
    assert.equal(tmpFiles(h.store).length, 0, 'no temp files after reconcile');
    const idx = await h.service.list();
    for (const e of idx) {
      if (e.status === 'complete') { const v = await h.service.verify(e.packId, {deep: true}); assert.ok(v.ok, `${e.packId}: ${JSON.stringify(v.problems.slice(0, 2))}`); }
      else assert.equal(e.status, 'downloading');
    }
    const refs = await h.service.store.loadRefs(await h.service.store.loadIndex()), want = new Set(refs.flatMap(r => [...r.tiles.keys()]));
    const waiting = idx.some(e => e.status === 'downloading');   // a half-finished pack may still adopt unreferenced tiles; otherwise none may survive
    if (!waiting) for (const f of tileFiles(h.store)) { const rel = f.slice(UID.length + 1).replace(/^tiles\//, '').replace(/\.png$/, ''); assert.ok(want.has(rel), `orphan tile survived reconcile: ${rel}`); }
  };
  it('download: for every crash point, restart + reconcile + download completes, verifies deep, leaves nothing behind', async () => {
    const plan = planOf('crash'), dry = harness(); await dry.run(plan); const N = dry.files.ops(); assert.ok(N > 20);
    for (let k = 1; k <= N; k++) {
      const store = new Map(), f1 = fakeFetcher(), crash = harness({store, fetcher: f1, crashAt: () => k, deps: {concurrency: 2, journalEvery: 2}});
      let crashed = false; try { await crash.run(plan); } catch (e) { crashed = e instanceof SimulatedCrash; if (!crashed) throw e; }
      assert.ok(crashed, `k=${k}`);
      const f2 = fakeFetcher(), again = harness({store, fetcher: f2, deps: {concurrency: 2, journalEvery: 2}});
      await again.service.reconcile(); await consistent(again);
      // A crash after the index switch leaves a COMPLETE pack: nothing to redo. Otherwise the retry must complete it.
      if (!(await again.service.list()).some(p => p.status === 'complete')) { const m = await again.run(plan); assert.equal(m.tileCount, plan.tileCount, `k=${k}`); }
      await again.service.reconcile(); await consistent(again);
      assert.equal((await again.service.list()).filter(p => p.status === 'complete').length, 1, `k=${k}`);
      assert.ok(f1.log.calls.length + f2.log.calls.length <= plan.tileCount + 4, `k=${k}: ${f1.log.calls.length}+${f2.log.calls.length} fetches for ${plan.tileCount} tiles`);
    }
  });
  it('delete: for every crash point the other pack stays intact and a retry removes exactly the first pack', async () => {
    const base = new Map(), setup = harness({store: base}), l2 = line().slice(0, 40);
    const a = await setup.run(planOf('a')), b = await setup.run(planOf('b', l2, [{source: TERRAIN, zooms: [10, 11, 12]}, {source: BASEMAP, zooms: [12]}]), l2);
    let N = 0; { const probe = harness({store: new Map(base)}); await probe.service.delete(a.packId); N = probe.files.ops(); }
    assert.ok(N >= 5);
    for (let k = 1; k <= N; k++) {
      const store = new Map(base), crash = harness({store, crashAt: () => k});
      await crash.service.delete(a.packId).then(() => assert.fail(`k=${k} did not crash`), e => assert.ok(e instanceof SimulatedCrash, `k=${k}: ${e}`));
      const again = harness({store}); await again.service.reconcile();
      assert.ok((await again.service.verify(b.packId, {deep: true})).ok, `k=${k}: pack b damaged`);
      await again.service.delete(a.packId);
      assert.deepEqual((await again.service.list()).map(p => p.packId), [b.packId], `k=${k}`);
      await again.service.reconcile(); await consistent(again);
      assert.equal(tileFiles(store).length, b.tileCount, `k=${k}`);
    }
  });
});

describe('F8-2 crash safety of a replacement ("Posodobi")', () => {
  it('killed at every file operation: the plan always ends with exactly one usable complete pack and no orphan files', async () => {
    const l1 = line('lovrenska-jezera'), l2 = l1.slice(0, l1.length - 30), planA = planOf('p', l1);
    const planB = planOf('p', l2, [{source: TERRAIN, zooms: [10, 11, 12]}, {source: BASEMAP, zooms: [12]}]);
    const base = new Map(), setup = harness({store: base}), a = await setup.run(planA, l1);
    let N = 0; { const probe = harness({store: new Map(base), deps: {concurrency: 2}}); const before = probe.files.ops(); await probe.run(planB, l2, {replacePackId: a.packId}); N = probe.files.ops() - before; }
    assert.ok(N > 10);
    for (let k = 1; k <= N; k++) {
      const store = new Map(base), crash = harness({store, crashAt: () => k, deps: {concurrency: 2}});
      await crash.run(planB, l2, {replacePackId: a.packId}).then(() => {}, e => assert.ok(e instanceof SimulatedCrash, `k=${k}: ${e}`));
      const again = harness({store, deps: {concurrency: 2}}); await again.service.reconcile();
      const complete = (await again.service.list()).filter(p => p.status === 'complete');
      assert.equal(complete.length, 1, `k=${k}: ${complete.length} complete packs`);
      const old = complete[0]!.packId === a.packId;
      if (old) { const m = await again.run(planB, l2, {replacePackId: a.packId}); assert.ok(m.tileCount > 0); }   // not switched yet: the retry finishes the job
      await again.service.reconcile();
      const idx = await again.service.list(); assert.deepEqual(idx.map(p => p.status), ['complete'], `k=${k}`);
      assert.ok((await again.service.verify(idx[0]!.packId, {deep: true})).ok, `k=${k}`);
      const refs = await again.service.store.loadRefs(await again.service.store.loadIndex()), want = new Set(refs.flatMap(r => [...r.tiles.keys()]));
      assert.equal(tileFiles(store).length, want.size, `k=${k}: orphan or missing tiles`);
    }
  });
});

describe('F8-2 review fixes: races, ledger, shared tiles, repeated crashes', () => {
  it('delete racing with a resume never lets the pack come back (no journal resurrection)', async () => {
    const ac = new AbortController(), f = fakeFetcher({script: n => { if (n === 3) ac.abort(); return null; }}), h = harness({fetcher: f, deps: {concurrency: 1, journalEvery: 1}});
    const plan = planOf('race', line('lovrenska-jezera')); await code(h.run(plan, line('lovrenska-jezera'), {signal: ac.signal}));
    const [e] = await h.service.list(); assert.equal(e!.status, 'downloading');
    const h2 = harness({store: h.store, deps: {concurrency: 1}}); await h2.service.reconcile();
    const run = h2.run(plan, line('lovrenska-jezera')), del = h2.service.delete(e!.packId);   // issued back to back: delete may run before, during or after begin()
    await Promise.allSettled([run, del]);
    const h3 = harness({store: h.store}); const r = await h3.service.reconcile();
    assert.deepEqual(r.adoptedDirs, []); assert.ok((await h3.service.list()).every(p => p.status === 'complete'));
    assert.equal([...h.store.keys()].filter(k => k.endsWith('journal.json')).length, 0);
  });
  it('reconcile refuses to run during a download; downloads are one at a time (a single budget ledger)', async () => {
    const f = fakeFetcher({script: n => (n === 1 ? 'hang' : null)}), h = harness({fetcher: f}), ac = new AbortController();
    const run = h.run(planOf('a'), line(), {signal: ac.signal}); await new Promise(r => setTimeout(r, 20));
    assert.equal(await code(h.service.reconcile()), 'busy'); assert.equal(await code(h.run(planOf('b', line('lovrenska-jezera')), line('lovrenska-jezera'))), 'busy');
    ac.abort(); assert.equal(await code(run), 'cancelled');
  });
  it('replacement is not charged for the pack it replaces', async () => {
    const l1 = line('lovrenska-jezera'), l2 = l1.slice(0, l1.length - 30);
    const a = harness(), m = await a.run(planOf('p', l1), l1);
    const budgets = {totalBytes: m.totalBytes + 400, perPackBytes: 1_000_000};      // the old pack fills the budget; the new one only fits if the old one is not counted
    const h = harness({store: a.store, budgets, deps: {concurrency: 1}});
    const cheap = {...TERRAIN, avgTileBytes: 100}, plan = planOf('p', l2, [{source: cheap, zooms: [10, 11, 12]}]);   // estimate below the real 300 B tiles, so only the per-tile ledger decides
    const prep = await h.service.prepare(plan, {replacePackId: m.packId}); assert.ok(prep.canStart);
    const m2 = await h.service.download(reqOf(plan, l2), prep, {confirmed: true}); assert.ok(m2.tileCount > 0);
    assert.deepEqual((await h.service.list()).map(p => p.packId), [m2.packId]);
  });
  it('a refetch never overwrites another complete pack\'s tile with different bytes', async () => {
    const h = harness(), a = await h.run(planOf('a')), key = tileFiles(h.store)[0]!, original = (h.store.get(key) as Uint8Array).slice();
    const damaged = original.slice(); damaged[100] ^= 1; h.store.set(key, damaged);     // a's tile is damaged on disk
    const f = fakeFetcher({script: () => ({status: 200, bytes: tileBytes('changed-upstream', 300)})}), hb = harness({store: h.store, fetcher: f});
    const planB = planOf('b', line(), [{source: TERRAIN, zooms: [10, 11, 12]}]);
    assert.equal(await code(hb.run(planB)), 'integrity');                              // upstream differs from what pack a recorded: refused
    assert.deepEqual([...(h.store.get(key) as Uint8Array)], [...damaged]);               // untouched
    const good = fakeFetcher({script: (n, ref) => (ref === 'test-terrain@v1/' + key.split('/test-terrain@v1/')[1]!.replace('.png', '') ? {status: 200, bytes: original} : null)});
    const hc = harness({store: h.store, fetcher: good}); const mB = await hc.run(planB); assert.ok(mB.tileCount > 0);   // upstream equals the recorded bytes: the tile is repaired for both packs
    assert.ok((await hc.service.verify(a.packId, {deep: true})).ok);
  });
  it('a leftover journal of a finished pack is removed by reconcile', async () => {
    const h = harness(), m = await h.run(planOf('a')); h.store.set(`${UID}/packs/${m.packId}/journal.json`, '{}');
    await h.service.reconcile(); assert.ok(!h.store.has(`${UID}/packs/${m.packId}/journal.json`)); assert.ok((await h.service.verify(m.packId, {deep: true})).ok);
  });
  it('repeated crashes: killed at every operation of reconcile itself after a mid-download kill, then a second reconcile and the download still finish', async () => {
    const plan = planOf('rc'), dry = harness({crashAt: () => 14, deps: {concurrency: 2}}); await code(dry.run(plan));
    const base = new Map(dry.store); let N = 0;
    { const probe = harness({store: new Map(base)}); const b = probe.files.ops(); await probe.service.reconcile(); N = probe.files.ops() - b; }
    assert.ok(N >= 1);
    for (let k = 1; k <= N + 1; k++) {
      const store = new Map(base), c = harness({store, crashAt: () => k}); await c.service.reconcile().then(() => {}, e => assert.ok(e instanceof SimulatedCrash, `k=${k}: ${e}`));
      const again = harness({store, deps: {concurrency: 2}}); await again.service.reconcile();
      if (!(await again.service.list()).some(p => p.status === 'complete')) await again.run(plan);
      const [e] = await again.service.list(); assert.equal(e!.status, 'complete', `k=${k}`); assert.ok((await again.service.verify(e!.packId, {deep: true})).ok, `k=${k}`);
    }
  });
});

describe('F8-2 stays foreground and out of F7', () => {
  it('the service code imports no background task, location, React Native, AppState or F7 module; the dev screen none of the F7/background/location ones', async () => {
    const {readdirSync, readFileSync, statSync} = await import('node:fs'), {join} = await import('node:path'), dir = join(__dirname, '../src/offline');
    const common = /(expo-task-manager|expo-location|expo-background|hike-controller|HikeProvider|hike-store|hike-files|hike\/background|location-source|start-sources|device-location)/;
    const check = (file: string, strict: boolean) => {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/(?:from\s+|require\(\s*)['"]([^'"]+)['"]/g)) { assert.ok(!common.test(m[1]!), `${file} imports ${m[1]}`); if (strict) assert.ok(!/^react-native$/.test(m[1]!), `${file} imports react-native`); }
      assert.ok(!/\bAppState\b|BackgroundFetch|startLocationUpdates/.test(text), `${file} mentions a background/lifecycle API`);
    };
    let n = 0;
    for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) { for (const g of readdirSync(p)) { check(join(p, g), false); n++; } } else { check(p, true); n++; } }
    assert.ok(n >= 10);
  });
});
