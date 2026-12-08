import { formatHikingDistance } from '../hiking-format';

// Pure classification and wording rules for catalogue routes (F6C spec §4.3, DC7, DC8, DC11, C11).

// --- DC8 difficulty from OSM sac_scale ----------------------------------------------------------------------------
export const SAC_SCALES = ['hiking', 'mountain_hiking', 'demanding_mountain_hiking', 'alpine_hiking', 'demanding_alpine_hiking', 'difficult_alpine_hiking'] as const;
const SAC_LABEL = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as const;
export type DifficultyLevel = 'easy' | 'demanding' | 'very-demanding' | 'unknown';
export type RouteDifficulty = {level: DifficultyLevel; basis: 'sac-scale' | 'sac-scale-partial' | null; sacScale: typeof SAC_LABEL[number] | null};
export const SAC_MIN_COVERAGE = 0.6;
export const SAC_MIN_SECTION_METERS = 100;

const levelOf = (grade: number): DifficultyLevel => grade <= 0 ? 'easy' : grade <= 2 ? 'demanding' : 'very-demanding';

/**
 * The highest sac_scale grade that covers at least 100 m. With ≥ 60 % of the length tagged this gives the level.
 * With less, the level is `unknown` (never guessed) unless a demanding (T2+) section is already known: a known hard
 * section is not hidden behind "unknown" (basis `sac-scale-partial`).
 */
export function classifyDifficulty(sections: readonly {sacScale: string | undefined; meters: number}[]): RouteDifficulty {
  const total = sections.reduce((sum, s) => sum + s.meters, 0);
  const byGrade = new Map<number, number>();
  let tagged = 0;
  for (const s of sections) {
    const grade = SAC_SCALES.indexOf(s.sacScale as typeof SAC_SCALES[number]);
    if (grade < 0) continue;
    tagged += s.meters; byGrade.set(grade, (byGrade.get(grade) ?? 0) + s.meters);
  }
  const grades = [...byGrade.entries()].filter(([, m]) => m >= SAC_MIN_SECTION_METERS).map(([g]) => g);
  const top = grades.length ? Math.max(...grades) : -1;
  if (total > 0 && tagged / total >= SAC_MIN_COVERAGE && top >= 0) return {level: levelOf(top), basis: 'sac-scale', sacScale: SAC_LABEL[top]!};
  if (top >= 1) return {level: levelOf(top), basis: 'sac-scale-partial', sacScale: SAC_LABEL[top]!};
  return {level: 'unknown', basis: null, sacScale: null};
}

// --- DC7 provisional walking time ---------------------------------------------------------------------------------
export const DURATION_MODEL = 'din33466-x0.75' as const;
export const DURATION_CALIBRATION = 0.75;
/** DIN 33466 (4 km/h, 300 m/h up, 500 m/h down, larger + half the smaller) × 0.75 (F6C C0 §3). PROVISIONAL (DC7). */
export function provisionalDurationSeconds(distanceMeters: number, ascentMeters: number, descentMeters: number): number {
  const horizontal = distanceMeters / 1000 / 4, vertical = ascentMeters / 300 + descentMeters / 500;
  const hours = (Math.max(horizontal, vertical) + Math.min(horizontal, vertical) / 2) * DURATION_CALIBRATION;
  return Math.max(300, Math.round(hours * 3600 / 300) * 300);
}

/**
 * v2 (F6b-0b, `walkie-additive`): additive Naismith/swisstopo-type model, parameters frozen on the 40 development routes before any fresh data was
 * collected (data/catalogue/validation/v2-candidate.json): 12 min per km, 12 min per 100 m of ascent, 5 min per 100 m of descent, rounded to 5 min.
 * Used by the app only while the committed validation record says `validated` for exactly this model version (fail closed).
 */
export const ADDITIVE_V2 = {minutesPerKm: 12, minutesPerAscent100: 12, minutesPerDescent100: 5} as const;
/** Unrounded additive time of a stretch in minutes (the weight that splits a whole-trip total over legs). */
export const additiveMinutes = (distanceMeters: number, ascentMeters: number, descentMeters: number) =>
  ADDITIVE_V2.minutesPerKm * distanceMeters / 1000 + ADDITIVE_V2.minutesPerAscent100 * ascentMeters / 100 + ADDITIVE_V2.minutesPerDescent100 * descentMeters / 100;
export function additiveDurationSeconds(distanceMeters: number, ascentMeters: number, descentMeters: number): number {
  return Math.max(300, Math.round(additiveMinutes(distanceMeters, ascentMeters, descentMeters) / 5) * 300);
}

// --- C11 display name ---------------------------------------------------------------------------------------------
const CODE_NAME = /^[A-Za-z]{0,4}[ -]?\d{1,3}[a-z]?$/;
const tidy = (text: string) => text.replace(/\s+/g, ' ').replace(/\s-\s/g, ' – ').trim();
export function displayName(tags: Readonly<Record<string, string>>): {name: string | null; ref: string | null} {
  let name = tags.name ? tidy(tags.name) : '';
  let ref = tags.ref ? tags.ref.trim() : null;
  if (name.includes('~')) { const after = tidy(name.split('~').at(-1)!); if (after) { ref ??= tidy(name.split('~')[0]!); name = after; } }
  if (CODE_NAME.test(name)) { ref ??= name; name = ''; }
  if (!name && tags.from && tags.to) name = tidy(`${tags.from} – ${tags.to}`);
  return {name: name || null, ref: ref || null};
}

// --- DC11 description (fixed Slovenian templates; no generated text) ----------------------------------------------
export function describeRoute(input: {from: string | null; to: string | null; operator: string | null; loop: boolean;
  distanceMeters: number; keyPointNames: readonly string[]; osmDescription: string | null}): {text: string; basis: 'template' | 'osm-tag'} {
  const who = input.operator ? ` (${input.operator})` : '';
  const route = input.loop ? `Krožna pot${input.from ? ` iz kraja ${input.from}` : ''}` : input.from && input.to ? `Pot od ${input.from} do ${input.to}` : 'Pohodna pot';
  let text = `${route}, ${formatHikingDistance(input.distanceMeters)}. Pot je vnesena v OpenStreetMap${who}.`;
  if (input.keyPointNames.length) text += ` Na poti: ${input.keyPointNames.slice(0, 4).join(', ')}.`;
  const osm = input.osmDescription?.replace(/\s+/g, ' ').trim();
  if (osm && osm.length <= 300) return {text: `${text} Opis v OpenStreetMap: ${osm}`, basis: 'osm-tag'};
  return {text, basis: 'template'};
}
