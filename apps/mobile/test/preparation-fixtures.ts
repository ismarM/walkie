import { SelectedRouteSnapshotSchema, computeSchedule, scheduleFingerprint, ScheduleWeatherSchema,
  type ScheduleInputs, type ScheduleWeather, type SelectedRouteSnapshot } from '@walkie/shared';
import type { ForecastRequest, ForecastResponse } from '@walkie/shared';

// Synthetic fixtures only; never live evidence.
export const LJ = 'Europe/Ljubljana';
export function routeSnapshot(over: Partial<SelectedRouteSnapshot> = {}): SelectedRouteSnapshot {
  return SelectedRouteSnapshotSchema.parse({
    fingerprint: 'c3'.repeat(14), geometryOrigin: 'ors', publishedRouteId: null, matchStatus: 'not_applicable',
    waypoints: [{latitude: 46.3586, longitude: 14.3906, timeZone: LJ}, {latitude: 46.3544, longitude: 14.3977, timeZone: LJ}, {latitude: 46.3503, longitude: 14.4047, timeZone: LJ}],
    legs: [{distanceMeters: 1300, durationSeconds: 2400}, {distanceMeters: 1100, durationSeconds: 1800}],
    stats: {distanceMeters: 2400, elevationGainMeters: 140, providerDurationSeconds: 4200, statsSource: 'ors'},
    stops: [{waypointIndex: 1, label: 'Testna koča', breakMinutes: 20, source: 'openstreetmap', category: 'mountain_hut'}], ...over});
}
export const forecastInput: ForecastRequest = {
  schemaVersion: 2, requestId: 'forecast_1', route: routeSnapshot(), schedule: {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null},
};
/** Hourly forecast at every ETA: 8 °C, 30 % precipitation, 12 km/h wind; sunrise 05:10, sunset 20:50. */
export function weatherFor(input: {route: SelectedRouteSnapshot; schedule: ScheduleInputs}): ScheduleWeather {
  const schedule = computeSchedule(input.route, input.schedule);
  if (schedule.status !== 'available') return {status: 'unavailable', reason: 'no_schedule', points: [], daily: []};
  return ScheduleWeatherSchema.parse({status: 'available', source: 'open-meteo', retrievedAt: '2027-07-09T10:00:00.000Z', granularity: 'hourly',
    points: schedule.points.map(point => ({pointIndex: point.index, at: point.arrival ?? point.departure, hour: (point.arrival ?? point.departure).slice(0, 14) + '00:00' + (point.arrival ?? point.departure).slice(19),
      temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12})),
    daily: schedule.points.map(point => {const date = (point.arrival ?? point.departure).slice(0, 10); return {pointIndex: point.index, date, sunrise: `${date}T05:10:00${(point.arrival ?? point.departure).slice(19)}`, sunset: `${date}T20:50:00${(point.arrival ?? point.departure).slice(19)}`};})});
}
/** Server-style forecast answer for any request: zones resolved to Ljubljana, schedule/weather derived from the request. */
export function forecastFixture(request: ForecastRequest): ForecastResponse {
  const route = {...request.route, waypoints: request.route.waypoints.map(point => ({...point, timeZone: point.timeZone ?? LJ}))};
  const schedule = computeSchedule(route, request.schedule);
  const weather = weatherFor({route, schedule: request.schedule});
  return {schemaVersion: 2, requestId: request.requestId, routeFingerprint: request.route.fingerprint,
    scheduleFingerprint: schedule.status === 'available' ? schedule.fingerprint : scheduleFingerprint(route, request.schedule),
    waypointTimeZones: route.waypoints.map(point => point.timeZone!), schedule, weather, retrievedAt: '2027-07-09T10:00:00.000Z'};
}
