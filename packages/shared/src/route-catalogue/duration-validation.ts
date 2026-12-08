// F6C: acceptance test for the provisional walking-time model (DC7). The model may only lose its "provisional" label
// after it passes this on routes that were NOT used to fit the 0.75 factor. Pure; the data lives in
// data/catalogue/validation/duration-reference.json and is run with `npm run catalogue:validate-duration`.
import { additiveDurationSeconds, provisionalDurationSeconds } from './classify';

export type ReferenceRoute = {
  id: string; terrain: 'gentle' | 'alpine';
  distanceMeters: number; ascentMeters: number; descentMeters: number;
  /** Time given by an independent, citable source for the same route in the same direction. */
  referenceSeconds: number;
  source: {name: string; url: string; licence: string};
  /** Must be true: the route is not one of the 57 itineraries the factor was fitted on (docs/testing/F6C_SOURCE_STUDY.md). */
  independentOfFit: boolean;
};
export const VALIDATION_CRITERIA = {minRoutes: 30, minPerTerrain: 10, minSources: 2, maxMedianBias: 0.05, withinShare: 0.8, within: 0.25, maxTerrainBias: 0.15} as const;
export type DurationValidation = {
  verdict: 'validated' | 'failed' | 'insufficient-data';
  routes: number; sources: number;
  medianSignedError: number | null; withinShare: number | null;
  byTerrain: Record<'gentle' | 'alpine', {routes: number; medianSignedError: number | null}>;
  reasons: string[];
  notes: string[];
};
const median = (values: number[]) => { if (!values.length) return null; const s = [...values].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

export const DURATION_MODELS = {
  'walkie-din33466': provisionalDurationSeconds,
  'walkie-additive': additiveDurationSeconds,
} as const;
export type DurationModelName = keyof typeof DURATION_MODELS;

export function evaluateDurationModel(references: readonly ReferenceRoute[], model: DurationModelName = 'walkie-din33466'): DurationValidation {
  const predict = DURATION_MODELS[model];
  const reasons: string[] = [], notes: string[] = [];
  const usable = references.filter(r => r.independentOfFit && r.referenceSeconds > 0);
  if (usable.length !== references.length) notes.push(`${references.length - usable.length} reference(s) ignored: not independent of the fit, or no reference time.`);
  const errors = usable.map(r => (predict(r.distanceMeters, r.ascentMeters, r.descentMeters) - r.referenceSeconds) / r.referenceSeconds);
  const terrain = (kind: 'gentle' | 'alpine') => { const own = usable.map((r, i) => ({r, e: errors[i]!})).filter(x => x.r.terrain === kind); return {routes: own.length, medianSignedError: median(own.map(x => x.e))}; };
  const byTerrain = {gentle: terrain('gentle'), alpine: terrain('alpine')};
  const sources = new Set(usable.map(r => r.source.name)).size;
  const result = {routes: usable.length, sources, medianSignedError: median(errors), withinShare: errors.length ? errors.filter(e => Math.abs(e) <= VALIDATION_CRITERIA.within).length / errors.length : null, byTerrain, notes};
  const c = VALIDATION_CRITERIA;
  if (usable.length < c.minRoutes) reasons.push(`Need at least ${c.minRoutes} independent routes (have ${usable.length}).`);
  for (const kind of ['gentle', 'alpine'] as const) if (byTerrain[kind].routes < c.minPerTerrain) reasons.push(`Need at least ${c.minPerTerrain} ${kind} routes (have ${byTerrain[kind].routes}).`);
  if (sources < c.minSources) reasons.push(`Need at least ${c.minSources} distinct sources (have ${sources}).`);
  if (reasons.some(reason => reason.startsWith('Need'))) return {verdict: 'insufficient-data', ...result, reasons};
  if (Math.abs(result.medianSignedError!) > c.maxMedianBias) reasons.push(`Median error ${(result.medianSignedError! * 100).toFixed(0)} % exceeds ±${c.maxMedianBias * 100} %.`);
  if (result.withinShare! < c.withinShare) reasons.push(`Only ${(result.withinShare! * 100).toFixed(0)} % are within ±${c.within * 100} % (need ${c.withinShare * 100} %).`);
  for (const kind of ['gentle', 'alpine'] as const) if (Math.abs(byTerrain[kind].medianSignedError!) > c.maxTerrainBias) reasons.push(`${kind} routes are biased by ${(byTerrain[kind].medianSignedError! * 100).toFixed(0)} % (limit ±${c.maxTerrainBias * 100} %).`);
  return {verdict: reasons.length ? 'failed' : 'validated', ...result, reasons};
}
