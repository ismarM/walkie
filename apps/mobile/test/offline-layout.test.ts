import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { offline } from '@walkie/shared';
import { httpTileFetcher, xyzUrl } from '../src/offline/fetcher';
import { defaultHasher, looksLikeTile } from '../src/offline/integrity';
import { UnsafePathError, manifestPath, refOfTilePath, refPath, safeId, tilePath } from '../src/offline/layout';
import { TERRAIN, tileBytes } from './offline-helpers';

describe('F8-2 layout: identifiers can never leave the account directory', () => {
  it('builds the documented paths and round-trips', () => {
    const p = tilePath('aws-terrain-terrarium@2020', {z: 12, x: 2205, y: 1450}, 'png');
    assert.equal(p, 'tiles/aws-terrain-terrarium@2020/12/2205/1450.png'); assert.deepEqual(refOfTilePath(p), {ref: 'aws-terrain-terrarium@2020/12/2205/1450', format: 'png'});
    assert.equal(refPath('aws-terrain-terrarium@2020/12/2205/1450', 'png'), p); assert.equal(manifestPath('pk-abc'), 'packs/pk-abc/manifest.json');
  });
  it('rejects traversal and malformed ids, layer keys, tiles and references', () => {
    for (const bad of ['', '../x', 'a/b', 'a b', '..', '.', 'x'.repeat(101), 'a\0b', 'a\\b']) assert.throws(() => safeId(bad), UnsafePathError, bad);
    assert.throws(() => manifestPath('../../etc'), UnsafePathError);
    for (const layer of ['../x@1', 'a@../1', 'A@1', 'a', 'a@1/b']) assert.throws(() => tilePath(layer, {z: 1, x: 0, y: 0}, 'png'), UnsafePathError, layer);
    assert.throws(() => tilePath('a@1', {z: 1, x: 2, y: 0}, 'png'), UnsafePathError); assert.throws(() => refPath('a@1/../1/0/0', 'png'), UnsafePathError);
    for (const f of ['tiles/a@1/1/0/0.exe', 'tiles/../x/1/0/0.png', 'tiles/a@1/1/0/0.png.tmp', 'packs/x/manifest.json', 'tiles/a@1/30/0/0.png']) assert.equal(refOfTilePath(f), null, f);
  });
});

describe('F8-2 integrity checks and hashing', () => {
  it('format signatures', () => {
    assert.ok(looksLikeTile('png', tileBytes('a'))); assert.ok(!looksLikeTile('png', new TextEncoder().encode('<html>'.repeat(30)))); assert.ok(!looksLikeTile('png', tileBytes('a', 30)));
    assert.ok(looksLikeTile('jpeg', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]))); assert.ok(!looksLikeTile('jpeg', tileBytes('a')));
    assert.ok(looksLikeTile('webp', Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1])));
    assert.ok(looksLikeTile('pbf', Uint8Array.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 1])));
    for (const f of ['png', 'jpeg', 'webp', 'pbf'] as const) assert.ok(!looksLikeTile(f, new Uint8Array(0)));
  });
  it('the shared SHA-256 matches node:crypto on tile-sized inputs; speed is reported (informational: it bounds the cost of verifying a pack on a phone)', () => {
    const b = randomBytes(120 * 1024); assert.equal(defaultHasher(b), createHash('sha256').update(b).digest('hex'));
    const t0 = Date.now(); for (let i = 0; i < 10; i++) defaultHasher(b); const ms = (Date.now() - t0) / 10;
    console.log(`# sha256 (pure TS, desktop Node): ${ms.toFixed(1)} ms per 120 KiB tile = ${(120 / 1024 / (ms / 1000)).toFixed(1)} MiB/s. Hermes on a phone is slower: measure on the iPhone`);
    assert.ok(ms < 1000);
  });
});

describe('F8-2 JSON control-file recovery (iOS move(overwrite) = remove then move)', () => {
  it('a complete tmp next to a missing json is promoted on read; a partial or foreign tmp is not; tiles are never promoted', async () => {
    const {withJsonRecovery} = await import('../src/offline/files'), {memoryFiles} = await import('../src/offline/memory-files');
    const m = memoryFiles(), f = withJsonRecovery(m);
    m.store.set('a.json.tmp', '{"ok":true}'); assert.equal(await f.readText('a.json'), '{"ok":true}'); assert.ok(!m.store.has('a.json.tmp'));
    m.store.set('b.json.tmp', '{"half":'); assert.equal(await f.readText('b.json'), null);
    m.store.set('c.json', '{"v":1}'); m.store.set('c.json.tmp', '{"v":2}'); assert.equal(await f.readText('c.json'), '{"v":1}');   // target exists: tmp ignored
    m.store.set('tiles/x/1/0/0.png.tmp', new Uint8Array(100)); assert.equal(await f.exists('tiles/x/1/0/0.png'), false);
  });
});

describe('F8-2 http adapter (mocked fetch)', () => {
  it('replaces every placeholder, requires https and rejects an oversized declared body before reading it', async () => {
    const multi = {...TERRAIN, access: {type: 'xyz' as const, urlTemplate: 'https://t.invalid/{z}/{z}/{x}/{y}.png'}};
    assert.equal(xyzUrl(multi, {z: 5, x: 1, y: 2}), 'https://t.invalid/5/5/1/2.png');
    assert.throws(() => xyzUrl({...TERRAIN, access: {type: 'xyz', urlTemplate: 'http://t.invalid/{z}/{x}/{y}.png'}}, {z: 1, x: 0, y: 0}), /https/);
    let read = false;
    const big = (async () => ({status: 200, headers: new Headers({'content-length': '99999999'}), arrayBuffer: async () => { read = true; return new ArrayBuffer(1); }})) as unknown as typeof fetch;
    await assert.rejects(httpTileFetcher({userAgent: 'x', fetch: big})({source: TERRAIN, tile: {z: 1, x: 0, y: 0}, signal: new AbortController().signal}), /larger than the allowed/); assert.equal(read, false);
  });
  const src = TERRAIN;
  it('builds xyz urls, sends the identifying User-Agent, parses Retry-After, and refuses non-xyz sources', async () => {
    let seen: {url: string; ua: string | null} | null = null;
    const f = httpTileFetcher({userAgent: 'Walkie-test', fetch: (async (url: string, init: RequestInit) => { seen = {url, ua: (init.headers as Record<string, string>)['User-Agent'] ?? null}; return new Response(new Uint8Array([1, 2, 3]), {status: 429, headers: {'retry-after': '7'}}); }) as unknown as typeof fetch});
    const r = await f({source: src, tile: {z: 12, x: 2205, y: 1450}, signal: new AbortController().signal});
    assert.equal(seen!.url, 'https://tiles.example.invalid/test-terrain/12/2205/1450.png'); assert.equal(seen!.ua, 'Walkie-test'); assert.equal(r.status, 429); assert.equal(r.retryAfterS, 7);
    assert.throws(() => xyzUrl({...src, access: {type: 'pmtiles-range', url: 'https://x.invalid/a'}} as offline.LayerSource, {z: 1, x: 0, y: 0}), /cannot download/);
  });
  it('times out a hung request and aborts on the caller\'s signal', async () => {
    const hang = ((_: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch;
    await assert.rejects(httpTileFetcher({userAgent: 'x', fetch: hang, timeoutMs: 30})({source: src, tile: {z: 1, x: 0, y: 0}, signal: new AbortController().signal}), /aborted/);
    const ac = new AbortController(), p = httpTileFetcher({userAgent: 'x', fetch: hang, timeoutMs: 10_000})({source: src, tile: {z: 1, x: 0, y: 0}, signal: ac.signal}); ac.abort();
    await assert.rejects(p, /aborted/);
  });
});
