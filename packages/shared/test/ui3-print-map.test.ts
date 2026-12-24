import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { MAX_MAP_SHEETS, MapAreaRequestSchema, clipLine, clipRing, closeRings, cumulativeMeters, extractFeatures, inFrame, layoutSheets, lineKinds, mercatorX, metersPerUnit, overviewFrame,
  packLine, simplifyLine, tileFeatures, tileFrame, tilesInFrame, unpackLine, type LngLat, type OsmElement } from '../src/index';

// UI3 (docs/product/UI3_IZVOZ_PDF.md) AC2 and AC12, and the conversion of OpenStreetMap data (§3.2).
const line = (count: number, step: (i: number) => LngLat): LngLat[] => Array.from({length: count}, (_, i) => step(i));
const routes: Record<string, LngLat[]> = {
  'very short': line(3, i => [14 + i * 0.0001, 46.3]),
  'north-south': line(200, i => [14.1, 46.2 + i * 0.0004]),
  'east-west': line(200, i => [14.1 + i * 0.0006, 46.3]),
  loop: line(361, i => [14.2 + 0.02 * Math.cos(i * Math.PI / 180), 46.3 + 0.014 * Math.sin(i * Math.PI / 180)]),
  'there and back': [...line(100, i => [14 + i * 0.0005, 46.4 + i * 0.0002]), ...line(100, i => [14.0495 - i * 0.0005, 46.4198 - i * 0.0002])],
  'long, few vertices': [[13.8, 46.2], [14.0, 46.35], [14.05, 46.2]],
  '90 km': line(900, i => [13.6 + i * 0.0013, 46.2 + 0.05 * Math.sin(i / 40)]),
};

test('UI3 AC2/AC12: the pages together contain the whole route and every point; neighbours share a stretch', () => {
  for (const [name, route] of Object.entries(routes)) {
    // A point beside the line (a searched place that the router snapped to a road).
    const [lon, lat] = route[Math.floor(route.length / 2)]!, aside: LngLat = [lon + 0.002, lat + 0.002];
    const {sheets, reducedScale} = layoutSheets(route, [route[0]!, aside, route.at(-1)!]);
    assert.ok(sheets.length >= 1 && sheets.length <= MAX_MAP_SHEETS, name);
    for (const point of [...route, aside]) assert.ok(sheets.some(sheet => inFrame(sheet.frame, point)), `${name}: ${point} is outside every page`);
    assert.equal(sheets[0]!.fromMeters, 0, name);
    assert.ok(Math.abs(sheets.at(-1)!.toMeters - cumulativeMeters(route).at(-1)!) <= 1, name);
    sheets.slice(1).forEach((sheet, i) => assert.ok(sheet.fromMeters < sheets[i]!.toMeters, `${name}: page ${i + 2} does not overlap page ${i + 1}`));
    if (!reducedScale) assert.ok(sheets.every(sheet => sheet.scale <= 25_000), name);
    const overview = overviewFrame(route, [aside], 182, 100);
    assert.ok([...route, aside].every(point => inFrame(overview, point)), `${name}: overview`);
  }
});
test('UI3 AC12: the printed size matches the stated scale; a smaller scale is used only at the page limit and is reported', () => {
  for (const route of [routes['north-south']!, routes.loop!]) for (const sheet of layoutSheets(route).sheets) {
    const meters = (mercatorX(sheet.frame.east) - mercatorX(sheet.frame.west)) * metersPerUnit(46.24);
    assert.ok(Math.abs(meters / (sheet.widthMm / 1000) / sheet.scale - 1) < 0.005, `${meters} m on ${sheet.widthMm} mm is not 1:${sheet.scale}`);
  }
  assert.equal(layoutSheets(routes['very short']!).sheets[0]!.scale, 10_000);
  const long = layoutSheets(routes['90 km']!);
  assert.equal(long.reducedScale, true); assert.ok(long.sheets.every(sheet => sheet.scale > 25_000));
  assert.deepEqual(layoutSheets([[14, 46]]).sheets, []);
});
test('UI3 §3.3: every catalogue route fits on at most three pages at 1:25 000 or larger', () => {
  const root = join(__dirname, '../../../catalogue/v1'), version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion as string, pages: Record<number, number> = {};
  for (const file of readdirSync(join(root, version, 'routes'))) {
    const route = (JSON.parse(readFileSync(join(root, version, 'routes', file), 'utf8')).geometry.coordinates as number[][]).map((c): LngLat => [c[0]!, c[1]!]);
    const {sheets, reducedScale} = layoutSheets(route);
    assert.equal(reducedScale, false, file); pages[sheets.length] = (pages[sheets.length] ?? 0) + 1;
    assert.ok(route.every(point => sheets.some(sheet => inFrame(sheet.frame, point))), file);
  }
  assert.deepEqual(pages, {1: 101, 2: 16, 3: 1});
});

test('UI3: the request accepts only an area in Slovenia and a limited picture; a route cannot be sent with it', () => {
  const valid = {west: 13.6, south: 46.2, east: 13.7, north: 46.3, width: 1520, height: 1920, features: true};
  assert.equal(MapAreaRequestSchema.safeParse(valid).success, true);
  for (const bad of [{...valid, west: 10}, {...valid, east: 13.5}, {...valid, width: 5000}, {...valid, width: 2400, height: 2400}, {...valid, width: 10.5}, {...valid, north: Number.NaN}, {...valid, route: []}, {...valid, features: undefined}])
    assert.equal(MapAreaRequestSchema.safeParse(bad).success, false, JSON.stringify(bad));
});

const at = (lon: number, lat: number) => ({lon, lat});
const way = (id: number, tags: Record<string, string>, points: [number, number][]): OsmElement => ({type: 'way', id, tags, geometry: points.map(([lon, lat]) => at(lon, lat))});
test('UI3 AC11: OpenStreetMap ways become separate kinds; a path in a hiking route is a marked trail', () => {
  assert.deepEqual(lineKinds({highway: 'path'}, true), ['trail']); assert.deepEqual(lineKinds({highway: 'path'}, false), ['path']);
  assert.deepEqual(lineKinds({highway: 'track'}, true), ['track', 'marked']); assert.deepEqual(lineKinds({highway: 'track'}, false), ['track']);
  assert.deepEqual(lineKinds({highway: 'residential'}, false), ['road']); assert.deepEqual(lineKinds({highway: 'via_ferrata'}, true), ['ferrata']);
  assert.deepEqual(lineKinds({highway: 'footway', footway: 'sidewalk'}, false), []); assert.deepEqual(lineKinds({highway: 'proposed'}, false), []);
  assert.deepEqual(lineKinds({waterway: 'stream', tunnel: 'culvert'}, false), []);

  const raw = extractFeatures([
    way(1, {highway: 'path'}, [[14, 46], [14.01, 46]]), way(2, {highway: 'path'}, [[14, 46], [14, 46.01]]),
    {type: 'relation', id: 9, tags: {type: 'route', route: 'hiking'}, members: [{type: 'way', ref: 1}]},
    {type: 'node', id: 3, lon: 14, lat: 46, tags: {information: 'guidepost', name: 'Apartma & Sobe'}},
    {type: 'node', id: 4, lon: 14, lat: 46, tags: {place: 'village', name: 'Drežnica'}}, {type: 'node', id: 5, lon: 14, lat: 46, tags: {place: 'hamlet'}},
    {type: 'node', id: 6, lon: 14, lat: 46, tags: {amenity: 'parking', access: 'private'}},
    way(1, {highway: 'path'}, [[14, 46], [14.01, 46]]), // the same element twice
  ]);
  assert.deepEqual(raw.lines.map(item => item.kind), ['trail', 'path']);
  assert.deepEqual(raw.points.map(({kind, name}) => [kind, name]), [['signpost', null], ['village', 'Drežnica']]); // business names on signposts are not shown
});
test('UI3: forests keep their clearings; outlines that do not close are left out, not repaired', () => {
  const outer: LngLat[] = [[0, 0], [4, 0], [4, 4]], rest: LngLat[] = [[0, 0], [0, 4], [4, 4]], hole: LngLat[] = [[1, 1], [2, 1], [2, 2], [1, 1]];
  assert.equal(closeRings([outer, rest, hole]).length, 2);
  assert.deepEqual(closeRings([outer]), []);
});
test('UI3: cutting into tiles loses nothing and joins exactly at the border', () => {
  assert.deepEqual(clipLine([[-1, 0.5], [2, 0.5]], [0, 0, 1, 1]), [[[0, 0.5], [1, 0.5]]]);
  assert.equal(clipLine([[0.2, 0.5], [2, 0.5], [2, 0.7], [0.2, 0.7]], [0, 0, 1, 1]).length, 2);
  assert.deepEqual(clipLine([[2, 2], [3, 3]], [0, 0, 1, 1]), []);
  const ring = clipRing([[-1, -1], [3, -1], [3, 3], [-1, 3]], [0, 0, 1, 1]);
  assert.deepEqual([Math.min(...ring.map(p => p[0])), Math.max(...ring.map(p => p[0])), Math.min(...ring.map(p => p[1])), Math.max(...ring.map(p => p[1]))], [0, 1, 0, 1]);

  const frame = {west: 13.6, south: 46.24, east: 13.72, north: 46.3}, tiles = tilesInFrame(frame, 13);
  const path: LngLat[] = [[13.61, 46.25], [13.71, 46.29]], cut = tileFeatures({lines: [{kind: 'trail', line: path}], areas: [], points: []}, tiles);
  const pieces = [...cut.values()].flatMap(tile => tile.lines.trail ?? []).map(unpackLine), length = (l: readonly LngLat[]) => cumulativeMeters(l).at(-1)!;
  assert.ok(pieces.length > 1); assert.ok(Math.abs(pieces.reduce((sum, piece) => sum + length(piece), 0) - length(path)) < 5);
  for (const [key, tile] of cut) { const [x, y] = key.split('/').map(Number), box = tileFrame({x: x!, y: y!}, 13);
    for (const point of (tile.lines.trail ?? []).flatMap(unpackLine)) assert.ok(point[0] >= box.west - 2e-5 && point[0] <= box.east + 2e-5 && point[1] >= box.south - 2e-5 && point[1] <= box.north + 2e-5); }
});
test('UI3: simplified lines stay within the tolerance and keep their ends; packing keeps metre accuracy', () => {
  const wavy = line(20000, i => [14 + i * 1e-6, 46 + 1e-6 * Math.sin(i / 50)]), short = simplifyLine(wavy, 1.5);
  assert.ok(short.length < 50); assert.deepEqual([short[0], short.at(-1)], [wavy[0], wavy.at(-1)]);
  const zigzag = line(50, i => [14 + i * 1e-4, 46 + (i % 2) * 1e-4]);
  assert.equal(simplifyLine(zigzag, 1.5).length, 50); // real hairpins stay
  unpackLine(packLine(zigzag)).forEach((point, i) => assert.ok(Math.abs(point[0] - zigzag[i]![0]) < 6e-6 && Math.abs(point[1] - zigzag[i]![1]) < 6e-6));
});
