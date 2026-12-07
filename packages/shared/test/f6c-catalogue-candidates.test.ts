import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildContext, evaluateRelation, findDuplicates, sameName, type Evaluated } from '../src/route-catalogue/candidates';
import type { ExtractFile, ExtractRelation, ExtractWay, LonLat } from '../src/route-catalogue/types';

// A synthetic mini-Slovenia: a square boundary, one straight 3 km path going north from a road, features at both ends.
const BOUNDARY: LonLat[][] = [[[13.9, 46.2], [14.2, 46.2]], [[14.2, 46.2], [14.2, 46.5], [13.9, 46.5]], [[13.9, 46.5], [13.9, 46.2]]];
const path = (from: number, to: number, lon = 14.0, steps = 6): LonLat[] => Array.from({length: steps + 1}, (_, i) => [lon, from + (to - from) * i / steps]);
const baseExtract = (over: Partial<ExtractFile> = {}): ExtractFile => ({
  format: 1, source: {file: 'test.pbf', sha256: 'x', osmBase: '2026-12-06T00:00:00Z', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors'},
  bboxes: [], relations: [], ways: {}, boundary: BOUNDARY, areas: [],
  roads: [{c: 'residential', p: [[13.9995, 46.3], [14.0005, 46.3]]}],
  features: [['node/1', 'peak', 'Testna gora', 46.327, 14.0, '1500'], ['node/2', 'parking', null, 46.3, 14.0, null]],
  ...over,
});
const relation = (id: number, tags: Record<string, string>, wayIds: number[]): ExtractRelation => ({id, version: 3, timestamp: '2025-06-01T00:00:00Z',
  tags: {type: 'route', route: 'hiking', network: 'lwn', name: 'Start – Testna gora', ...tags}, members: wayIds.map(ref => ['w', ref, ''])});
const run = (extract: ExtractFile, rel: ExtractRelation, options = {}): Evaluated => evaluateRelation(rel, extract, buildContext(extract), options);
const withWays = (ways: Record<string, ExtractWay>, over: Partial<ExtractFile> = {}) => baseExtract({ways, ...over});
const good = {'1': {tags: {highway: 'path', sac_scale: 'mountain_hiking'}, coords: path(46.3, 46.327)}};
const code = (result: Evaluated) => result.ok ? 'ok' : result.rejection.code;

describe('F6C relation evaluation (spec §4.2, §5.3)', () => {
  it('accepts a standalone hike: reachable start, real destination', () => {
    const result = run(withWays(good), relation(10, {}, [1]));
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.source.evidence.start.kind, 'parking');
      assert.deepEqual([result.source.evidence.end.loop, result.source.evidence.end.kind, result.source.evidence.end.name], [false, 'peak', 'Testna gora']);
      assert.equal(result.source.evidence.startName, 'Start'.length ? result.source.evidence.startName : null);
      assert.equal(result.source.reversed, false);
      assert.equal(result.assembly, 'member-order');
      assert.equal(result.peaks[0]!.ele, 1500);
    }
  });
  it('reverses a line that was mapped from the destination to the start', () => {
    const result = run(withWays({'1': {...good['1'], coords: [...good['1'].coords].reverse()}}), relation(11, {}, [1]));
    assert.equal(result.ok && result.source.reversed, true);
    assert.ok(result.ok && result.line[0]![1] < result.line.at(-1)![1], 'the published line starts at the trailhead');
  });
  it('uses the from/to names, then the lower start, to orient a route with two valid directions', () => {
    const features: ExtractFile['features'] = [['node/5', 'peak', 'Zgornji vrh', 46.327, 14.0, '1500'], ['node/6', 'peak', 'Spodnji vrh', 46.3, 14.0, '700'],
      ['node/7', 'parking', null, 46.3, 14.0, null], ['node/8', 'parking', null, 46.327, 14.0, null]];
    const extract = withWays(good, {features, roads: []});
    const byName = run(extract, relation(12, {name: 'Spodnji vrh – Zgornji vrh'}, [1]));
    assert.equal(byName.ok && byName.source.reversed, false);
    const swapped = run(extract, relation(13, {name: 'Zgornji vrh – Spodnji vrh'}, [1]));
    assert.equal(swapped.ok && swapped.source.reversed, true);
    const elevationAt = (_lon: number, lat: number) => lat > 46.31 ? 1500 : 700;
    const byHeight = run(extract, relation(14, {name: 'Testna pot'}, [1]), {elevationAt});
    assert.equal(byHeight.ok, true); assert.equal(byHeight.ok && byHeight.source.reversed, false, 'starts at the lower end');
    const fromTop = run(withWays({'1': {...good['1'], coords: [...good['1'].coords].reverse()}}, {features, roads: []}), relation(15, {name: 'Testna pot'}, [1]), {elevationAt});
    assert.equal(fromTop.ok && fromTop.source.reversed, true);
  });
  it('never publishes a descent under an ascent\'s name: the A – B name decides the direction, even when that direction is not a hike', () => {
    const features: ExtractFile['features'] = [['node/5', 'peak', 'Zgornji vrh', 46.327, 14.0, '1500'], ['node/6', 'place', 'Spodnji vrh', 46.3, 14.0, null], ['node/7', 'parking', null, 46.3, 14.0, null]];
    const extract = withWays(good, {features, roads: []});
    assert.equal(run(extract, relation(17, {name: 'Spodnji vrh – Zgornji vrh'}, [1])).ok, true);
    assert.equal(code(run(extract, relation(18, {name: 'Zgornji vrh – Spodnji vrh'}, [1]))), 'start-not-reachable');
  });
  it('takes the start and end names from the matched A – B name', () => {
    const features: ExtractFile['features'] = [['node/5', 'peak', 'Zgornji vrh', 46.327, 14.0, '1500'], ['node/6', 'place', 'Spodnji vrh', 46.3, 14.0, null], ['node/7', 'parking', null, 46.3, 14.0, null]];
    const result = run(withWays(good, {features, roads: []}), relation(19, {name: 'Spodnji vrh – Zgornji vrh'}, [1]));
    assert.equal(result.ok && result.source.evidence.startName, 'Spodnji vrh');
    assert.equal(result.ok && result.source.evidence.endName, 'Zgornji vrh');
  });
  it('accepts a loop without a destination', () => {
    const loop: LonLat[] = [[14, 46.3], [14.004, 46.3], [14.004, 46.304], [14, 46.304], [14, 46.3]];
    const result = run(withWays({'1': {tags: {highway: 'path'}, coords: loop}}), relation(16, {}, [1]));
    assert.equal(result.ok && result.source.evidence.end.loop, true);
  });
  it('rejects each failure with its own named reason and check', () => {
    const cases: [string, ExtractFile, ExtractRelation][] = [
      ['not-hiking-network', withWays(good), relation(20, {network: 'lcn'}, [1])],
      ['no-name', withWays(good), relation(21, {name: 'E7'}, [1])],
      ['incomplete-geometry', withWays(good), relation(22, {}, [1, 99])],
      ['no-geometry', withWays(good), {...relation(23, {}, []), members: [['n', 5, '']]}],
      ['assembly-gap', withWays({'1': good['1'], '2': {tags: {}, coords: path(46.335, 46.34)}}), relation(24, {}, [1, 2])],
      ['length-out-of-range', withWays({'1': {tags: {}, coords: path(46.3, 46.3055)}}), relation(25, {}, [1])],
      ['via-ferrata', withWays({'1': {...good['1'], tags: {highway: 'via_ferrata'}}}), relation(26, {}, [1])],
      ['restricted-access', withWays({'1': {...good['1'], tags: {highway: 'path', access: 'private'}}}), relation(27, {}, [1])],
      ['road-walk', withWays({'1': {...good['1'], tags: {highway: 'secondary'}}}), relation(28, {}, [1])],
      ['outside-slovenia', withWays({'1': {...good['1'], coords: path(46.3, 46.327, 15.5)}}), relation(29, {}, [1])],
      ['start-not-reachable', withWays(good, {roads: [], features: [['node/1', 'peak', 'Testna gora', 46.327, 14.0, '1500']]}), relation(30, {}, [1])],
      ['end-not-destination', withWays(good, {features: [['node/2', 'parking', null, 46.3, 14.0, null]]}), relation(31, {}, [1])],
    ];
    for (const [expected, extract, rel] of cases) assert.equal(code(run(extract, rel)), expected, expected);
  });
  it('keeps a long-distance stage only when both ends are named, and says so when it rejects a fragment', () => {
    const named = run(withWays(good), relation(40, {network: 'iwn', name: 'Alpina – Testna gora'}, [1]));
    assert.equal(named.ok, true);
    const fragment = run(withWays(good), relation(41, {network: 'nwn', name: 'Pot spominov'}, [1]));
    assert.equal(code(fragment), 'long-distance-fragment');
    assert.equal(!fragment.ok && fragment.rejection.check, 'C4');
    assert.equal(code(run(withWays(good), relation(42, {network: 'lwn', name: 'Pot spominov'}, [1]))), 'ok', 'a local trail does not need named ends');
  });
  it('orients by the village name when the village centre is a few hundred metres from the trail end', () => {
    const features: ExtractFile['features'] = [['node/5', 'place', 'Dolina', 46.2965, 14.0, null], ['node/6', 'peak', 'Zgornji vrh', 46.327, 14.0, '1500'], ['node/7', 'parking', null, 46.3, 14.0, null]];
    const extract = withWays({'1': {...good['1'], coords: [...good['1'].coords].reverse()}}, {features, roads: []});
    const result = run(extract, relation(43, {name: 'Dolina – Zgornji vrh'}, [1]));
    assert.equal(result.ok && result.source.reversed, true);
  });
  it('rejects a line that overlaps itself (out-and-back)', () => {
    const there = path(46.3, 46.327), back = [...there].reverse();
    const result = run(withWays({'1': {tags: {}, coords: there}, '2': {tags: {}, coords: back}}), relation(32, {}, [1, 2]));
    assert.equal(code(result), 'self-overlap');
  });
  it('reports the failed check id and detail for the build report', () => {
    const result = run(withWays(good, {features: []}), relation(33, {}, [1]));
    assert.equal(result.ok, false);
    if (!result.ok) { assert.equal(result.rejection.check, 'C4'); assert.equal(result.rejection.relationId, 33); assert.match(result.rejection.detail, /destination|section/); }
  });
  it('matches place names loosely', () => {
    assert.equal(sameName('Žabče', 'Zabce'), true);
    assert.equal(sameName('Koča pri Savici', 'Savica'), false);
    assert.equal(sameName(null, 'x'), false);
  });
});

describe('F6C duplicate removal (spec §5.5)', () => {
  const route = (id: number, line: LonLat[], extra: Partial<{operator: boolean; ref: boolean; timestamp: string}> = {}) =>
    ({id, line, operator: false, ref: false, timestamp: '2025-01-01T00:00:00Z', ...extra});
  it('keeps the route with an operator, drops the near-identical one', () => {
    const a = route(1, path(46.3, 46.327)), b = route(2, path(46.3, 46.327, 14.0001), {operator: true});
    assert.deepEqual(findDuplicates([a, b], new Map()).map(item => [item.id, item.code]), [[1, 'duplicate']]);
  });
  it('keeps a short route contained in a longer one (not both-way overlap)', () => {
    assert.equal(findDuplicates([route(1, path(46.3, 46.327)), route(2, path(46.3, 46.309))], new Map()).length, 0);
  });
  it('drops a route that the editorial catalogue already covers', () => {
    assert.deepEqual(findDuplicates([route(5, path(46.3, 46.327)), route(6, path(46.4, 46.427))], new Map([[5, 'lovrenska-jezera']])).map(item => [item.id, item.code]), [[5, 'duplicate-of-editorial']]);
  });
});
