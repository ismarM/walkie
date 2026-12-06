import { PreparationDto, SelectedRouteSnapshotSchema, computeSchedule, scheduleFingerprint, expectedNoticeCodes, ScheduleWeatherSchema, weatherFingerprint,
  type PreparationRequest, type PreparationResponse, type ScheduleWeather, type SelectedRouteSnapshot } from '@walkie/shared';
import type { ForecastRequest, ForecastResponse } from '@walkie/shared';
import type { PreparationResult } from '../src/preparation-api';

// Synthetic fixtures only, including the Mistral-source variant; never live evidence.
export const LJ = 'Europe/Ljubljana';
export function routeSnapshot(over: Partial<SelectedRouteSnapshot> = {}): SelectedRouteSnapshot {
  return SelectedRouteSnapshotSchema.parse({
    fingerprint: 'c3'.repeat(14), geometryOrigin: 'ors', publishedRouteId: null, matchStatus: 'not_applicable',
    waypoints: [{latitude: 46.3586, longitude: 14.3906, timeZone: LJ}, {latitude: 46.3544, longitude: 14.3977, timeZone: LJ}, {latitude: 46.3503, longitude: 14.4047, timeZone: LJ}],
    legs: [{distanceMeters: 1300, durationSeconds: 2400}, {distanceMeters: 1100, durationSeconds: 1800}],
    stats: {distanceMeters: 2400, elevationGainMeters: 140, providerDurationSeconds: 4200, statsSource: 'ors'},
    stops: [{waypointIndex: 1, label: 'Testna koča', breakMinutes: 20, source: 'openstreetmap', category: 'mountain_hut'}], ...over});
}
export const preparationInput: PreparationRequest = {
  schemaVersion: 2, requestId: 'preparation_1', route: routeSnapshot(),
  schedule: {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null}, preferences: {experience: null, availableMinutes: null},
};
export function weatherFor(input: PreparationRequest): ScheduleWeather {
  const schedule = computeSchedule(input.route, input.schedule);
  if (schedule.status !== 'available') return {status: 'unavailable', reason: 'no_schedule', points: [], daily: []};
  return ScheduleWeatherSchema.parse({status: 'available', source: 'open-meteo', retrievedAt: '2027-07-09T10:00:00.000Z', granularity: 'hourly',
    points: schedule.points.map(point => ({pointIndex: point.index, at: point.arrival ?? point.departure, hour: (point.arrival ?? point.departure).slice(0, 14) + '00:00' + (point.arrival ?? point.departure).slice(19),
      temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12})),
    daily: schedule.points.map(point => {const date = (point.arrival ?? point.departure).slice(0, 10); return {pointIndex: point.index, date, sunrise: `${date}T05:10:00${(point.arrival ?? point.departure).slice(19)}`, sunset: `${date}T20:50:00${(point.arrival ?? point.departure).slice(19)}`};})});
}
export function preparationFixture(input: PreparationRequest = preparationInput, source: PreparationResponse['source'] = 'mock'): PreparationResponse {
  const schedule = computeSchedule(input.route, input.schedule);
  const weather = weatherFor(input);
  return {
    schemaVersion: 2, requestId: input.requestId, source, routeFingerprint: input.route.fingerprint,
    scheduleFingerprint: schedule.status === 'available' ? schedule.fingerprint : scheduleFingerprint(input.route, input.schedule),
    waypointTimeZones: input.route.waypoints.map(point => point.timeZone ?? LJ), schedule, weather, retrievedAt: '2027-07-09T10:00:00.000Z',
    suggestions: {
      summary: 'Pripravite se na pohod in odmore.',
      equipment: [{item: 'Pohodni čevlji', reason: 'Izberite obutev za načrtovano hojo.'}],
      tips: ['Pred odhodom preverite načrt.'],
      weatherConsiderations: weather.status === 'unavailable' ? [] : ['Preverite uradno vremensko napoved.'],
      stopNotes: input.route.stops.length ? [{pointIndex: input.route.stops[0]!.waypointIndex, note: 'Pred obiskom preverite dostop.'}] : [],
      warnings: ['Predlogi ne potrjujejo varnosti poti.'],
      limitations: ['Trenutno stanje poti ni preverjeno.'],
    },
    noticeCodes: expectedNoticeCodes({schedule, weather, elevationGainMeters: input.route.stats.elevationGainMeters, stopCount: input.route.stops.length}),
  };
}
export function preparationResult(input: PreparationRequest = preparationInput, source: PreparationResponse['source'] = 'mock'): PreparationResult {
  const response = preparationFixture(input, source);
  return {...response, dto: PreparationDto.fromUnknown(response.suggestions), route: input.route, preferences: input.preferences};
}
export const fixtureWeatherFingerprint = (input: PreparationRequest = preparationInput) => weatherFingerprint(weatherFor(input));

// Rich layout fixture only. Never served by the API or labelled as real Mistral.
export function representativePreparationResult(input: PreparationRequest = preparationInput): PreparationResult {
  const response = preparationResult(input, 'mock');
  const equipment = [
    {item:'Pohodni čevlji',reason:'Preverite obutev pred vzorčnim pohodom.'},
    {item:'Voda',reason:'Količino prilagodite dejanskim potrebam.'},
    {item:'Vetroodporna jakna',reason:'Preverite oblačila za izbrane razmere.'},
    {item:'Komplet prve pomoči',reason:'Preverite vsebino kompleta.'},
    {item:'Prigrizek',reason:'Izberite hrano glede na svoje potrebe.'},
    {item:'Dodatna suha oblačila v zaščitni vreči',reason:'Suha oblačila naj ostanejo zaščitena.'},
  ];
  response.suggestions = {...response.suggestions,equipment};
  response.dto = PreparationDto.fromUnknown(response.suggestions);
  return response;
}

/** Server-style forecast answer for any request: zones resolved to Ljubljana, schedule/weather derived from the request. */
export function forecastFixture(request: ForecastRequest): ForecastResponse {
  const route = {...request.route, waypoints: request.route.waypoints.map(point => ({...point, timeZone: point.timeZone ?? LJ}))};
  const schedule = computeSchedule(route, request.schedule);
  const weather = weatherFor({...preparationInput, route, schedule: request.schedule});
  return {schemaVersion: 2, requestId: request.requestId, routeFingerprint: request.route.fingerprint,
    scheduleFingerprint: schedule.status === 'available' ? schedule.fingerprint : scheduleFingerprint(route, request.schedule),
    waypointTimeZones: route.waypoints.map(point => point.timeZone!), schedule, weather, retrievedAt: '2027-07-09T10:00:00.000Z'};
}
