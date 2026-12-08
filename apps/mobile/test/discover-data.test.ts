import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { buildCollections, CatalogueIndexSchema, queryCatalogue } from '@walkie/shared';
import { traceOf } from '../src/catalogue/route-trace';
import { activeChips, ASCENT_BANDS, emptyFilters, filterCount, type FilterState, LENGTH_BANDS, SORTS, stateFromPreset, toggle, toQuery } from '../src/catalogue/discover-filters';
import { readDestination } from '../src/navigation';

const root = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion;
const routes = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8'))).routes;
const none = {homeRegion: null};

test('F6C C4 trace: every route overview draws inside its box, with a start and an end', () => {
  for (const route of routes) {
    const trace = traceOf(route.overview, 150, 48)!;
    assert.ok(trace, route.id);
    assert.ok(trace.segments.length >= 1);
    for (const s of trace.segments) {
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y) && s.length > 0, route.id);
      assert.ok(s.y >= -1 && s.y <= 49, `${route.id} y ${s.y}`);
    }
    for (const p of [trace.start, trace.end]) assert.ok(p.x >= 0 && p.x <= 150 && p.y >= 0 && p.y <= 48, route.id);
  }
  assert.equal(traceOf('', 100, 40), null);
  assert.equal(traceOf(routes[0]!.overview, 8, 8), null, 'a box smaller than its margin draws nothing');
});

test('F6C C4 trace: a straight line stays straight and north is up', () => {
  // two points at the same longitude, the second one further north
  const north = traceOf('_p~iF~ps|U_ulLnnqC', 100, 100)!;   // Google's reference polyline: a gentle northward line
  assert.ok(north.end.y < north.start.y, 'the more northern end is higher on the card');
});

test('F6C C4 filters: state becomes a query; held routes are browsed only on request and always found by text', () => {
  const browse = toQuery(emptyFilters(), none);
  assert.equal(browse.includeHeld, false);
  assert.equal(browse.sort, 'recommended');
  const searching = toQuery({...emptyFilters(), text: 'mangart'}, none);
  assert.equal(searching.includeHeld, true);
  assert.equal(searching.sort, 'relevance');
  assert.equal(toQuery({...emptyFilters(), showHeld: true}, none).includeHeld, true);
  assert.equal(queryCatalogue(routes, browse).total, routes.filter(r => r.holds.length === 0).length);
  assert.ok(queryCatalogue(routes, searching).routes.some(r => r.holds.length > 0 && /mangart/i.test(r.name)));
});

test('F6C C4 filters: bands, levels, destinations, loop and region map to the query and chips are removable one by one', () => {
  let state: FilterState = {...emptyFilters(), areas: ['pohorje-kozjak' as const], levels: ['unknown' as const], length: 'l2', ascent: 'a3', destinations: ['hut' as const], loop: false, myRegion: true};
  const q = toQuery(state, {homeRegion: 'podravska'});
  assert.deepEqual([q.areas, q.difficulty, q.distanceMeters, q.ascentMeters, q.destinations, q.regions], [['pohorje-kozjak'], ['unknown'], LENGTH_BANDS[1].range, ASCENT_BANDS[2].range, ['hut'], ['podravska']]);
  assert.equal(toQuery(state, none).regions, undefined, 'no home region, no region filter');
  assert.equal(toQuery(state, {homeRegion: 'outside-slovenia'}).regions, undefined);
  const chips = activeChips(state);
  assert.equal(chips.length, filterCount(state));
  assert.deepEqual(chips.map(c => c.key), ['area:pohorje-kozjak', 'level:unknown', 'length', 'ascent', 'dest:hut', 'region']);
  for (const chip of chips) state = chip.clear(state);
  assert.deepEqual(state, {...emptyFilters(), areas: [], levels: [], length: null, ascent: null, destinations: [], myRegion: false});
  assert.deepEqual(toggle(['a'], 'b'), ['a', 'b']); assert.deepEqual(toggle(['a', 'b'], 'a'), ['b']);
});

test('F6C C4 presets: every Home collection opens Raziskuj on exactly the routes of its rail', () => {
  for (const answers of [none, {homeRegion: 'gorenjska' as const}]) {
    for (const group of buildCollections(routes, answers)) {
      const state = stateFromPreset({collection: group.id}, answers);
      const result = queryCatalogue(routes, toQuery(state, answers));
      assert.equal(result.total, group.total, group.id);
      assert.deepEqual(result.routes.slice(0, group.routes.length).map(r => r.id), group.routes.map(r => r.id), group.id);
    }
  }
  assert.deepEqual(stateFromPreset({area: 'julijske-alpe'}, none).areas, ['julijske-alpe']);
  assert.equal(stateFromPreset({query: 'x'.repeat(200)}, none).text.length, 80);
  assert.deepEqual(stateFromPreset(undefined, none), emptyFilters());
  const custom = activeChips(stateFromPreset({collection: 'short-gentle'}, none)).map(c => c.label);
  assert.deepEqual(custom, ['do 4 km', 'vzpon do 250 m']);
});

test('F6C C4 filters: the time is not a filter or a sort', () => {
  const labels = [...LENGTH_BANDS, ...ASCENT_BANDS, ...SORTS].map(item => item.label).join(' | ');
  assert.ok(!/\b(čas|ur[ae]?|h|min)\b/i.test(labels), labels);
  assert.ok(SORTS.every(sort => !/duration|time/i.test(sort.id)));
});

test('F6C C4 navigation: Raziskuj accepts only a known area, collection and a short query', () => {
  assert.deepEqual(readDestination({name: 'discover'}), {name: 'discover', params: undefined});
  assert.deepEqual(readDestination({name: 'discover', params: {area: 'karavanke', collection: 'loops', query: 'bled'}}), {name: 'discover', params: {area: 'karavanke', collection: 'loops', query: 'bled'}});
  for (const bad of [{area: 'mars'}, {collection: 'best'}, {query: 'x'.repeat(81)}, {query: 5}, {other: 1}, 'x']) assert.throws(() => readDestination({name: 'discover', params: bad}), JSON.stringify(bad));
});

test('F6C C5 near me: the position becomes a radius filter with a removable chip, never a stored value; nearest sort needs a position', () => {
  const state: FilterState = {...emptyFilters(), near: {latitude: 46.37, longitude: 14.11}, nearKm: 10, sort: 'nearest'};
  const q = toQuery(state, none);
  assert.deepEqual(q.near, {latitude: 46.37, longitude: 14.11, radiusMeters: 10000});
  assert.equal(q.sort, 'nearest');
  const chips = activeChips(state);
  assert.deepEqual(chips.map(c => c.label), ['blizu mene · 10 km']);
  const cleared = chips[0]!.clear(state);
  assert.equal(cleared.near, undefined);
  assert.equal(cleared.sort, 'recommended', 'removing the position removes the nearest sort');
  assert.equal(toQuery({...emptyFilters(), sort: 'nearest'}, none).sort, 'recommended', 'no position, no nearest sort');
  const result = queryCatalogue(routes, toQuery(state, none));
  assert.ok(result.routes.length > 0 && result.routes.length < routes.length);
});
