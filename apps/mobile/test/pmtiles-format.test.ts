import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'fflate';
import { HEADER_BYTES, PmtilesFormatError, decompress, parseDirectory, parseHeader, searchEntries, tileIdToZxy, zxyToTileId } from '../src/offline/pmtiles/format';
import { buildPmtiles, encodeDirectory, pngTile, varint } from './pmtiles-fixture';

const formatErr = (code: string) => (e: unknown) => e instanceof PmtilesFormatError && e.code === code;

test('tile ids: zoom-major Hilbert order, known values, round trip', () => {
  assert.equal(zxyToTileId(0, 0, 0), 0);
  assert.deepEqual([[0, 0], [0, 1], [1, 1], [1, 0]].map(([x, y]) => zxyToTileId(1, x!, y!)), [1, 2, 3, 4]);       // z1 follows the Hilbert order (0,0) (0,1) (1,1) (1,0)
  assert.equal(zxyToTileId(2, 0, 0), 5);
  for (let z = 0; z <= 6; z++) {                                                                                  // bijection + adjacency: consecutive ids are neighbouring tiles
    const n = 2 ** z, seen = new Set<number>(); let prev: {x: number; y: number} | null = null;
    for (let id = zxyToTileId(z, 0, 0) - (z === 0 ? 0 : 0); id < (4 ** (z + 1) - 1) / 3; id++) {
      const t = tileIdToZxy(id); assert.equal(t.z, z); assert.ok(t.x < n && t.y < n);
      assert.equal(zxyToTileId(t.z, t.x, t.y), id); seen.add(t.x * n + t.y);
      if (prev) assert.equal(Math.abs(prev.x - t.x) + Math.abs(prev.y - t.y), 1, `ids ${id - 1},${id} must be adjacent`);
      prev = t;
    }
    assert.equal(seen.size, 4 ** z);
  }
  let s = 7; const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32;                          // deterministic pseudo-random round trips up to z26
  for (let i = 0; i < 500; i++) { const z = Math.floor(rnd() * 27), n = 2 ** z, x = Math.floor(rnd() * n), y = Math.floor(rnd() * n); assert.deepEqual(tileIdToZxy(zxyToTileId(z, x, y)), {z, x, y}); }
  assert.throws(() => zxyToTileId(27, 0, 0), RangeError);
  assert.throws(() => zxyToTileId(2, 4, 0), RangeError);
  assert.throws(() => zxyToTileId(2, -1, 0), RangeError);
  assert.throws(() => tileIdToZxy(-1), RangeError);
});

test('directory: encode/decode round trip, run entries and offset compaction', () => {
  const entries = [{tileId: 1, offset: 0, length: 100, runLength: 1}, {tileId: 5, offset: 100, length: 50, runLength: 3}, {tileId: 900, offset: 0, length: 100, runLength: 2}, {tileId: 2000, offset: 7, length: 30, runLength: 0}];
  const back = parseDirectory(encodeDirectory(entries), {dataLength: 1000, leafLength: 1000});
  assert.deepEqual(back, entries);
  assert.equal(searchEntries(back, 4)?.tileId, 1);
  assert.equal(searchEntries(back, 5)?.tileId, 5);
  assert.equal(searchEntries(back, 0), null);
  assert.equal(searchEntries(back, 99999)?.tileId, 2000);
});

test('directory: hostile input is rejected, never trusted', () => {
  const ok = [{tileId: 1, offset: 0, length: 10, runLength: 1}, {tileId: 2, offset: 10, length: 10, runLength: 1}];
  const lim = {dataLength: 100, leafLength: 100};
  assert.throws(() => parseDirectory(Uint8Array.from([]), lim), formatErr('bad-directory'));                     // empty
  assert.throws(() => parseDirectory(Uint8Array.from(varint(0)), lim), formatErr('bad-directory'));              // zero entries
  assert.throws(() => parseDirectory(Uint8Array.from(varint(1_000_000)), lim), formatErr('bad-directory'));      // count far larger than the data
  assert.throws(() => parseDirectory(encodeDirectory(ok).subarray(0, 8), lim), formatErr('bad-directory'));     // truncated
  assert.throws(() => parseDirectory(Uint8Array.from([...encodeDirectory(ok), 0]), lim), formatErr('bad-directory'));   // trailing byte
  assert.throws(() => parseDirectory(encodeDirectory([{tileId: 1, offset: 0, length: 10, runLength: 1}, {tileId: 1, offset: 10, length: 10, runLength: 1}]), lim), formatErr('bad-directory'));   // not ascending
  assert.throws(() => parseDirectory(encodeDirectory([{tileId: 1, offset: 95, length: 10, runLength: 1}]), lim), formatErr('bad-directory'));   // points outside tile data
  assert.throws(() => parseDirectory(encodeDirectory([{tileId: 1, offset: 0, length: 0, runLength: 1}]), lim), formatErr('bad-directory'));     // zero length
  assert.throws(() => parseDirectory(Uint8Array.from([1, ...new Array(12).fill(0xff)]), lim), formatErr('bad-directory'));                      // endless varint
  assert.throws(() => parseDirectory(Uint8Array.from([1, 1, 1, 10, 0]), lim), formatErr('bad-directory'));                                      // first offset 0 = "previous", but there is none
  // leaf pointers are checked against the LEAF region, not the tile data
  assert.deepEqual(parseDirectory(encodeDirectory([{tileId: 1, offset: 50, length: 40, runLength: 0}]), {dataLength: 10, leafLength: 100}).length, 1);
});

test('header: valid archive parses; every malformed field is rejected', () => {
  const tiles = new Map([[zxyToTileId(3, 4, 2), pngTile(1)]]);
  const a = buildPmtiles(tiles, {minZoom: 3, maxZoom: 3});
  const h = parseHeader(a, a.length);
  assert.equal(h.tileType, 'png'); assert.equal(h.internalCompression, 'gzip'); assert.equal(h.tileCompression, 'none'); assert.equal(h.minZoom, 3);
  assert.ok(Math.abs(h.bounds.minLon - 13.3) < 1e-6);
  const mut = (f: (b: Uint8Array, v: DataView) => void) => { const c = a.slice(); f(c, new DataView(c.buffer)); return c; };
  assert.throws(() => parseHeader(a.subarray(0, HEADER_BYTES - 1)), formatErr('bad-header'));
  assert.throws(() => parseHeader(mut(b => { b[0] = 0x58; })), formatErr('bad-header'));                          // magic
  assert.throws(() => parseHeader(mut(b => { b[7] = 2; })), formatErr('unsupported'));                             // version
  assert.throws(() => parseHeader(mut((_, v) => v.setUint32(12, 0x7fffffff, true))), formatErr('bad-header'));    // 64-bit offset beyond 2^53
  assert.throws(() => parseHeader(mut(b => { b[100] = 9; b[101] = 3; })), formatErr('bad-header'));               // min > max zoom
  assert.throws(() => parseHeader(mut(b => { b[101] = 40; })), formatErr('bad-header'));                           // zoom > 26
  assert.throws(() => parseHeader(mut(b => { b[97] = 9; })), formatErr('bad-header'));                             // compression id
  assert.throws(() => parseHeader(mut(b => { b[99] = 9; })), formatErr('bad-header'));                             // tile type
  assert.throws(() => parseHeader(mut((_, v) => v.setInt32(106, 900_000_000, true))), formatErr('bad-header'));   // latitude 90+
  assert.throws(() => parseHeader(mut((_, v) => v.setUint32(8, 10, true))), formatErr('bad-header'));             // root overlaps header
  assert.throws(() => parseHeader(mut((_, v) => v.setUint32(16, 0, true))), formatErr('bad-header'));             // empty root
  assert.throws(() => parseHeader(a, a.length - 1), formatErr('bad-header'));                                      // tile data beyond the end of the real file
});

test('decompress: gzip, none, size cap, corrupt data, unsupported codecs', () => {
  const raw = new Uint8Array(10_000).map((_, i) => i % 7);
  assert.deepEqual(decompress(gzipSync(raw), 'gzip', 20_000), raw);
  assert.deepEqual(decompress(raw, 'none', 20_000), raw);
  assert.throws(() => decompress(gzipSync(new Uint8Array(5_000_000)), 'gzip', 1000), formatErr('too-large'));      // a 5 MB zero page compresses to a few KB: the cap must trigger while inflating
  assert.throws(() => decompress(raw, 'none', 100), formatErr('too-large'));
  assert.throws(() => decompress(Uint8Array.from([1, 2, 3, 4, 5]), 'gzip', 1000), formatErr('bad-tile'));
  assert.throws(() => decompress(gzipSync(raw).subarray(0, 40), 'gzip', 100_000), PmtilesFormatError);           // truncated stream
  assert.throws(() => decompress(raw, 'brotli', 1000), formatErr('unsupported'));
  assert.throws(() => decompress(raw, 'zstd', 1000), formatErr('unsupported'));
});

test('decompress: a bomb is stopped while inflating, not after (bounded memory)', () => {
  const bomb = gzipSync(new Uint8Array(300 * 1024 * 1024)), before = process.memoryUsage().rss;   // ~300 KB of input that would inflate to 300 MB
  assert.throws(() => decompress(bomb, 'gzip', 5_000_000), formatErr('too-large'));
  assert.ok(process.memoryUsage().rss - before < 120 * 1024 * 1024, 'memory growth must stay far below the 300 MB the stream claims');
});
test('directory: entry larger than one range read is rejected; huge entry count is rejected', () => {
  assert.throws(() => parseDirectory(encodeDirectory([{tileId: 1, offset: 0, length: 8_500_000, runLength: 1}]), {dataLength: 20_000_000, leafLength: 0}), formatErr('too-large'));
});
