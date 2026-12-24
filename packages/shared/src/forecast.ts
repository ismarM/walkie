import { z } from 'zod';
import { CalendarDateSchema } from './contracts';
import { fingerprintOf } from './fingerprint';
import { OffsetIsoSchema, ScheduleInputsSchema, ScheduleResultSchema, offsetChangesOnRoute, type ScheduleResult } from './schedule';
import { SelectedRouteSnapshotSchema } from './selected-route';
import { TimeZoneIdSchema, parseOffsetIso } from './time-zone';

// F5 hourly forecast at the estimated arrival times (D2). Daily values are never presented as hourly.
export const FORECAST_STALE_AFTER_MINUTES = 180; // approved assumption, tunable
export const FORECAST_HORIZON_DAYS = 6;          // today … today+6 in each point's own zone
const RequestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const WeatherPointSchema = z.strictObject({
  pointIndex: z.number().int().min(0).max(9), at: OffsetIsoSchema, hour: OffsetIsoSchema,
  temperatureC: z.number().finite(), precipitationProbability: z.number().min(0).max(100), windSpeedKmh: z.number().finite().nonnegative(),
});
export const DailySunSchema = z.strictObject({pointIndex: z.number().int().min(0).max(9), date: CalendarDateSchema, sunrise: OffsetIsoSchema, sunset: OffsetIsoSchema});
export const ScheduleWeatherSchema = z.discriminatedUnion('status', [
  z.strictObject({status: z.enum(['available', 'partial']), source: z.literal('open-meteo'), retrievedAt: z.string().datetime(),
    granularity: z.literal('hourly'), points: z.array(WeatherPointSchema).min(1).max(10), daily: z.array(DailySunSchema).max(10)}),
  z.strictObject({status: z.literal('unavailable'), reason: z.enum(['no_schedule', 'outside_horizon', 'provider_error']),
    points: z.array(WeatherPointSchema).max(0), daily: z.array(DailySunSchema).max(0)}),
]).superRefine((weather, ctx) => {
  if (new Set(weather.points.map(point => point.pointIndex)).size !== weather.points.length) ctx.addIssue({code: 'custom', message: 'One forecast per point.'});
});
export type ScheduleWeather = z.infer<typeof ScheduleWeatherSchema>;

export const ForecastRequestSchema = z.strictObject({
  schemaVersion: z.literal(2), requestId: RequestIdSchema, route: SelectedRouteSnapshotSchema, schedule: ScheduleInputsSchema,
});
export type ForecastRequest = z.infer<typeof ForecastRequestSchema>;
export const forecastResponseShape = {
  schemaVersion: z.literal(2), requestId: RequestIdSchema,
  routeFingerprint: z.string().min(1).max(64), scheduleFingerprint: z.string().min(1).max(64).nullable(),
  waypointTimeZones: z.array(TimeZoneIdSchema).min(2).max(10).nullable(),
  schedule: ScheduleResultSchema, weather: ScheduleWeatherSchema, retrievedAt: z.string().datetime(),
};
export const ForecastResponseSchema = z.strictObject(forecastResponseShape);
export type ForecastResponse = z.infer<typeof ForecastResponseSchema>;

const roundInt = (value: number) => Math.round(value);
/** Hash of what the user SEES (whole °C / % / km/h, sunrise/sunset minutes): "forecast changed" = "display changed". */
export function weatherFingerprint(weather: ScheduleWeather): string | null {
  if (weather.status === 'unavailable') return null;
  return fingerprintOf({p: weather.points.map(point => [point.pointIndex, roundInt(point.temperatureC), roundInt(point.precipitationProbability), roundInt(point.windSpeedKmh)]),
    d: weather.daily.map(day => [day.pointIndex, day.date, day.sunrise.slice(11, 16), day.sunset.slice(11, 16)])});
}
export function forecastAgeMinutes(retrievedAt: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(retrievedAt)) / 60000));
}
export const isForecastStale = (retrievedAt: string, nowMs: number) => forecastAgeMinutes(retrievedAt, nowMs) >= FORECAST_STALE_AFTER_MINUTES;

// Deterministic warnings: facts from the schedule and forecast, independent of AI and never overridden by it.
export const ScheduleWarningCodeSchema = z.enum(['ARRIVES_AFTER_SUNSET', 'STARTS_BEFORE_SUNRISE', 'TIME_BUDGET_EXCEEDED', 'CROSSES_MIDNIGHT',
  'DEPARTURE_IN_PAST', 'TIME_OFFSET_CHANGES', 'ESTIMATE_APPROXIMATE']);
export type ScheduleWarningCode = z.infer<typeof ScheduleWarningCodeSchema>;
export type ScheduleWarning = {code: ScheduleWarningCode; severity: 'info' | 'warning'; pointIndex?: number};
/** Display priority: the order of the enum. */
export function deriveWarnings(schedule: ScheduleResult, weather: ScheduleWeather | null, availableMinutes: number | null, nowMs: number): ScheduleWarning[] {
  if (schedule.status !== 'available') return [];
  const out: ScheduleWarning[] = [];
  const sunFor = (index: number) => weather?.daily.filter(day => day.pointIndex === index) ?? [];
  const departureMs = parseOffsetIso(schedule.departure)!.epochMs;
  const startSun = sunFor(0).find(day => day.date === schedule.departure.slice(0, 10));
  if (startSun && departureMs < parseOffsetIso(startSun.sunrise)!.epochMs) out.push({code: 'STARTS_BEFORE_SUNRISE', severity: 'warning', pointIndex: 0});
  for (const point of schedule.points) {
    if (!point.arrival) continue;
    const day = sunFor(point.index).find(value => value.date === point.arrival!.slice(0, 10));
    if (day && parseOffsetIso(point.arrival)!.epochMs > parseOffsetIso(day.sunset)!.epochMs) {
      out.push({code: 'ARRIVES_AFTER_SUNSET', severity: 'warning', pointIndex: point.index}); break;
    }
  }
  if (availableMinutes !== null && schedule.totals.elapsedSeconds > availableMinutes * 60) out.push({code: 'TIME_BUDGET_EXCEEDED', severity: 'warning'});
  if (schedule.crossesMidnight) out.push({code: 'CROSSES_MIDNIGHT', severity: 'info'});
  if (departureMs < nowMs) out.push({code: 'DEPARTURE_IN_PAST', severity: 'info'});
  if (offsetChangesOnRoute(schedule)) out.push({code: 'TIME_OFFSET_CHANGES', severity: 'info'});
  out.push({code: 'ESTIMATE_APPROXIMATE', severity: 'info'});
  const order = ScheduleWarningCodeSchema.options;
  return out.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
}
export const SCHEDULE_WARNING_TEXT: Record<ScheduleWarningCode, string> = {
  ARRIVES_AFTER_SUNSET: 'Prihod je predviden po sončnem zahodu.',
  STARTS_BEFORE_SUNRISE: 'Odhod je predviden pred sončnim vzhodom.',
  TIME_BUDGET_EXCEEDED: 'Predviden čas z odmori presega razpoložljivi čas.',
  CROSSES_MIDNIGHT: 'Pohod se konča po polnoči.',
  DEPARTURE_IN_PAST: 'Čas odhoda je že mimo.',
  TIME_OFFSET_CHANGES: 'Na poti se spremeni časovni odmik (preklop ure ali časovni pas).',
  ESTIMATE_APPROXIMATE: 'Časi so približna ocena. Pri strmih ali zahtevnih poteh je lahko dejanski čas daljši.',
};

// UI2 §3.4: hourly rain and wind warnings (limits approved by the user, 2026-12-24). The whole number on the screen decides, so a
// displayed 60 % always counts. No warning means only that no known value reaches a limit, never that the hike is safe.
export const WEATHER_WARNING_LIMITS = {rainPercent: 60, windKmh: 50} as const;
type HourValues = Pick<z.infer<typeof WeatherPointSchema>, 'precipitationProbability' | 'windSpeedKmh'>;
export const heavyRain = (point: HourValues) => roundInt(point.precipitationProbability) >= WEATHER_WARNING_LIMITS.rainPercent;
export const strongWind = (point: HourValues) => roundInt(point.windSpeedKmh) >= WEATHER_WARNING_LIMITS.windKmh;
/** `value` is the displayed whole number: % for rain, km/h for wind. */
export type WeatherWarning = {kind: 'rain' | 'wind'; pointIndex: number; at: string; value: number};
/** The first point with likely rain and the windiest point with strong wind. Pass only a forecast that is current for the schedule. */
export function deriveWeatherWarnings(weather: ScheduleWeather | null): WeatherWarning[] {
  if (!weather || weather.status === 'unavailable') return [];
  const points = [...weather.points].sort((a, b) => a.pointIndex - b.pointIndex);
  const rain = points.find(heavyRain);
  const wind = points.filter(strongWind).reduce<(typeof points)[number] | null>((top, point) => top && top.windSpeedKmh >= point.windSpeedKmh ? top : point, null);
  return [...(rain ? [{kind: 'rain' as const, pointIndex: rain.pointIndex, at: rain.at, value: roundInt(rain.precipitationProbability)}] : []),
    ...(wind ? [{kind: 'wind' as const, pointIndex: wind.pointIndex, at: wind.at, value: roundInt(wind.windSpeedKmh)}] : [])];
}
