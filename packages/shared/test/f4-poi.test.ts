import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SavedPlanSchema} from '../src/saved-plan';
import {POI_MAX_VERTICES, RoutePoisRequestSchema, RoutePoisResponseSchema, defaultBreakMinutes} from '../src/poi';
import {cumulativeMeters, haversineMeters, nearestOnLine, passesNear} from '../src/geo';

const start = {latitude: 46.3, longitude: 14.5}, via = {latitude: 46.31, longitude: 14.52}, end = {latitude: 46.32, longitude: 14.55};
const results = {route: {distanceMeters: 5000, durationSeconds: 3600, geometry: {type: 'LineString', coordinates: [[14.5, 46.3], [14.52, 46.31], [14.55, 46.32]]},
  legs: [{distanceMeters: 2000, durationSeconds: 1500, startIndex: 0, endIndex: 1}, {distanceMeters: 3000, durationSeconds: 2100, startIndex: 1, endIndex: 2}]},
  weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
// Real F2 (Planner) and F3 (Create) payload shapes as stored before F4.
const f2 = {id: 'plan-f2', name: 'Pohod', routeId: null, geometrySource: 'openrouteservice', orderedWaypoints: [start, end],
  departureDateTime: null, plannedStops: [], revision: 3, lastModified: '2026-11-23T10:00:00.000Z',
  request: {start, end, date: '2026-11-24'}, results: {...results, route: {...results.route, legs: undefined, geometry: {type: 'LineString', coordinates: [[14.5, 46.3], [14.55, 46.32]]}}}};
const f3 = {...f2, id: 'plan-f3', editor: 'create', orderedWaypoints: [start, via, end], request: {start, end, via: [via], date: '2026-11-24'}, results};
const poiStop = {id: 'stop-1', waypointIndex: 1, breakMinutes: 15, label: 'Koča na Planini', source: 'openstreetmap',
  poi: {id: 'osm-node-42', osmType: 'node', osmId: 42, category: 'mountain_hut', name: 'Koča na Planini', locationKind: 'node',
    distanceFromRouteMeters: 40, retrievedAt: '2026-12-06T10:00:00.000Z', snapOffsetMeters: 12}};

test('F4 AC10: F2 and F3 records saved before F4 still parse unchanged', () => {
  assert.deepEqual(SavedPlanSchema.parse(JSON.parse(JSON.stringify(f2))).plannedStops, []);
  const parsed = SavedPlanSchema.parse(JSON.parse(JSON.stringify(f3)));
  assert.equal(parsed.revision, 3);
  assert.deepEqual(parsed.plannedStops, []);
});
test('F4 AC10: a Create plan with an OSM stop and a user break round-trips', () => {
  const plan = {...f3, plannedStops: [poiStop]};
  assert.deepEqual(SavedPlanSchema.parse(JSON.parse(JSON.stringify(plan))).plannedStops, [poiStop]);
  const user = {id: 'stop-2', waypointIndex: 1, breakMinutes: 30, label: 'Vmesna točka 1', source: 'user'};
  assert.equal(SavedPlanSchema.safeParse({...f3, plannedStops: [user]}).success, true);
});
test('F4 AC10: invalid stops are rejected', () => {
  const bad = [
    {...poiStop, waypointIndex: 0}, {...poiStop, waypointIndex: 2}, {...poiStop, breakMinutes: 7}, {...poiStop, breakMinutes: 245},
    {...poiStop, poi: undefined}, {...poiStop, source: 'user'}, {...poiStop, label: ' '},
  ];
  for (const stop of bad) assert.equal(SavedPlanSchema.safeParse({...f3, plannedStops: [stop]}).success, false, JSON.stringify(stop));
  assert.equal(SavedPlanSchema.safeParse({...f3, plannedStops: [poiStop, {...poiStop, id: 'stop-x'}]}).success, false, 'duplicate index');
  assert.equal(SavedPlanSchema.safeParse({...f2, plannedStops: [poiStop]}).success, false, 'planner plans have no stops');
});
test('F4: POI request is bounded to Slovenia and the chunk vertex budget', () => {
  const line = (n: number) => ({geometry: {type: 'LineString', coordinates: Array.from({length: n}, (_, i) => [14.5 + i * 1e-5, 46.3])}});
  assert.equal(RoutePoisRequestSchema.safeParse(line(POI_MAX_VERTICES)).success, true);
  assert.equal(RoutePoisRequestSchema.safeParse(line(POI_MAX_VERTICES + 1)).success, false);
  assert.equal(RoutePoisRequestSchema.safeParse({geometry: {type: 'LineString', coordinates: [[2.35, 48.85], [2.36, 48.86]]}}).success, false);
  assert.equal(RoutePoisRequestSchema.safeParse({...line(2), query: '[out:json]'}).success, false, 'no extra fields');
  assert.equal(RoutePoisRequestSchema.safeParse({geometry: {type: 'LineString', coordinates: [[14.5, 46.3], [Number.NaN, 46.3]]}}).success, false);
});
test('F4: response statuses require consistent reasons and items', () => {
  const base = {status: 'complete', reason: null, coverage: {coveredMeters: 10, totalMeters: 10, chunks: 1, coveredChunks: 1}, corridorMeters: 300,
    retrievedAt: '2026-12-06T10:00:00.000Z', source: 'openstreetmap', attribution: '© OpenStreetMap contributors', queryVersion: 'f4-1', items: []};
  const item = {id: 'osm-way-5', osmType: 'way', osmId: 5, category: 'shelter', name: null, latitude: 46.3, longitude: 14.5,
    locationKind: 'area_centre', distanceFromRouteMeters: 10, alongRouteMeters: 0};
  assert.equal(RoutePoisResponseSchema.safeParse(base).success, true, 'complete + empty');
  assert.equal(RoutePoisResponseSchema.safeParse({...base, status: 'partial', reason: 'timeout', items: [item]}).success, true);
  assert.equal(RoutePoisResponseSchema.safeParse({...base, status: 'partial'}).success, false);
  assert.equal(RoutePoisResponseSchema.safeParse({...base, status: 'unavailable', reason: 'provider_error', items: [item]}).success, false);
  assert.equal(RoutePoisResponseSchema.safeParse({...base, items: [item, item]}).success, false);
});
test('F4 D4: default breaks per category', () => {
  assert.deepEqual(['mountain_hut', 'wilderness_hut', 'shelter', 'viewpoint', 'drinking_water', 'spring', 'bench'].map(c => defaultBreakMinutes(c as never)),
    [15, 15, 10, 10, 5, 5, 10]);
});
test('F4 geometry: projection, along-route distance and separate passes of an out-and-back line', () => {
  // 0.01° of latitude ≈ 1112 m.
  const line = [[14.5, 46.3], [14.5, 46.31], [14.5, 46.32]] as const;
  assert.ok(Math.abs(haversineMeters({latitude: 46.3, longitude: 14.5}, {latitude: 46.31, longitude: 14.5}) - 1112) < 2);
  const near = nearestOnLine({latitude: 46.315, longitude: 14.5013}, line, cumulativeMeters(line));
  assert.equal(near.segmentIndex, 1);
  assert.ok(Math.abs(near.distanceMeters - 100) < 2);
  assert.ok(Math.abs(near.alongMeters - 1668) < 3);
  const outAndBack = [[14.5, 46.3], [14.5, 46.32], [14.5, 46.3]] as const;
  assert.equal(passesNear({latitude: 46.31, longitude: 14.5005}, outAndBack, 300).length, 2);
  assert.equal(passesNear({latitude: 46.31, longitude: 14.5005}, line, 300).length, 1);
});
