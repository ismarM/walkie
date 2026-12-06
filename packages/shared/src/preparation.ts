import { z } from 'zod';
import { forecastResponseShape, ScheduleWeatherSchema, type ScheduleWeather } from './forecast';
import { ScheduleInputsSchema, ScheduleResultSchema, type ScheduleResult } from './schedule';
import { SelectedRouteSnapshotSchema } from './selected-route';
import { PoiCategorySchema } from './poi';

const Text = (max: number) => z.string().min(1).max(max);
const NonblankText = (max: number) => Text(max)
  .refine(value => value.trim().length > 0, 'Nonblank text required.');
const RequestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

// F5 v2: preparation is advice about the EXACT selected route. The request carries a snapshot
// (fingerprint, waypoints, legs, stops); the server never recalculates geometry.
export const PreparationPreferencesSchema = z.strictObject({
  experience: z.enum(['beginner', 'regular', 'experienced']).nullable(),
  availableMinutes: z.number().int().min(1).max(1440).nullable(),
});
export const PreparationRequestSchema = z.strictObject({
  schemaVersion: z.literal(2),
  requestId: RequestIdSchema,
  route: SelectedRouteSnapshotSchema,
  schedule: ScheduleInputsSchema,
  preferences: PreparationPreferencesSchema,
});
export const PreparationStopSchema = z.strictObject({
  pointIndex: z.number().int().min(1).max(8), label: NonblankText(100), category: PoiCategorySchema.nullable(),
  source: z.enum(['user', 'openstreetmap']), breakMinutes: z.number().int().min(0).max(240),
});
export const PreparationContextSchema = z.strictObject({
  route: z.strictObject({
    distanceMeters: z.number().nonnegative(), elevationGainMeters: z.number().nonnegative().nullable(),
    providerWalkingSeconds: z.number().nonnegative().nullable(), statsSource: z.enum(['ors', 'gpx-geometry']),
    waypointCount: z.number().int().min(2).max(10),
  }),
  schedule: ScheduleResultSchema,
  weather: ScheduleWeatherSchema,
  stops: z.array(PreparationStopSchema).max(8),
  preferences: PreparationPreferencesSchema,
}).superRefine((value, ctx) => {
  if (new Set(value.stops.map(stop => stop.pointIndex)).size !== value.stops.length) {
    ctx.addIssue({code: 'custom', path: ['stops'], message: 'One stop per point.'});
  }
});

// One shape supplies both structural JSON Schema and the stricter runtime text checks.
// Advice only: there are no coordinate, route, detour or alternative-route fields.
function suggestionsSchema(text: typeof Text) {
  return z.strictObject({
    summary: text(480),
    equipment: z.array(z.strictObject({item: text(80), reason: text(200)})).min(1).max(8),
    tips: z.array(text(240)).min(1).max(5),
    weatherConsiderations: z.array(text(240)).max(3),
    stopNotes: z.array(z.strictObject({pointIndex: z.number().int().min(1).max(8), note: text(240)})).max(3),
    warnings: z.array(text(240)).max(3),
    limitations: z.array(text(240)).min(1).max(4),
  });
}
export const PreparationSuggestionsSchema = suggestionsSchema(NonblankText);
// Nonblank text is validated locally; no provider compatibility is implied by this export.
export const PreparationSuggestionsJsonSchema = z.toJSONSchema(suggestionsSchema(Text));
export const PreparationNoticeCodeSchema = z.enum([
  'SCHEDULE_NOT_SET', 'NO_TIMING_MODEL', 'WEATHER_UNAVAILABLE', 'WEATHER_PARTIAL', 'ELEVATION_UNAVAILABLE', 'NO_STOPS',
]);
export const PreparationResponseSchema = z.strictObject({
  ...forecastResponseShape,
  source: z.enum(['mock', 'mistral']),
  suggestions: PreparationSuggestionsSchema,
  noticeCodes: z.array(PreparationNoticeCodeSchema).max(6),
});

export type PreparationPreferences = z.infer<typeof PreparationPreferencesSchema>;
export type PreparationRequest = z.infer<typeof PreparationRequestSchema>;
export type PreparationContext = z.infer<typeof PreparationContextSchema>;
export type PreparationSuggestions = z.infer<typeof PreparationSuggestionsSchema>;
export type PreparationNoticeCode = z.infer<typeof PreparationNoticeCodeSchema>;
export type PreparationResponse = z.infer<typeof PreparationResponseSchema>;

/** Ordered (enum order) notices that must accompany a response; derived, never trusted from a model. */
export function expectedNoticeCodes(input: {schedule: ScheduleResult; weather: ScheduleWeather; elevationGainMeters: number | null; stopCount: number}): PreparationNoticeCode[] {
  return PreparationNoticeCodeSchema.options.filter(code => {
    switch (code) {
      case 'SCHEDULE_NOT_SET': return input.schedule.status === 'unavailable' && input.schedule.reason === 'no_departure';
      case 'NO_TIMING_MODEL': return input.schedule.status === 'unavailable' && input.schedule.reason === 'no_timing_model';
      case 'WEATHER_UNAVAILABLE': return input.weather.status === 'unavailable';
      case 'WEATHER_PARTIAL': return input.weather.status === 'partial';
      case 'ELEVATION_UNAVAILABLE': return input.elevationGainMeters === null;
      case 'NO_STOPS': return input.stopCount === 0;
    }
  });
}
/** Contextual checks the structural schema cannot express. Returns an error message or null. */
export function checkSuggestionsAgainstContext(context: PreparationContext, suggestions: PreparationSuggestions): string | null {
  const known = new Set(context.stops.map(stop => stop.pointIndex));
  const notes = suggestions.stopNotes.map(note => note.pointIndex);
  if (new Set(notes).size !== notes.length || notes.some(index => !known.has(index))) return 'Stop notes must reference unique selected stops.';
  if (context.weather.status === 'unavailable' && suggestions.weatherConsiderations.length > 0) return 'Unavailable weather requires empty considerations.';
  return null;
}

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
