import {
  PreparationContextSchema, PreparationPreferencesSchema, SelectedRouteSnapshotSchema,
  type PreparationContext, type PreparationPreferences, type ScheduleResult, type ScheduleWeather, type SelectedRouteSnapshot,
} from '@walkie/shared';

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

function shortenLabel(name: string, fallback: string): string {
  if (!name.trim()) return fallback;
  let end = Math.min(name.length, 100);
  // A boundary inside a surrogate pair must omit the whole final code point.
  if (end < name.length && /[\uD800-\uDBFF]/.test(name[end - 1]!) && /[\uDC00-\uDFFF]/.test(name[end]!)) end--;
  return name.slice(0, end);
}

/** Projects the exact selected route, its schedule, the hourly forecast and the SELECTED stops only.
 * Published facts, unselected candidates and any rediscovered POIs are never part of the context. */
export function createPreparationContext(input: {route: SelectedRouteSnapshot; schedule: ScheduleResult; weather: ScheduleWeather;
  preferences: PreparationPreferences}): PreparationContext {
  const route = SelectedRouteSnapshotSchema.parse(input.route);
  const context = PreparationContextSchema.parse({
    route: {distanceMeters: route.stats.distanceMeters, elevationGainMeters: route.stats.elevationGainMeters,
      providerWalkingSeconds: route.stats.providerDurationSeconds, statsSource: route.stats.statsSource, waypointCount: route.waypoints.length},
    schedule: input.schedule, weather: input.weather,
    stops: [...route.stops].sort((a, b) => a.waypointIndex - b.waypointIndex).map(stop => ({pointIndex: stop.waypointIndex,
      label: shortenLabel(stop.label, `Točka ${stop.waypointIndex}`), category: stop.category ?? null, source: stop.source, breakMinutes: stop.breakMinutes})),
    preferences: PreparationPreferencesSchema.parse(input.preferences),
  });
  serializeBoundedJson(context, MAX_CONTEXT_BYTES);
  return context;
}
