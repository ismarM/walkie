import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CatalogueIndexSchema, homeRoutes, listedCatalogueRoute, listedPhotoRoute, type RouteFilters } from '@walkie/shared';
import { traceOf } from '../src/catalogue/route-trace';
import { activeChips, NO_FILTERS, toggle } from '../src/catalogue/discover-filters';
import { figuresLine } from '../src/my-routes/format';
import { allRoutesStrings as t } from '../src/strings';
import { readDestination } from '../src/navigation';

const root = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion;
const routes = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8'))).routes;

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

test('UI4 §3.1 chips: one per active filter, each clears only itself', () => {
  let filters: RouteFilters = {areas: ['pohorje-kozjak', 'julijske-alpe'], levels: ['unknown'], length: 'l2', ascent: 'a3'};
  const chips = activeChips(filters);
  assert.deepEqual(chips.map(chip => chip.label), ['Pohorje in Kozjak', 'Julijske Alpe', '5–10 km', 'Neocenjena', 'vzpon 700–1200 m']);
  assert.deepEqual(chips[0]!.clear(filters).areas, ['julijske-alpe']);
  for (const chip of chips) filters = chip.clear(filters);
  assert.deepEqual(filters, NO_FILTERS);
  assert.deepEqual(activeChips(NO_FILTERS), []);
  assert.deepEqual(toggle(['a'], 'b'), ['a', 'b']); assert.deepEqual(toggle(['a', 'b'], 'a'), ['b']);
});

test('UI4 §3.2 figures: unknown values are left out, a published range stays a range', () => {
  const line = (id: string) => figuresLine(listedPhotoRoute(homeRoutes.find(route => route.id === id)!));
  assert.equal(line('piramida').text, '≈ 15–30 min');
  assert.equal(line('storzic').text, '3,5 km · ↑ 1.010 m · ≈ 2 h 45 min');
  assert.equal(figuresLine(listedCatalogueRoute(routes.find(route => route.id === 'osm-r2122851')!)).text, '7,0 km · ↑ 140 m · ≈ 1 h 50 min');
  const flat = routes.find(route => route.ascentMeters === null)!;
  assert.match(figuresLine(listedCatalogueRoute(flat)).text, /^\d+,\d km$/);
});

test('UI4 counts: Slovenian forms, and an empty result is not a number', () => {
  assert.deepEqual([0, 1, 2, 5, 101].map(t.apply), ['Ni poti', 'Pokaži 1 pot', 'Pokaži 2 poti', 'Pokaži 5 poti', 'Pokaži 101 pot']);
  assert.equal(t.away(0), 'manj kot 1 km od tebe'); assert.equal(t.away(12), '12 km od tebe');
});

test('UI4 navigation: "Vse poti" opens plainly or for a search, and nothing else', () => {
  assert.deepEqual(readDestination({name: 'discover'}), {name: 'discover', params: undefined});
  assert.deepEqual(readDestination({name: 'discover', params: {search: true}}), {name: 'discover', params: {search: true}});
  for (const bad of [{search: false}, {search: 'bled'}, {area: 'karavanke'}, {search: true, other: 1}, {}, 'x']) assert.throws(() => readDestination({name: 'discover', params: bad}), JSON.stringify(bad));
});
