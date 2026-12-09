import {haversineMeters} from '../geo';
import {HIKE, type FixClass} from './constants';

/** A location sample from the device. `t` is epoch milliseconds of the fix itself (not of its delivery). */
export type Fix = {
  t: number; latitude: number; longitude: number; accuracyM: number | null;
  altitudeM?: number | null; altitudeAccuracyM?: number | null; speedMps?: number | null; courseDeg?: number | null;
};
export type RejectReason = 'invalid' | 'no_accuracy' | 'too_inaccurate' | 'stale_time' | 'jump' | 'teleport';
export type GapReason = 'pause' | 'gps_lost' | 'interruption' | 'relocation';
export type TrackGap = {fromT: number; toT: number; reason: GapReason};
export type TrackPoint = [t: number, latitude: number, longitude: number, accuracyM: number];

export type FixFilterState = {
  /** Last accepted fix (any usable class). */
  last: Fix | null;
  /** Last point that contributed to the recorded track length. */
  trackAnchor: Fix | null;
  trackMeters: number; movingSeconds: number;
  gaps: TrackGap[];
  /** Mutually consistent fixes that were rejected as a jump (re-baseline when REBASELINE_FIXES agree). */
  jumpRun: Fix[];
  rejected: Record<RejectReason, number>;
};
export type FixVerdict =
  | {ok: true; cls: FixClass; fix: Fix; gapBefore: TrackGap | null; rebaselined: boolean}
  | {ok: false; reason: RejectReason};

export const initialFilter = (): FixFilterState => ({last: null, trackAnchor: null, trackMeters: 0, movingSeconds: 0, gaps: [], jumpRun: [],
  rejected: {invalid: 0, no_accuracy: 0, too_inaccurate: 0, stale_time: 0, jump: 0, teleport: 0}});

export function classifyAccuracy(accuracyM: number): FixClass {
  return accuracyM <= HIKE.ACCURACY_GOOD_M ? 'good' : accuracyM <= HIKE.ACCURACY_FAIR_M ? 'fair' : 'poor';
}
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const distance = (a: Fix, b: Fix) => haversineMeters(a, b);

/**
 * Validates one fix against the previous accepted one (spec §5.2). Pure: returns the verdict and the next state.
 * After a gap longer than GPS_LOST_S a far-away fix is a relocation, not a jump (the gap is recorded, distance not bridged).
 */
export function acceptFix(state: FixFilterState, fix: Fix): {state: FixFilterState; verdict: FixVerdict} {
  const reject = (reason: RejectReason, jumpRun?: Fix[]) => ({
    state: {...state, rejected: {...state.rejected, [reason]: state.rejected[reason] + 1}, jumpRun: jumpRun ?? state.jumpRun},
    verdict: {ok: false, reason} as FixVerdict});
  if (!finite(fix.t) || !finite(fix.latitude) || !finite(fix.longitude) || Math.abs(fix.latitude) > 90 || Math.abs(fix.longitude) > 180) return reject('invalid');
  if (!finite(fix.accuracyM) || fix.accuracyM < 0) return reject('no_accuracy');
  const acc = fix.accuracyM;
  if (acc > HIKE.ACCURACY_REJECT_M) return reject('too_inaccurate');
  const prev = state.last;
  let gapBefore: TrackGap | null = null; let rebaselined = false;
  if (prev) {
    if (fix.t <= prev.t) return reject('stale_time');
    const dt = (fix.t - prev.t) / 1000, d = distance(prev, fix);
    if (dt > HIKE.GPS_LOST_S) gapBefore = {fromT: prev.t, toT: fix.t, reason: 'gps_lost'};
    else {
      const teleport = dt <= HIKE.TELEPORT_WINDOW_S && d > HIKE.TELEPORT_ACCURACY_FACTOR * acc + HIKE.TELEPORT_BASE_M;
      const tooFast = d / dt > HIKE.MAX_SPEED_MPS && d > acc + (prev.accuracyM ?? 0);
      if (teleport || tooFast) {
        const run = [...state.jumpRun.filter(f => distance(f, fix) <= Math.max(acc, 30) + (f.accuracyM ?? 0)), fix];
        if (run.length < HIKE.REBASELINE_FIXES) return reject(teleport ? 'teleport' : 'jump', run);
        // The new place has been stable for several fixes: the earlier position was the wrong one.
        gapBefore = {fromT: prev.t, toT: fix.t, reason: 'relocation'}; rebaselined = true;
      }
    }
  }
  const cls = classifyAccuracy(acc);
  let {trackAnchor, trackMeters, movingSeconds} = state;
  if (gapBefore) trackAnchor = null;
  if (cls !== 'poor') {
    if (trackAnchor) {
      const seg = distance(trackAnchor, fix), dt = (fix.t - trackAnchor.t) / 1000;
      const min = Math.max(HIKE.TRACK_MIN_SEGMENT_M, HIKE.TRACK_ACCURACY_FACTOR * acc);
      if (seg >= min) { trackMeters += seg; if (dt > 0 && dt <= HIKE.GPS_LOST_S) movingSeconds += dt; trackAnchor = fix; }
    } else trackAnchor = fix;
  }
  return {state: {...state, last: fix, trackAnchor, trackMeters, movingSeconds, jumpRun: [],
    gaps: gapBefore ? [...state.gaps, gapBefore] : state.gaps}, verdict: {ok: true, cls, fix, gapBefore, rebaselined}};
}

/** Marks an interruption (pause, permission loss, restore). The next fix starts a new track segment; no distance is invented. */
export function markGap(state: FixFilterState, atT: number, reason: GapReason): FixFilterState {
  return {...state, trackAnchor: null, jumpRun: [], gaps: [...state.gaps, {fromT: state.last?.t ?? atT, toT: atT, reason}],
    last: state.last ? {...state.last} : null};
}
/** Closes the open gap when tracking resumes: the next accepted fix may be anywhere (no jump rejection against the old fix). */
export function resumeFilter(state: FixFilterState, atT: number): FixFilterState {
  const gaps = state.gaps.slice();
  const lastGap = gaps.at(-1);
  if (lastGap) gaps[gaps.length - 1] = {...lastGap, toT: Math.max(lastGap.toT, atT)};
  return {...state, last: null, trackAnchor: null, jumpRun: [], gaps};
}
