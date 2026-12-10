import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { downloadPack, isPng, verifyPack, type PackFiles, type TileResponse } from '../src/offline-spike/pack-downloader';
import { parseManifest, planPack, terrainPath } from '../src/offline-spike/pack';
import { fixtureLine } from '../src/offline-spike/fixture-route';

const png = (n = 100) => { const b = new Uint8Array(n); b.set([0x89, 0x50, 0x4e, 0x47]); return b; };
const memFiles = () => {
  const data = new Map<string, Uint8Array | string>();
  const files: PackFiles = {
    async exists(p) { return data.has(p); }, async size(p) { const v = data.get(p); return v === undefined ? 0 : typeof v === 'string' ? v.length : v.length; },
    async write(p, b) { data.set(p, b); }, async writeTextAtomic(p, t) { data.set(`${p}.tmp`, t); data.set(p, t); data.delete(`${p}.tmp`); },
  };
  return {data, files};
};
const plan = planPack('storzic', fixtureLine('storzic').coordinates);
const deps = (files: PackFiles, fetchTile: (url: string) => Promise<TileResponse>, extra: object = {}) =>
  ({files, fetchTile, now: () => new Date('2026-12-10T10:00:00Z'), sleep: async () => {}, concurrency: 3, ...extra});

describe('F8-0 spike: pack downloader (injected files and network)', () => {
  it('downloads every tile, writes the manifest last and verifies complete', async () => {
    const {data, files} = memFiles(); const calls: string[] = [];
    const m = await downloadPack(plan, deps(files, async url => { calls.push(url); return {status: 200, bytes: png()}; }));
    assert.equal(m.tiles.length, plan.tiles.length); assert.equal(m.totalBytes, 100 * plan.tiles.length);
    assert.ok(data.has('manifest.json')); assert.ok(calls.every(u => u.startsWith('https://s3.amazonaws.com/')));
    assert.deepEqual(await verifyPack(m, files), {complete: true, missing: 0});
  });
  it('a failed download writes NO manifest, so the pack is never complete', async () => {
    const {data, files} = memFiles(); let n = 0;
    await assert.rejects(downloadPack(plan, deps(files, async () => (++n === 3 ? {status: 404, bytes: new Uint8Array()} : {status: 200, bytes: png()}), {concurrency: 1})), /HTTP 404/);
    assert.ok(!data.has('manifest.json'));
  });
  it('resumes: a second run skips files already stored', async () => {
    const {files} = memFiles(); let n = 0;
    await assert.rejects(downloadPack(plan, deps(files, async () => (++n > 4 ? {status: 500, bytes: new Uint8Array()} : {status: 200, bytes: png()}), {concurrency: 1, maxAttempts: 1})));
    const second: string[] = [];
    await downloadPack(plan, deps(files, async url => { second.push(url); return {status: 200, bytes: png()}; }));
    assert.equal(second.length, plan.tiles.length - 4);
  });
  it('retries 5xx and honours Retry-After on 429', async () => {
    const {files} = memFiles(); const sleeps: number[] = []; let n = 0;
    await downloadPack(plan, deps(files, async () => (n++ === 0 ? {status: 429, bytes: new Uint8Array(), retryAfterS: 7} : n === 2 ? {status: 503, bytes: new Uint8Array()} : {status: 200, bytes: png()}),
      {concurrency: 1, sleep: async (ms: number) => { sleeps.push(ms); }}));
    assert.deepEqual(sleeps.slice(0, 2), [7000, 1000]);
  });
  it('rejects a non-PNG body (corrupt or an HTML error page) and stores nothing for it', async () => {
    const {data, files} = memFiles();
    await assert.rejects(downloadPack(plan, deps(files, async () => ({status: 200, bytes: new TextEncoder().encode('<html>error</html>'.repeat(10))}), {concurrency: 1})), /not a PNG/);
    assert.ok(![...data.keys()].some(k => k.startsWith('terrain/')));
    assert.equal(isPng(new Uint8Array(3)), false);
  });
  it('caps a hostile Retry-After and rejects an empty plan', async () => {
    const {files} = memFiles(); const sleeps: number[] = []; let n = 0;
    await downloadPack(plan, deps(files, async () => (n++ === 0 ? {status: 429, bytes: new Uint8Array(), retryAfterS: 99999} : {status: 200, bytes: png()}), {concurrency: 1, sleep: async (ms: number) => { sleeps.push(ms); }}));
    assert.equal(sleeps[0], 60_000);
    await assert.rejects(downloadPack({...plan, tiles: []}, deps(memFiles().files, async () => ({status: 200, bytes: png()}))), /empty tile plan/);
  });
  it('cancel stops the download without a manifest', async () => {
    const {data, files} = memFiles(); const ac = new AbortController();
    await assert.rejects(downloadPack(plan, deps(files, async () => { ac.abort(); return {status: 200, bytes: png()}; }, {signal: ac.signal, concurrency: 1})), /cancelled/);
    assert.ok(!data.has('manifest.json'));
  });
  it('verifyPack detects a deleted or truncated tile', async () => {
    const {data, files} = memFiles();
    const m = await downloadPack(plan, deps(files, async () => ({status: 200, bytes: png()})));
    data.delete(terrainPath(m.tiles[0]!)); data.set(terrainPath(m.tiles[1]!), png(10));
    assert.deepEqual(await verifyPack(m, files), {complete: false, missing: 2});
  });
  it('parseManifest rejects corrupt or tampered manifests', async () => {
    const {files} = memFiles();
    const m = await downloadPack(plan, deps(files, async () => ({status: 200, bytes: png()})));
    assert.equal(parseManifest(JSON.parse(JSON.stringify(m))).packId, m.packId);
    for (const bad of [null, {}, {...m, schemaVersion: 2}, {...m, packId: '../x'}, {...m, zooms: []}, {...m, tiles: []}, {...m, tiles: [{z: 99, x: 0, y: 0, bytes: 5}]}, {...m, tiles: [{z: 3, x: -1, y: 0, bytes: 5}]}])
      assert.throws(() => parseManifest(bad), /invalid pack manifest/);
  });
});
