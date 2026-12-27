import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { homeRoutes } from '../src/catalogue';
import { AREA_VIEWS, emptyAnswers, offeredAreas } from '../src/hiker-profile';
import { areasOf, ASCENT_BANDS, LENGTH_BANDS, listedCatalogueRoute, listedPhotoRoute, listRoutes, metersToStart, NO_FILTERS, queryRoutes, rankRoutes, suggestRoutes, type RouteFilters, type RouteListQuery } from '../src/route-catalogue/listed-routes';
import { CatalogueIndexSchema, RouteDetailSchema } from '../src/route-catalogue/schema';
import { buildCatalogueTrailRoute, trailCopyOf } from '../src/trail-plan';

const ROOT = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).catalogueVersion as string;
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'index.json'), 'utf8')));
const all = listRoutes(homeRoutes, index.routes);
const held = index.routes.filter(route => route.holds.length > 0), open = index.routes.filter(route => route.holds.length === 0);
const none = emptyAnswers();
const query = (over: Partial<Omit<RouteListQuery, 'filters'>> & {filters?: Partial<RouteFilters>} = {}): RouteListQuery =>
  ({text: '', near: null, showHeld: false, ...over, filters: {...NO_FILTERS, ...over.filters}});
const run = (over: Parameters<typeof query>[0] = {}, answers = none) => queryRoutes(all, query(over), answers);
const ids = (items: readonly {id: string}[]) => items.map(item => item.id);
const sorted = (items: readonly {id: string}[]) => ids(items).sort();
const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

describe('UI4 list items', () => {
  it('AC1 every route is found by its name, without č/š/ž and in capitals', () => {
    assert.equal(all.length, index.routes.length + homeRoutes.length);
    for (const item of all) for (const text of [item.name, plain(item.name)]) assert.ok(ids(run({text}).routes).includes(item.id), text);
  });
  it('AC1 photo routes are also found by region, area and itinerary; the best name match comes first', () => {
    for (const [text, id] of [['blejski kot', 'ojstrica'], ['kamnisko savinjske', 'storzic'], ['skarjev rob', 'storzic'], ['velika zaka', 'ojstrica']] as const) assert.ok(ids(run({text}).routes).includes(id), text);
    assert.equal(run({text: 'lovrenska jezera'}).routes[0]!.id, 'lovrenska-jezera');
    assert.deepEqual(run({text: 'zzzzqqqq'}).routes, []);
  });
  it('AC3 unknown values stay null; a photo route without a verified trail keeps its published time (UI5 §4)', () => {
    const photo = Object.fromEntries(homeRoutes.map(route => [route.id, listedPhotoRoute(route)]));
    assert.deepEqual([photo.piramida!.distanceMeters, photo.piramida!.ascentMeters, photo.piramida!.walkingSeconds, photo.piramida!.walkingUpperSeconds], [null, null, 900, 1800]);
    assert.equal(photo.ojstrica!.start, null);
    assert.deepEqual([photo.storzic!.distanceMeters, photo.storzic!.ascentMeters, photo.storzic!.walkingSeconds], [3539, 1010, 9900]);
    const flat = index.routes.filter(route => route.ascentMeters === null);
    assert.ok(flat.length > 0);
    for (const route of flat) assert.equal(listedCatalogueRoute(route).walkingSeconds, null);
  });
  it('AC4 the time is the one "Priprava" calculates: one way, standard pace, for every catalogue route', () => {
    let timed = 0;
    for (const route of index.routes) {
      const detail = RouteDetailSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'routes', `${route.id}.json`), 'utf8')));
      const built = buildCatalogueTrailRoute({copy: trailCopyOf(detail, version, '2026-12-25T00:00:00.000Z'), direction: 'one-way', stops: []});
      assert.ok(built.ok, route.id);
      assert.equal(listedCatalogueRoute(route).walkingSeconds, built.plan.route.stats.providerDurationSeconds, route.id);
      if (built.plan.timing.available) timed++;
    }
    assert.ok(timed > 100);
    assert.equal(listedCatalogueRoute(index.routes.find(route => route.id === 'osm-r2122851')!).walkingSeconds, 110 * 60);
  });
});

describe('UI4 filters and order', () => {
  it('AC7 held routes are counted, shown on request (last) and found by search; never before a normal route', () => {
    const first = run(), more = run({showHeld: true});
    assert.equal(first.routes.length, open.length + homeRoutes.length);
    assert.equal(first.hiddenHeld, held.length);
    assert.equal(more.routes.length, all.length);
    assert.equal(more.hiddenHeld, 0);
    assert.deepEqual(sorted(more.routes.slice(-held.length)), sorted(held));
    for (const route of held) assert.ok(ids(run({text: route.name}).routes).includes(route.id));
  });
  it('AC5 each length, ascent, area and difficulty gives exactly the matching routes', () => {
    for (const band of LENGTH_BANDS) {
      const {min = 0, max = Infinity} = band.range as {min?: number; max?: number};
      const expected = all.filter(item => !item.holds.length && item.distanceMeters !== null && item.distanceMeters >= min && item.distanceMeters <= max);
      assert.deepEqual(sorted(run({filters: {length: band.id}}).routes), sorted(expected), band.label);
    }
    for (const band of ASCENT_BANDS) {
      const {min = 0, max = Infinity} = band.range as {min?: number; max?: number};
      const expected = all.filter(item => !item.holds.length && item.ascentMeters !== null && item.ascentMeters >= min && item.ascentMeters <= max);
      assert.deepEqual(sorted(run({filters: {ascent: band.id}}).routes), sorted(expected), band.label);
    }
    for (const area of areasOf(all)) assert.ok(run({filters: {areas: [area]}}).routes.every(item => item.areas.includes(area)));
    assert.deepEqual(sorted(run({filters: {levels: ['unknown']}}).routes), sorted(all.filter(item => !item.holds.length && item.level === 'unknown')));
    assert.equal(run({filters: {levels: ['easy', 'unknown']}}).routes.length, run({filters: {levels: ['easy']}}).routes.length + run({filters: {levels: ['unknown']}}).routes.length);
  });
  it('AC5 combined filters all apply; Pohorje and 5–10 km is the example from the specification', () => {
    const both = run({filters: {areas: ['pohorje-kozjak'], length: 'l2'}});
    assert.equal(both.routes.length, 12);
    assert.ok(both.routes.every(item => item.areas.includes('pohorje-kozjak') && item.distanceMeters! >= 5000 && item.distanceMeters! <= 10000));
    assert.ok(run({filters: {areas: ['pohorje-kozjak'], length: 'l2', levels: ['very-demanding'], ascent: 'a4'}}).routes.length <= both.routes.length);
  });
  it('AC6 routes left out only because length or ascent is unknown are counted once', () => {
    const noLength = all.filter(item => !item.holds.length && item.distanceMeters === null), noAscent = all.filter(item => !item.holds.length && item.ascentMeters === null);
    assert.equal(run({filters: {length: 'l1'}}).hiddenUnknown, noLength.length);
    assert.equal(run({filters: {ascent: 'a1'}}).hiddenUnknown, noAscent.length);
    // Ojstrica and Piramida lack both values and still count once.
    const both = run({filters: {ascent: 'a1', length: 'l1'}}).hiddenUnknown;
    assert.equal(both, all.filter(item => !item.holds.length && (item.distanceMeters === null || (item.distanceMeters <= 5000 && item.ascentMeters === null))).length);
    assert.equal(run().hiddenUnknown, 0);
    assert.equal(run({filters: {ascent: 'a1', areas: ['pohorje-kozjak']}}).hiddenUnknown, noAscent.filter(item => item.areas.includes('pohorje-kozjak')).length);
  });
  it('AC8 "Blizu mene" sorts by distance to the start, hides nothing, and puts a route without a start last', () => {
    const near = {latitude: 46.5547, longitude: 15.6459};
    const result = run({near}).routes, meters = result.map(item => metersToStart(item, near));
    assert.equal(result.length, run().routes.length);
    assert.equal(result[0]!.id, 'piramida');
    assert.equal(result.at(-1)!.id, 'ojstrica');
    assert.equal(meters.at(-1), null);
    const known = meters.slice(0, -1) as number[];
    assert.deepEqual(known, [...known].sort((a, b) => a - b));
  });
  it('without a profile the given order stays; with one the matching routes come first and nothing disappears', () => {
    assert.deepEqual(ids(run().routes), [...homeRoutes.map(route => route.id), ...ids(open)]);
    const answers = {...none, preferredAreas: ['pohorje-kozjak' as const], experience: 'beginner' as const};
    const mine = rankRoutes(all, answers).map(item => item.route);
    assert.equal(mine[0]!.id, 'lovrenska-jezera');
    assert.ok(mine.slice(0, 10).every(item => item.areas.includes('pohorje-kozjak') || item.level === 'easy'));
    assert.deepEqual(sorted(mine), sorted(all));
  });
  it('the areas offered are exactly those with routes', () => {
    assert.deepEqual(areasOf(all), ['julijske-alpe', 'kamnisko-savinjske-alpe', 'pohorje-kozjak']);
    assert.deepEqual(areasOf([]), []);
  });
  it('UI7 AC6: "Kje najraje?" offers exactly the areas with routes, and each first map view holds most starts of its area', () => {
    assert.deepEqual(offeredAreas([]), areasOf(all));
    for (const area of areasOf(all)) {
      const view = AREA_VIEWS[area]!, starts = all.filter(item => item.start && item.areas.includes(area)).map(item => item.start!);
      const inside = starts.filter(start => Math.abs(start.latitude - view.latitude) <= view.latitudeDelta / 2 && Math.abs(start.longitude - view.longitude) <= view.longitudeDelta / 2);
      assert.ok(inside.length / starts.length > 0.95, `${area}: ${inside.length}/${starts.length}`);
    }
  });
  it('UI7 AC7: a chosen length puts routes with that time on the card first, for photo and catalogue routes, and hides nothing', () => {
    const counts = {short: 0, 'half-day': 0, 'full-day': 0};
    for (const hikeLength of ['short', 'half-day', 'full-day'] as const) {
      const ranked = rankRoutes(all, {...none, hikeLength}), matching = ranked.filter(item => item.reasons.length > 0);
      const free = matching.filter(item => item.route.holds.length === 0); counts[hikeLength] = free.length;
      assert.deepEqual(ranked.slice(0, free.length).map(item => item.route.id), free.map(item => item.route.id));
      for (const {route} of matching) { const hours = (route.walkingUpperSeconds ?? route.walkingSeconds)! / 3600; assert.ok(hikeLength === 'short' ? hours < 2 : hikeLength === 'half-day' ? hours >= 2 && hours <= 5 : hours > 5, route.id); }
      assert.equal(ranked.length, all.length);
      assert.equal(suggestRoutes(all, {...none, hikeLength}).length, open.length + homeRoutes.length);
    }
    assert.deepEqual(counts, {short: 44, 'half-day': 55, 'full-day': 5});
  });
});
