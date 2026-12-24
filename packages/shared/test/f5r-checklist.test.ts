import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPreparationChecklist, computeSchedule, CHECKLIST_NOTE_TEXT, PREPARATION_RULES, ScheduleWeatherSchema, SelectedRouteSnapshotSchema,
  type ChecklistItemId, type ScheduleWeather, type SelectedRouteSnapshot} from '../src';

// F5R acceptance (docs/product/F5R_DETERMINISTIC_PREPARATION.md): fixed rules, each item names its trigger,
// missing data produces a note, never a guessed item.
const LJ = 'Europe/Ljubljana';
function route(over: {gain?: number | null; seconds?: number; breakMinutes?: number} = {}): SelectedRouteSnapshot {
  const seconds = over.seconds ?? 7200;
  return SelectedRouteSnapshotSchema.parse({
    fingerprint: 'b'.repeat(28), geometryOrigin: 'ors', publishedRouteId: null, matchStatus: 'not_applicable',
    waypoints: [{latitude: 46.3, longitude: 14.3, timeZone: LJ}, {latitude: 46.35, longitude: 14.35, timeZone: LJ}, {latitude: 46.4, longitude: 14.4, timeZone: LJ}],
    legs: [{distanceMeters: 2500, durationSeconds: seconds / 2}, {distanceMeters: 2500, durationSeconds: seconds / 2}],
    stats: {distanceMeters: 5000, elevationGainMeters: over.gain === undefined ? 300 : over.gain, providerDurationSeconds: seconds, statsSource: 'ors'},
    stops: over.breakMinutes !== undefined ? [{waypointIndex: 1, label: 'Koča', breakMinutes: over.breakMinutes, source: 'user'}] : []});
}
const at = (departure: string, r = route()) => computeSchedule(r, {departureDateTime: departure, pace: null});
const morning = '2027-07-10T08:00:00+02:00';
type Hour = {t?: number; p?: number; w?: number};
function weather(hours: [Hour, Hour, Hour] | Hour[], status: 'available' | 'partial' = 'available', sun = {rise: '05:10', set: '20:50'}): ScheduleWeather {
  const times = ['08:00', '09:00', '10:00'];
  return ScheduleWeatherSchema.parse({status, source: 'open-meteo', retrievedAt: '2027-07-10T06:00:00.000Z', granularity: 'hourly',
    points: hours.map((hour, index) => ({pointIndex: index, at: `2027-07-10T${times[index]}:00+02:00`, hour: `2027-07-10T${times[index]}:00+02:00`,
      temperatureC: hour.t ?? 15, precipitationProbability: hour.p ?? 0, windSpeedKmh: hour.w ?? 5})),
    daily: [{pointIndex: 0, date: '2027-07-10', sunrise: `2027-07-10T${sun.rise}:00+02:00`, sunset: `2027-07-10T${sun.set}:00+02:00`}]});
}
const mild = (): [Hour, Hour, Hour] => [{}, {}, {}];
function run(w: ScheduleWeather | null, r = route(), departure: string | null = morning) {
  const schedule = departure === null ? {status: 'unavailable', reason: 'no_departure'} as const : at(departure, r);
  return buildPreparationChecklist({route: r, schedule, weather: w, walkingSeconds: r.stats.providerDurationSeconds});
}
const ids = (result: ReturnType<typeof run>) => result.items.map(item => item.id);
const item = (result: ReturnType<typeof run>, id: ChecklistItemId) => result.items.find(entry => entry.id === id);

test('F5R-1 base checklist is always present, in a fixed order, each item with at least one reason', () => {
  const result = run(weather(mild()));
  assert.deepEqual(ids(result), ['footwear', 'shell', 'water', 'food', 'first-aid', 'phone', 'map']);
  assert.ok(result.items.every(entry => entry.reasons.length > 0 && entry.reasons.every(reason => reason.trim().length > 0)));
  assert.deepEqual(result.notes, []);
  assert.equal(item(result, 'shell')!.label, 'Vetrovka'); assert.equal(item(result, 'shell')!.detail, 'Vetrovka ali lahka jakna');
});
test('F5R-2 deterministic: identical input gives an identical checklist', () => {
  const w = weather([{t: 3, p: 70, w: 40}, {t: 28}, {}]);
  assert.deepEqual(run(w), run(w));
});
test('F5R-3 temperature boundaries: < 12 °C extra layer, < 5 °C warm layer + hat/gloves, reason names value, place and time', () => {
  assert.equal(item(run(weather([{t: 12}, {}, {}])), 'warm-layer'), undefined);
  const cool = run(weather([{}, {t: 11.6}, {}]), route({breakMinutes: 0}));
  assert.equal(item(cool, 'warm-layer')!.label, 'Topla plast'); assert.equal(item(cool, 'warm-layer')!.detail, 'Dodatna topla plast (flis ali pulover)');
  assert.equal(item(cool, 'hat-gloves'), undefined);
  assert.deepEqual(item(cool, 'warm-layer')!.reasons, ['Najnižja napoved na poti: 12 °C (Koča, 09:00).']); // rounded for display
  assert.equal(item(run(weather([{t: 5}, {}, {}])), 'hat-gloves'), undefined);
  const cold = run(weather([{}, {}, {t: 4.9}]));
  assert.equal(item(cold, 'warm-layer')!.label, 'Topla plast'); assert.equal(item(cold, 'warm-layer')!.detail, 'Topla plast (flis ali puhovka)');
  assert.match(item(cold, 'hat-gloves')!.reasons[0]!, /5 °C \(cilj, 10:00\)/);
});
test('F5R-4 heat ≥ 25 °C adds sun protection and raises water to 0.75 L/h', () => {
  assert.equal(item(run(weather([{t: 24.9}, {}, {}])), 'sun'), undefined);
  const hot = run(weather([{t: 25}, {}, {}]));
  assert.match(item(hot, 'sun')!.reasons[0]!, /25 °C \(začetek, 08:00\)/);
  assert.equal(item(hot, 'water')!.label, 'Voda: okoli 1,5 L'); // 2 h × 0.75
  assert.equal(item(run(weather(mild())), 'water')!.label, 'Voda: okoli 1 L'); // 2 h × 0.5
});
test('F5R-5 precipitation: ≥ 30 % waterproof jacket, ≥ 60 % rain cover; wind ≥ 30 km/h adds a reason to the shell', () => {
  assert.equal(item(run(weather([{p: 29}, {}, {}])), 'shell')!.label, 'Vetrovka'); assert.equal(item(run(weather([{p: 29}, {}, {}])), 'shell')!.detail, 'Vetrovka ali lahka jakna');
  const wet = run(weather([{}, {p: 30}, {}]));
  assert.equal(item(wet, 'shell')!.label, 'Nepremočljiva jakna');
  assert.equal(item(wet, 'rain-cover'), undefined);
  assert.match(item(run(weather([{p: 60}, {}, {}])), 'rain-cover')!.reasons[0]!, /60 %/);
  const windy = run(weather([{w: 30}, {}, {}]));
  assert.equal(item(windy, 'shell')!.label, 'Vetrovka'); assert.equal(item(windy, 'shell')!.detail, 'Vetrovka ali lahka jakna');
  assert.ok(item(windy, 'shell')!.reasons.some(reason => reason.includes('30 km/h')));
  assert.equal(item(run(weather([{w: 29}, {}, {}])), 'shell')!.reasons.length, 1);
});
test('F5R-6 ascent boundaries: ≥ 600 m spare shirt, ≥ 800 m poles; unknown ascent is a note, not an item', () => {
  assert.deepEqual([599, 600, 799, 800].map(gain => [item(run(weather(mild()), route({gain})), 'spare-shirt') !== undefined, item(run(weather(mild()), route({gain})), 'poles') !== undefined]),
    [[false, false], [true, false], [true, false], [true, true]]);
  const unknown = run(weather(mild()), route({gain: null}));
  assert.equal(item(unknown, 'spare-shirt'), undefined);
  assert.ok(unknown.notes.includes('NO_ELEVATION'));
});
test('F5R-7 duration: water scales and rounds up to 0.5 L; meal from 4 h and power bank from 6 h of elapsed time (breaks count)', () => {
  const r = route({seconds: 3 * 3600 + 60}); // just over 3 h walking → 1.51 L → 2 L
  assert.equal(item(run(weather(mild()), r), 'water')!.label, 'Voda: okoli 2 L');
  assert.equal(item(run(weather(mild()), r), 'food')!.label, 'Prigrizek');
  const withBreak = route({seconds: 3 * 3600 + 60, breakMinutes: 60}); // 4 h elapsed
  assert.equal(item(run(weather(mild()), withBreak), 'food')!.label, 'Obrok in prigrizki');
  assert.equal(item(run(weather(mild()), withBreak), 'phone')!.label, 'Napolnjen telefon');
  const long = route({seconds: 6 * 3600});
  assert.equal(item(run(null, long, '2027-07-10T06:00:00+02:00'), 'phone')!.label, 'Telefon in prenosna baterija'); assert.equal(item(run(null, long, '2027-07-10T06:00:00+02:00'), 'phone')!.detail, 'Napolnjen telefon in prenosna baterija');
});
test('F5R-8 darkness: start before sunrise or finish later than 60 min before sunset → headlamp with the times', () => {
  assert.equal(item(run(weather(mild())), 'headlamp'), undefined);
  const early = run(weather(mild(), 'available', {rise: '08:30', set: '20:50'}));
  assert.deepEqual(item(early, 'headlamp')!.reasons, ['Odhod 08:00, sončni vzhod 08:30.']);
  const late = run(weather(mild(), 'available', {rise: '05:10', set: '10:59'})); // arrival 10:00 is 59 min before sunset
  assert.deepEqual(item(late, 'headlamp')!.reasons, ['Prihod ≈ 10:00, sončni zahod 10:59.']);
  assert.equal(item(run(weather(mild(), 'available', {rise: '05:10', set: '11:00'})), 'headlamp'), undefined); // exactly 60 min
});
test('F5R-9 missing data never produces weather items: no departure, no forecast, unavailable, partial', () => {
  const weatherItems: ChecklistItemId[] = ['warm-layer', 'hat-gloves', 'sun', 'rain-cover', 'headlamp'];
  const cold = weather([{t: -5, p: 90, w: 60}, {t: -5}, {t: -5}]);
  const none = run(cold, route(), null);
  assert.deepEqual(none.notes, ['NO_DEPARTURE']);
  assert.ok(weatherItems.every(id => item(none, id) === undefined));
  assert.equal(item(none, 'shell')!.label, 'Vetrovka'); assert.equal(item(none, 'shell')!.detail, 'Vetrovka ali lahka jakna');
  assert.equal(item(none, 'water')!.label, 'Voda: okoli 1 L'); // from the route's walking estimate
  assert.deepEqual(run(null).notes, ['NO_FORECAST']);
  assert.deepEqual(run({status: 'unavailable', reason: 'provider_error', points: [], daily: []}).notes, ['WEATHER_UNAVAILABLE']);
  const partial = run(weather([{t: 3}], 'partial'));
  assert.deepEqual(partial.notes, ['WEATHER_PARTIAL']);
  assert.ok(item(partial, 'hat-gloves')); // known values are used
  for (const note of Object.keys(CHECKLIST_NOTE_TEXT)) assert.ok(CHECKLIST_NOTE_TEXT[note as keyof typeof CHECKLIST_NOTE_TEXT].length > 0);
});
test('F5R-10 no timing model: water falls back to the minimum with a stated reason', () => {
  const r = route();
  const result = buildPreparationChecklist({route: r, schedule: {status: 'unavailable', reason: 'no_timing_model'}, weather: null, walkingSeconds: null});
  assert.deepEqual(result.notes, ['NO_TIMING']);
  assert.equal(item(result, 'water')!.label, `Voda: okoli ${PREPARATION_RULES.minWaterLitres} L`);
  assert.equal(item(result, 'food')!.label, 'Prigrizek');
});
test('F5R-11 water is a rough, conservative estimate with an explicit "take more" reason, also without timing', () => {
  const water = item(run(weather(mild())), 'water')!;
  assert.equal(water.label, 'Voda: okoli 1 L');
  assert.deepEqual(water.reasons, ['Groba ocena: ≈ 2 h 0 min hoje × 0,5 L na uro, najmanj 1 L.', 'Ob vročini, večjem naporu ali brez možnosti dolivanja vzemi več.']);
  const unknown = buildPreparationChecklist({route: route(), schedule: {status: 'unavailable', reason: 'no_timing_model'}, weather: null, walkingSeconds: null});
  assert.deepEqual(item(unknown, 'water')!.reasons, ['Čas hoje ni znan, zato je to le osnovna količina.', 'Ob vročini, večjem naporu ali brez možnosti dolivanja vzemi več.']);
});
