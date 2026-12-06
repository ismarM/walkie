import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SavedPlanSchema, scheduleFingerprint, weatherFingerprint } from '@walkie/shared';
import { adviceOutdatedReasons, emptyScheduleState, forecastCurrent, inputsOf, localClock, localDateLabel, preferencesFingerprint, savedScheduleFields,
  scheduleFromSaved, usableDeparture, ageLabel } from '../src/plan-schedule';
import { toSavedPlan, emptyDraft, draftFingerprint, plannedStops } from '../src/route-draft';
import { LJ, routeSnapshot, weatherFor, preparationInput } from './preparation-fixtures';

const route = routeSnapshot();
const stateWith = (over = {}) => ({...emptyScheduleState(), departureDateTime: '2027-07-10T08:00:00+02:00', ...over});

test('usableDeparture drops a departure whose offset does not fit the start zone, never guesses', () => {
  assert.equal(usableDeparture(stateWith(), [LJ, LJ]), '2027-07-10T08:00:00+02:00');
  assert.equal(usableDeparture(stateWith({departureDateTime: '2027-07-10T08:00:00+01:00'}), [LJ, LJ]), null);
  assert.equal(usableDeparture(stateWith(), null), null);
  assert.equal(usableDeparture(stateWith(), [null, LJ]), null);
  assert.deepEqual(inputsOf(stateWith({pace: 'relaxed'}), route), {departureDateTime: '2027-07-10T08:00:00+02:00', pace: 'relaxed'});
});

test('AC-W3 outdated reasons: route, schedule, weather and preferences are independent and local', () => {
  const inputs = inputsOf(stateWith(), route);
  const weather = weatherFor({...preparationInput, route, schedule: inputs});
  const advice = {routeFingerprint: route.fingerprint, scheduleFingerprint: scheduleFingerprint(route, inputs), weatherFingerprint: weatherFingerprint(weather),
    preferencesFingerprint: preferencesFingerprint({experience: null, availableMinutes: null}), generatedAt: '2027-07-09T10:00:00.000Z', source: 'mock' as const,
    suggestions: {summary: 's', equipment: [{item: 'a', reason: 'b'}], tips: ['t'], weatherConsiderations: [], stopNotes: [], warnings: [], limitations: ['l']}, noticeCodes: []};
  const state = stateWith({forecast: {routeFingerprint: route.fingerprint, scheduleFingerprint: advice.scheduleFingerprint, weather}, preparation: advice});
  assert.deepEqual(adviceOutdatedReasons(state, route, inputs), []);
  assert.ok(forecastCurrent(state, route, inputs));
  assert.deepEqual(adviceOutdatedReasons({...state, preferences: {experience: 'beginner', availableMinutes: null}}, route, inputs), ['preferences']);
  assert.deepEqual(adviceOutdatedReasons(state, {...route, fingerprint: 'f'.repeat(28)}, inputs), ['route']); // same legs and breaks: only the line changed
  const longer = {...route, stops: [{...route.stops[0]!, breakMinutes: 30}]};
  assert.deepEqual(adviceOutdatedReasons(state, longer, inputs), ['schedule']);
  assert.equal(forecastCurrent(state, longer, inputs), null);
  const changedWeather = weatherFor({...preparationInput, route, schedule: inputs});
  if (changedWeather.status !== 'unavailable') changedWeather.points[0]!.temperatureC += 5;
  assert.deepEqual(adviceOutdatedReasons({...state, forecast: {...state.forecast!, weather: changedWeather}}, route, inputs), ['weather']);
});

test('saved plan carries departure, zones, pace, forecast and advice; old plans parse and restore to an empty schedule', () => {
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
  assert.equal(plain!.departureDateTime, null); assert.equal(plain!.pace, undefined); assert.equal(plain!.preparation, undefined);
  assert.deepEqual(savedScheduleFields(emptyScheduleState(), {results: {}}), {departureDateTime: null});
});

test('display helpers: local clock/date come from the ISO digits (the waypoint zone), never the device zone', () => {
  assert.equal(localClock('2027-07-10T08:05:00+02:00'), '08:05');
  assert.equal(localDateLabel('2027-07-10T08:05:00+02:00'), 'sob., 10. 7. 2027');
  assert.equal(ageLabel(0), 'pravkar'); assert.equal(ageLabel(20), 'pred 20 min'); assert.equal(ageLabel(185), 'pred 3 h 5 min');
});
