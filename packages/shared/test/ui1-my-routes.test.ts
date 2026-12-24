import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { RouteDetailSchema, SavedPlanSchema, SavedTrailPlanSchema, arrangePlans, hikeDistanceMeters, hikeYears, parseStoredPlan, planDay, planFigures, planLine,
  trackLine, trailCopyOf, yearTotals, type FinishedHike, type StoredPlan } from '../src/index';

// UI1 AC2, AC4 and AC9. Plans go through the real schemas, so stored F2-F6b records are read unchanged.
const ors = (id: string, date: string, departure: string | null = null, extra: object = {}): StoredPlan => ({kind: 'ors', plan: SavedPlanSchema.parse({
  id, name: id, routeId: null, geometrySource: 'openrouteservice', orderedWaypoints: [{latitude: 46, longitude: 14}, {latitude: 46.1, longitude: 14.1}],
  departureDateTime: departure, plannedStops: [], revision: 1, lastModified: '2027-01-01T10:00:00.000Z', request: {start: {latitude: 46, longitude: 14}, end: {latitude: 46.1, longitude: 14.1}, date},
  results: {route: {distanceMeters: 5000, durationSeconds: 3600, elevationGainMeters: 300, geometry: {type: 'LineString', coordinates: [[14, 46], [14.1, 46.1]]}},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []},
  waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana'], ...extra})});

const root = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion as string;
const routes = JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8')).routes as {id: string; loop: boolean; ascentMeters: number | null}[];
const detail = RouteDetailSchema.parse(JSON.parse(readFileSync(join(root, version, 'routes', `${routes.find(r => !r.loop && r.ascentMeters !== null)!.id}.json`), 'utf8')));
const trail = (id: string, departure: string | null, direction: 'one-way' | 'return-same-way' = 'one-way', extra: object = {}): StoredPlan => ({kind: 'catalogue-trail', plan: SavedTrailPlanSchema.parse({
  id, name: id, geometrySource: 'catalogue-trail', routeId: detail.id, trail: trailCopyOf(detail, version, '2027-01-01T10:00:00.000Z'), direction, stops: [], includeHighest: false,
  turnAroundBreakMinutes: 0, departureDateTime: departure, durationModel: null, revision: 1, lastModified: '2027-01-01T10:00:00.000Z', ...extra})});
const ids = (plans: readonly StoredPlan[]) => plans.map(stored => stored.plan.id);
const NOON = Date.parse('2027-05-15T10:00:00Z');

test('UI1 AC2: the next hike is the earliest plan today or later; then upcoming, undated, past newest first', () => {
  const result = arrangePlans([ors('past-old', '2026-01-01'), trail('undated', null), ors('later', '2027-06-01'), ors('past-new', '2027-05-14'),
    trail('soon', '2027-05-20T08:00:00+02:00')], NOON);
  assert.equal(result.next?.plan.id, 'soon');
  assert.deepEqual(ids(result.others), ['later', 'undated', 'past-new', 'past-old']);
});

test('UI1 AC2: a plan of today stays the next hike all day; timed plans come before untimed ones', () => {
  const plans = [ors('no-time', '2027-05-15'), ors('ten', '2027-05-15', '2027-05-15T10:00:00+02:00'), ors('eight', '2027-05-15', '2027-05-15T08:00:00+02:00')];
  const result = arrangePlans(plans, Date.parse('2027-05-15T20:00:00Z'));   // 22:00 local, after both departures
  assert.equal(result.next?.plan.id, 'eight');
  assert.deepEqual(ids(result.others), ['ten', 'no-time']);
});

test('UI1 AC2: the day changes at midnight in Ljubljana, not in UTC', () => {
  const plans = [ors('saturday', '2027-05-15')];
  assert.equal(arrangePlans(plans, Date.parse('2027-05-15T21:59:00Z')).next?.plan.id, 'saturday');   // 23:59 local
  const after = arrangePlans(plans, Date.parse('2027-05-15T22:01:00Z'));                              // 00:01 local on Sunday
  assert.equal(after.next, null); assert.deepEqual(ids(after.others), ['saturday']);
});

test('UI1 AC2: without a dated future plan there is no next hike, and an empty list is empty', () => {
  assert.equal(arrangePlans([trail('undated', null)], NOON).next, null);
  assert.deepEqual(arrangePlans([], NOON), {next: null, others: []});
});

test('UI1: the departure decides the day; an ORS plan falls back to its request date', () => {
  assert.deepEqual(planDay(ors('a', '2027-05-01', '2027-05-15T08:30:00+02:00')), {date: '2027-05-15', time: '08:30'});
  assert.deepEqual(planDay(ors('a', '2027-05-01')), {date: '2027-05-01', time: null});
  assert.equal(planDay(trail('a', null)), null);
});

test('UI1: figures come from the stored plan at its own pace; missing values stay missing', () => {
  assert.deepEqual(planFigures(ors('a', '2027-05-15', null, {pace: 'relaxed'})), {distanceMeters: 5000, ascentMeters: 300, walkingSeconds: 4500});
  const bare = ors('b', '2027-05-15');
  assert.ok(bare.kind === 'ors'); delete (bare.plan.results.route as {elevationGainMeters?: number}).elevationGainMeters;
  assert.equal(planFigures(bare)!.ascentMeters, null);
  const one = planFigures(trail('c', null))!, back = planFigures(trail('d', null, 'return-same-way'))!;
  assert.equal(one.distanceMeters, detail.distanceMeters); assert.equal(one.ascentMeters, detail.ascentMeters);
  assert.ok(Math.abs(back.distanceMeters - 2 * detail.distanceMeters) < 1);
  assert.equal(back.ascentMeters, detail.ascentMeters! + detail.descentMeters!);
  assert.deepEqual(planLine(ors('a', '2027-05-15')), [[14, 46], [14.1, 46.1]]);
  assert.equal(planLine(trail('c', null)).length, detail.geometry.coordinates.length);
});

test('UI1 AC9: both stored kinds are read; unreadable and unknown records are reported, not dropped', () => {
  for (const stored of [ors('a', '2027-05-15'), trail('b', null)]) {
    const read = parseStoredPlan(JSON.stringify(stored.plan));
    assert.ok(read.ok); assert.equal(read.stored.kind, stored.kind); assert.equal(read.stored.plan.id, stored.plan.id);
  }
  assert.deepEqual(parseStoredPlan('{broken'), {ok: false, reason: 'unreadable'});
  assert.deepEqual(parseStoredPlan('{"geometrySource":"future"}'), {ok: false, reason: 'unsupported'});
});

const hike = (id: string, startedAt: string, walked: number | null, ascent: number | null): FinishedHike => ({v: 1, id, uid: 'u', plan: {kind: 'ors', planId: null, name: id},
  track: [[0, 46, 14, 5], [1000, 46.1, 14.1, 5]], summary: {startedAt: Date.parse(startedAt), finishedAt: Date.parse(startedAt) + 3_600_000, elapsedSeconds: 3600, movingSeconds: 3000,
    plannedElapsedSeconds: null, routeWalkedMeters: walked, routeLengthMeters: 9000, trackMeters: 7000, profileAscentMeters: ascent, plannedAscentMeters: 999, gaps: [], offRouteWarnings: 0}});

test('UI1 AC4: year totals add distance and only measured ascent, and never the planned ascent', () => {
  const hikes = [hike('a', '2027-05-15T06:00:00Z', 5000, 400), hike('b', '2027-06-15T06:00:00Z', null, null), hike('c', '2026-06-15T06:00:00Z', 1000, 50)];
  assert.deepEqual(yearTotals(hikes, 2027), {hikes: 2, distanceMeters: 12000, ascentMeters: 400, hikesWithAscent: 1});
  assert.deepEqual(yearTotals([hikes[1]!], 2027), {hikes: 1, distanceMeters: 7000, ascentMeters: null, hikesWithAscent: 0});
  assert.deepEqual(yearTotals([], 2027), {hikes: 0, distanceMeters: 0, ascentMeters: null, hikesWithAscent: 0});
  assert.deepEqual(hikeYears(hikes), [2027, 2026]);
  assert.equal(hikeDistanceMeters(hikes[1]!), 7000);
  assert.deepEqual(trackLine(hikes[0]!), [[14, 46], [14.1, 46.1]]);
});

test('UI1 AC4: a hike started just after New Year in Ljubljana belongs to the new year', () => {
  assert.deepEqual(hikeYears([hike('a', '2026-12-31T23:30:00Z', 1, null)]), [2027]);
});
