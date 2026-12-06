import {test} from 'node:test';
import assert from 'node:assert/strict';
import {computeSchedule, deriveWarnings, weatherFingerprint, forecastAgeMinutes, isForecastStale, FORECAST_STALE_AFTER_MINUTES,
  PreparationSuggestionsSchema, PreparationSuggestionsJsonSchema, PreparationRequestSchema, PreparationContextSchema,
  expectedNoticeCodes, checkSuggestionsAgainstContext, SavedPlanSchema, ScheduleWeatherSchema, SelectedRouteSnapshotSchema,
  type ScheduleWeather, type PreparationContext} from '../src';

const LJ = 'Europe/Ljubljana';
const snapshot = SelectedRouteSnapshotSchema.parse({
  fingerprint: 'b'.repeat(28), geometryOrigin: 'ors', publishedRouteId: null, matchStatus: 'not_applicable',
  waypoints: [{latitude: 46.3, longitude: 14.3, timeZone: LJ}, {latitude: 46.4, longitude: 14.4, timeZone: LJ}],
  legs: [{distanceMeters: 5000, durationSeconds: 7200}], stats: {distanceMeters: 5000, elevationGainMeters: 300, providerDurationSeconds: 7200, statsSource: 'ors'}, stops: []});
const schedule = computeSchedule(snapshot, {departureDateTime: '2027-07-10T17:00:00+02:00', pace: null});
const weather = (over: Record<string, unknown> = {}): ScheduleWeather => ScheduleWeatherSchema.parse({
  status: 'available', source: 'open-meteo', retrievedAt: '2027-07-10T10:00:00.000Z', granularity: 'hourly',
  points: [{pointIndex: 1, at: '2027-07-10T19:00:00+02:00', hour: '2027-07-10T19:00:00+02:00', temperatureC: 18.4, precipitationProbability: 40.2, windSpeedKmh: 12.4}],
  daily: [{pointIndex: 0, date: '2027-07-10', sunrise: '2027-07-10T05:10:00+02:00', sunset: '2027-07-10T20:50:00+02:00'},
    {pointIndex: 1, date: '2027-07-10', sunrise: '2027-07-10T05:10:00+02:00', sunset: '2027-07-10T18:30:00+02:00'}], ...over});
const now = Date.parse('2027-07-09T10:00:00Z');

test('AC-W5 warnings are deterministic, ordered by priority and include the approximate-estimate notice', () => {
  const codes = deriveWarnings(schedule, weather(), 100, now).map(w => w.code);
  assert.deepEqual(codes, ['ARRIVES_AFTER_SUNSET', 'TIME_BUDGET_EXCEEDED', 'ESTIMATE_APPROXIMATE']); // 19:00 > 18:30 sunset, 120 min > 100 min budget
  assert.deepEqual(deriveWarnings(schedule, null, null, now).map(w => w.code), ['ESTIMATE_APPROXIMATE']);
  assert.deepEqual(deriveWarnings({status: 'unavailable', reason: 'no_departure'}, null, null, now), []);
  assert.ok(deriveWarnings(schedule, null, null, Date.parse('2027-07-11T00:00:00Z')).some(w => w.code === 'DEPARTURE_IN_PAST'));
});
test('budget compares elapsed time including breaks', () => {
  const withBreak = computeSchedule({...snapshot, waypoints: [...snapshot.waypoints.slice(0, 1), {latitude: 46.35, longitude: 14.35, timeZone: LJ}, snapshot.waypoints[1]!],
    legs: [{distanceMeters: 2500, durationSeconds: 3600}, {distanceMeters: 2500, durationSeconds: 3600}],
    stops: [{waypointIndex: 1, label: 'Odmor', breakMinutes: 30, source: 'user'}]}, {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null});
  assert.equal(deriveWarnings(withBreak, null, 140, now).some(w => w.code === 'TIME_BUDGET_EXCEEDED'), true); // 120 walking + 30 break
  assert.equal(deriveWarnings(withBreak, null, 150, now).some(w => w.code === 'TIME_BUDGET_EXCEEDED'), false);
});
test('AC-W3 weather fingerprint follows what is displayed (rounded values), not raw floats', () => {
  const base = weatherFingerprint(weather());
  assert.equal(weatherFingerprint(weather({points: [{...weather().points[0]!, temperatureC: 18.2}]})), base);
  assert.notEqual(weatherFingerprint(weather({points: [{...weather().points[0]!, temperatureC: 19.2}]})), base);
  assert.equal(weatherFingerprint({status: 'unavailable', reason: 'no_schedule', points: [], daily: []}), null);
});
test('AC-W2 forecast freshness: age in minutes, stale after the approved 180 minutes', () => {
  assert.equal(FORECAST_STALE_AFTER_MINUTES, 180);
  const t = Date.parse('2027-07-10T10:00:00.000Z');
  assert.equal(forecastAgeMinutes('2027-07-10T10:00:00.000Z', t + 20 * 60000), 20);
  assert.equal(isForecastStale('2027-07-10T10:00:00.000Z', t + 179 * 60000), false);
  assert.equal(isForecastStale('2027-07-10T10:00:00.000Z', t + 180 * 60000), true);
});
test('weather schema: one forecast per point; unavailable carries no values', () => {
  assert.equal(ScheduleWeatherSchema.safeParse({...weather(), points: [weather().points[0], weather().points[0]]}).success, false);
  assert.equal(ScheduleWeatherSchema.safeParse({status: 'unavailable', reason: 'provider_error', points: weather().points, daily: []}).success, false);
});

const request = {schemaVersion: 2, requestId: 'req_1', route: snapshot, schedule: {departureDateTime: '2027-07-10T17:00:00+02:00', pace: null},
  preferences: {experience: null, availableMinutes: null}};
test('AC-A1 preparation request v2 is strict; v1 shape (hike, via) is rejected; no route recalculation fields exist', () => {
  assert.equal(PreparationRequestSchema.safeParse(request).success, true);
  assert.equal(PreparationRequestSchema.safeParse({...request, schemaVersion: 1}).success, false);
  assert.equal(PreparationRequestSchema.safeParse({...request, hike: {}}).success, false);
  assert.equal(PreparationRequestSchema.safeParse({...request, route: {...snapshot, geometry: {}}}).success, false);
  assert.equal(PreparationRequestSchema.safeParse({...request, schedule: {departureDateTime: '2027-07-10 17:00', pace: null}}).success, false);
});
const suggestions = {summary: 's', equipment: [{item: 'Voda', reason: 'r'}], tips: ['t'], weatherConsiderations: [], stopNotes: [], warnings: [], limitations: ['l']};
test('AC-A2 suggestions schema has no coordinate/route/detour fields and rejects them', () => {
  assert.equal(PreparationSuggestionsSchema.safeParse(suggestions).success, true);
  for (const extra of ['route', 'detour', 'coordinates', 'alternativeRoute', 'poiSuggestions']) {
    assert.equal(PreparationSuggestionsSchema.safeParse({...suggestions, [extra]: []}).success, false, extra);
  }
  const keys = Object.keys((PreparationSuggestionsJsonSchema as {properties: object}).properties);
  assert.deepEqual(keys, ['summary', 'equipment', 'tips', 'weatherConsiderations', 'stopNotes', 'warnings', 'limitations']);
});
test('stop notes must reference unique selected stops; unavailable weather forbids considerations; notices derive from facts', () => {
  const context = PreparationContextSchema.parse({route: {distanceMeters: 5000, elevationGainMeters: null, providerWalkingSeconds: 7200, statsSource: 'ors', waypointCount: 3},
    schedule: {status: 'unavailable', reason: 'no_departure'}, weather: {status: 'unavailable', reason: 'no_schedule', points: [], daily: []},
    stops: [{pointIndex: 1, label: 'Koča', category: 'mountain_hut', source: 'openstreetmap', breakMinutes: 15}], preferences: {experience: null, availableMinutes: null}}) as PreparationContext;
  assert.equal(checkSuggestionsAgainstContext(context, {...suggestions, stopNotes: [{pointIndex: 1, note: 'n'}]}), null);
  assert.ok(checkSuggestionsAgainstContext(context, {...suggestions, stopNotes: [{pointIndex: 2, note: 'n'}]}));
  assert.ok(checkSuggestionsAgainstContext(context, {...suggestions, stopNotes: [{pointIndex: 1, note: 'a'}, {pointIndex: 1, note: 'b'}]}));
  assert.ok(checkSuggestionsAgainstContext(context, {...suggestions, weatherConsiderations: ['x']}));
  assert.deepEqual(expectedNoticeCodes({schedule: context.schedule, weather: context.weather, elevationGainMeters: null, stopCount: 0}),
    ['SCHEDULE_NOT_SET', 'WEATHER_UNAVAILABLE', 'ELEVATION_UNAVAILABLE', 'NO_STOPS']);
  assert.deepEqual(expectedNoticeCodes({schedule: {status: 'unavailable', reason: 'no_timing_model'}, weather: weather(), elevationGainMeters: 1, stopCount: 1}), ['NO_TIMING_MODEL']);
});

const start = {latitude: 46, longitude: 14}, end = {latitude: 47, longitude: 15};
const saved = {id: 'plan-one', name: 'Pohod', routeId: null, geometrySource: 'openrouteservice', orderedWaypoints: [start, end], departureDateTime: null,
  plannedStops: [], revision: 1, lastModified: '2027-07-01T10:00:00.000Z', request: {start, end, date: '2027-07-10'},
  results: {route: {distanceMeters: 1000, durationSeconds: 600, geometry: {type: 'LineString', coordinates: [[14, 46], [15, 47]]}},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []}};
test('AC-W4 F2 plans parse unchanged; departure needs a matching zone offset; new optional fields round-trip', () => {
  assert.equal(SavedPlanSchema.safeParse(saved).success, true);
  const withZones = {...saved, waypointTimeZones: [LJ, LJ], departureDateTime: '2027-07-10T08:00:00+02:00', pace: 'relaxed', scheduleForecast: {routeFingerprint: 'd'.repeat(28), scheduleFingerprint: 'x', weather: weather()},
    preparation: {routeFingerprint: 'c'.repeat(28), scheduleFingerprint: 'x', weatherFingerprint: null, preferencesFingerprint: 'p', generatedAt: '2027-07-10T10:00:00.000Z',
      source: 'mock', suggestions, noticeCodes: []}};
  const parsed = SavedPlanSchema.parse(JSON.parse(JSON.stringify(withZones)));
  assert.equal(parsed.pace, 'relaxed'); assert.equal(parsed.preparation?.source, 'mock'); assert.equal(parsed.departureDateTime, '2027-07-10T08:00:00+02:00');
  assert.equal(SavedPlanSchema.safeParse({...withZones, departureDateTime: '2027-07-10T08:00:00+01:00'}).success, false); // wrong offset for summer time
  assert.equal(SavedPlanSchema.safeParse({...saved, departureDateTime: '2027-07-10T08:00:00+02:00'}).success, false);   // no zones known
  assert.equal(SavedPlanSchema.safeParse({...saved, results: {...saved.results, waypointTimeZones: [LJ, LJ]}, departureDateTime: '2027-07-10T08:00:00+02:00'}).success, true);
});
