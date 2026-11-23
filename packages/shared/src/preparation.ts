import { z } from 'zod';
import { CalendarDateSchema, EndpointHikeRequestSchema, GeoPointSchema } from './contracts';

const Text = (max: number) => z.string().min(1).max(max);
const NonblankText = (max: number) => Text(max)
  .refine(value => value.trim().length > 0, 'Nonblank text required.');
const PoiIdSchema = z.string().regex(/^osm-(node|way|relation)-[1-9]\d*$/).max(80);
const RequestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const PointSchema = GeoPointSchema.strict();
// Keep existing planning validation, including distinct endpoints, while rejecting extras.
// Preparation recalculates start→end only, so intermediate points are rejected (F3 decision 2).
const PreparationHikeSchema = EndpointHikeRequestSchema.safeExtend({
  start: PointSchema, end: PointSchema,
}).strict();

export const PreparationPreferencesSchema = z.strictObject({
  experience: z.enum(['beginner', 'regular', 'experienced']).nullable(),
  availableMinutes: z.number().int().min(1).max(1440).nullable(),
});
export const PreparationRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  requestId: RequestIdSchema,
  hike: PreparationHikeSchema,
  preferences: PreparationPreferencesSchema,
});
export const RouteStatisticsSchema = z.strictObject({
  distanceMeters: z.number().nonnegative(),
  durationSeconds: z.number().nonnegative(),
  elevationGainMeters: z.number().nonnegative().nullable(),
});
export const ForecastSampleSchema = PointSchema.extend({
  date: CalendarDateSchema,
  temperatureC: z.number(),
  precipitationProbability: z.number().min(0).max(100),
  windSpeedKmh: z.number().nonnegative(),
});
export const PreparationWeatherSchema = z.discriminatedUnion('status', [
  z.strictObject({status: z.literal('available'), samples: z.array(ForecastSampleSchema).min(1).max(3)}),
  z.strictObject({status: z.literal('unavailable'), samples: z.array(ForecastSampleSchema).max(0)}),
]);
export const PreparationPoiSchema = z.strictObject({
  id: PoiIdSchema,
  name: NonblankText(120),
  type: z.enum(['mountain_hut', 'drinking_water', 'shelter', 'viewpoint']),
});
export const PreparationPoisSchema = z.discriminatedUnion('status', [
  z.strictObject({status: z.literal('available'), items: z.array(PreparationPoiSchema).max(10),
    omittedCount: z.number().int().min(0).max(1000)}),
  z.strictObject({status: z.literal('unavailable'), items: z.array(PreparationPoiSchema).max(0), omittedCount: z.literal(0)}),
]);
export const PreparationContextSchema = z.strictObject({
  hike: PreparationHikeSchema,
  route: RouteStatisticsSchema,
  weather: PreparationWeatherSchema,
  pointsOfInterest: PreparationPoisSchema,
  preferences: PreparationPreferencesSchema,
}).superRefine((value, ctx) => {
  const samples = value.weather.samples;
  if (samples.some(sample => sample.date !== value.hike.date) ||
      new Set(samples.map(sample => `${sample.latitude},${sample.longitude}`)).size !== samples.length) {
    ctx.addIssue({code: 'custom', path: ['weather', 'samples'], message: 'Forecast dates must match the hike and coordinates must be unique.'});
  }
  const {items, omittedCount} = value.pointsOfInterest;
  if (new Set(items.map(item => item.id)).size !== items.length ||
      items.length + omittedCount > 1000 || (omittedCount > 0 && items.length !== 10)) {
    ctx.addIssue({code: 'custom', path: ['pointsOfInterest'], message: 'POI IDs must be unique and omission counts must describe a bounded ten-item subset.'});
  }
});

// One shape supplies both structural JSON Schema and the stricter runtime text checks.
function suggestionsSchema(text: typeof Text) {
  return z.strictObject({
    summary: text(480),
    equipment: z.array(z.strictObject({item: text(80), reason: text(200)})).min(1).max(8),
    tips: z.array(text(240)).min(1).max(5),
    weatherConsiderations: z.array(text(240)).max(3),
    poiSuggestions: z.array(z.strictObject({poiId: PoiIdSchema, suggestion: text(240)})).max(3),
    warnings: z.array(text(240)).max(3),
    limitations: z.array(text(240)).min(1).max(4),
  });
}
export const PreparationSuggestionsSchema = suggestionsSchema(NonblankText);
// Nonblank text is validated locally; no provider compatibility is implied by this export.
export const PreparationSuggestionsJsonSchema = z.toJSONSchema(suggestionsSchema(Text));
export const PreparationNoticeCodeSchema = z.enum([
  'WEATHER_UNAVAILABLE', 'POIS_UNAVAILABLE', 'NO_POIS_FOUND',
  'POIS_TRUNCATED', 'ELEVATION_UNAVAILABLE',
]);
export const PreparationResponseSchema = z.strictObject({
  schemaVersion: z.literal(1),
  requestId: RequestIdSchema,
  source: z.enum(['mock', 'mistral']),
  context: PreparationContextSchema,
  suggestions: PreparationSuggestionsSchema,
  noticeCodes: z.array(PreparationNoticeCodeSchema).max(5),
}).superRefine(({context, suggestions, noticeCodes}, ctx) => {
  const ids = suggestions.poiSuggestions.map(poi => poi.poiId);
  const knownIds = new Set(context.pointsOfInterest.items.map(poi => poi.id));
  if (new Set(ids).size !== ids.length || ids.some(id => !knownIds.has(id))) {
    ctx.addIssue({code: 'custom', path: ['suggestions', 'poiSuggestions'], message: 'Suggestions must reference unique context POI IDs.'});
  }
  if (context.weather.status === 'unavailable' && suggestions.weatherConsiderations.length > 0) {
    ctx.addIssue({code: 'custom', path: ['suggestions', 'weatherConsiderations'], message: 'Unavailable weather requires empty considerations.'});
  }
  const expected = PreparationNoticeCodeSchema.options.filter(code => {
    switch (code) {
      case 'WEATHER_UNAVAILABLE': return context.weather.status === 'unavailable';
      case 'POIS_UNAVAILABLE': return context.pointsOfInterest.status === 'unavailable';
      case 'NO_POIS_FOUND': return context.pointsOfInterest.status === 'available' && context.pointsOfInterest.items.length === 0;
      case 'POIS_TRUNCATED': return context.pointsOfInterest.omittedCount > 0;
      case 'ELEVATION_UNAVAILABLE': return context.route.elevationGainMeters === null;
    }
  });
  if (noticeCodes.length !== expected.length || noticeCodes.some((code, index) => code !== expected[index])) {
    ctx.addIssue({code: 'custom', path: ['noticeCodes'], message: 'Notices must match context in enum order without duplicates.'});
  }
});

export type PreparationPreferences = z.infer<typeof PreparationPreferencesSchema>;
export type PreparationRequest = z.infer<typeof PreparationRequestSchema>;
export type RouteStatistics = z.infer<typeof RouteStatisticsSchema>;
export type ForecastSample = z.infer<typeof ForecastSampleSchema>;
export type PreparationWeather = z.infer<typeof PreparationWeatherSchema>;
export type PreparationPoi = z.infer<typeof PreparationPoiSchema>;
export type PreparationPois = z.infer<typeof PreparationPoisSchema>;
export type PreparationContext = z.infer<typeof PreparationContextSchema>;
export type PreparationSuggestions = z.infer<typeof PreparationSuggestionsSchema>;
export type PreparationNoticeCode = z.infer<typeof PreparationNoticeCodeSchema>;
export type PreparationResponse = z.infer<typeof PreparationResponseSchema>;

export class PreparationDto {
  private constructor(public readonly suggestions: PreparationSuggestions) {}

  static fromUnknown(value: unknown): PreparationDto {
    return new PreparationDto(PreparationSuggestionsSchema.parse(value));
  }

  static fromJson(json: string): PreparationDto {
    return PreparationDto.fromUnknown(JSON.parse(json));
  }

  toJSON(): PreparationSuggestions {
    return this.suggestions;
  }
}
