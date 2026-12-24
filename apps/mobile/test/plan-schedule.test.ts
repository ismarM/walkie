import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SavedPlanSchema, preparePlan, scheduleFingerprint } from '@walkie/shared';
import { clockLabel, emptyScheduleState, localClock, localDateLabel, longDateLabel, scheduleContent, savedScheduleFields,
  scheduleFromSaved, usableDeparture, ageLabel } from '../src/plan-schedule';
import { toSavedPlan, emptyDraft, draftFingerprint, plannedStops } from '../src/route-draft';
import { LJ, routeSnapshot, weatherFor } from './preparation-fixtures';

const route = routeSnapshot();
const stateWith = (over = {}) => ({...emptyScheduleState(), departureDateTime: '2027-07-10T08:00:00+02:00', ...over});

test('usableDeparture drops a departure whose offset does not fit the start zone, never guesses', () => {
  assert.equal(usableDeparture(stateWith(), [LJ, LJ]), '2027-07-10T08:00:00+02:00');
  assert.equal(usableDeparture(stateWith({departureDateTime: '2027-07-10T08:00:00+01:00'}), [LJ, LJ]), null);
  assert.equal(usableDeparture(stateWith(), null), null);
  assert.equal(usableDeparture(stateWith(), [null, LJ]), null);
  assert.deepEqual(preparePlan(route, stateWith({pace: 'relaxed'})).inputs, {departureDateTime: '2027-07-10T08:00:00+02:00', pace: 'relaxed'});
});

test('AC-W3 the forecast is current only for exactly this route and schedule', () => {
  const {inputs} = preparePlan(route, stateWith());
  const weather = weatherFor({route, schedule: inputs});
  const state = stateWith({forecast: {routeFingerprint: route.fingerprint, scheduleFingerprint: scheduleFingerprint(route, inputs), weather}});
  assert.ok(preparePlan(route, state).forecast);
  assert.equal(preparePlan({...route, fingerprint: 'f'.repeat(28)}, state).forecast, null);
  const longer = {...route, stops: [{...route.stops[0]!, breakMinutes: 30}]};
  assert.equal(preparePlan(longer, state).forecast, null);
  assert.equal(preparePlan(route, {...state, pace: 'brisk'}).forecast, null);
});

test('saved plan carries departure, zones, pace and forecast; old plans (also with pre-F5R AI advice) parse and restore', () => {
  const draft = emptyDraft('2027-07-10');
  const points = [{id: 'a', point: {latitude: 46.3586, longitude: 14.3906}}, {id: 'b', point: {latitude: 46.3544, longitude: 14.3977}}, {id: 'c', point: {latitude: 46.3503, longitude: 14.4047}}];
  const request = {start: points[0]!.point, via: [points[1]!.point], end: points[2]!.point, date: '2027-07-10'};
  const result = {route: {distanceMeters: 2400, durationSeconds: 4200, elevationGainMeters: 100, geometry: {type: 'LineString' as const, coordinates: points.map(p => [p.point.longitude, p.point.latitude] as [number, number])},
    legs: [{distanceMeters: 1300, durationSeconds: 2400, startIndex: 0, endIndex: 1}, {distanceMeters: 1100, durationSeconds: 1800, startIndex: 1, endIndex: 2}]},
    weather: {status: 'unavailable' as const, samples: []}, pointsOfInterest: {status: 'unavailable' as const, items: []}, warnings: [], waypointTimeZones: [LJ, LJ, LJ]};
  const full = {...draft, points, stops: [{pointId: 'b', breakMinutes: 20, source: 'user' as const}],
    calculated: {fingerprint: draftFingerprint(points), points, request, plan: result}};
  assert.equal(plannedStops(full)[0]!.breakMinutes, 20);
  const saved = toSavedPlan(full, 'Pot', 'save', new Date('2027-07-09T10:00:00Z'), () => 'plan-1', stateWith({pace: 'brisk'}));
  assert.ok(saved); assert.equal(saved!.departureDateTime, '2027-07-10T08:00:00+02:00'); assert.equal(saved!.pace, 'brisk');
  assert.deepEqual(saved!.waypointTimeZones, [LJ, LJ, LJ]);
  const restored = scheduleFromSaved(SavedPlanSchema.parse(JSON.parse(JSON.stringify(saved))));
  assert.equal(restored.departureDateTime, '2027-07-10T08:00:00+02:00'); assert.equal(restored.pace, 'brisk');
  // A mismatching offset never reaches the record (and never makes saving fail): the departure is dropped.
  const dropped = toSavedPlan(full, 'Pot', 'save', new Date(), () => 'plan-2', stateWith({departureDateTime: '2027-07-10T08:00:00+05:00'}));
  assert.equal(dropped!.departureDateTime, null);
  // No schedule at all keeps the F4 record shape.
  const plain = toSavedPlan(full, 'Pot', 'save', new Date(), () => 'plan-3');
  assert.equal(plain!.departureDateTime, null); assert.equal(plain!.pace, undefined); assert.equal('preparation' in plain!, false);
  assert.deepEqual(savedScheduleFields(emptyScheduleState(), {results: {}}), {departureDateTime: null});
  // F5R D3: a plan saved with AI advice still opens; the advice is not restored and is not written back.
  const legacy = {...JSON.parse(JSON.stringify(saved)), preparation: {routeFingerprint: route.fingerprint, scheduleFingerprint: 'x', weatherFingerprint: null,
    preferencesFingerprint: 'p', generatedAt: '2027-07-09T10:00:00.000Z', source: 'mistral', suggestions: {summary: 's'}, noticeCodes: []}};
  const reopened = SavedPlanSchema.parse(legacy);
  const state = scheduleFromSaved(reopened);
  assert.equal(state.departureDateTime, '2027-07-10T08:00:00+02:00'); assert.equal(state.pace, 'brisk');
  assert.equal('preparation' in state, false);
  assert.equal('preparation' in savedScheduleFields(state, reopened), false);
});

test('display helpers: local clock/date come from the ISO digits (the waypoint zone), never the device zone', () => {
  assert.equal(localClock('2027-07-10T08:05:00+02:00'), '08:05');
  assert.equal(localDateLabel('2027-07-10T08:05:00+02:00'), 'sob., 10. 7. 2027');
  assert.equal(clockLabel('2027-07-10T08:05:00+02:00'), '8.05'); assert.equal(longDateLabel('2027-07-10'), 'Sobota, 10. 7. 2027');
  assert.equal(ageLabel(0), 'pravkar'); assert.equal(ageLabel(20), 'pred 20 min'); assert.equal(ageLabel(185), 'pred 3 h 5 min');
});

test('UI2 §3.7: departure, pace and a refreshed forecast are changes to save; looked-up time zones are not', () => {
  const base = scheduleContent(stateWith()), weather = weatherFor({route, schedule: preparePlan(route, stateWith()).inputs});
  const forecast = {routeFingerprint: route.fingerprint, scheduleFingerprint: 'a', weather};
  assert.deepEqual(scheduleContent(stateWith({zones: [LJ, LJ, LJ]})), base);
  assert.deepEqual(scheduleContent({departureDateTime: '2027-07-10T08:00:00+02:00'}), base);   // a stored plan without optional fields
  assert.notDeepEqual(scheduleContent(stateWith({departureDateTime: '2027-07-10T08:05:00+02:00'})), base);
  assert.notDeepEqual(scheduleContent(stateWith({pace: 'brisk'})), base);
  assert.notDeepEqual(scheduleContent(stateWith({forecast})), base);
  assert.notDeepEqual(scheduleContent(stateWith({forecast: {...forecast, weather: {...weather, retrievedAt: '2027-07-09T11:00:00.000Z'}}})), scheduleContent(stateWith({forecast})));
});
