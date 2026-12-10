import {nearestOnLine, passesNear, projectOnSegments} from '../geo';
import {HIKE} from './constants';
import {vertexAtOrAfter, type NavLine} from './nav-line';
import type {Fix} from './track';

/**
 * Map matching with a window around the current along-distance (spec §5.3). The window, not the global nearest point, is what
 * keeps out-and-back, loops, switchbacks and self-crossings from jumping between passes of the line.
 */
export type MatcherState = {
  /** Headline position along the line (metres). null until the first unambiguous match. */
  currentAlong: number | null;
  furthestAlong: number;
  /** Time of the last fix that moved or confirmed the position. */
  anchorT: number | null;
  /** The next fix is matched globally (first fix, after a pause, GPS loss or restore). `currentAlong` stays as the prior. */
  relocate: boolean;
  backtrack: {count: number; along: number} | null;
  jump: {count: number; along: number} | null;
  /** First fixes with several plausible passes and no prior: no progress is shown until a movement direction decides. */
  pending: {t: number; alongs: number[]; accuracyM: number} | null;
};
export type MatchStatus = 'matched' | 'ambiguous' | 'unmatched';
export type MatchResult = {
  status: MatchStatus;
  /** Position used for progress (the held value while a jump or turn-back is unconfirmed). */
  along: number | null;
  /** Distance from the fix to the line that decides off-route (metres); null if nothing could be measured. */
  distanceM: number | null;
  /** Closest point of the whole line (for "Pokaži pot"). */
  nearestAlong: number;
  relocated: boolean;
};

export const initialMatcher = (): MatcherState => ({currentAlong: null, furthestAlong: 0, anchorT: null, relocate: true, backtrack: null, jump: null, pending: null});
export function requestRelocation(state: MatcherState): MatcherState { return {...state, relocate: true, backtrack: null, jump: null, pending: null, anchorT: null}; }

const forwardScore = (delta: number) => delta >= 0 ? delta : -3 * delta;
const START_ALONG_M = 150;

function passes(line: NavLine, fix: Fix, radius: number) {
  return passesNear(fix, line.coordinates, radius, HIKE.PASS_SEPARATION_M).filter(p => p.alongMeters >= 0);
}
const nearestOverall = (line: NavLine, fix: Fix) => nearestOnLine(fix, line.coordinates, line.cumulative);

/**
 * Distinct passes of the line near the fix. Inside one pass the member that is geometrically almost as close but continues
 * the walker's progress is preferred (the prior, or the start of the line when there is none): with parallel switchback legs
 * 15 m apart the single closest leg is not necessarily the one being walked.
 */
function candidatesNear(line: NavLine, fix: Fix, radius: number, prior: number | null, accuracy: number): {along: number; d: number}[] {
  const near = projectOnSegments(fix, line.coordinates, line.cumulative).filter(p => p.distanceMeters <= radius);
  const groups: (typeof near)[] = [];
  for (const p of near) {
    const g = groups.at(-1), last = g?.at(-1);
    if (g && last && p.alongMeters - last.alongMeters < HIKE.PASS_SEPARATION_M) g.push(p); else groups.push([p]);
  }
  return groups.map(g => {
    const dmin = Math.min(...g.map(p => p.distanceMeters));
    // Without a prior (first fix of a hike) legs 15 m apart cannot be told apart by noise of that size: the hike starts at the start.
    const ok = g.filter(p => p.distanceMeters <= dmin + (prior === null ? Math.max(15, accuracy) : Math.max(8, 0.5 * accuracy)));
    const atStart = prior === null ? ok.filter(p => p.alongMeters <= START_ALONG_M) : [];
    const pick = prior === null ? (atStart.length ? atStart : ok).reduce((b, p) => p.alongMeters < b.alongMeters ? p : b)
      : ok.reduce((b, p) => forwardScore(p.alongMeters - prior) + 2 * p.distanceMeters < forwardScore(b.alongMeters - prior) + 2 * b.distanceMeters ? p : b);
    return {along: pick.alongMeters, d: pick.distanceMeters};
  });
}

function relocateMatch(line: NavLine, state: MatcherState, fix: Fix): {state: MatcherState; result: MatchResult} {
  const a = fix.accuracyM ?? HIKE.ACCURACY_REJECT_M;
  const nearest = nearestOverall(line, fix);
  const radius = Math.max(HIKE.RELOCATE_RADIUS_M, HIKE.RELOCATE_ACCURACY_FACTOR * a);
  const cands = candidatesNear(line, fix, radius, state.currentAlong, a);
  const unmatched = (): {state: MatcherState; result: MatchResult} => ({state: {...state, pending: null},
    result: {status: 'unmatched', along: state.currentAlong, distanceM: nearest.distanceMeters, nearestAlong: nearest.alongMeters, relocated: false}});
  if (!cands.length) return unmatched();
  const accept = (c: {along: number; d: number}) => {
    const cur = c.along;
    return {state: {...state, currentAlong: cur, furthestAlong: Math.max(state.furthestAlong, cur), anchorT: fix.t, relocate: false, backtrack: null, jump: null, pending: null},
      result: {status: 'matched', along: cur, distanceM: c.d, nearestAlong: nearest.alongMeters, relocated: true} as MatchResult};
  };
  const prior = state.currentAlong;
  if (prior !== null) return accept(cands.reduce((b, c) => forwardScore(c.along - prior) + 2 * c.d < forwardScore(b.along - prior) + 2 * b.d ? c : b));
  if (cands.length === 1) return accept(cands[0]!);
  const atStart = cands.filter(c => c.along <= START_ALONG_M);
  if (atStart.length) return accept(atStart.reduce((b, c) => c.d < b.d ? c : b));
  // Several passes (out-and-back, crossing) and no prior: wait for a direction of movement before showing progress.
  const previous = state.pending;
  if (previous) {
    const dt = (fix.t - previous.t) / 1000;
    const reach = HIKE.MAX_ALONG_SPEED_MPS * dt + 2 * Math.max(a, 10) + 20;
    const minStep = Math.max(10, a, previous.accuracyM);
    const step = (p: number) => cands.filter(c => c.along - p >= minStep && c.along - p <= reach);
    const continuing = previous.alongs.filter(p => step(p).length > 0);
    if (continuing.length === 1 && previous.alongs.length > 1) return accept(step(continuing[0]!).reduce((b, c) => c.along - continuing[0]! < b.along - continuing[0]! ? c : b));
  }
  // The origin of the ambiguity is kept (a slow walker never moves far between two fixes) and renewed after two minutes.
  const origin = previous && (fix.t - previous.t) / 1000 <= 120 ? previous : {t: fix.t, alongs: cands.map(c => c.along), accuracyM: a};
  return {state: {...state, pending: origin},
    result: {status: 'ambiguous', along: null, distanceM: Math.min(...cands.map(c => c.d)), nearestAlong: nearest.alongMeters, relocated: false}};
}

/** Matches one usable (good/fair) fix. Pure: same inputs, same output. */
export function matchFix(line: NavLine, state: MatcherState, fix: Fix): {state: MatcherState; result: MatchResult} {
  const a = fix.accuracyM ?? HIKE.ACCURACY_REJECT_M;
  if (state.relocate || state.currentAlong === null) return relocateMatch(line, state, fix);
  const cur = state.currentAlong;
  const lo = Math.max(0, cur - HIKE.WINDOW_BACK_M), hi = Math.min(line.lengthMeters, cur + HIKE.WINDOW_FORWARD_M);
  const i0 = Math.max(0, vertexAtOrAfter(line, lo) - 1), i1 = Math.min(line.coordinates.length - 1, vertexAtOrAfter(line, hi));
  const all = projectOnSegments(fix, line.coordinates.slice(i0, i1 + 1), line.cumulative.slice(i0, i1 + 1));
  const dtS = state.anchorT === null ? 0 : Math.max(0, (fix.t - state.anchorT) / 1000);
  const reachForward = Math.min(HIKE.WINDOW_FORWARD_M, HIKE.MAX_ALONG_SPEED_MPS * dtS + 2 * Math.max(a, 10) + 20);
  const inWindow = all.filter(p => p.alongMeters >= lo && p.alongMeters <= hi);
  const reachable = inWindow.filter(p => p.alongMeters <= cur + reachForward);
  const windowMin = inWindow.length ? Math.min(...inWindow.map(p => p.distanceMeters)) : Infinity;
  const nearestAll = () => nearestOverall(line, fix);

  let chosen: {along: number; d: number} | null = null;
  if (reachable.length) {
    const dmin = Math.min(...reachable.map(p => p.distanceMeters));
    const tol = Math.max(8, 0.5 * a);
    const pick = reachable.filter(p => p.distanceMeters <= dmin + tol)
      .reduce((b, p) => forwardScore(p.alongMeters - cur) < forwardScore(b.alongMeters - cur) ? p : b);
    chosen = {along: pick.alongMeters, d: pick.distanceMeters};
  }
  const offLimit = Math.max(HIKE.OFF_BASE_M, HIKE.OFF_ACCURACY_FACTOR * a);
  let next: MatcherState = {...state, relocate: false};

  // The window says "far from the line": is the walker really on a different part of it (shortcut, skipped section)?
  if (!chosen || chosen.d > offLimit) {
    const radius = Math.max(HIKE.NEAR_BASE_M, a);
    const elsewhere = passes(line, fix, radius).filter(p => p.alongMeters < lo || p.alongMeters > hi);
    if (elsewhere.length) {
      const best = elsewhere.reduce((b, p) => Math.abs(p.alongMeters - cur) < Math.abs(b.alongMeters - cur) ? p : b);
      const jump = state.jump && Math.abs(state.jump.along - best.alongMeters) <= HIKE.JUMP_CONSISTENCY_M ? {count: state.jump.count + 1, along: best.alongMeters} : {count: 1, along: best.alongMeters};
      if (jump.count >= HIKE.JUMP_CONFIRM_FIXES) {
        next = {...next, currentAlong: best.alongMeters, furthestAlong: Math.max(state.furthestAlong, best.alongMeters), anchorT: fix.t, jump: null, backtrack: null};
        return {state: next, result: {status: 'matched', along: best.alongMeters, distanceM: best.distanceMeters, nearestAlong: best.alongMeters, relocated: true}};
      }
      return {state: {...next, jump}, result: {status: 'matched', along: cur, distanceM: best.distanceMeters, nearestAlong: best.alongMeters, relocated: false}};
    }
    const n = nearestAll();
    return {state: {...next, jump: null}, result: {status: 'matched', along: cur, distanceM: Math.min(windowMin, n.distanceMeters), nearestAlong: n.alongMeters, relocated: false}};
  }
  next.jump = null;
  const matched = chosen.along;
  // A device that reports it is standing still does not advance on position noise alone (F7-1 review: forward ratchet).
  const standing = fix.speedMps !== undefined && fix.speedMps !== null && fix.speedMps >= 0 && fix.speedMps < HIKE.STATIONARY_SPEED_MPS;
  if (matched >= cur && standing && matched - cur < Math.max(10, 2 * a)) {
    next = {...next, anchorT: fix.t, backtrack: null};
  } else if (matched >= cur) {
    next = {...next, currentAlong: matched, anchorT: fix.t, backtrack: null};
  } else if (cur - matched <= HIKE.BACKTRACK_M) {
    next = {...next, anchorT: fix.t, backtrack: null};
  } else {
    const bt = state.backtrack && Math.abs(state.backtrack.along - matched) <= HIKE.JUMP_CONSISTENCY_M ? {count: state.backtrack.count + 1, along: matched} : {count: 1, along: matched};
    if (bt.count >= HIKE.BACKTRACK_FIXES) next = {...next, currentAlong: matched, anchorT: fix.t, backtrack: null};
    else next = {...next, backtrack: bt};
  }
  next.furthestAlong = Math.max(state.furthestAlong, next.currentAlong ?? 0);
  return {state: next, result: {status: 'matched', along: next.currentAlong, distanceM: chosen.d, nearestAlong: matched, relocated: false}};
}
