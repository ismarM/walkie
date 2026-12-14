import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { gzipSync } from 'fflate';
import { offline } from '@walkie/shared';
import { PackError } from '../src/offline/errors';
import { routedTileFetcher, pmtilesTileFetcher } from '../src/offline/pmtiles/fetcher';
import { zxyToTileId } from '../src/offline/pmtiles/format';
import { UID, harness, line, reqOf, tileBytes, TERRAIN } from './offline-helpers';
import { buildPmtiles, memoryRangeReader } from './pmtiles-fixture';

// End to end: the F8-2 download service reading tiles from a (fake, in-memory) PMTiles archive. Everything is deterministic; no network.
const pmSource = (id: string, o: Partial<offline.LayerSource> = {}, access: {url?: string; etag?: string} = {}): offline.LayerSource => ({...TERRAIN, id, access: {type: 'pmtiles-range', url: access.url ?? `https://x.invalid/${id}.pmtiles`, ...(access.etag ? {etag: access.etag} : {})}, ...o});
const tileAt = (z: number, x: number, y: number) => tileBytes(`pm/${z}/${x}/${y}`);
const archiveFor = (plan: offline.PackPlan, opts = {}) => {
  const m = new Map<number, Uint8Array>();
  for (const l of plan.layers) for (const t of l.tiles) m.set(zxyToTileId(t.z, t.x, t.y), tileAt(t.z, t.x, t.y));
  return buildPmtiles(m, {minZoom: 0, maxZoom: 14, leafSize: 40, ...opts});
};
const plan = (planId: string, source = pmSource('pm-terrain'), ln = line(), zooms = [10, 11, 12, 13, 14]) => offline.planPack({planId, uid: UID, line: ln, layers: [{source, zooms}], mode: 'production'});
const code = async (p: Promise<unknown>) => { try { await p; return 'none'; } catch (e) { return e instanceof PackError ? e.code : (e as Error).name; } };
const mk = (archive: () => Uint8Array, o: Parameters<typeof memoryRangeReader>[1] = {}) => {
  const r = memoryRangeReader(archive, o), f = pmtilesTileFetcher({reader: r.read});
  return {range: r, fetcher: {fetch: f, log: {calls: [] as string[], byRef: new Map<string, number>()}, inFlightMax: () => 1}};
};
const withPm = (fx: ReturnType<typeof mk>, extra = {}) => harness({fetcher: fx.fetcher, deps: {supportedAccess: ['xyz', 'pmtiles-range'], concurrency: 3, journalEvery: 2, ...extra}});

describe('PMTiles source through the F8-2 downloader', () => {
  it('downloads, verifies deep, stores exactly the archive tiles; each directory is read once', async () => {
    const p = plan('a'), arc = archiveFor(p), fx = mk(() => arc), h = withPm(fx);
    const m = await h.run(p);
    assert.equal(m.tileCount, p.tileCount);
    for (const t of offline.manifestTiles(m)) { const [z, x, y] = t.ref.split('@')[1]!.split('/').slice(1).map(Number); assert.equal(t.sha256, createHash('sha256').update(tileAt(z!, x!, y!)).digest('hex')); }
    assert.ok((await h.service.verify(m.packId, {deep: true})).ok);
    assert.equal(m.layers[0]!.source.access.type, 'pmtiles-range');
    assert.ok(fx.range.log.requests.length <= p.tileCount + 1 + Math.ceil(p.tileCount / 40) + 1, `${fx.range.log.requests.length} requests for ${p.tileCount} tiles`);
  });
  it('a pmtiles source is refused when the build does not enable the PMTiles fetcher (explicit opt-in)', async () => {
    const p = plan('b'), h = harness({fetcher: mk(() => archiveFor(p)).fetcher});
    assert.equal(await code(h.service.prepare(p)), 'unsupported-source');
  });
  it('partial download: cancel, then resume fetches only the missing tiles (no archive re-read of stored tiles)', async () => {
    const p = plan('c'), arc = archiveFor(p), ac = new AbortController(); let tileReads = 0;
    const fx = mk(() => arc, {script: n => { if (n > 6) { tileReads++; if (tileReads === 4) ac.abort(); } return null; }}), h = withPm(fx, {concurrency: 1, journalEvery: 1});
    assert.equal(await code(h.run(p, line(), {signal: ac.signal})), 'cancelled');
    const [e] = await h.service.list(); assert.equal(e!.status, 'downloading');
    assert.ok(p.tileCount > 12, `plan has ${p.tileCount} tiles`); const reqsBefore = fx.range.log.requests.length, prep = await h.service.prepare(p); assert.equal(prep.resumable, true);
    const m = await h.service.download(reqOf(p), prep, {confirmed: true}); assert.equal(m.tileCount, p.tileCount);
    const after = fx.range.log.requests.length - reqsBefore;
    assert.ok(after < p.tileCount - 2, `resume made ${after} requests for ${p.tileCount} tiles`);
    assert.ok((await h.service.verify(m.packId, {deep: true})).ok); assert.equal((await h.service.list()).length, 1);
  });
  it('transient server errors are retried by the service; a missing archive tile stops the pack with a clear error', async () => {
    const p = plan('d'), arc = archiveFor(p), fx = mk(() => arc, {script: n => (n === 5 ? 'status-503' : n === 9 ? 'status-429' : n === 12 ? 'throw' : null)}), h = withPm(fx);
    const m = await h.run(p); assert.equal(m.tileCount, p.tileCount); assert.ok((await h.service.verify(m.packId, {deep: true})).ok);
    const incomplete = new Map<number, Uint8Array>(); for (const t of p.layers[0]!.tiles.slice(1)) incomplete.set(zxyToTileId(t.z, t.x, t.y), tileAt(t.z, t.x, t.y));
    const holes = buildPmtiles(incomplete, {leafSize: 40}), h2 = withPm(mk(() => holes)), p2 = plan('d2');
    assert.equal(await code(h2.run(p2)), 'http'); assert.equal((await h2.service.list()).filter(e => e.status === 'complete').length, 0);
  });
  it('archive replaced between sessions: pinned ETag stops the resume (integrity), nothing is mixed; restoring it completes', async () => {
    const p = plan('e', pmSource('pm-terrain', {}, {etag: '"v1"'})), arc = archiveFor(p), ac = new AbortController(); let etag = '"v1"', tiles = 0;
    const fx = mk(() => arc, {etag: () => etag, script: n => { if (n > 4 && ++tiles === 4) ac.abort(); return null; }}), h = withPm(fx, {concurrency: 1, journalEvery: 1});
    assert.equal(await code(h.run(p, line(), {signal: ac.signal})), 'cancelled');
    etag = '"v2"';
    const fx2 = mk(() => arc, {etag: () => etag}), again = harness({store: h.store, fetcher: fx2.fetcher, deps: {supportedAccess: ['pmtiles-range'], concurrency: 1}});
    assert.equal(await code(again.run(p)), 'integrity');
    assert.equal((await again.service.list()).filter(e => e.status === 'complete').length, 0);
    etag = '"v1"';
    const fx3 = mk(() => arc, {etag: () => etag}), ok = harness({store: h.store, fetcher: fx3.fetcher, deps: {supportedAccess: ['pmtiles-range'], concurrency: 1}});
    const m = await ok.run(p); assert.ok((await ok.service.verify(m.packId, {deep: true})).ok);
  });
  it('basemap archive with gzip MVT tiles: packs hold the raw decompressed tiles', async () => {
    const mvt = (x: number, y: number) => Uint8Array.from([0x1a, 40, x, y, ...new Array(80).fill((x * 3 + y) % 250)]);
    const src = pmSource('pm-base', {kind: 'basemap-vector', encoding: null, format: 'pbf', avgTileBytes: 200});
    const p = plan('f', src, line(), [12]), t = new Map<number, Uint8Array>(); for (const x of p.layers[0]!.tiles) t.set(zxyToTileId(x.z, x.x, x.y), gzipSync(mvt(x.x & 255, x.y & 255)));
    const fx = mk(() => buildPmtiles(t, {tileCompression: 'gzip', tileType: 1, leafSize: 30, minZoom: 0, maxZoom: 14})), h = withPm(fx);
    const m = await h.run(p), first = p.layers[0]!.tiles[0]!;
    const stored = await h.files.read(`tiles/${offline.layerKey(src)}/${first.z}/${first.x}/${first.y}.pbf`);
    assert.deepEqual(stored, mvt(first.x & 255, first.y & 255)); assert.ok((await h.service.verify(m.packId, {deep: true})).ok);
  });
  it('two packs over one archive share tiles; deleting one keeps the other intact (dedup + safe deletion)', async () => {
    const lnA = line('storzic'), lnB = line('lovrenska-jezera'), src = pmSource('pm-terrain');
    const a = plan('pa', src, lnA), b = plan('pb', src, lnB), all = new Map<number, Uint8Array>();
    for (const p of [a, b]) for (const t of p.layers[0]!.tiles) all.set(zxyToTileId(t.z, t.x, t.y), tileAt(t.z, t.x, t.y));
    const fx = mk(() => buildPmtiles(all, {leafSize: 40})), h = withPm(fx);
    const ma = await h.run(a, lnA), mb = await h.run(b, lnB);
    const u = await h.service.usage(); assert.ok(u.usedBytes <= ma.totalBytes + mb.totalBytes);
    await h.service.delete(ma.packId);
    assert.ok((await h.service.verify(mb.packId, {deep: true})).ok);
    await h.service.delete(mb.packId); assert.equal((await h.service.usage()).usedBytes, 0);
  });
  it('routedTileFetcher sends xyz sources to HTTP and pmtiles sources to the range reader', async () => {
    const calls: string[] = [], xyz = async () => { calls.push('xyz'); return {status: 200, bytes: tileAt(1, 0, 0)}; };
    const arc = buildPmtiles(new Map([[zxyToTileId(1, 0, 0), tileAt(1, 0, 0)]]), {minZoom: 0, maxZoom: 1}), r = memoryRangeReader(() => arc);
    const f = routedTileFetcher({userAgent: 't', xyz, reader: r.read}), sig = new AbortController().signal;
    await f({source: TERRAIN, tile: {z: 1, x: 0, y: 0}, signal: sig}); assert.deepEqual(calls, ['xyz']);
    assert.equal((await f({source: pmSource('pm-terrain'), tile: {z: 1, x: 0, y: 0}, signal: sig})).status, 200); assert.deepEqual(calls, ['xyz']);
  });
});
