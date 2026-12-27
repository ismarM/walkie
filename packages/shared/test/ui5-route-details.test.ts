import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { VERIFIED_TRAILS, buildCatalogueTrailRoute, catalogueWalkingSeconds, decodePolyline, hikeSourceFromTrail, homeRoutes, itineraryEnds, listedCatalogueRoute, listedPhotoRoute,
  SavedTrailPlanSchema, trailCopyOf, verifiedTrailCopy, type RouteDetail } from '../src';

const AT = '2026-12-27T10:00:00.000Z';
const photo = (id: string) => homeRoutes.find(route => route.id === id)!;
const ROOT = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).catalogueVersion as string;
const details = readdirSync(join(ROOT, version, 'routes')).map(file => JSON.parse(readFileSync(join(ROOT, version, 'routes', file), 'utf8')) as RouteDetail);

describe('UI5: verified trails as plans', () => {
  it('AC4: the plan copy is exactly the verified line with its own figures; other photo routes have none', () => {
    for (const [id, trail] of Object.entries(VERIFIED_TRAILS)) {
      const copy = verifiedTrailCopy(id, AT)!;
      assert.deepEqual(copy.geometry, trail.geometry); assert.deepEqual(copy.profile, trail.profile);
      assert.deepEqual([copy.distanceMeters, copy.ascentMeters, copy.descentMeters, copy.minElevationMeters, copy.maxElevationMeters], [trail.stats.distanceMeters, trail.stats.ascentMeters,
        trail.stats.descentMeters, trail.stats.minElevationMeters, trail.stats.maxElevationMeters]);
      assert.equal(copy.status, 'reviewed'); assert.deepEqual(copy.holds, []); assert.equal(copy.contentHash, trail.contentHash);
      assert.ok(decodePolyline(copy.overview).length <= 48);
    }
    for (const id of ['ojstrica', 'piramida', 'osm-r1', '__proto__', '']) assert.equal(verifiedTrailCopy(id, AT), null, id);
  });
  it('the ends come from the published itinerary', () => {
    assert.deepEqual(homeRoutes.map(route => itineraryEnds(route.itinerary)), [{from: 'Lovrenc na Pohorju', to: 'Lovrenška jezera'}, {from: 'Dom pod Storžičem', to: 'Storžič'},
      {from: 'Velika Zaka', to: 'Ojstrica'}, {from: 'Maribor', to: 'Piramida'}]);
  });
  it('AC3: list, plan and hike show the same length, ascent and time for every route with its own line', () => {
    const own = Object.keys(VERIFIED_TRAILS).map(id => ({item: listedPhotoRoute(photo(id)), copy: verifiedTrailCopy(id, AT)!}));
    const catalogue = details.map(detail => ({item: listedCatalogueRoute(detail), copy: trailCopyOf(detail, version, AT)}));
    assert.equal(own.length + catalogue.length, 120);
    for (const {item, copy} of [...own, ...catalogue]) {
      const built = buildCatalogueTrailRoute({copy, direction: 'one-way', stops: []});
      assert.ok(built.ok, item.id);
      const {stats} = built.plan.route;
      assert.deepEqual([item.distanceMeters, item.ascentMeters, item.walkingSeconds], [stats.distanceMeters, stats.elevationGainMeters, stats.providerDurationSeconds], item.id);
      assert.equal(item.walkingUpperSeconds, null);
    }
  });
  it('the figures the user approved; routes without a verified trail keep the published ones', () => {
    const figures = (id: string) => { const r = listedPhotoRoute(photo(id)); return [r.distanceMeters, r.ascentMeters, r.walkingSeconds && r.walkingSeconds / 60, r.walkingUpperSeconds]; };
    assert.deepEqual(figures('lovrenska-jezera'), [10214, 1053, 250, null]);
    assert.deepEqual(figures('storzic'), [3539, 1010, 165, null]);
    assert.deepEqual(figures('ojstrica'), [null, null, 20, null]);
    assert.deepEqual(figures('piramida'), [null, null, 15, 1800]);
    assert.equal(catalogueWalkingSeconds(VERIFIED_TRAILS.storzic!.stats, false), null);   // fail closed, as for the catalogue
  });
  it('AC5: such a plan fits the existing saved format and can be started, there and back too', () => {
    for (const id of Object.keys(VERIFIED_TRAILS)) for (const direction of ['one-way', 'return-same-way'] as const) {
      const trail = verifiedTrailCopy(id, AT)!;
      const plan = {id: 'plan-1', name: 'Pohod', geometrySource: 'catalogue-trail', routeId: id, trail, direction, stops: [], includeHighest: true, turnAroundBreakMinutes: 0,
        departureDateTime: null, durationModel: null, revision: 1, lastModified: AT};
      assert.deepEqual(SavedTrailPlanSchema.parse(JSON.parse(JSON.stringify(plan))), plan);
      const source = hikeSourceFromTrail({copy: trail, direction, stops: [], includeHighest: true, turnAroundBreakMinutes: 0, pace: null, name: 'Pohod', planId: null}, Date.parse(AT))!;
      assert.equal(source.verifiedLine, true); assert.ok(source.points);
      assert.equal(source.line.lengthMeters, trail.distanceMeters * (direction === 'one-way' ? 1 : 2));
    }
  });
});
