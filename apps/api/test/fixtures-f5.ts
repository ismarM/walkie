import { SelectedRouteSnapshotSchema, ScheduleWeatherSchema, type PreparationRequest, type ScheduleWeather, type SelectedRouteSnapshot } from '@walkie/shared';
import { createPreparationContext } from '../src/preparation/context';
import { computeSchedule } from '@walkie/shared';
import type { ScheduleWeatherProvider } from '../src/forecast/weather';

// Synthetic data only. No fixtures are used by application runtime modules.
export const now = new Date('2027-07-09T10:00:00Z');
export const LJ = 'Europe/Ljubljana';
// Real Slovenian coordinates so the offline resolver returns Europe/Ljubljana.
export function snapshot(over: Partial<SelectedRouteSnapshot> = {}): SelectedRouteSnapshot {
  return SelectedRouteSnapshotSchema.parse({
    fingerprint: 'a1'.repeat(14), geometryOrigin: 'ors', publishedRouteId: null, matchStatus: 'not_applicable',
    waypoints: [{latitude: 46.3586, longitude: 14.3906, timeZone: LJ}, {latitude: 46.3544, longitude: 14.3977, timeZone: LJ}, {latitude: 46.3503, longitude: 14.4047, timeZone: LJ}],
    legs: [{distanceMeters: 1300, durationSeconds: 2400}, {distanceMeters: 1100, durationSeconds: 1800}],
    stats: {distanceMeters: 2400, elevationGainMeters: 1016, providerDurationSeconds: 4200, statsSource: 'ors'},
    stops: [{waypointIndex: 1, label: 'Dom pod Storžičem', breakMinutes: 20, source: 'openstreetmap', category: 'mountain_hut'}], ...over});
}
export function preparationRequest(over: Record<string, unknown> = {}): PreparationRequest & Record<string, unknown> {
  return {schemaVersion: 2, requestId: 'preparation_1', route: snapshot(), schedule: {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null},
    preferences: {experience: null, availableMinutes: null}, ...over} as PreparationRequest;
}
/** Deterministic hourly forecast for every schedule point; counts calls. */
export function weatherStub(status: 'available' | 'partial' | 'unavailable' = 'available') {
  const calls: number[] = [];
  const provider: ScheduleWeatherProvider = async schedule => {
    calls.push(schedule.points.length);
    if (status === 'unavailable') return {status: 'unavailable', reason: 'provider_error', points: [], daily: []};
    const points = schedule.points.slice(0, status === 'partial' ? 1 : undefined).map(point => ({pointIndex: point.index, at: point.arrival ?? point.departure,
      hour: (point.arrival ?? point.departure).slice(0, 14) + '00:00' + (point.arrival ?? point.departure).slice(19), temperatureC: 14, precipitationProbability: 30, windSpeedKmh: 10}));
    return ScheduleWeatherSchema.parse({status, source: 'open-meteo', retrievedAt: now.toISOString(), granularity: 'hourly', points,
      daily: [{pointIndex: 0, date: schedule.departure.slice(0, 10), sunrise: `${schedule.departure.slice(0, 10)}T05:10:00+02:00`, sunset: `${schedule.departure.slice(0, 10)}T20:50:00+02:00`}]});
  };
  return {provider, calls};
}
export function context(weather: ScheduleWeather = {status: 'unavailable', reason: 'no_schedule', points: [], daily: []}) {
  const route = snapshot();
  return createPreparationContext({route, schedule: computeSchedule(route, {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null}), weather,
    preferences: {experience: null, availableMinutes: null}});
}
export function deepFreeze(value: unknown): void {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
}
