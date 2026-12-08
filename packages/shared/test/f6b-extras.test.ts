import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { DaylightRequestSchema, DaylightResponseSchema, POI_MAX_VERTICES, SelectedRouteSnapshotSchema, buildCatalogueTrailRoute, elevationAt, poiLineOf, stopFromPoi,
  trailCopyOf, DURATION_MODELS, evaluateDurationModel, type CatalogueTrailCopy, type ReferenceRoute, type RouteDetail } from '../src';
import { ADDITIVE_V2, additiveDurationSeconds } from '../src/route-catalogue/classify';

const release = join(__dirname, '../../../catalogue/v1/2026-12-06.2');
const detail = (id: string) => JSON.parse(readFileSync(join(release, 'routes', `${id}.json`), 'utf8')) as RouteDetail;
function synthetic(vertices = 101, overrides: Partial<CatalogueTrailCopy> = {}): CatalogueTrailCopy {
  const coordinates = Array.from({length: vertices}, (_, i) => [14, 46 + i * (0.09 / (vertices - 1)), 500 + Math.min(i, vertices / 2) * 12] as [number, number, number | null]);
  const profile: [number, number][] = Array.from({length: 101}, (_, i) => [i * 100, 500 + Math.min(i, 50) * 12]);
  return {...trailCopyOf(detail('osm-r16667332'), '2026-12-06.2', '2026-12-08T10:00:00.000Z'), id: 'osm-test', loop: false, distanceMeters: 10000, ascentMeters: 600, descentMeters: 0,
    geometry: {type: 'LineString', coordinates}, profile, minElevationMeters: 500, maxElevationMeters: 1100, keyPoints: [], ...overrides};
}

describe('F6b D7: measured waypoint elevation for the forecast', () => {
  it('interpolates the profile and clamps at the ends', () => {
    const profile: [number, number][] = [[0, 500], [1000, 600], [2000, 400]];
    assert.equal(elevationAt(profile, 500), 550);
    assert.equal(elevationAt(profile, -5), 500);
    assert.equal(elevationAt(profile, 9999), 400);
    assert.equal(elevationAt([], 10), null);
  });
  it('a catalogue trail snapshot carries the measured height of every waypoint; the schema bounds it', () => {
    const result = buildCatalogueTrailRoute({copy: synthetic(), direction: 'one-way', stops: [], validated: true});
    assert.equal(result.ok, true); if (!result.ok) return;
    const heights = result.plan.route.waypoints.map(point => point.elevationMeters);
    assert.equal(heights[0], 500); assert.equal(heights.at(-1), 1100);
    assert.ok(heights.every(height => typeof height === 'number'));
    const bad = {...result.plan.route, waypoints: result.plan.route.waypoints.map((point, i) => i === 0 ? {...point, elevationMeters: 9000} : point)};
    assert.equal(SelectedRouteSnapshotSchema.safeParse(bad).success, false);
  });
  it('elevation is a snapshot detail, not part of the fingerprint inputs of other origins: ORS-style waypoints without it still parse', () => {
    const result = buildCatalogueTrailRoute({copy: synthetic(), direction: 'one-way', stops: [], validated: true});
    if (!result.ok) throw new Error('plan');
    const stripped = {...result.plan.route, waypoints: result.plan.route.waypoints.map(({elevationMeters: _drop, ...rest}) => rest)};
    assert.equal(SelectedRouteSnapshotSchema.safeParse(stripped).success, true);
  });
});

describe('F6b §9: F4 POI candidates as stops', () => {
  const poi = (over: Record<string, unknown> = {}) => ({id: 'osm-node-7', osmType: 'node' as const, osmId: 7, category: 'mountain_hut' as const, name: 'Koča test', latitude: 46.045, longitude: 14.0, ...over});
  it('projects a POI within 75 m onto the line with the F4 default break; rejects one farther away', () => {
    const copy = synthetic();
    const near = stopFromPoi(copy, poi(), 'Koča');
    assert.ok(near); assert.equal(near!.source, 'openstreetmap'); assert.equal(near!.category, 'mountain_hut'); assert.equal(near!.breakMinutes, 15); assert.equal(near!.osmId, 'node/7');
    assert.ok(Math.abs(near!.alongMeters - 5000) < 120, String(near!.alongMeters));
    assert.equal(stopFromPoi(copy, poi({longitude: 14.002}), 'Koča'), null);   // ~140 m east
    assert.equal(stopFromPoi(copy, poi({name: null, category: 'spring'}), 'Izvir')!.label, 'Izvir');
  });
  it('the POI line is 2-D, keeps both ends and never exceeds the endpoint limit; a 100 km line is not sent', () => {
    const long = synthetic(6000);
    const line = poiLineOf(long)!;
    assert.equal(line.coordinates.length, POI_MAX_VERTICES);
    assert.deepEqual(line.coordinates[0], [14, 46]); assert.deepEqual(line.coordinates.at(-1), [14, 46.09]);
    assert.ok(line.coordinates.every(c => c.length === 2));
    assert.equal(poiLineOf(synthetic(101, {distanceMeters: 100_000})), null);
  });
});

describe('F6b D13: daylight contract', () => {
  it('accepts a Slovenian point and a date; rejects other places and extra fields', () => {
    assert.equal(DaylightRequestSchema.safeParse({latitude: 46.3, longitude: 13.8, date: '2027-07-10'}).success, true);
    assert.equal(DaylightRequestSchema.safeParse({latitude: 10, longitude: 13.8, date: '2027-07-10'}).success, false);
    assert.equal(DaylightRequestSchema.safeParse({latitude: 46.3, longitude: 13.8, date: '2027-07-10', x: 1}).success, false);
    assert.equal(DaylightResponseSchema.safeParse({date: '2027-07-10', timeZone: 'Europe/Ljubljana', sunrise: '2027-07-10T05:10:00+02:00', sunset: '2027-07-10T20:50:00+02:00', retrievedAt: '2027-07-10T00:00:00.000Z', source: 'open-meteo'}).success, true);
  });
});

describe('F6b v2 candidate (additive): frozen and NOT in use', () => {
  it('is the documented formula in 5-minute steps', () => {
    assert.deepEqual(ADDITIVE_V2, {minutesPerKm: 12, minutesPerAscent100: 12, minutesPerDescent100: 5});
    assert.equal(additiveDurationSeconds(10000, 600, 200) / 60, 200);   // 120 + 72 + 10 = 202 min -> 200 min
    assert.equal(additiveDurationSeconds(500, 0, 0), 300);   // 6 min rounds to 5 min, which is also the floor
  });
  it('the evaluator scores either model and says insufficient-data for a small set', () => {
    const rows: ReferenceRoute[] = [{id: 'a', terrain: 'gentle', distanceMeters: 8000, ascentMeters: 100, descentMeters: 100, referenceSeconds: 8400, source: {name: 's', url: 'u', licence: 'l'}, independentOfFit: true}];
    for (const model of Object.keys(DURATION_MODELS) as (keyof typeof DURATION_MODELS)[]) assert.equal(evaluateDurationModel(rows, model).verdict, 'insufficient-data');
  });
});
