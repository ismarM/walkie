import { ForecastRequestSchema, computeSchedule, scheduleFingerprint, weatherFingerprint, type ForecastRequest, type ForecastResponse,
  type ScheduleResult, type ScheduleWeather, type SelectedRouteSnapshot } from '@walkie/shared';
import { resolveWaypointZones, type TimeZoneResolver } from '../timezone/resolver';
import type { ScheduleWeatherProvider } from './weather';

// Shared by /api/hikes/forecast and /api/hikes/preparation. Never calls a router: the route is
// exactly the snapshot the client sent, bound to its fingerprint.
export class ForecastRequestError extends Error {}
export type ForecastCore = Omit<ForecastResponse, 'schemaVersion' | 'requestId'>;

/** Server-resolved zones win; a client zone that disagrees is an invalid request. */
export function bindZones(route: SelectedRouteSnapshot, resolve: TimeZoneResolver): {route: SelectedRouteSnapshot; zones: string[] | null} {
  const zones = resolveWaypointZones(resolve, route.waypoints);
  if (route.waypoints.some((point, index) => point.timeZone !== null && zones !== null && point.timeZone !== zones[index])) {
    throw new ForecastRequestError('Time zones do not match the waypoints.');
  }
  if (route.waypoints.some(point => point.timeZone !== null) && zones === null) throw new ForecastRequestError('Time zones cannot be verified.');
  return {zones, route: zones ? {...route, waypoints: route.waypoints.map((point, index) => ({...point, timeZone: zones[index]!}))} : route};
}

export async function computeForecast(request: ForecastRequest, deps: {resolve: TimeZoneResolver; weather: ScheduleWeatherProvider; clock: () => Date},
  weatherOverride?: ScheduleWeather): Promise<{core: ForecastCore; route: SelectedRouteSnapshot; schedule: ScheduleResult; weather: ScheduleWeather}> {
  const {route, zones} = bindZones(request.route, deps.resolve);
  const schedule = computeSchedule(route, request.schedule);
  const weather: ScheduleWeather = weatherOverride ?? (schedule.status === 'available'
    ? await deps.weather(schedule, route.waypoints)
    : {status: 'unavailable', reason: 'no_schedule', points: [], daily: []});
  return {route, schedule, weather, core: {routeFingerprint: request.route.fingerprint,
    scheduleFingerprint: schedule.status === 'available' ? schedule.fingerprint : scheduleFingerprint(route, request.schedule),
    waypointTimeZones: zones, schedule, weather, retrievedAt: deps.clock().toISOString()}};
}
export function parseForecastRequest(input: unknown): ForecastRequest {
  const parsed = ForecastRequestSchema.safeParse(input);
  if (!parsed.success) throw new ForecastRequestError('Invalid forecast request.');
  return parsed.data;
}
export { weatherFingerprint };
