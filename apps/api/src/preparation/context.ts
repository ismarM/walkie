import {
  HikePlanResponseSchema, PreparationContextSchema, PreparationPoiSchema,
  PreparationRequestSchema, PreparationWeatherSchema,
  type PlannedRoute, type PointsOfInterestResult, type PreparationContext,
  type PreparationPois, type PreparationWeather, type RouteStatistics, type WeatherResult,
} from '@walkie/shared';
import { supportsForecast } from '../enrichment';

export const MAX_CONTEXT_BYTES = 12 * 1024;

// Safe to map to 413 later; never include context or configuration in the error.
export class PreparationSizeError extends Error {
  constructor() { super('Preparation input exceeds its byte limit.'); }
}

export function serializeBoundedJson(value: unknown, maxBytes: number): string {
  const json = JSON.stringify(value);
  if (json === undefined || Buffer.byteLength(json, 'utf8') > maxBytes) {
    throw new PreparationSizeError();
  }
  return json;
}

// Projection helpers consume normalized data validated at the boundary below.
function projectRouteStatistics(route: PlannedRoute): RouteStatistics {
  return {
    distanceMeters: route.distanceMeters,
    durationSeconds: route.durationSeconds,
    elevationGainMeters: route.elevationGainMeters ?? null,
  };
}

function projectWeather(weather: WeatherResult, date: string, now: Date): PreparationWeather {
  const projected = PreparationWeatherSchema.parse(weather);
  if (projected.status === 'available' && !supportsForecast(date, now)) {
    // Retrieval should already mark unsupported dates unavailable. Reject stale facts.
    throw new Error('Available preparation forecast is outside the supported horizon.');
  }
  return projected;
}

function shortenPoiName(name: string, type: string): string {
  if (!name.trim()) return type.replaceAll('_', ' ');
  let end = Math.min(name.length, 120);
  // A boundary inside a surrogate pair must omit the whole final code point.
  if (end < name.length && /[\uD800-\uDBFF]/.test(name[end - 1]!) &&
      /[\uDC00-\uDFFF]/.test(name[end]!)) end--;
  return name.slice(0, end);
}

function projectPois(pois: PointsOfInterestResult): PreparationPois {
  if (pois.status === 'unavailable') return {status: 'unavailable', items: [], omittedCount: 0};
  if (pois.items.length > 1000) throw new Error('Too many preparation POIs.');
  // Validate every ID, including items which will be omitted from the prompt.
  const items = pois.items.map(poi => PreparationPoiSchema.parse({
    id: poi.id, name: shortenPoiName(poi.name, poi.type), type: poi.type,
  }));
  if (new Set(items.map(poi => poi.id)).size !== items.length) {
    throw new Error('Preparation POI IDs must be unique.');
  }
  items.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {status: pois.status, items: items.slice(0, 10), omittedCount: items.length - Math.min(items.length, 10)};
}

/** Project a freshly retrieved planning result, without retrieving or mutating it.
 * The caller supplies retrieval time explicitly so the transformation is deterministic.
 */
export function createPreparationContext(request: unknown, plan: unknown, now: Date): PreparationContext {
  const input = PreparationRequestSchema.parse(request);
  const result = HikePlanResponseSchema.parse(plan);
  if (!Number.isFinite(now.getTime())) throw new Error('Invalid preparation retrieval time.');
  const context = PreparationContextSchema.parse({
    hike: input.hike,
    route: projectRouteStatistics(result.route),
    weather: projectWeather(result.weather, input.hike.date, now),
    pointsOfInterest: projectPois(result.pointsOfInterest),
    preferences: input.preferences,
  });
  serializeBoundedJson(context, MAX_CONTEXT_BYTES);
  return context;
}
