import { z } from 'zod';
import { FORECAST_HORIZON_DAYS, WeatherPointSchema, addCalendarDays, calendarDateInZone, parseOffsetIso, resolveLocalDeparture, toIsoInZone,
  type HikeSchedule, type ScheduleWeather } from '@walkie/shared';

// F5 hourly forecast at the estimated arrival times (one Open-Meteo request per point, each in its own zone).
// No fabricated values: a point that cannot be read is omitted; nothing is ever zero-filled.
const HourlySchema = z.object({
  hourly: z.object({time: z.array(z.string()), temperature_2m: z.array(z.number().finite().nullable()),
    precipitation_probability: z.array(z.number().finite().nullable()), wind_speed_10m: z.array(z.number().finite().nullable())}),
  daily: z.object({time: z.array(z.string()), sunrise: z.array(z.string().nullable()), sunset: z.array(z.string().nullable())}),
});
const LOCAL = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;
function localToMs(zone: string, value: string): number | null {
  const match = LOCAL.exec(value);
  if (!match) return null;
  const resolved = resolveLocalDeparture(zone, match[1]!, match[2]!);
  return resolved.status === 'ok' ? resolved.epochMs : null;
}
export function withinHorizon(date: string, zone: string, now: Date): boolean {
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${calendarDateInZone(now.getTime(), zone)}T00:00:00Z`)) / 86400000;
  return days >= 0 && days <= FORECAST_HORIZON_DAYS;
}
async function bounded<T>(operation: (signal: AbortSignal) => Promise<T>, timeout: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation(controller.signal),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('Timeout')); }, timeout); })]);
  } finally { clearTimeout(timer); controller.abort(); }
}

export function createScheduleWeather(fetcher: typeof fetch = fetch, clock = () => new Date(), timeout = 8000) {
  return async (schedule: HikeSchedule, coordinates: {latitude: number; longitude: number; elevationMeters?: number | undefined}[]): Promise<ScheduleWeather> => {
    const now = clock();
    const targets = schedule.points.map(point => {
      const atIso = point.index === 0 ? point.departure : point.arrival!;
      const at = parseOffsetIso(atIso)!.epochMs;
      return {index: point.index, zone: point.timeZone, atIso, at, date: calendarDateInZone(at, point.timeZone)};
    });
    const inHorizon = targets.filter(target => withinHorizon(target.date, target.zone, now));
    if (!inHorizon.length) return {status: 'unavailable', reason: 'outside_horizon', points: [], daily: []};
    const retrievedAt = now.toISOString();
    try {
      const results = await bounded(signal => Promise.all(inHorizon.map(async target => {
        try {
          const point = coordinates[target.index]!;
          const url = new URL('https://api.open-meteo.com/v1/forecast');
          url.search = new URLSearchParams({latitude: String(point.latitude), longitude: String(point.longitude),
            ...(point.elevationMeters !== undefined ? {elevation: String(point.elevationMeters)} : {}),
            hourly: 'temperature_2m,precipitation_probability,wind_speed_10m', daily: 'sunrise,sunset', timezone: target.zone,
            temperature_unit: 'celsius', wind_speed_unit: 'kmh', start_date: target.date, end_date: addCalendarDays(target.date, 1)}).toString();
          const response = await fetcher(url, {signal});
          if (!response.ok) return null;
          const data = HourlySchema.parse(await response.json());
          const {hourly, daily} = data;
          let best = -1, bestGap = Infinity;
          hourly.time.forEach((time, i) => {
            const instant = localToMs(target.zone, time);
            if (instant === null || hourly.temperature_2m[i] == null || hourly.precipitation_probability[i] == null || hourly.wind_speed_10m[i] == null) return;
            const gap = Math.abs(instant - target.at);
            if (gap < bestGap) { best = i; bestGap = gap; }
          });
          if (best < 0 || bestGap > 30 * 60000 + 1) return null; // nearest hour only; never a distant one
          const hourMs = localToMs(target.zone, hourly.time[best]!)!;
          const day = daily.time.indexOf(target.date);
          const sunrise = day >= 0 && daily.sunrise[day] ? localToMs(target.zone, daily.sunrise[day]!) : null;
          const sunset = day >= 0 && daily.sunset[day] ? localToMs(target.zone, daily.sunset[day]!) : null;
          return {
            point: WeatherPointSchema.parse({pointIndex: target.index, at: target.atIso, hour: toIsoInZone(hourMs, target.zone),
              temperatureC: hourly.temperature_2m[best], precipitationProbability: Math.min(100, Math.max(0, hourly.precipitation_probability[best]!)),
              windSpeedKmh: Math.max(0, hourly.wind_speed_10m[best]!)}),
            sun: sunrise !== null && sunset !== null ? {pointIndex: target.index, date: target.date, sunrise: toIsoInZone(sunrise, target.zone), sunset: toIsoInZone(sunset, target.zone)} : null,
          };
        } catch { return null; }
      })), timeout);
      const ok = results.filter((value): value is NonNullable<typeof value> => value !== null);
      if (!ok.length) return {status: 'unavailable', reason: 'provider_error', points: [], daily: []};
      return {status: ok.length === targets.length ? 'available' : 'partial', source: 'open-meteo', retrievedAt, granularity: 'hourly',
        points: ok.map(value => value.point), daily: ok.flatMap(value => value.sun ? [value.sun] : [])};
    } catch { return {status: 'unavailable', reason: 'provider_error', points: [], daily: []}; }
  };
}
export type ScheduleWeatherProvider = ReturnType<typeof createScheduleWeather>;
