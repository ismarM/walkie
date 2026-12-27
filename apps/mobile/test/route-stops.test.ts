import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SavedPlanSchema, type HikePlanResponse, type RoutePoi } from '@walkie/shared';
import { PlanCancelledError, PlanClientError } from '../src/api';
import { requestRoutePois } from '../src/poi-api';
import { activeStops, addPoint, draftFingerprint, draftFromSaved, draftRequest, emptyDraft, movePoint, removePoint, toSavedPlan,
  totalBreakMinutes, type DraftPoint, type RouteDraft } from '../src/route-draft';
import { candidatesForRoute, clampBreak, insertionOptions, lineTapOptions, routeDelta, setBreak, snapOffsetMeters, stopFromPoi, withInsertedPoint } from '../src/route-stops';

// F4 AC7/AC9/AC10 (docs/product/F4_POI_STOPS.md): pure insertion, delta and stop logic.
type P = {latitude: number; longitude: number};
const A = {latitude: 46.30, longitude: 14.00}, B = {latitude: 46.30, longitude: 14.02}, C = {latitude: 46.30, longitude: 14.04}, D = {latitude: 46.30, longitude: 14.06};
const lng = (p: P) => [p.longitude, p.latitude] as [number, number];
function planThrough(points: P[], distanceMeters = 4500, elevationGainMeters: number | null = 300): HikePlanResponse {
  return {route: {distanceMeters, durationSeconds: 3600, elevationGainMeters, geometry: {type: 'LineString', coordinates: points.map(lng)},
    legs: points.slice(1).map((_, i) => ({distanceMeters: 1500, durationSeconds: 1200, startIndex: i, endIndex: i + 1}))},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
}
function draftOf(points: P[], plan = planThrough(points)): RouteDraft {
  const draft = {...emptyDraft('2026-12-06'), points: points.map((point, i) => ({id: `p${i}`, point}))};
  return {...draft, calculated: {fingerprint: draftFingerprint(draft.points, draft.date), request: draftRequest(draft)!, plan}};
}
const poi = (point: P, extra: Partial<RoutePoi> = {}): RoutePoi => ({id: 'osm-node-7', osmType: 'node', osmId: 7, category: 'mountain_hut',
  name: 'Koča', locationKind: 'node', distanceFromRouteMeters: 50, alongRouteMeters: 0, ...point, ...extra});
const north = (p: P, m: number) => ({latitude: p.latitude + m / 111195, longitude: p.longitude});

test('revised F4 D5: retained candidates get current distances/order without losing distant items or mutating provenance', () => {
  const first = poi(north(B, 80));
  const second = poi(north(C, 160), {id: 'osm-node-8', osmId: 8});
  const original = JSON.stringify([second, first]);
  const current = candidatesForRoute([second, first], planThrough([A, D]).route);
  assert.deepEqual(current.map(p => p.id), [first.id, second.id]);
  assert.ok(Math.abs(current[0]!.distanceFromRouteMeters - 80) < 1);
  assert.ok(Math.abs(current[1]!.distanceFromRouteMeters - 160) < 1);
  assert.equal(JSON.stringify([second, first]), original);
  const far = candidatesForRoute([first, second], planThrough([north(A, 1000), north(D, 1000)]).route);
  assert.equal(far.length, 2);
  assert.ok(far.every(p => p.distanceFromRouteMeters > 300));
  assert.equal(far[0]!.osmId, first.osmId);
});

test('F4 AC7: a candidate near the second leg of A→B→C→D is inserted between B and C', () => {
  const draft = draftOf([A, B, C, D]);
  const options = insertionOptions(draft, north({latitude: 46.30, longitude: 14.03}, 80));
  assert.deepEqual(options.map(o => [o.insertAt, o.afterIndex]), [[2, 1]]);
  const entry: DraftPoint = {id: 'new', point: {latitude: 46.301, longitude: 14.03}};
  assert.deepEqual(withInsertedPoint(draft.points, 2, entry).map(p => p.id), ['p0', 'p1', 'new', 'p2', 'p3']);
});

test('F4 AC7: an out-and-back route passing a candidate twice offers both insertion points', () => {
  // A → C → A (C is the turn-around via point); the candidate sits beside the shared path.
  const draft = draftOf([A, C, A]);
  const options = insertionOptions(draft, north(B, 60));
  assert.deepEqual(options.map(o => [o.insertAt, o.afterIndex]), [[1, 0], [2, 1]]);
});

test('F4 AC7: no insertion without a current result or with 10 points', () => {
  const draft = draftOf([A, B, C]);
  assert.deepEqual(insertionOptions({...draft, points: draft.points.slice(0, 2)}, north(B, 10)), [], 'stale result');
  let full = emptyDraft('2026-12-06');
  for (let i = 0; i < 10; i++) full = addPoint(full, {latitude: 46.3, longitude: 14 + i * 0.01}, `f${i}`);
  const fullDraft = draftOf(full.points.map(p => p.point));
  assert.equal(fullDraft.points.length, 10);
  assert.deepEqual(insertionOptions(fullDraft, north(B, 10)), []);
});

test('UI6 AC5: a tap on the line offers the place between its neighbours, both where the line passes twice, and nothing beside it', () => {
  const near = (draft: RouteDraft, point: P) => lineTapOptions(draft, point, 100).map(option => option.insertAt);
  assert.deepEqual(near(draftOf([A, B, C, D]), north({latitude: 46.30, longitude: 14.03}, 40)), [2]);
  assert.deepEqual(near(draftOf([A, C, A]), north(B, 40)), [1, 2]);
  assert.deepEqual(near(draftOf([A, B, C, D]), north(B, 150)), [], 'beside the line');
  const stale = draftOf([A, B, C]);
  assert.deepEqual(near({...stale, points: stale.points.slice(0, 2)}, north(B, 10)), [], 'the line does not match the points');
});

test('F4 AC8: delta uses ORS values and keeps unknown ascent unknown', () => {
  const before = planThrough([A, C], 4000, 300).route, after = planThrough([A, B, C], 5200, 420).route;
  assert.deepEqual(routeDelta(before, {...after, durationSeconds: 4500}), {distanceMeters: 1200, durationSeconds: 900, ascentMeters: 120});
  assert.equal(routeDelta(before, {...after, elevationGainMeters: null}).ascentMeters, null);
  assert.equal(routeDelta({...before, elevationGainMeters: undefined}, after).ascentMeters, null);
  assert.deepEqual(routeDelta(after, before).distanceMeters, -1200);
});

test('F4 AC8: snap offset is measured to the leg boundary vertex chosen by the router', () => {
  const target = north(B, 100);
  const route = planThrough([A, B, C]).route;
  assert.ok(Math.abs(snapOffsetMeters(route, 1, target)! - 100) <= 1);
  assert.equal(snapOffsetMeters({...route, legs: undefined}, 1, target), null);
});

test('F4 AC9: stops follow their point on reorder, disappear with it, and breaks never touch routing', () => {
  let draft = draftOf([A, B, C, D]);
  draft = {...draft, stops: [stopFromPoi('p1', poi(B), '2026-12-06T10:00:00.000Z', 12, 15)]};
  const fingerprint = draftFingerprint(draft.points, draft.date);
  const moved = movePoint(draft, 1, 2);
  assert.deepEqual(activeStops(moved).map(s => [s.stop.pointId, s.index]), [['p1', 2]]);
  const edited = setBreak(draft, 'p1', 32);
  assert.equal(edited.stops[0]!.breakMinutes, 30, 'rounded to 5 minutes');
  assert.equal(draftFingerprint(edited.points, edited.date), fingerprint);
  assert.equal(edited.calculated, draft.calculated);
  assert.deepEqual(removePoint(draft, 1).stops, []);
  // D7: user via points get a break on demand; zero removes an empty user stop.
  const user = setBreak(draft, 'p2', 10);
  assert.deepEqual(user.stops.at(-1), {pointId: 'p2', breakMinutes: 10, source: 'user'});
  assert.equal(setBreak(user, 'p2', 0).stops.length, 1);
  assert.equal(setBreak(draft, 'p0', 10), draft, 'no breaks on the start point');
  assert.equal(totalBreakMinutes(user), 25);
  assert.deepEqual([clampBreak(-5), clampBreak(243), clampBreak(7)], [0, 240, 5]);
});

test('F4 AC10: stops are saved with provenance and restored without routing', () => {
  let draft = draftOf([A, B, C]);
  draft = {...setBreak({...draft, stops: [stopFromPoi('p1', poi(B, {name: null, category: 'viewpoint'}), '2026-12-06T10:00:00.000Z', 40, 10)]}, 'p1', 20)};
  const saved = toSavedPlan(draft, 'Pot s postankom', 'save', new Date('2026-12-06T11:00:00Z'), () => 'plan-f4')!;
  assert.ok(saved);
  assert.equal(SavedPlanSchema.safeParse(saved).success, true);
  assert.deepEqual(saved.plannedStops.map(s => [s.waypointIndex, s.breakMinutes, s.label, s.source, s.poi?.osmId, s.poi?.snapOffsetMeters]),
    [[1, 20, 'Razgledišče', 'openstreetmap', 7, 40]]);
  const reopened = draftFromSaved(saved, index => `r${index}`);
  assert.deepEqual(reopened.stops, [{pointId: 'r1', breakMinutes: 20, source: 'openstreetmap', poi: saved.plannedStops[0]!.poi}]);
  assert.ok(reopened.calculated, 'result restored as current');
});

test('F4: POI client validates, maps errors to Slovenian copy and supports cancel', async () => {
  const geometry = {type: 'LineString' as const, coordinates: [lng(A), lng(B)]};
  const ok = {status: 'complete', reason: null, coverage: {coveredMeters: 1, totalMeters: 1, chunks: 1, coveredChunks: 1}, corridorMeters: 300,
    retrievedAt: '2026-12-06T10:00:00.000Z', source: 'openstreetmap', attribution: '© OpenStreetMap contributors', queryVersion: 'f4-1', items: []};
  let body = '';
  const result = await requestRoutePois('https://api.test', geometry, true, (async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.test/api/hikes/pois'); body = String(init.body); return Response.json(ok);
  }) as unknown as typeof fetch);
  assert.equal(result.status, 'complete');
  assert.deepEqual(JSON.parse(body), {geometry, includeOptional: true});
  await assert.rejects(requestRoutePois('https://api.test', geometry, false, (async () => { throw new TypeError('offline'); }) as typeof fetch),
    (e: Error) => e instanceof PlanClientError && /Brez povezave/.test(e.message));
  await assert.rejects(requestRoutePois('https://api.test', geometry, false, (async () => Response.json({...ok, status: 'bogus'})) as typeof fetch),
    (e: Error) => e instanceof PlanClientError && /ni mogoče prikazati/.test(e.message));
  await assert.rejects(requestRoutePois('https://api.test', {type: 'LineString', coordinates: [[2.3, 48.8], [2.4, 48.9]]}, false, fetch),
    (e: Error) => e instanceof PlanClientError && /Slovenija/.test(e.message));
  const controller = new AbortController();
  const pending = requestRoutePois('https://api.test', geometry, false, ((_: string, init: RequestInit) => new Promise((_r, reject) =>
    init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch, 30000, controller.signal);
  controller.abort();
  await assert.rejects(pending, (e: Error) => e instanceof PlanCancelledError);
});
