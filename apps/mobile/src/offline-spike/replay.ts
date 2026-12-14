import { initialHike, stepHike, viewOf, type Fix, type HikeEvent, type NavLine } from '@walkie/shared';

// READ-ONLY use of the F7 engine: a private state per replay, fed copies of recorded fixes. This module must never import the F7 controller,
// provider, store, files or background task (enforced by offline-spike-isolation.test.ts), so the spike cannot change F7 navigation state.
export type Frame = {
  t: number; latitude: number; longitude: number; accuracyM: number; headingDeg: number | null;
  alongMeters: number | null; remainingMeters: number | null; progress: number | null; offRoute: string;
};

export function replayFrames(line: NavLine, fixes: readonly Fix[]): Frame[] {
  if (!fixes.length) return [];
  let state = initialHike();
  const apply = (e: HikeEvent) => { state = stepHike(line, state, e).state; };
  apply({type: 'start', t: fixes[0]!.t - 1000});
  const frames: Frame[] = [];
  for (const fix of fixes) {
    apply({type: 'fix', fix: {...fix}});
    const shown = state.lastShown;
    if (!shown) continue;
    const v = viewOf(line, state, null, fix.t);
    const along = v.alongMeters;
    frames.push({t: fix.t, latitude: shown.latitude, longitude: shown.longitude, accuracyM: shown.accuracyM, headingDeg: fix.courseDeg ?? null,
      alongMeters: along, remainingMeters: v.remainingMeters, progress: v.progress, offRoute: v.offRoute});
  }
  return frames;
}
