import { ForecastResponseSchema, type ForecastResponse } from '@walkie/shared';
import { PreparationError } from '../preparation/service';
import type { TimeZoneResolver } from '../timezone/resolver';
import { computeForecast, ForecastRequestError, parseForecastRequest } from './core';
import type { ScheduleWeatherProvider } from './weather';

/** Free, deterministic forecast for the exact route snapshot: schedule + hourly weather. No AI, no router. */
export function createForecastService(weather: ScheduleWeatherProvider, resolve: TimeZoneResolver, options: {clock?: (() => Date) | undefined} = {}) {
  const clock = options.clock ?? (() => new Date());
  let attempts: number[] = [];
  return async (input: unknown): Promise<ForecastResponse> => {
    const now = clock().getTime();
    attempts = attempts.filter(time => time > now - 60000);
    if (attempts.length >= 30) throw new PreparationError(429, 'PREPARATION_RATE_LIMITED', Math.max(1, Math.ceil((attempts[0]! + 60000 - now) / 1000)));
    attempts.push(now);
    try {
      const request = parseForecastRequest(input);
      const {core} = await computeForecast(request, {resolve, weather, clock});
      return ForecastResponseSchema.parse({schemaVersion: 2, requestId: request.requestId, ...core});
    } catch (error) {
      if (error instanceof ForecastRequestError) throw new PreparationError(400, 'INVALID_REQUEST');
      throw new PreparationError(503, 'FORECAST_UNAVAILABLE');
    }
  };
}
