import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptyAnswers, type HikingArea } from '../src/hiker-profile';
import { listedCatalogueRoute, rankRoutes, suggestRoutes, type RankedRoute } from '../src/route-catalogue/listed-routes';
import { filterCatalogue, nearby, queryCatalogue, searchScore, sortCatalogue } from '../src/route-catalogue/query';
import type { RouteSummary } from '../src/route-catalogue/schema';

let counter = 0;
function summary(over: Partial<RouteSummary> = {}): RouteSummary {
  counter++;
  return {
    id: `osm-r${1000 + counter}`, version: 1, kind: 'osm', status: 'unreviewed', name: `Pot ${counter}`, from: null, to: null, operator: null, ref: null, network: 'lwn',
    start: {latitude: 46.3, longitude: 14.0}, end: {latitude: 46.32, longitude: 14.0}, loop: false, area: 'julijske-alpe', homeRegion: 'gorenjska',
    distanceMeters: 5000, ascentMeters: 500, descentMeters: 0, minElevationMeters: 800, maxElevationMeters: 1300,
    difficulty: {level: 'demanding', basis: 'sac-scale', sacScale: 'T2'}, estimate: {seconds: 7200, model: 'din33466-x0.75', provisional: true},
    destination: {kind: 'peak', name: null}, startAccess: 'parking', overview: '_p~iF~ps|U_ulLnnqC', keyPointNames: [], holds: [], checkedAt: '2026-12-06', batch: 'julijske-alpe', contentHash: 'a'.repeat(28),
    ...over,
  };
}
const ids = (routes: readonly RouteSummary[]) => routes.map(r => r.id);

describe('F6C catalogue query (spec §8.1)', () => {
  it('searches names, ends, operator, area, region and key points, ignoring case and diacritics, all words required', () => {
    const route = summary({name: 'Vršič – Slemenova špica', to: 'Slemenova špica', operator: 'PD Kranjska Gora', keyPointNames: ['Poštarski dom']});
    for (const text of ['vrsic', 'SLEMENOVA', 'kranjska gora', 'julijske', 'gorenjska', 'postarski', 'vršič slemenova']) assert.ok(searchScore(route, text) > 0, text);
    for (const text of ['triglav', 'vrsic triglav']) assert.equal(searchScore(route, text), 0, text);
    assert.equal(searchScore(route, '   '), 1, 'an empty query matches everything');
  });
  it('ranks a name match above a key-point match and a word start above a mid-word hit', () => {
    const name = summary({name: 'Bled okoli jezera'}), key = summary({name: 'Druga pot', keyPointNames: ['Bled']}), mid = summary({name: 'Pot na Nablednik'});
    const ordered = sortCatalogue([mid, key, name], {text: 'bled'});
    assert.deepEqual(ids(ordered), [name.id, key.id, mid.id]);
  });
  it('filters by area, region, difficulty, status, loop, distance and ascent, and breaks ties by id', () => {
    const a = summary({area: 'karavanke', homeRegion: 'koroska', distanceMeters: 12000, loop: true, status: 'checked', difficulty: {level: 'easy', basis: 'sac-scale', sacScale: 'T1'}, ascentMeters: 100});
    const b = summary({}), c = summary({difficulty: {level: 'unknown', basis: null, sacScale: null}});
    const all = [a, b, c];
    assert.deepEqual(ids(filterCatalogue(all, {areas: ['karavanke']}).routes), [a.id]);
    assert.deepEqual(ids(filterCatalogue(all, {regions: ['koroska']}).routes), [a.id]);
    assert.deepEqual(ids(filterCatalogue(all, {difficulty: ['unknown']}).routes), [c.id], 'unknown only when asked for');
    assert.deepEqual(ids(filterCatalogue(all, {difficulty: ['easy', 'demanding']}).routes), [a.id, b.id]);
    assert.deepEqual(ids(filterCatalogue(all, {status: ['checked']}).routes), [a.id]);
    assert.deepEqual(ids(filterCatalogue(all, {loop: true}).routes), [a.id]);
    assert.deepEqual(ids(filterCatalogue(all, {distanceMeters: {min: 10000}}).routes), [a.id]);
    assert.deepEqual(ids(filterCatalogue(all, {ascentMeters: {max: 200}}).routes), [a.id]);
    assert.equal(filterCatalogue(all, {}).routes.length, 3, 'no filter keeps everything');
  });
  it('counts routes hidden because the filtered figure is unknown instead of guessing', () => {
    const known = summary({ascentMeters: 300}), unknown = summary({ascentMeters: null, descentMeters: null, estimate: null});
    const ascent = filterCatalogue([known, unknown], {ascentMeters: {max: 500}});
    assert.deepEqual([ids(ascent.routes), ascent.excludedUnknown], [[known.id], {ascent: 1, duration: 0}]);
    const duration = filterCatalogue([known, unknown], {durationSeconds: {max: 3 * 3600}});
    assert.deepEqual([ids(duration.routes), duration.excludedUnknown], [[known.id], {ascent: 0, duration: 1}]);
  });
  it('filters by bounding box (start or end) and by distance from a point', () => {
    const inside = summary({start: {latitude: 46.3, longitude: 14.0}}), far = summary({start: {latitude: 46.0, longitude: 15.0}, end: {latitude: 46.0, longitude: 15.0}});
    assert.deepEqual(ids(filterCatalogue([inside, far], {bbox: [13.9, 46.2, 14.1, 46.4]}).routes), [inside.id]);
    assert.deepEqual(ids(filterCatalogue([inside, far], {near: {latitude: 46.3, longitude: 14.0, radiusMeters: 1000}}).routes), [inside.id]);
  });
  it('sorts by distance, ascent (unknown last), name and nearest, with id as the final tie-break', () => {
    const a = summary({name: 'Čez', distanceMeters: 9000, ascentMeters: null, start: {latitude: 46.31, longitude: 14.0}});
    const b = summary({name: 'Bela', distanceMeters: 3000, ascentMeters: 800, start: {latitude: 46.301, longitude: 14.0}});
    const c = summary({name: 'Ajda', distanceMeters: 3000, ascentMeters: 100, start: {latitude: 46.4, longitude: 14.0}});
    assert.deepEqual(ids(sortCatalogue([a, b, c], {sort: 'distance'})), [b.id, c.id, a.id]);
    assert.deepEqual(ids(sortCatalogue([a, b, c], {sort: 'ascent'})), [c.id, b.id, a.id]);
    assert.deepEqual(ids(sortCatalogue([a, b, c], {sort: 'name'})), [c.id, b.id, a.id], 'Č sorts with C');
    assert.deepEqual(ids(sortCatalogue([a, b, c], {sort: 'nearest', near: {latitude: 46.3, longitude: 14.0, radiusMeters: 1}})), [b.id, a.id, c.id]);
    assert.deepEqual(ids(sortCatalogue([a, b, c], {})), [a.id, b.id, c.id], 'recommended keeps the canonical order');
  });
  it('queryCatalogue combines filter and sort and does not mutate its input', () => {
    const routes = [summary({name: 'Triglav'}), summary({name: 'Triglavska jezera'}), summary({name: 'Stol'})];
    const before = ids(routes);
    const result = queryCatalogue(routes, {text: 'triglav', sort: 'name'});
    assert.equal(result.total, 2);
    assert.deepEqual(ids(routes), before);
  });
  it('lists nearby starts nearest first within the radius', () => {
    const close = summary({start: {latitude: 46.3005, longitude: 14.0}}), mid = summary({start: {latitude: 46.31, longitude: 14.0}}), far = summary({start: {latitude: 47, longitude: 14.0}});
    const result = nearby([far, mid, close], {latitude: 46.3, longitude: 14.0}, 5000);
    assert.deepEqual(ids(result), [close.id, mid.id]);
    assert.ok(result[0]!.distanceToStartMeters < 100);
  });
});

describe('F6C catalogue ranking (spec §11, F5P rules; one ranking for all routes since UI7)', () => {
  const answers = (over = {}) => ({...emptyAnswers(), ...over});
  const suggest = (routes: RouteSummary[], over = {}) => suggestRoutes(routes.map(listedCatalogueRoute), answers(over));
  const order = (ranked: RankedRoute[]) => ranked.map(item => item.route.id);
  it('an empty profile keeps the order and adds no reasons', () => {
    const routes = [summary(), summary(), summary()];
    const ranked = suggest(routes);
    assert.deepEqual(order(ranked), ids(routes));
    assert.ok(ranked.every(r => r.reasons.length === 0 && !r.demoted));
  });
  it('promotes preferred areas and says why; never hides', () => {
    const other = summary({area: 'karavanke'}), mine = summary({area: 'pohorje-kozjak'}), none = summary({area: null});
    const ranked = suggest([other, none, mine], {preferredAreas: ['pohorje-kozjak']});
    assert.deepEqual(order(ranked), [mine.id, other.id, none.id]);
    assert.deepEqual(ranked[0]!.reasons.map(r => r.kind), ['area']);
  });
  it('demotes demanding routes for beginners, never treats unknown as easy', () => {
    const hard = summary({difficulty: {level: 'very-demanding', basis: 'sac-scale', sacScale: 'T4'}}), easy = summary({difficulty: {level: 'easy', basis: 'sac-scale', sacScale: 'T1'}}),
      unknown = summary({difficulty: {level: 'unknown', basis: null, sacScale: null}});
    const ranked = suggest([hard, unknown, easy], {experience: 'beginner'});
    assert.deepEqual(order(ranked), [easy.id, unknown.id, hard.id]);
    assert.deepEqual(ranked[0]!.reasons.map(r => r.kind), ['easy']);
    assert.equal(ranked.find(r => r.route.id === unknown.id)!.reasons.length, 0);
  });
  it('leaves held routes (road-heavy, very difficult, reviewer flag) out of suggestions but keeps them searchable', () => {
    const ok = summary(), road = summary({holds: ['road-heavy']}), hard = summary({holds: ['very-difficult']}), flagged = summary({holds: ['review-flag']});
    assert.deepEqual(order(suggest([road, ok, hard, flagged])), [ok.id]);
    assert.deepEqual(order(rankRoutes([road, ok, hard, flagged].map(listedCatalogueRoute), answers())), [ok.id, road.id, hard.id, flagged.id], 'the full list keeps them, last');
    assert.equal(queryCatalogue([road, ok, hard, flagged], {}).total, 4, 'search and browsing still show every route');
  });
  it('UI7 AC7: ranks on the walking time of the card; the old estimate field and a missing time give no advantage', () => {
    const quick = summary({distanceMeters: 2000, ascentMeters: 50, descentMeters: 50}), long = summary({distanceMeters: 30000, ascentMeters: 1500, descentMeters: 1500}),
      unknown = summary({distanceMeters: 2000, ascentMeters: null, descentMeters: null, estimate: null});
    const ranked = suggest([long, unknown, quick], {hikeLength: 'short'});
    assert.deepEqual(order(ranked), [quick.id, long.id, unknown.id]);
    assert.deepEqual(ranked.map(r => r.reasons.length), [1, 0, 0]);
    assert.equal(suggest([quick, unknown, long], {hikeLength: 'full-day'})[0]!.route.id, long.id);
    const estimated = summary({ascentMeters: null, descentMeters: null, estimate: {seconds: 3600, model: 'din33466-x0.75', provisional: true}});
    assert.deepEqual(suggest([estimated], {hikeLength: 'short'})[0]!.reasons, []);
  });
  it('limits one area to three of the first ten; nothing is dropped', () => {
    const areas: HikingArea[] = ['julijske-alpe', 'pohorje-kozjak'];
    const routes = [...Array.from({length: 8}, () => summary({area: areas[0]})), ...Array.from({length: 8}, () => summary({area: areas[1]}))];
    const ranked = suggest(routes);
    assert.deepEqual(ranked.slice(0, 6).map(r => r.route.areas[0]), [...Array(3).fill(areas[0]), ...Array(3).fill(areas[1])]);
    assert.equal(ranked.length, 16, 'nothing is dropped');
  });
});
