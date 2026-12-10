import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { corridorTiles, estimatePack, latToTileY, lineBounds, lonToTileX, tileBounds, tileEdgeMeters, type LngLat } from '../src/offline-spike/tiles';
import { fixtureLine } from '../src/offline-spike/fixture-route';
import { planPack, terrainPath, terrainUrl } from '../src/offline-spike/pack';

describe('F8-0 spike: tile math', () => {
  it('matches known slippy-map tiles (Triglav z12, Ljubljana z10; expected values from an independent implementation)', () => {
    assert.deepEqual([lonToTileX(13.8367, 12), latToTileY(46.3783, 12)], [2205, 1450]);
    assert.deepEqual([lonToTileX(14.5058, 10), latToTileY(46.0569, 10)], [553, 364]);
  });
  it('tileBounds contains the point that produced the tile', () => {
    const [lon, lat] = [13.8367, 46.3783], t = {z: 12, x: lonToTileX(lon, 12), y: latToTileY(lat, 12)}, b = tileBounds(t);
    assert.ok(b.west <= lon && lon < b.east && b.south < lat && lat <= b.north);
  });
  it('tile edge is about 27.8 km / 2^z at 46 degrees (spec §4.1)', () => {
    assert.ok(Math.abs(tileEdgeMeters(12, 46) - 27_800 / 4096 * 1000) < 150);
  });
  it('clamps out-of-range input instead of producing invalid tiles', () => {
    assert.equal(lonToTileX(200, 5), 31); assert.equal(latToTileY(89.9, 5), 0); assert.equal(latToTileY(-89.9, 5), 31);
  });
});

describe('F8-0 spike: corridor tiles', () => {
  const line: LngLat[] = [[13.9, 46.4], [13.95, 46.42]];
  it('covers every vertex and the middle of every segment (no gaps along the line)', () => {
    for (const z of [10, 12, 14]) {
      const keys = new Set(corridorTiles(line, 0, [z]).map(t => `${t.x}/${t.y}`));
      for (let s = 0; s <= 200; s++) {
        const lon = line[0]![0] + (line[1]![0] - line[0]![0]) * s / 200, lat = line[0]![1] + (line[1]![1] - line[0]![1]) * s / 200;
        assert.ok(keys.has(`${lonToTileX(lon, z)}/${latToTileY(lat, z)}`), `z${z} step ${s}`);
      }
    }
  });
  it('a wider buffer never loses tiles and adds them at high zoom', () => {
    const a = corridorTiles(line, 0, [14]), b = corridorTiles(line, 1500, [14]);
    assert.ok(b.length > a.length);
    const bk = new Set(b.map(t => `${t.x}/${t.y}`)); assert.ok(a.every(t => bk.has(`${t.x}/${t.y}`)));
  });
  it('has no duplicate tiles and is deterministic', () => {
    const a = corridorTiles(line, 1500, [9, 10, 11]), k = a.map(t => `${t.z}/${t.x}/${t.y}`);
    assert.equal(new Set(k).size, k.length); assert.deepEqual(corridorTiles(line, 1500, [9, 10, 11]), a);
  });
  it('rejects invalid lines, buffers and zooms', () => {
    assert.throws(() => corridorTiles([[1, 1]], 100, [10])); assert.throws(() => corridorTiles([[1, 1], [NaN, 2]], 100, [10]));
    assert.throws(() => corridorTiles(line, -1, [10])); assert.throws(() => corridorTiles(line, 1, [30])); assert.throws(() => corridorTiles([[0, 100], [1, 1]], 1, [3]));
  });
  it('real spike routes give small packs (measured counts, regression guard)', () => {
    const storzic = planPack('storzic', fixtureLine('storzic').coordinates), lovrenska = planPack('lovrenska-jezera', fixtureLine('lovrenska-jezera').coordinates);
    assert.equal(storzic.tiles.length, 8); assert.equal(lovrenska.tiles.length, 10);
    assert.equal(estimatePack(storzic.tiles, 100_000).bytes, 800_000);
    assert.deepEqual(lineBounds([[1, 2], [3, 0]]), [1, 0, 3, 2]);
  });
  it('urls and paths use z/x/y and never the OSM tile server', () => {
    const t = {z: 12, x: 2205, y: 1450};
    assert.equal(terrainPath(t), 'terrain/12/2205/1450.png');
    assert.ok(terrainUrl(t).startsWith('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2205/1450.png'));
    assert.ok(!terrainUrl(t).includes('openstreetmap'));
  });
  it('refuses zooms the terrain source does not have', () => assert.throws(() => planPack('x', line, {zooms: [16]}), /no data above/));
});
