import { z } from 'zod';

// F5 D3: approximate, unvalidated adjustment of the selected route's own provider estimate.
export const PacePresetSchema = z.enum(['relaxed', 'standard', 'brisk']);
export type PacePreset = z.infer<typeof PacePresetSchema>;
export const PACE_MODEL = {version: 'f5-1', validated: false,
  factors: {relaxed: 1.25, standard: 1.0, brisk: 0.85}} as const;
export const PACE_LABELS: Record<PacePreset, {name: string; detail: string}> = {
  relaxed: {name: 'Počasen', detail: 'približno +25 % časa'},
  standard: {name: 'Običajen', detail: 'po oceni poti'},
  brisk: {name: 'Hiter', detail: 'približno −15 % časa'},
};
export const PACE_NOTE = 'Približna prilagoditev ocene poti; ne temelji na tvoji izmerjeni hitrosti.';
export const paceFactor = (pace: PacePreset): number => PACE_MODEL.factors[pace];
/** Per-hike override, then the (future, F5P) profile default, then Standard. */
export function resolvePace({perHike, profileDefault}: {perHike?: PacePreset | null; profileDefault?: PacePreset | null}): PacePreset {
  return perHike ?? profileDefault ?? 'standard';
}
