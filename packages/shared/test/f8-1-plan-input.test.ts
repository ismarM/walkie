import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {SavedPlanSchema, SavedTrailPlanSchema, TRAIL_MODEL, hikeSourceFromStored, offline, trailCopyOf, type CatalogueTrailCopy, type RouteDetail} from '../src';

const release = join(__dirname, '../../../catalogue/v1/2026-12-06.2');
function trailCopy(): CatalogueTrailCopy {
  const coordinates = Array.from({length: 101}, (_, i) => [14, 46 + i * 0.0009, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4] as [number, number, number | null]);
  const profile: [number, number][] = Array.from({length: 101}, (_, i) => [i * 100, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4]);
  const base = JSON.parse(readFileSync(join(release, 'routes', 'osm-r16667332.json'), 'utf8')) as RouteDetail;
  return {...trailCopyOf(base, '2026-12-06.2', '2026-12-08T10:00:00.000Z'), id: 'osm-test', loop: false, distanceMeters: 10000, ascentMeters: 600, descentMeters: 200,
    geometry: {type: 'LineString', coordinates}, profile, minElevationMeters: 500, maxElevationMeters: 1100, keyPoints: [], holds: [], ...{}};
}
const start = {latitude: 46, longitude: 14}, via = {latitude: 46.005, longitude: 14.005}, end = {latitude: 46.01, longitude: 14.01};
const orsPlan = (extra: object = {}) => SavedPlanSchema.parse({id: 'plan-ors', name: 'Moj pohod', routeId: null, geometrySource: 'openrouteservice', editor: 'create', orderedWaypoints: [start, via, end],
  departureDateTime: null, plannedStops: [{id: 'stop-1', waypointIndex: 1, breakMinutes: 20, label: 'Koča', source: 'user'}], revision: 1, lastModified: '2026-11-23T10:00:00.000Z',
  request: {start, end, date: '2026-11-24', via: [via]}, waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana', 'Europe/Ljubljana'],
  results: {route: {distanceMeters: 2000, durationSeconds: 1800, elevationGainMeters: 150, geometry: {type: 'LineString', coordinates: [[14, 46], [14.005, 46.005], [14.01, 46.01]]},
    legs: [{distanceMeters: 1000, durationSeconds: 900, startIndex: 0, endIndex: 1}, {distanceMeters: 1000, durationSeconds: 900, startIndex: 1, endIndex: 2}]},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []}, ...extra});
const NOW = Date.UTC(2026, 6, 15, 6, 0, 0);


describe('F8-1 pack input from stored plans (reuses F7, read-only)', () => {
  it('a saved ORS plan gives its own line and id; the corridor follows exactly the line the hike navigates', () => {
    const stored = {kind: 'ors' as const, plan: orsPlan()}, before = JSON.stringify(stored);
    const input = offline.packInputFromStoredPlan(stored, NOW)!, hike = hikeSourceFromStored(stored, NOW)!;
    assert.equal(input.planId, 'plan-ors'); assert.equal(input.name, 'Moj pohod');
    assert.deepEqual(input.line, hike.line.coordinates.map(c => [c[0], c[1]]));
    assert.ok(offline.corridorTiles(input.line, 1500, [12, 13]).length > 0);
    assert.equal(JSON.stringify(stored), before);
  });
  it('a saved catalogue-trail plan works too, including its expanded return line', () => {
    const copy = trailCopy();
    const saved = SavedTrailPlanSchema.parse({id: 'plan-t', name: 'Pohod: test', geometrySource: 'catalogue-trail', routeId: copy.id, trail: copy, direction: 'one-way', stops: [], includeHighest: false,
      turnAroundBreakMinutes: 0, departureDateTime: null, durationModel: TRAIL_MODEL, revision: 1, lastModified: '2026-11-23T10:00:00.000Z'});
    const input = offline.packInputFromStoredPlan({kind: 'catalogue-trail', plan: saved}, NOW)!;
    assert.equal(input.planId, 'plan-t'); assert.equal(input.line.length, 101);
    assert.ok(offline.planPack({mode: 'development', planId: input.planId, uid: 'u1', line: input.line, layers: [{source: offline.AWS_TERRAIN_TERRARIUM, zooms: [10, 11, 12]}]}).tileCount > 0);
  });
  it('an unusable plan yields no pack input (never a guess)', () => {
    const bad = orsPlan({results: {...orsPlan().results, route: {...orsPlan().results.route, distanceMeters: 0}}});
    assert.equal(offline.packInputFromStoredPlan({kind: 'ors', plan: bad}, NOW), null);
  });
  it('the offline domain imports nothing that can change a hike (F7 controller, store, files, background, location)', () => {
    const dir = join(__dirname, '../src/offline'), forbidden = /(hike-controller|HikeProvider|hike-store|hike-files|hike\/background|location-source|expo-)/;
    for (const f of require('node:fs').readdirSync(dir) as string[]) for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/(?:from\s+|require\(\s*)['"]([^'"]+)['"]/g)) assert.ok(!forbidden.test(m[1]!), `${f} imports ${m[1]}`);
  });
});
