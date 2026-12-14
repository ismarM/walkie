import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {offline, verifiedTrail} from '../src';
import {loop, straight, switchbacks} from './hike-fixtures';

const {corridorTiles, CorridorError, latToTileY, lonToTileX, tileBounds, tileEdgeMeters, parseTileKey, tileKey, isValidTile, compareTiles} = offline;
const coords = (l: {coordinates: readonly (readonly (number | null)[])[]}) => l.coordinates.map(c => [c[0]!, c[1]!] as const);
const key = (t: {z: number; x: number; y: number}) => `${t.z}/${t.x}/${t.y}`;
const M = 111_194.9;

describe('F8-1 tile maths', () => {
  it('matches values from an independent implementation (python: Triglav z12, Ljubljana z10)', () => {
    assert.deepEqual([lonToTileX(13.8367, 12), latToTileY(46.3783, 12)], [2205, 1450]);
    assert.deepEqual([lonToTileX(14.5058, 10), latToTileY(46.0569, 10)], [553, 364]);
  });
  it('tileBounds contains the point that produced the tile and tiles tile the plane', () => {
    for (const [lon, lat, z] of [[13.8367, 46.3783, 12], [14.5, 46.05, 16], [-120.3, 33.2, 9]] as const) {
      const t = {z, x: lonToTileX(lon, z), y: latToTileY(lat, z)}, b = tileBounds(t);
      assert.ok(b.west <= lon && lon < b.east && b.south < lat && lat <= b.north);
      assert.ok(Math.abs(tileBounds({z, x: t.x + 1 < 2 ** z ? t.x + 1 : t.x, y: t.y}).west - b.east) < 1e-9 || t.x + 1 >= 2 ** z);
    }
  });
  it('edge length is about 27.8 km / 2^z at 46 degrees (spec §4.1)', () => assert.ok(Math.abs(tileEdgeMeters(12, 46) - 27_800 / 4096 * 1000) < 150));
  it('clamps out-of-range input; keys round-trip and reject junk', () => {
    assert.equal(lonToTileX(200, 5), 31); assert.equal(latToTileY(89.9, 5), 0);
    assert.deepEqual(parseTileKey(tileKey({z: 12, x: 2205, y: 1450})), {z: 12, x: 2205, y: 1450});
    for (const bad of ['', '12/2205', '12/2205/1450/1', '30/1/1', '3/9/0', '3/-1/0', '3/a/0', '../3/1/1']) assert.equal(parseTileKey(bad), null, bad);
    assert.equal(isValidTile({z: 3, x: 8, y: 0}), false); assert.equal(compareTiles({z: 1, x: 0, y: 0}, {z: 0, x: 5, y: 5}) > 0, true);
  });
});

describe('F8-1 corridor tiles', () => {
  it('buffer 0 on a diagonal gives only the tiles the line crosses (a bounding-box rule would give a square)', () => {
    const line = [[13.9, 46.4], [14.0, 46.47]] as const;
    const z = 14, tiles = corridorTiles(line, 0, [z]);
    const w = lonToTileX(14.0, z) - lonToTileX(13.9, z) + 1, h = latToTileY(46.4, z) - latToTileY(46.47, z) + 1;
    assert.ok(tiles.length <= w + h + 1, `${tiles.length} tiles vs staircase bound ${w + h + 1}`);
    assert.ok(tiles.length < w * h / 2);
  });
  it('every sampled point on the line and every point within the buffer lies in a returned tile (dense property check)', () => {
    for (const line of [coords(straight()), coords(switchbacks()), coords(loop())]) {
      for (const [z, buffer] of [[12, 1500], [14, 300]] as const) {
        const keys = new Set(corridorTiles(line, buffer, [z]).map(key));
        for (let i = 1; i < line.length; i++) for (let s = 0; s < 5; s++) {
          const lon = line[i - 1]![0] + (line[i]![0] - line[i - 1]![0]) * s / 5, lat = line[i - 1]![1] + (line[i]![1] - line[i - 1]![1]) * s / 5;
          for (let a = 0; a < 8; a++) {
            const r = buffer * 0.98, dLon = r * Math.cos(a * Math.PI / 4) / (M * Math.cos(lat * Math.PI / 180)), dLat = r * Math.sin(a * Math.PI / 4) / M;
            assert.ok(keys.has(`${z}/${lonToTileX(lon + dLon, z)}/${latToTileY(lat + dLat, z)}`), `z${z} ${lon},${lat} dir ${a}`);
          }
        }
      }
    }
  });
  it('returns no tile farther than the buffer from the line (sampled tile corners and centre)', () => {
    const line = coords(switchbacks()), buffer = 500, z = 15, lat0 = line[0]![1], kx = M * Math.cos(lat0 * Math.PI / 180);
    const dist = (lon: number, lat: number) => Math.min(...line.map(p => Math.hypot((p[0] - lon) * kx, (p[1] - lat) * M)));
    for (const t of corridorTiles(line, buffer, [z])) {
      const b = tileBounds(t);
      // Closest of a 5x5 sample grid of the tile to the (densified) line must not exceed buffer + one sample spacing + one vertex spacing.
      let best = Infinity;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) best = Math.min(best, dist(b.west + (b.east - b.west) * i / 4, b.south + (b.north - b.south) * j / 4));
      assert.ok(best <= buffer + tileEdgeMeters(z, lat0) / 4 + 40, `${key(t)} is ${Math.round(best)} m away`);
    }
  });
  it('buffer 0 is COMPLETE: every tile a densely sampled line passes through is returned (brute force, several zooms, diagonals)', () => {
    for (const line of [[[14.0, 46.0], [14.5, 46.3]], [[13.5, 46.6], [13.52, 46.1]], [[14.2, 46.2], [14.21, 46.2]]] as const) {
      for (const z of [8, 11, 14, 16]) {
        const got = new Set(corridorTiles(line, 0, [z]).map(key)), seen = new Set<string>(), N = 40_000;
        for (let i = 0; i <= N; i++) { const lon = line[0]![0] + (line[1]![0] - line[0]![0]) * i / N, lat = line[0]![1] + (line[1]![1] - line[0]![1]) * i / N; seen.add(`${z}/${lonToTileX(lon, z)}/${latToTileY(lat, z)}`); }
        for (const k of seen) assert.ok(got.has(k), `z${z} line ${JSON.stringify(line)} misses ${k}`);
        assert.ok(got.size <= seen.size + 2, `z${z}: ${got.size} returned vs ${seen.size} touched`);   // and no big excess for buffer 0
      }
    }
  });
  it('small buffers are complete too (0 < buffer < edge/4)', () => {
    const line = [[14.0, 46.0], [14.5, 46.3]] as const, z = 14, buffer = 100, lat0 = 46.15, kx = M * Math.cos(lat0 * Math.PI / 180);
    const got = new Set(corridorTiles(line, buffer, [z]).map(key)), N = 20_000;
    for (let i = 0; i <= N; i++) { const lon = line[0][0] + (line[1][0] - line[0][0]) * i / N, lat = line[0][1] + (line[1][1] - line[0][1]) * i / N;
      for (const [dx, dy] of [[0, 0], [90, 0], [-90, 0], [0, 90], [0, -90]]) assert.ok(got.has(`${z}/${lonToTileX(lon + dx / kx, z)}/${latToTileY(lat + dy / M, z)}`)); }
  });
  it('rejects absurd vertex counts and stays fast on a 5000-vertex line at z14 (no all-segments scan per tile)', () => {
    const many = Array.from({length: 5000}, (_, i) => [13.5 + i * 0.0002, 46.0 + 0.2 * Math.sin(i / 300)] as const);
    const t0 = Date.now(), tiles = corridorTiles(many, 1500, [14]); assert.ok(tiles.length > 100); assert.ok(Date.now() - t0 < 4000, `took ${Date.now() - t0} ms`);
    assert.throws(() => corridorTiles(Array.from({length: offline.MAX_LINE_VERTICES + 1}, (_, i) => [13 + i * 1e-6, 46] as const), 10, [10]), /not a valid/);
  });
  it('a collinear segment along a tile edge but outside its extent does not pull the tile in', () => {
    const z = 12, t = {z, x: 2205, y: 1450}, b = tileBounds(t);
    const line = [[b.east + 0.001, b.north], [b.east + 0.01, b.north]] as const;      // runs along the tile's north edge line, but starts east of the tile
    assert.ok(!corridorTiles(line, 0, [z]).some(x => x.x === t.x && x.y === t.y));
  });
  it('is monotonic in the buffer, sorted, unique and deterministic', () => {
    const line = coords(loop()), a = corridorTiles(line, 200, [13, 14]), b = corridorTiles(line, 1500, [13, 14]), bk = new Set(b.map(key));
    assert.ok(a.every(t => bk.has(key(t)))); assert.ok(b.length > a.length);
    assert.equal(new Set(b.map(key)).size, b.length); assert.deepEqual(b, [...b].sort(compareTiles)); assert.deepEqual(corridorTiles(line, 1500, [14, 13, 13]), b);
  });
  it('zoom 0 gives the single world tile; a vertex-only line still includes every vertex tile', () => {
    assert.deepEqual(corridorTiles([[14, 46], [14.001, 46.001]], 0, [0]), [{z: 0, x: 0, y: 0}]);
    const line = coords(switchbacks()), keys = new Set(corridorTiles(line, 0, [16]).map(key));
    for (const [lon, lat] of line) assert.ok(keys.has(`16/${lonToTileX(lon, 16)}/${latToTileY(lat, 16)}`));
  });
  it('rejects invalid lines, buffers, zooms and oversized corridors with a typed error', () => {
    const code = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof CorridorError ? e.code : 'other'; } return 'none'; };
    assert.equal(code(() => corridorTiles([[1, 1]], 100, [10])), 'invalid-line'); assert.equal(code(() => corridorTiles([[1, 1], [NaN, 2]], 100, [10])), 'invalid-line');
    assert.equal(code(() => corridorTiles([[1, 1], [2, 89]], 100, [10])), 'invalid-line');
    assert.equal(code(() => corridorTiles([[1, 1], [2, 2]], -1, [10])), 'invalid-buffer'); assert.equal(code(() => corridorTiles([[1, 1], [2, 2]], 1e9, [10])), 'invalid-buffer');
    assert.equal(code(() => corridorTiles([[1, 1], [2, 2]], 1, [30])), 'invalid-zoom'); assert.equal(code(() => corridorTiles([[1, 1], [2, 2]], 1, [2.5])), 'invalid-zoom');
    assert.equal(code(() => corridorTiles([[13, 46], [14, 46.5]], 5000, [16], {maxTiles: 100})), 'too-many-tiles');
  });
  it('real verified trails: tile counts (regression) and bounds', () => {
    const counts = (id: string, zs: number[]) => { const t = verifiedTrail(id)!; return corridorTiles(coords(t.geometry), 1500, zs).length; };
    assert.equal(counts('storzic', [8, 9, 10, 11, 12]), 8); assert.equal(counts('lovrenska-jezera', [8, 9, 10, 11, 12]), 10);
    assert.ok(counts('lovrenska-jezera', [14]) > counts('lovrenska-jezera', [13]));
  });
});
