import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { RouteDetailSchema, SavedPlanSchema, SavedTrailPlanSchema, ScheduleWeatherSchema, computeSchedule, deriveWeatherWarnings, packingCount, parsePackingMap,
  preparePlan, storedChecklist, storedPlanRoute, trailCopyOf, type ChecklistItemId, type ScheduleWeather, type StoredPlan } from '../src/index';

// UI2 (docs/product/UI2_PRIPRAVA.md) AC5, AC7, AC8 and AC11.
const LJ = 'Europe/Ljubljana', DEPARTURE = '2027-05-15T08:00:00+02:00';
type Hour = [index: number, rain: number, wind: number];
const weather = (hours: Hour[], status: 'available' | 'partial' = 'available'): ScheduleWeather => ScheduleWeatherSchema.parse({status, source: 'open-meteo',
  retrievedAt: '2027-05-15T04:00:00.000Z', granularity: 'hourly', daily: [], points: hours.map(([pointIndex, precipitationProbability, windSpeedKmh]) => ({pointIndex,
    at: `2027-05-15T${String(8 + pointIndex).padStart(2, '0')}:20:00+02:00`, hour: `2027-05-15T${String(8 + pointIndex).padStart(2, '0')}:00:00+02:00`, temperatureC: 9, precipitationProbability, windSpeedKmh}))});

test('UI2 AC5: rain from 60 % and wind from 50 km/h; the displayed whole number decides', () => {
  assert.deepEqual(deriveWeatherWarnings(weather([[0, 59, 49]])), []);
  assert.deepEqual(deriveWeatherWarnings(weather([[0, 59.4, 49.4]])), []);                       // shown as 59 % and 49 km/h
  assert.deepEqual(deriveWeatherWarnings(weather([[0, 60, 50]])).map(w => [w.kind, w.value]), [['rain', 60], ['wind', 50]]);
  assert.deepEqual(deriveWeatherWarnings(weather([[0, 59.6, 49.5]])).map(w => [w.kind, w.value]), [['rain', 60], ['wind', 50]]);   // shown as 60 % and 50 km/h
});
test('UI2 AC5: the first rainy point and the windiest point are named, whatever the order of the data', () => {
  assert.deepEqual(deriveWeatherWarnings(weather([[3, 90, 55], [1, 65, 52], [2, 70, 71], [0, 10, 5]])), [
    {kind: 'rain', pointIndex: 1, at: '2027-05-15T09:20:00+02:00', value: 65}, {kind: 'wind', pointIndex: 2, at: '2027-05-15T10:20:00+02:00', value: 71}]);
});
test('UI2 AC5: a partial forecast warns from known points only; no forecast gives no warning', () => {
  assert.deepEqual(deriveWeatherWarnings(weather([[2, 80, 10]], 'partial')).map(w => w.pointIndex), [2]);
  assert.deepEqual(deriveWeatherWarnings(null), []);
  assert.deepEqual(deriveWeatherWarnings({status: 'unavailable', reason: 'provider_error', points: [], daily: []}), []);
});

const start = {latitude: 46, longitude: 14}, via = {latitude: 46.05, longitude: 14.05}, end = {latitude: 46.1, longitude: 14.1};
const create = (extra: object = {}): StoredPlan => ({kind: 'ors', plan: SavedPlanSchema.parse({id: 'create', name: 'Create', editor: 'create', routeId: null, geometrySource: 'openrouteservice',
  orderedWaypoints: [start, via, end], departureDateTime: null, plannedStops: [{id: 'stop-1', waypointIndex: 1, breakMinutes: 20, label: 'Koča', source: 'user'}], revision: 1,
  lastModified: '2027-01-01T10:00:00.000Z', request: {start, end, via: [via], date: '2027-05-15'}, waypointTimeZones: [LJ, LJ, LJ],
  results: {route: {distanceMeters: 5000, durationSeconds: 7200, elevationGainMeters: 300, geometry: {type: 'LineString', coordinates: [[14, 46], [14.05, 46.05], [14.1, 46.1]]},
    legs: [{startIndex: 0, endIndex: 1, distanceMeters: 2500, durationSeconds: 3600}, {startIndex: 1, endIndex: 2, distanceMeters: 2500, durationSeconds: 3600}]},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []}, ...extra})});
const planner = (): StoredPlan => ({kind: 'ors', plan: SavedPlanSchema.parse({id: 'planner', name: 'Planner', routeId: null, geometrySource: 'openrouteservice', orderedWaypoints: [start, end],
  departureDateTime: null, plannedStops: [], revision: 1, lastModified: '2026-11-23T10:00:00.000Z', request: {start, end, date: '2026-11-24'},   // an F2 record: no zones, pace or forecast
  results: {route: {distanceMeters: 1000, durationSeconds: 600, geometry: {type: 'LineString', coordinates: [[14, 46], [14.1, 46.1]]}},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []}})});
const root = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion as string;
const routes = JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8')).routes as {id: string; loop: boolean; ascentMeters: number | null}[];
const detail = RouteDetailSchema.parse(JSON.parse(readFileSync(join(root, version, 'routes', `${routes.find(r => !r.loop && r.ascentMeters !== null)!.id}.json`), 'utf8')));
const trail = (extra: object = {}): StoredPlan => ({kind: 'catalogue-trail', plan: SavedTrailPlanSchema.parse({id: 'trail', name: 'Trail', geometrySource: 'catalogue-trail', routeId: detail.id,
  trail: trailCopyOf(detail, version, '2027-01-01T10:00:00.000Z'), direction: 'one-way', stops: [], includeHighest: true, turnAroundBreakMinutes: 0, departureDateTime: null,
  durationModel: null, revision: 1, lastModified: '2027-01-01T10:00:00.000Z', ...extra})});

const count = (stored: StoredPlan, packed: ChecklistItemId[]) => packingCount(storedChecklist(stored)!, packed);
test('UI2 AC8, AC11: every stored plan kind, also the oldest F2 record, gets a count without a departure or a forecast', () => {
  for (const stored of [planner(), create(), trail()]) {
    const result = count(stored, ['phone', 'map', 'warm-layer']);
    assert.ok(result.total >= 7, stored.plan.id);
    assert.equal(result.done, 2, stored.plan.id);          // the warm layer is ticked but not on the list without a forecast
  }
});
test('UI2 AC8: the stored forecast changes the list only while it fits the route and the schedule', () => {
  for (const make of [create, trail]) {
    const route = storedPlanRoute(make({departureDateTime: DEPARTURE}))!;
    const schedule = computeSchedule(route, {departureDateTime: DEPARTURE, pace: null});
    assert.ok(schedule.status === 'available');
    const cold = ScheduleWeatherSchema.parse({...weather([[0, 70, 10]], 'partial'), points: [{pointIndex: 0, at: DEPARTURE, hour: DEPARTURE, temperatureC: 2, precipitationProbability: 70, windSpeedKmh: 10}]});
    const forecast = {routeFingerprint: route.fingerprint, scheduleFingerprint: schedule.fingerprint, weather: cold};
    const fits = count(make({departureDateTime: DEPARTURE, scheduleForecast: forecast}), ['warm-layer']);
    const without = count(make({departureDateTime: DEPARTURE}), ['warm-layer']);
    assert.equal(fits.total, without.total + 3);           // warm layer, hat and gloves, rain cover
    assert.deepEqual([fits.done, without.done], [1, 0]);
    // The same forecast at another pace belongs to another schedule.
    assert.deepEqual(count(make({departureDateTime: DEPARTURE, scheduleForecast: forecast, pace: 'relaxed'}), []), {done: 0, total: without.total});
  }
});
test('UI2 AC8: the count is the screen\'s own list; a departure that does not fit the zone is dropped, not guessed', () => {
  const stored = create({departureDateTime: DEPARTURE}), route = storedPlanRoute(stored)!;
  const prepared = preparePlan(route, {departureDateTime: DEPARTURE, pace: null, forecast: null});
  assert.equal(prepared.schedule.status, 'available');
  assert.deepEqual(count(stored, ['water']), packingCount(prepared.checklist, ['water']));
  assert.equal(preparePlan(route, {departureDateTime: '2027-05-15T08:00:00+09:00', pace: null, forecast: null}).inputs.departureDateTime, null);
});
test('UI2 AC7: "Zemljevid" is on every list and can be ticked; progress stored before UI2 still loads', () => {
  for (const stored of [planner(), create(), trail()]) {
    const list = preparePlan(storedPlanRoute(stored)!, {departureDateTime: null, pace: null, forecast: null}).checklist;
    assert.equal(list.items.filter(item => item.id === 'map').length, 1);
    assert.ok(list.items.every(item => item.label.length <= 30), 'labels stay short');
  }
  const old = JSON.stringify({'plan-a': {items: ['water', 'phone'], updatedAt: '2027-01-01T10:00:00.000Z'}});
  assert.deepEqual(parsePackingMap(old)['plan-a']!.items, ['water', 'phone']);
});
