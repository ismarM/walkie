import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { test } from 'node:test';
import request from 'supertest';
import { FEATURE_TILE_ZOOM, MapAreaResponseSchema, emptyFeatures, tilesInFrame, type MapAreaRequest, type MapAreaResponse, type MapFeatures } from '@walkie/shared';
import { createApp } from '../src/app';
import { fetchMapElements, mapFeaturesQuery, parseOverpass } from '../src/print-map/overpass';
import { decodeRgbPng, encodePalettePng } from '../src/print-map/png';
import { createHeightTiles, drawRelief, type HeightTiles } from '../src/print-map/relief';
import { createMapArea, namesInFrame, preparedTiles, type MapArea, type PreparedTiles } from '../src/print-map/service';

// UI3 AC7 and AC13 (docs/product/UI3_IZVOZ_PDF.md §6). External services are always replaced.
const area: MapAreaRequest = {west: 13.61, south: 46.25, east: 13.65, north: 46.28, width: 320, height: 340, features: true};
const chunk = (type: string, body: Buffer) => { const out = Buffer.alloc(body.length + 12); out.writeUInt32BE(body.length, 0); out.write(type, 4, 'latin1'); body.copy(out, 8); out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length); return out; };
/** An RGB tile whose rows use all five PNG filters. */
function rgbPng(size: number, height: (x: number, y: number) => number) {
  const stride = size * 3, plain = Buffer.alloc(stride * size), raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const value = height(x, y) + 32768; plain.set([value >> 8, value & 255, Math.floor(value % 1 * 256)], y * stride + x * 3); }
  for (let y = 0; y < size; y++) { const filter = y % 5; raw[y * (stride + 1)] = filter;
    for (let i = 0; i < stride; i++) {
      const a = i >= 3 ? plain[y * stride + i - 3]! : 0, b = y ? plain[(y - 1) * stride + i]! : 0, c = y && i >= 3 ? plain[(y - 1) * stride + i - 3]! : 0, p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      raw[y * (stride + 1) + 1 + i] = plain[y * stride + i]! - [0, a, b, (a + b) >> 1, paeth][filter]!;
    } }
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 2;
  return {file: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]), plain};
}
const slope: HeightTiles = async (_z, x) => Float32Array.from({length: 256 * 256}, (_, i) => (x % 8) * 256 + i % 256 + 500);
const features = (name: string): MapFeatures => ({...emptyFeatures(), points: [['village', 1361000, 4626000, name]]});
const none: PreparedTiles = {has: () => false, load: async () => { throw new Error('none'); }};
const all: PreparedTiles = {has: () => true, load: async key => features(key)};
const forbidden = async (): Promise<never> => { throw new Error('Overpass must not be called'); };

test('AC7: height tiles with every PNG filter are read exactly; damaged ones are rejected', () => {
  const {file, plain} = rgbPng(16, (x, y) => x * 37.5 + y * 11.25);
  assert.deepEqual(decodeRgbPng(file).rgb, plain);
  for (const broken of [Buffer.from('<html>'), file.subarray(0, 60), Buffer.concat([file.subarray(0, 8)])]) assert.throws(() => decodeRgbPng(broken));
  const palette = Buffer.from(file); palette[8 + 8 + 9] = 3; assert.throws(() => decodeRgbPng(palette), /png_format/);
});
test('AC7: the relief has contour lines at whole intervals and labels only on them', async () => {
  const frame = {west: area.west, south: area.south, east: area.east, north: area.north}, relief = await drawRelief(frame, 800, 850, slope);
  const file = Buffer.from(relief.png, 'base64');
  assert.deepEqual([file.readUInt32BE(16), file.readUInt32BE(20), file[24], file[25]], [800, 850, 8, 3]); // size, 8 bits, palette
  assert.equal(relief.contourMeters, 20); assert.ok(relief.labels.length > 0);
  for (const [lon, lat, meters] of relief.labels) { assert.equal(meters % 100, 0); assert.ok(lon > area.west && lon < area.east && lat > area.south && lat < area.north); }
  assert.ok(encodePalettePng(new Uint8Array(4), 2, 2, [[0, 0, 0, 0]]).length > 50);
});
test('AC7: a broken or missing height tile is retried once; then the map comes without relief, never with invented heights', async () => {
  const good = rgbPng(256, () => 700).file;
  let calls = 0;
  const flaky = createHeightTiles((async () => { calls++; return new Response(calls === 1 ? 'broken' : new Uint8Array(good)); }) as typeof fetch);
  assert.equal((await flaky(14, 1, 1, new AbortController().signal))[0], 700); assert.equal(calls, 2);
  await flaky(14, 1, 1, new AbortController().signal); assert.equal(calls, 2); // cached
  const down = createMapArea({prepared: all, fetchTiles: forbidden, heights: createHeightTiles((async () => new Response('', {status: 500})) as typeof fetch)});
  const result = await down(area);
  assert.equal(result.relief, null); assert.ok(result.features);
});
test('AC7: relief that does not arrive in time is given up', async () => {
  const slow: HeightTiles = (_z, _x, _y, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('timeout'))));
  await assert.rejects(drawRelief(area, 100, 100, slow, 20), /timeout/);
});

test('AC13: prepared tiles are used without asking Overpass; a damaged file falls back to it', async () => {
  assert.equal((await createMapArea({prepared: all, fetchTiles: forbidden, heights: slope})(area)).features!.points.length, tilesInFrame(area, FEATURE_TILE_ZOOM).length);
  let asked = 0;
  const damaged = createMapArea({prepared: {has: () => true, load: async () => { throw new Error('damaged'); }}, heights: slope,
    fetchTiles: async tiles => { asked += tiles.length; return new Map(tiles.map(tile => [`${tile.x}/${tile.y}`, features('x')])); }});
  assert.ok((await damaged(area)).features); assert.ok(asked > 0);
  const stored = preparedTiles();
  assert.equal(stored.has('4405/2905'), true); assert.ok((await stored.load('4405/2905')).lines.trail!.length > 0); // Drežnica – Krn
  assert.equal(preparedTiles(mkdtempSync(join(tmpdir(), 'walkie-'))).has('4405/2905'), false);
});
test('AC7: areas outside the catalogue are fetched once and cached; a hole in the answer means no roads at all', async () => {
  let calls = 0, time = 0;
  const service = createMapArea({prepared: none, heights: slope, clock: () => time, cacheTtlMs: 1000, fetchTiles: async tiles => { calls++; await Promise.resolve(); return new Map(tiles.map(tile => [`${tile.x}/${tile.y}`, features('x')])); }});
  await Promise.all([service(area), service(area)]); await service(area); assert.equal(calls, 1);
  time = 2000; await service(area); assert.equal(calls, 2);
  const partial = createMapArea({prepared: none, heights: slope, fetchTiles: async tiles => new Map([[`${tiles[0]!.x}/${tiles[0]!.y}`, features('x')]])});
  assert.equal((await partial(area)).features, null);
  const failing = await createMapArea({prepared: none, heights: slope, fetchTiles: async () => { throw new Error('http_504'); }})(area);
  assert.equal(failing.features, null); assert.ok(failing.relief);
  assert.equal((await createMapArea({prepared: none, heights: slope, fetchTiles: forbidden})({...area, features: false})).features, null);
  assert.equal((await createMapArea({prepared: all, heights: slope, fetchTiles: forbidden})({...area, west: 13.3, east: 14.3, south: 46, north: 46.5})).features, null); // too large
});
test('AC7: Overpass servers are tried in turn; an early stop or an error is a failure, and only the area is sent', async () => {
  const bodies: string[] = [], tiles = tilesInFrame(area, FEATURE_TILE_ZOOM), ok = JSON.stringify({elements: [{type: 'node', id: 1, lat: 46.26, lon: 13.62, tags: {information: 'guidepost'}}, {type: 'nonsense'}]});
  const fetcher = (async (url: string, init: RequestInit) => { bodies.push(String(init.body)); return url.includes('first') ? new Response('busy', {status: 504}) : new Response(ok); }) as typeof fetch;
  const {elements} = await fetchMapElements(tiles, {fetcher, endpoints: ['https://first.test', 'https://second.test']});
  assert.equal(elements.length, 1); assert.equal(bodies.length, 2);
  assert.match(new URLSearchParams(bodies[0]).get('data')!, /^\[out:json\]\[timeout:25\]\[bbox:46\.\d+,13\.\d+,46\.\d+,13\.\d+\];/);
  await assert.rejects(fetchMapElements(tiles, {fetcher, endpoints: ['https://first.test']}), /http_504/);
  const elsewhere = (async (url: string, init: RequestInit) => url.includes('first') ? new Response(JSON.stringify({elements: []})) : fetcher(url, init)) as typeof fetch;
  assert.deepEqual((await fetchMapElements(tiles, {fetcher: elsewhere, endpoints: ['https://first.test', 'https://second.test']})).elements, elements);
  await assert.rejects(fetchMapElements(tiles, {fetcher: elsewhere, endpoints: ['https://first.test']}), /empty/);
  assert.throws(() => parseOverpass(JSON.stringify({remark: 'runtime error: Query timed out', elements: []})), /incomplete/);
  assert.throws(() => parseOverpass('<html>')); assert.ok(!mapFeaturesQuery(area).includes('undefined'));
});
test('names come from the place list, inside the area only', () => {
  const names = namesInFrame(area);
  assert.ok(names.some(item => item.name === 'Bivak na Črniku nad Drežnico' && item.kind === 'hut'));
  assert.ok(names.every(item => item.latitude >= area.south && item.latitude <= area.north && item.longitude >= area.west && item.longitude <= area.east));
});

const appWith = (mapArea: MapArea, perMinute?: number) => createApp(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, mapArea, perMinute);
test('AC7: POST /api/hikes/map-area validates, limits requests per client and returns the documented shape', async () => {
  const seen: unknown[] = [], answer: MapAreaResponse = {relief: null, features: emptyFeatures(), names: []};
  const app = appWith(async input => { seen.push(input); return answer; }, 2);
  for (const bad of [{}, {...area, west: 1}, {...area, route: {type: 'LineString', coordinates: []}}, {...area, name: 'Moj pohod'}])
    assert.equal((await request(app).post('/api/hikes/map-area').send(bad)).body.error.code, 'INVALID_REQUEST');
  assert.equal((await request(app).post('/api/hikes/map-area').send({...area, padding: 'x'.repeat(2000)})).status, 413);
  assert.equal(seen.length, 0);
  const good = await request(app).post('/api/hikes/map-area').send(area);
  assert.equal(good.status, 200); assert.ok(MapAreaResponseSchema.safeParse(good.body).success); assert.deepEqual(seen, [area]);
  await request(app).post('/api/hikes/map-area').send(area);
  const limited = await request(app).post('/api/hikes/map-area').send(area);
  assert.equal(limited.status, 429); assert.equal(limited.body.error.code, 'MAP_RATE_LIMITED'); assert.ok(Number(limited.headers['retry-after']) >= 1);
});
