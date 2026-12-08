import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { areaSummary, buildCollections, collectionQuery, MAX_COLLECTION, MIN_COLLECTION } from '../src/route-catalogue/collections';
import { filterCatalogue, queryCatalogue, sortCatalogue } from '../src/route-catalogue/query';
import { CatalogueIndexSchema } from '../src/route-catalogue/schema';

const root = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion;
const routes = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8'))).routes;

describe('F6C C4 collections (rules over measured data)', () => {
  it('never contain a held route and each stays within its stated rule', () => {
    const collections = buildCollections(routes, {homeRegion: 'gorenjska'});
    assert.ok(collections.length >= 4, 'the real catalogue yields several collections');
    for (const c of collections) {
      assert.ok(c.routes.length >= MIN_COLLECTION && c.routes.length <= MAX_COLLECTION, c.id);
      assert.ok(c.total >= c.routes.length);
      for (const r of c.routes) {
        assert.equal(r.holds.length, 0, `${c.id}: ${r.name} is held`);
        if (c.id === 'short-gentle') assert.ok(r.distanceMeters <= 4000 && r.ascentMeters !== null && r.ascentMeters <= 250);
        if (c.id === 'big-climbs') assert.ok(r.ascentMeters !== null && r.ascentMeters >= 900);
        if (c.id === 'loops') assert.equal(r.loop, true);
        if (c.id === 'huts') assert.equal(r.destination.kind, 'hut');
        if (c.id === 'lakes') assert.equal(r.destination.kind, 'lake');
        if (c.id === 'region') assert.equal(r.homeRegion, 'gorenjska');
      }
    }
  });
  it('a collection and the Raziskuj filter it opens with list the same routes', () => {
    for (const c of buildCollections(routes, {homeRegion: 'podravska'})) {
      const all = queryCatalogue(routes, c.query);
      assert.equal(all.total, c.total, c.id);
      assert.deepEqual(all.routes.slice(0, c.routes.length).map(r => r.id), c.routes.map(r => r.id), c.id);
    }
  });
  it('shows the regional collection only when a home region is set and has enough routes', () => {
    assert.equal(collectionQuery('region', {homeRegion: null}), null);
    assert.equal(collectionQuery('region', {homeRegion: 'outside-slovenia'}), null);
    assert.ok(!buildCollections(routes, {homeRegion: null}).some(c => c.id === 'region'));
    assert.ok(!buildCollections(routes, {homeRegion: 'pomurska'}).some(c => c.id === 'region'), 'no route starts in Pomurska');
  });
  it('summarises areas by route count and is deterministic', () => {
    const areas = areaSummary(routes);
    assert.deepEqual(areas.map(a => a.area), ['julijske-alpe', 'pohorje-kozjak']);
    assert.equal(areas.reduce((n, a) => n + a.count, 0), routes.length);
    assert.deepEqual(buildCollections(routes, {homeRegion: 'gorenjska'}), buildCollections(routes, {homeRegion: 'gorenjska'}));
  });
  it('new filters: destinations, held routes and descending sorts', () => {
    const huts = filterCatalogue(routes, {destinations: ['hut']}).routes;
    assert.ok(huts.length > 0 && huts.every(r => r.destination.kind === 'hut'));
    const withHeld = filterCatalogue(routes, {}).routes.length, without = filterCatalogue(routes, {includeHeld: false}).routes.length;
    assert.equal(withHeld - without, routes.filter(r => r.holds.length).length);
    const longest = sortCatalogue(routes, {sort: 'distance-desc'});
    assert.ok(longest[0]!.distanceMeters >= longest[1]!.distanceMeters);
    const climbs = sortCatalogue(routes, {sort: 'ascent-desc'});
    assert.ok(climbs.at(-1)!.ascentMeters === null || climbs.at(-1)!.ascentMeters! <= climbs[0]!.ascentMeters!);
    const firstUnknown = climbs.findIndex(r => r.ascentMeters === null);
    assert.ok(firstUnknown === -1 || climbs.slice(firstUnknown).every(r => r.ascentMeters === null), 'unknown ascent sorts last');
  });
});
