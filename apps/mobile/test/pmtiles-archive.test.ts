import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'fflate';
import { offline } from '@walkie/shared';
import { PackError } from '../src/offline/errors';
import { PmtilesArchive } from '../src/offline/pmtiles/archive';
import { pmtilesTileFetcher } from '../src/offline/pmtiles/fetcher';
import { PmtilesFormatError, zxyToTileId } from '../src/offline/pmtiles/format';
import { RangeHttpError, RangeProtocolError, httpRangeReader } from '../src/offline/pmtiles/range';
import { buildPmtiles, encodeDirectory, memoryRangeReader, pngTile } from './pmtiles-fixture';

const sig = new AbortController().signal;
const grid = (z: number, n: number) => { const m = new Map<number, Uint8Array>(); for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) m.set(zxyToTileId(z, x, y), pngTile(z * 1000 + x * 31 + y)); return m; };
const expectCode = (code: string) => (e: unknown) => e instanceof PackError && e.code === code;

test('getTile: hits, misses and zoom bounds (root-only archive)', async () => {
  const tiles = grid(5, 6), a = buildPmtiles(tiles, {minZoom: 5, maxZoom: 5}), {read} = memoryRangeReader(() => a);
  const arc = new PmtilesArchive('https://x.invalid/a.pmtiles', read);
  assert.deepEqual(await arc.getTile(5, 3, 2, sig), pngTile(5000 + 3 * 31 + 2));
  assert.equal(await arc.getTile(5, 20, 20, sig), null);          // valid tile, not in the archive
  assert.equal(await arc.getTile(4, 0, 0, sig), null);            // below minZoom
  assert.equal(await arc.getTile(6, 0, 0, sig), null);            // above maxZoom
});

test('getTile: leaf directories work and are cached (one request per leaf, one per tile)', async () => {
  const tiles = grid(6, 20), a = buildPmtiles(tiles, {minZoom: 6, maxZoom: 6, leafSize: 16}), {read, log} = memoryRangeReader(() => a);
  const arc = new PmtilesArchive('https://x.invalid/a.pmtiles', read);
  for (const [x, y] of [[0, 0], [19, 19], [7, 3], [7, 4], [8, 3]] as const) assert.deepEqual(await arc.getTile(6, x, y, sig), pngTile(6000 + x * 31 + y));
  assert.equal(log.requests.length, 1 + 5 + /* distinct leaves */ new Set([[0, 0], [19, 19], [7, 3], [7, 4], [8, 3]].map(([x, y]) => Math.floor([...tiles.keys()].sort((p, q) => p - q).indexOf(zxyToTileId(6, x!, y!)) / 16))).size);
  const before = log.requests.length; await arc.getTile(6, 0, 0, sig); assert.equal(log.requests.length, before + 1, 'a cached leaf costs only the tile read');
});

test('getTile: identical consecutive tiles (run-length entries) and gzip tile compression', async () => {
  const same = pngTile(9), tiles = new Map<number, Uint8Array>(); for (let x = 0; x < 4; x++) tiles.set(zxyToTileId(2, x, 0), same);
  const a = buildPmtiles(tiles, {minZoom: 2, maxZoom: 2}), {read} = memoryRangeReader(() => a), arc = new PmtilesArchive('https://x.invalid/a', read);
  for (let x = 0; x < 4; x++) assert.deepEqual(await arc.getTile(2, x, 0, sig), same);
  const mvt = Uint8Array.from([0x1a, 5, 1, 2, 3, 4, 5, ...new Array(200).fill(7)]), t2 = new Map([[zxyToTileId(3, 1, 1), gzipSync(mvt)]]);
  const b = buildPmtiles(t2, {tileCompression: 'gzip', tileType: 1, minZoom: 3, maxZoom: 3}), arc2 = new PmtilesArchive('https://x.invalid/b', memoryRangeReader(() => b).read);
  assert.deepEqual(await arc2.getTile(3, 1, 1, sig), mvt, 'stored tile is the decompressed MVT');
});

test('getTile: corrupt tile data is detected (gzip trailer), uncompressed directories work', async () => {
  const mvt = Uint8Array.from([0x1a, 5, ...new Array(300).fill(3)]), gz = gzipSync(mvt);
  const flipped = gz.slice(); flipped[Math.floor(flipped.length / 2)]! ^= 0x55;
  const a = buildPmtiles(new Map([[zxyToTileId(1, 0, 0), flipped]]), {tileCompression: 'gzip', tileType: 1, internal: 'none', minZoom: 1, maxZoom: 1});
  await assert.rejects(new PmtilesArchive('https://x.invalid/c', memoryRangeReader(() => a).read).getTile(1, 0, 0, sig), PmtilesFormatError);
  const trunc = gz.subarray(0, gz.length - 5), b = buildPmtiles(new Map([[zxyToTileId(1, 0, 0), trunc]]), {tileCompression: 'gzip', tileType: 1, minZoom: 1, maxZoom: 1});
  await assert.rejects(new PmtilesArchive('https://x.invalid/d', memoryRangeReader(() => b).read).getTile(1, 0, 0, sig), PmtilesFormatError);
});

test('getTile: leaf directories that point at themselves cannot loop forever', async () => {
  const ent = (len: number) => encodeDirectory([{tileId: 0, offset: 0, length: len, runLength: 0}]);
  let len = 5; for (let i = 0; i < 4; i++) len = ent(len).length;      // fixed point: the leaf points at itself
  const leaf = ent(len), root = ent(leaf.length);
  const a = buildPmtiles(new Map([[0, pngTile(1)]]), {internal: 'none', minZoom: 0, maxZoom: 0}), h = a.slice(0, 127), v = new DataView(h.buffer);
  const out = new Uint8Array(127 + root.length + 2 + leaf.length + 10); out.set(h);
  const dv = new DataView(out.buffer); dv.setUint32(8, 127, true); dv.setUint32(16, root.length, true); dv.setUint32(24, 127 + root.length, true); dv.setUint32(32, 2, true);
  dv.setUint32(40, 129 + root.length, true); dv.setUint32(48, leaf.length, true); dv.setUint32(56, 129 + root.length + leaf.length, true); dv.setUint32(64, 10, true); void v;
  out.set(root, 127); out.set(leaf, 129 + root.length);
  await assert.rejects(new PmtilesArchive('https://x.invalid/e', memoryRangeReader(() => out).read).getTile(0, 0, 0, sig), /nested too deeply/);
});

test('archive identity: a changed or unexpected ETag stops the download', async () => {
  const a = buildPmtiles(grid(4, 4), {minZoom: 4, maxZoom: 4});
  let etag = '"v1"'; const live = memoryRangeReader(() => a, {etag: () => etag}), arc = new PmtilesArchive('https://x.invalid/a', live.read);
  assert.ok(await arc.getTile(4, 1, 1, sig));
  etag = '"v2"';
  await assert.rejects(arc.getTile(4, 2, 2, sig), (e: unknown) => e instanceof RangeProtocolError && e.kind === 'archive-changed');
  // a pinned expectation fails on the very first request, and the request carries If-Match
  const pinned = memoryRangeReader(() => a, {etag: () => '"other"'}), arc2 = new PmtilesArchive('https://x.invalid/a', pinned.read, '"expected"');
  await assert.rejects(arc2.open(sig), (e: unknown) => e instanceof RangeProtocolError && e.kind === 'archive-changed');
  assert.equal(pinned.log.requests[0]!.etag, '"expected"');
  // a server that does not send an ETag at all is tolerated (nothing to compare)
  const noTag = memoryRangeReader(() => a, {etag: () => null}); assert.ok(await new PmtilesArchive('https://x.invalid/a', noTag.read).getTile(4, 0, 0, sig));
});

test('a failed open does not poison later calls', async () => {
  const a = buildPmtiles(grid(3, 4), {minZoom: 3, maxZoom: 3}), r = memoryRangeReader(() => a, {script: n => (n === 1 ? 'throw' : null)}), arc = new PmtilesArchive('https://x.invalid/a', r.read);
  await assert.rejects(arc.getTile(3, 0, 0, sig), /network down/);
  assert.ok(await arc.getTile(3, 0, 0, sig));
});

test('range reader (HTTP): validates status, Content-Range and length; sends Range/If-Match; times out', async () => {
  const body = new Uint8Array(100).map((_, i) => i);
  const mk = (o: {status?: number; headers?: Record<string, string>; body?: Uint8Array}) => httpRangeReader({userAgent: 'test', timeoutMs: 50, fetch: (async (_u: string, init: RequestInit) => {
    seen.push(init.headers as Record<string, string>);
    return new Response((o.body ?? body.subarray(10, 20)) as unknown as BodyInit, {status: o.status ?? 206, headers: {'content-range': 'bytes 10-19/100', etag: '"a"', ...o.headers}});
  }) as unknown as typeof fetch}), seen: Array<Record<string, string>> = [];
  const req = {url: 'https://x.invalid/a', offset: 10, length: 10, signal: sig};
  const ok = await mk({})({...req, etag: '"a"'});
  assert.deepEqual(ok.bytes, body.subarray(10, 20)); assert.equal(ok.total, 100); assert.equal(ok.etag, '"a"');
  assert.equal(seen[0]!.Range, 'bytes=10-19'); assert.equal(seen[0]!['If-Match'], '"a"'); assert.equal(seen[0]!['User-Agent'], 'test');
  await assert.rejects(mk({status: 200})(req), (e: unknown) => e instanceof RangeProtocolError && e.kind === 'no-range-support');
  await assert.rejects(mk({status: 412})(req), (e: unknown) => e instanceof RangeProtocolError && e.kind === 'archive-changed');
  await assert.rejects(mk({status: 503, headers: {'retry-after': '7'}})(req), (e: unknown) => e instanceof RangeHttpError && e.status === 503 && e.retryAfterS === 7);
  await assert.rejects(mk({headers: {'content-range': 'bytes 11-20/100'}})(req), /different range/);
  await assert.rejects(mk({headers: {'content-range': 'garbage'}})(req), /Content-Range/);
  await assert.rejects(mk({body: body.subarray(10, 18)})(req), /body length/);
  await assert.rejects(mk({})({...req, url: 'http://x.invalid/a'}), /https/);
  await assert.rejects(mk({})({...req, length: 9 * 1024 * 1024}), RangeError);
  const hang = httpRangeReader({userAgent: 'test', timeoutMs: 30, fetch: ((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch});
  await assert.rejects(hang(req), /aborted/);                      // the timeout aborts the request
  const user = new AbortController(); const p = hang({...req, signal: user.signal}); user.abort(); await assert.rejects(p);
});

const src = (o: Partial<offline.LayerSource> & {etag?: string} = {}): offline.LayerSource => ({...offline.AWS_TERRAIN_TERRARIUM, id: 'pm', version: 'v1', format: 'png', offline: {...offline.AWS_TERRAIN_TERRARIUM.offline, status: 'permitted'},
  access: {type: 'pmtiles-range', url: 'https://x.invalid/a.pmtiles', ...(o.etag ? {etag: o.etag} : {})}, ...o});
test('tile fetcher: 200 / 404, format check, status mapping, error classification', async () => {
  const a = buildPmtiles(grid(4, 4), {minZoom: 4, maxZoom: 4}), r = memoryRangeReader(() => a, {script: n => ({3: 'status-503', 4: 'status-429', 5: 'status-200'} as const)[n as 3] ?? null});
  const f = pmtilesTileFetcher({reader: r.read}), s = src();
  const ask = (z: number, x: number, y: number, source = s) => f({source, tile: {z, x, y}, signal: sig});
  assert.equal((await ask(4, 1, 1)).status, 200);        // requests 1 (header) + 2 (tile)
  assert.equal((await ask(4, 9, 9)).status, 404);        // missing tile (no request needed: the root directory is cached)
  assert.equal((await ask(4, 2, 2)).status, 503);        // request 3 fails -> mapped for the service's retry rules
  const throttled = await ask(4, 2, 2); assert.equal(throttled.status, 429); assert.equal(throttled.retryAfterS, 2);   // request 4
  await assert.rejects(ask(4, 3, 3), expectCode('unsupported-source'));                        // server without range support
  await assert.rejects(ask(4, 0, 0, src({format: 'webp'})), expectCode('unsupported-source'));  // archive holds png but the source expects webp
  const bad = buildPmtiles(grid(4, 2), {tileCompression: 'none', tweak: b => { b[98] = 3; }, minZoom: 4, maxZoom: 4});   // brotli tiles
  await assert.rejects(pmtilesTileFetcher({reader: memoryRangeReader(() => bad).read})({source: src(), tile: {z: 4, x: 0, y: 0}, signal: sig}), expectCode('unsupported-source'));
  const garbage = new Uint8Array(500).fill(1);
  await assert.rejects(pmtilesTileFetcher({reader: memoryRangeReader(() => garbage).read})({source: src(), tile: {z: 4, x: 0, y: 0}, signal: sig}), expectCode('invalid-tile'));
  let etag = '"v1"'; const live = pmtilesTileFetcher({reader: memoryRangeReader(() => a, {etag: () => etag}).read});
  assert.equal((await live({source: src(), tile: {z: 4, x: 0, y: 0}, signal: sig})).status, 200); etag = '"v2"';
  await assert.rejects(live({source: src(), tile: {z: 4, x: 1, y: 0}, signal: sig}), expectCode('integrity'));
  await assert.rejects(f({source: {...s, access: {type: 'xyz', urlTemplate: 'https://x.invalid/{z}/{x}/{y}.png'}}, tile: {z: 1, x: 0, y: 0}, signal: sig}), expectCode('unsupported-source'));
});

test('weak ETags, missing ETags, size changes, bad responses and parallel leaf reads', async () => {
  const a = buildPmtiles(grid(6, 20), {minZoom: 6, maxZoom: 6, leafSize: 16});
  // weak tag: never sent as If-Match, compared without the W/ prefix
  const sent: Array<string | undefined> = [];
  const weak = httpRangeReader({userAgent: 't', fetch: (async (_u: string, init: RequestInit) => { sent.push((init.headers as Record<string, string>)['If-Match']); return new Response(new Uint8Array(4), {status: 206, headers: {'content-range': 'bytes 0-3/10', etag: 'W/"x"'}}); }) as unknown as typeof fetch});
  const r1 = await weak({url: 'https://x.invalid/a', offset: 0, length: 4, signal: sig, etag: 'W/"x"'}); assert.equal(sent[0], undefined); assert.equal(r1.etag, 'W/"x"');
  const mw = memoryRangeReader(() => a, {etag: () => 'W/"v1"'}); const arcW = new PmtilesArchive('https://x.invalid/a', mw.read);
  assert.ok(await arcW.getTile(6, 1, 1, sig)); assert.ok(await arcW.getTile(6, 2, 2, sig));
  // a pinned version cannot be confirmed when the server sends no ETag
  await assert.rejects(new PmtilesArchive('https://x.invalid/a', memoryRangeReader(() => a, {etag: () => null}).read, '"v1"').open(sig), (e: unknown) => e instanceof RangeProtocolError && e.kind === 'archive-changed');
  // no ETag at all: a changed total size is detected
  let cur = a; const arcS = new PmtilesArchive('https://x.invalid/a', memoryRangeReader(() => cur, {etag: () => null}).read);
  assert.ok(await arcS.getTile(6, 1, 1, sig)); cur = new Uint8Array(a.length + 10); cur.set(a);
  await assert.rejects(arcS.getTile(6, 15, 15, sig), (e: unknown) => e instanceof RangeProtocolError && e.kind === 'archive-changed');
  // concurrent tiles in one leaf: one directory request
  const m3 = memoryRangeReader(() => a), arc3 = new PmtilesArchive('https://x.invalid/a', m3.read);
  await arc3.open(sig); const before = m3.log.requests.length;
  const ids = [[3, 3], [3, 4], [3, 5], [3, 6]] as const; await Promise.all(ids.map(([x, y]) => arc3.getTile(6, x, y, sig)));
  const leafReads = m3.log.requests.slice(before).length - ids.length; assert.ok(leafReads <= 2, `${leafReads} directory reads for tiles that share leaves`);
  // an already aborted signal never reaches the network
  const ab = new AbortController(); ab.abort(); let called = 0;
  await assert.rejects(httpRangeReader({userAgent: 't', fetch: (async () => { called++; return new Response(''); }) as unknown as typeof fetch})({url: 'https://x.invalid/a', offset: 0, length: 4, signal: ab.signal})); assert.equal(called, 0);
  // redirects are refused
  let redirect: string | undefined; await httpRangeReader({userAgent: 't', fetch: (async (_u: string, init: RequestInit) => { redirect = init.redirect; return new Response(new Uint8Array(4), {status: 206, headers: {'content-range': 'bytes 0-3/4'}}); }) as unknown as typeof fetch})({url: 'https://x.invalid/a', offset: 0, length: 4, signal: sig}); assert.equal(redirect, 'error');
  // a malformed range answer is retryable (502), not a permanent pack failure
  const f = pmtilesTileFetcher({reader: async () => { throw new RangeProtocolError('bad-response', 'x'); }});
  assert.equal((await f({source: src(), tile: {z: 4, x: 0, y: 0}, signal: sig})).status, 502);
});
