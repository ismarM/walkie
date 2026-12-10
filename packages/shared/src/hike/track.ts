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
  /** Smoothed track: the mean of the last few usable fixes is the position, and a distance is counted only between smoothed positions
   * at least `max(3 m, 2·accuracy)` apart. Wander around a standing position averages out instead of being added up as walking. */
  smooth: {recent: {latitude: number; longitude: number}[]; anchor: {latitude: number; longitude: number} | null; lastMovedT: number | null};
  trackMeters: number; movingSeconds: number;
  gaps: TrackGap[];
  /** Mutually consistent fixes that were rejected as a jump (re-baseline when REBASELINE_FIXES agree). */
  jumpRun: Fix[];
  /** Fixes whose time is not after the last accepted one, but increase among themselves (the last accepted time was the outlier). */
  staleRun: Fix[];
  rejected: Record<RejectReason, number>;
};
export type FixVerdict =
  | {ok: true; cls: FixClass; fix: Fix; gapBefore: TrackGap | null; rebaselined: boolean}
  | {ok: false; reason: RejectReason};

export const initialFilter = (): FixFilterState => ({last: null, smooth: {recent: [], anchor: null, lastMovedT: null}, trackMeters: 0, movingSeconds: 0, gaps: [], jumpRun: [], staleRun: [],
  rejected: {invalid: 0, no_accuracy: 0, too_inaccurate: 0, stale_time: 0, jump: 0, teleport: 0}});

export function classifyAccuracy(accuracyM: number): FixClass {
  return accuracyM <= HIKE.ACCURACY_GOOD_M ? 'good' : accuracyM <= HIKE.ACCURACY_FAIR_M ? 'fair' : 'poor';
}
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
type Pt = {latitude: number; longitude: number};
const distance = (a: Pt, b: Pt) => haversineMeters(a, b);

/**
 * Validates one fix against the previous accepted one (spec §5.2). Pure: returns the verdict and the next state.
 * After a gap longer than GPS_LOST_S a far-away fix is a relocation, not a jump (the gap is recorded, distance not bridged).
 */
export function acceptFix(state: FixFilterState, input: Fix): {state: FixFilterState; verdict: FixVerdict} {
  const reject = (reason: RejectReason, patch: Partial<FixFilterState> = {}) => ({
    state: {...state, rejected: {...state.rejected, [reason]: state.rejected[reason] + 1}, ...patch},
    verdict: {ok: false, reason} as FixVerdict});
  if (!finite(input.t) || !finite(input.latitude) || !finite(input.longitude) || Math.abs(input.latitude) > 90 || Math.abs(input.longitude) > 180) return reject('invalid');
  if (!finite(input.accuracyM) || input.accuracyM < 0) return reject('no_accuracy');
  const acc = input.accuracyM;
  if (acc > HIKE.ACCURACY_REJECT_M) return reject('too_inaccurate');
  // iOS reports -1 for an unknown speed: that is "no speed", never "standing still".
  const fix: Fix = input.speedMps !== undefined && input.speedMps !== null && !(input.speedMps >= 0) ? {...input, speedMps: null} : input;
  const prev = state.last;
  let gapBefore: TrackGap | null = null; let rebaselined = false;
  if (prev) {
    if (fix.t <= prev.t) {
      // One fix with a future timestamp must not lock out everything after it: several fixes that agree among themselves win.
      const run = [...state.staleRun.filter(f => f.t < fix.t), fix];
      if (run.length < HIKE.STALE_REBASELINE_FIXES) return reject('stale_time', {staleRun: run});
      gapBefore = {fromT: Math.min(prev.t, fix.t), toT: fix.t, reason: 'relocation'}; rebaselined = true;   // prev.t was the future-stamped one
    } else {
      const dt = (fix.t - prev.t) / 1000, d = distance(prev, fix);
      if (dt > HIKE.GPS_LOST_S) gapBefore = {fromT: prev.t, toT: fix.t, reason: 'gps_lost'};
      else {
        const teleport = dt <= HIKE.TELEPORT_WINDOW_S && d > HIKE.TELEPORT_ACCURACY_FACTOR * acc + HIKE.TELEPORT_BASE_M;
        const tooFast = d / dt > HIKE.MAX_SPEED_MPS && d > acc + (prev.accuracyM ?? 0);
        if (teleport || tooFast) {
          const run = [...state.jumpRun.filter(f => distance(f, fix) <= Math.max(acc, 30) + (f.accuracyM ?? 0)), fix];
          if (run.length < HIKE.REBASELINE_FIXES) return reject(teleport ? 'teleport' : 'jump', {jumpRun: run});
          // The new place has been stable for several fixes: the earlier position was the wrong one.
          gapBefore = {fromT: prev.t, toT: fix.t, reason: 'relocation'}; rebaselined = true;
        }
      }
    }
  }
  const cls = classifyAccuracy(acc);
  let {smooth, trackMeters, movingSeconds} = state;
  if (gapBefore) smooth = {recent: [], anchor: null, lastMovedT: null};
  if (cls !== 'poor') {
    const dtPrev = prev && !gapBefore ? (fix.t - prev.t) / 1000 : null;
    const recent = [...smooth.recent, {latitude: fix.latitude, longitude: fix.longitude}].slice(-HIKE.SMOOTH_FIXES);
    const here = {latitude: recent.reduce((s, p) => s + p.latitude, 0) / recent.length, longitude: recent.reduce((s, p) => s + p.longitude, 0) / recent.length};
    let anchor = smooth.anchor, lastMovedT = smooth.lastMovedT;
    if (anchor) {
      const seg = distance(anchor, here);
      const min = Math.max(HIKE.TRACK_MIN_SEGMENT_M, HIKE.TRACK_ACCURACY_FACTOR * acc);
      const speed = fix.speedMps ?? null;
      const standing = speed !== null && speed < HIKE.STATIONARY_SPEED_MPS;
      const moved = !standing && seg >= min;
      // Moving time: the reported speed when there is one (so slow walking at poor accuracy still counts), else "the smoothed position is on its way".
      const isMoving = speed !== null ? !standing : moved || (smooth.lastMovedT !== null && fix.t - smooth.lastMovedT <= 30_000);
      if (dtPrev !== null && dtPrev > 0 && dtPrev <= HIKE.GPS_LOST_S && isMoving) movingSeconds += dtPrev;
      if (moved) { trackMeters += seg; anchor = here; lastMovedT = fix.t; }
    } else anchor = here;
    smooth = {recent, anchor, lastMovedT};
  }
  return {state: {...state, last: fix, smooth, trackMeters, movingSeconds, jumpRun: [], staleRun: [],
    gaps: gapBefore ? [...state.gaps, gapBefore] : state.gaps}, verdict: {ok: true, cls, fix, gapBefore, rebaselined}};
}

/** Marks an interruption (pause, permission loss, restore). The next fix starts a new track segment; no distance is invented. */
export function markGap(state: FixFilterState, atT: number, reason: GapReason): FixFilterState {
  return {...state, smooth: {recent: [], anchor: null, lastMovedT: null}, jumpRun: [], staleRun: [], gaps: [...state.gaps, {fromT: Math.min(state.last?.t ?? atT, atT), toT: atT, reason}],
    last: state.last ? {...state.last} : null};
}
/** Closes the open gap when tracking resumes: the next accepted fix may be anywhere (no jump rejection against the old fix). */
export function resumeFilter(state: FixFilterState, atT: number): FixFilterState {
  const gaps = state.gaps.slice();
  const lastGap = gaps.at(-1);
  if (lastGap) gaps[gaps.length - 1] = {...lastGap, toT: Math.max(lastGap.toT, atT)};
  return {...state, last: null, smooth: {recent: [], anchor: null, lastMovedT: null}, jumpRun: [], staleRun: [], gaps};
}
