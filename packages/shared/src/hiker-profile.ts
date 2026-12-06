import { z } from 'zod';
import type { GeoPoint } from './contracts';
import { PacePresetSchema, resolvePace, type PacePreset } from './pace';
import { PreparationPreferencesSchema } from './preparation';

// F5P hiker profile. One Firestore document per account (users/{uid}/profile/hiker).
// Coarse by design: a region, never coordinates; no age, health or fitness data.
// The home region is NEVER used for time zones, ETAs or weather (F5 P5).

export const HOME_REGIONS = ['pomurska', 'podravska', 'koroska', 'savinjska', 'zasavska', 'posavska', 'jugovzhodna',
  'osrednjeslovenska', 'gorenjska', 'primorsko-notranjska', 'goriska', 'obalno-kraska'] as const;
export const HomeRegionSchema = z.enum(HOME_REGIONS);
export type HomeRegion = z.infer<typeof HomeRegionSchema>;
/** Stored home answer: a Slovenian statistical region, or explicitly "I live abroad". */
export const HOME_OUTSIDE = 'outside-slovenia' as const;
export const HomeAnswerSchema = z.union([HomeRegionSchema, z.literal(HOME_OUTSIDE)]);
export type HomeAnswer = z.infer<typeof HomeAnswerSchema>;

export const HIKING_AREAS = ['julijske-alpe', 'karavanke', 'kamnisko-savinjske-alpe', 'pohorje-kozjak',
  'predalpsko-hribovje', 'primorska-kras', 'dolenjska-bela-krajina', 'severovzhod'] as const;
export const HikingAreaSchema = z.enum(HIKING_AREAS);
export type HikingArea = z.infer<typeof HikingAreaSchema>;
export const MAX_PREFERRED_AREAS = 3;

export const ExperienceSchema = PreparationPreferencesSchema.shape.experience;
export type Experience = z.infer<typeof ExperienceSchema>;
export const HIKE_LENGTHS = ['short', 'half-day', 'full-day'] as const;
export const HikeLengthSchema = z.enum(HIKE_LENGTHS);
export type HikeLength = z.infer<typeof HikeLengthSchema>;
export const OnboardingStatusSchema = z.enum(['completed', 'skipped']);
export type OnboardingStatus = z.infer<typeof OnboardingStatusSchema>;

const Iso = z.string().datetime().max(40);
export const HikerAnswersSchema = z.strictObject({
  homeRegion: HomeAnswerSchema.nullable(),
  preferredAreas: z.array(HikingAreaSchema).max(MAX_PREFERRED_AREAS)
    .refine(areas => new Set(areas).size === areas.length, 'Areas must be unique.'),
  experience: ExperienceSchema,
  pace: PacePresetSchema.nullable(),
  hikeLength: HikeLengthSchema.nullable(),
});
export type HikerAnswers = z.infer<typeof HikerAnswersSchema>;

/** Strict schema: the only shape the app ever writes. */
export const HikerProfileSchema = HikerAnswersSchema.extend({
  schemaVersion: z.literal(1),
  onboarding: z.strictObject({status: OnboardingStatusSchema, version: z.literal(1), at: Iso}),
  updatedAt: Iso,
});
export type HikerProfile = z.infer<typeof HikerProfileSchema>;

export const emptyAnswers = (): HikerAnswers => ({homeRegion: null, preferredAreas: [], experience: null, pace: null, hikeLength: null});

export function buildProfile(answers: HikerAnswers, status: OnboardingStatus, now: Date, previous?: HikerProfile | null): HikerProfile {
  const iso = now.toISOString();
  // A record never regresses: once completed, a later "skip" (e.g. re-running the flow) keeps "completed".
  const finalStatus: OnboardingStatus = previous?.onboarding.status === 'completed' ? 'completed' : status;
  const onboarding = previous && previous.onboarding.status === finalStatus ? previous.onboarding : {status: finalStatus, version: 1 as const, at: iso};
  return HikerProfileSchema.parse({schemaVersion: 1, onboarding, ...HikerAnswersSchema.parse(answers), updatedAt: iso});
}

/**
 * Tolerant read of a stored document (possibly written by a newer or broken client). Unknown or invalid
 * preference values become "not told"; a missing/invalid onboarding block counts as an existing skipped record,
 * so it never re-prompts and never crashes. Returns null only for non-objects.
 */
export function readProfile(data: unknown): HikerProfile | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const value = data as Record<string, unknown>;
  const pick = <T>(schema: z.ZodType<T>, input: unknown, fallback: T): T => {
    const parsed = schema.safeParse(input); return parsed.success ? parsed.data : fallback;
  };
  const areas = Array.isArray(value.preferredAreas)
    ? [...new Set(value.preferredAreas.filter((area): area is HikingArea => HikingAreaSchema.safeParse(area).success))].slice(0, MAX_PREFERRED_AREAS)
    : [];
  const updatedAt = pick(Iso, value.updatedAt, new Date(0).toISOString());
  const onboarding = pick(HikerProfileSchema.shape.onboarding, value.onboarding, {status: 'skipped' as const, version: 1 as const, at: updatedAt});
  return {schemaVersion: 1, onboarding, updatedAt,
    homeRegion: pick(HomeAnswerSchema.nullable(), value.homeRegion, null), preferredAreas: areas,
    experience: pick(ExperienceSchema, value.experience, null), pace: pick(PacePresetSchema.nullable(), value.pace, null),
    hikeLength: pick(HikeLengthSchema.nullable(), value.hikeLength, null)};
}

export const answersOf = (profile: HikerProfile | null): HikerAnswers => profile
  ? {homeRegion: profile.homeRegion, preferredAreas: [...profile.preferredAreas], experience: profile.experience, pace: profile.pace, hikeLength: profile.hikeLength}
  : emptyAnswers();
export const hasAnyAnswer = (answers: HikerAnswers) => answers.homeRegion !== null || answers.preferredAreas.length > 0
  || answers.experience !== null || answers.pace !== null || answers.hikeLength !== null;

/** D4 snapshot: what a NEW plan starts with. Saved plans keep their own stored pace. */
export function newPlanDefaults(profile: HikerProfile | null): {pace: PacePreset; experience: Experience} {
  return {pace: resolvePace({perHike: null, profileDefault: profile?.pace ?? null}), experience: profile?.experience ?? null};
}

// Display vocabulary (Slovenian UI). IDs above are the contract; labels may change freely.
export const HOME_REGION_LABELS: Record<HomeRegion, string> = {
  pomurska: 'Pomurska', podravska: 'Podravska', koroska: 'Koroška', savinjska: 'Savinjska', zasavska: 'Zasavska',
  posavska: 'Posavska', jugovzhodna: 'Jugovzhodna Slovenija', osrednjeslovenska: 'Osrednjeslovenska', gorenjska: 'Gorenjska',
  'primorsko-notranjska': 'Primorsko-notranjska', goriska: 'Goriška', 'obalno-kraska': 'Obalno-kraška',
};
/** Seat town of each statistical region; used only as a coarse search bias (never as the user's location). */
export const HOME_REGION_CENTRES: Record<HomeRegion, GeoPoint & {town: string}> = {
  pomurska: {town: 'Murska Sobota', latitude: 46.6625, longitude: 16.1664},
  podravska: {town: 'Maribor', latitude: 46.5547, longitude: 15.6459},
  koroska: {town: 'Slovenj Gradec', latitude: 46.5103, longitude: 15.0806},
  savinjska: {town: 'Celje', latitude: 46.2309, longitude: 15.2604},
  zasavska: {town: 'Trbovlje', latitude: 46.155, longitude: 15.0533},
  posavska: {town: 'Krško', latitude: 45.959, longitude: 15.4919},
  jugovzhodna: {town: 'Novo mesto', latitude: 45.8033, longitude: 15.1689},
  osrednjeslovenska: {town: 'Ljubljana', latitude: 46.0569, longitude: 14.5058},
  gorenjska: {town: 'Kranj', latitude: 46.2389, longitude: 14.3556},
  'primorsko-notranjska': {town: 'Postojna', latitude: 45.7743, longitude: 14.2153},
  goriska: {town: 'Nova Gorica', latitude: 45.9558, longitude: 13.6483},
  'obalno-kraska': {town: 'Koper', latitude: 45.5481, longitude: 13.7302},
};
export const HIKING_AREA_LABELS: Record<HikingArea, {name: string; hint: string}> = {
  'julijske-alpe': {name: 'Julijske Alpe', hint: 'Triglav, Bohinj, Pokljuka'},
  karavanke: {name: 'Karavanke', hint: 'Stol, Golica, Košuta'},
  'kamnisko-savinjske-alpe': {name: 'Kamniško-Savinjske Alpe', hint: 'Grintovec, Velika planina'},
  'pohorje-kozjak': {name: 'Pohorje in Kozjak', hint: 'gozdovi, jezerca, slapovi'},
  'predalpsko-hribovje': {name: 'Predalpsko hribovje', hint: 'Škofjeloško, Polhograjsko, Posavsko'},
  'primorska-kras': {name: 'Primorska in Kras', hint: 'Nanos, Snežnik, Čaven'},
  'dolenjska-bela-krajina': {name: 'Dolenjska in Bela krajina', hint: 'Gorjanci, Kočevski Rog'},
  severovzhod: {name: 'Haloze in Goričko', hint: 'gričevja, vinogradi'},
};
export const HIKE_LENGTH_LABELS: Record<HikeLength, {name: string; detail: string}> = {
  short: {name: 'Krajši', detail: 'do 2 uri'},
  'half-day': {name: 'Pol dneva', detail: '2–5 ur'},
  'full-day': {name: 'Cel dan', detail: '5 ur in več'},
};
export const EXPERIENCE_LABELS: Record<NonNullable<Experience>, {name: string; detail: string}> = {
  beginner: {name: 'Začetnik', detail: 'Lažje, dobro označene poti'},
  regular: {name: 'Redni pohodnik', detail: 'Hodim večkrat na leto'},
  experienced: {name: 'Izkušen pohodnik', detail: 'Zahtevnejše ture me ne ustavijo'},
};
export const homeAnswerLabel = (answer: HomeAnswer | null): string | null =>
  answer === null ? null : answer === HOME_OUTSIDE ? 'Zunaj Slovenije' : HOME_REGION_LABELS[answer];

/**
 * F5P D7: the home region biases place search ONLY when nothing more relevant is known — i.e. the map is
 * still at its untouched initial view. A moved map or chosen points always win. Abroad/unset → current behaviour.
 */
const UNTOUCHED_TOLERANCE_DEG = 0.02;
export function placeSearchFocus(viewportCentre: GeoPoint, initialCentre: GeoPoint, homeRegion: HomeAnswer | null): GeoPoint {
  // Tolerance: the native map may nudge its initial region slightly; any real pan or zoom-to-point moves far more.
  const untouched = Math.abs(viewportCentre.latitude - initialCentre.latitude) < UNTOUCHED_TOLERANCE_DEG
    && Math.abs(viewportCentre.longitude - initialCentre.longitude) < UNTOUCHED_TOLERANCE_DEG;
  if (!untouched || homeRegion === null || homeRegion === HOME_OUTSIDE) return viewportCentre;
  const centre = HOME_REGION_CENTRES[homeRegion];
  return {latitude: centre.latitude, longitude: centre.longitude};
}
