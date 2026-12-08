import { z } from 'zod';
import { DAYLIGHT_ZONE, DaylightRequestSchema, DaylightResponseSchema, resolveLocalDeparture, toIsoInZone, type DaylightResponse } from '@walkie/shared';
import { ForecastError } from './errors';
import { withinHorizon } from './weather';

// F6b D13: sunrise/sunset for one date at one point (Open-Meteo daily values), in Europe/Ljubljana. Never invented: no provider value, no answer.
const DailySchema = z.object({daily: z.object({time: z.array(z.string()), sunrise: z.array(z.string().nullable()), sunset: z.array(z.string().nullable())})});
const LOCAL = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;
function localIso(value: string | null | undefined): string | null {
  const match = value ? LOCAL.exec(value) : null;
  if (!match) return null;
  const resolved = resolveLocalDeparture(DAYLIGHT_ZONE, match[1]!, match[2]!);
  return resolved.status === 'ok' ? toIsoInZone(resolved.epochMs, DAYLIGHT_ZONE) : null;
}
export function createDaylightService(fetcher: typeof fetch = fetch, clock: () => Date = () => new Date(), timeout = 8000) {
  return async (input: unknown): Promise<DaylightResponse> => {
    const parsed = DaylightRequestSchema.safeParse(input);
    if (!parsed.success || !withinHorizon(parsed.data.date, DAYLIGHT_ZONE, clock())) throw new ForecastError(400, 'INVALID_REQUEST');
    const {latitude, longitude, date} = parsed.data;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.search = new URLSearchParams({latitude: String(latitude), longitude: String(longitude), daily: 'sunrise,sunset', timezone: DAYLIGHT_ZONE, start_date: date, end_date: date}).toString();
      const response = await fetcher(url, {signal: controller.signal});
      if (!response.ok) throw new Error('provider');
      const {daily} = DailySchema.parse(await response.json());
      const day = daily.time.indexOf(date);
      const sunrise = localIso(daily.sunrise[day]), sunset = localIso(daily.sunset[day]);
      if (day < 0 || !sunrise || !sunset) throw new Error('missing');
      return DaylightResponseSchema.parse({date, timeZone: DAYLIGHT_ZONE, sunrise, sunset, retrievedAt: clock().toISOString(), source: 'open-meteo'});
    } catch { throw new ForecastError(503, 'FORECAST_UNAVAILABLE'); } finally { clearTimeout(timer); }
  };
}
