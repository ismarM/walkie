import {climbBetween, elevationAt} from '../trail-plan';
import {haversineMeters} from '../geo';
import {HIKE, type FixClass} from './constants';
import {liveEta, type LiveEta, type PlanTimeline} from './eta';
import {initialMatcher, matchFix, requestRelocation, type MatcherState, type MatchStatus} from './matcher';
import type {NavLine} from './nav-line';
import {acknowledgeOffRoute, initialOffRoute, stepOffRoute, tickOffRoute, type OffRouteEvent, type OffRouteState} from './off-route';
import {acceptFix, initialFilter, markGap, resumeFilter, type Fix, type FixFilterState, type RejectReason, type TrackPoint} from './track';

/**
 * The deterministic navigation engine: one pure reducer over (state, event). No clocks, no I/O, no React. Everything the UI shows
 * is derived by `viewOf`. The persisted hike record (F7-3) is a serialisation of this state plus the plan snapshot.
 */
export type Lifecycle = 'idle' | 'active' | 'paused' | 'finished';
export type HikeState = {
  lifecycle: Lifecycle;
  startedAt: number | null; finishedAt: number | null;
  /** Start of the current tracking stretch (start, resume, restore): GPS is only "lost" 60 s after this when no fix has arrived yet. */
  activeSince: number | null;
  pauses: {from: number; to: number | null}[];
  filter: FixFilterState; matcher: MatcherState; offRoute: OffRouteState;
  /** Last usable (good/fair) fix and its class; `lastShown` also includes poor fixes (drawn with an accuracy circle). */
  lastUsableT: number | null; lastClass: FixClass | null;
  lastShown: {t: number; latitude: number; longitude: number; accuracyM: number; cls: FixClass} | null;
  /** Along-distance and time of the last confirmed match (kept visible, labelled as last known, during GPS loss). */
  lastMatchedAlong: number | null;
  breadcrumbs: TrackPoint[]; lastCrumbT: number | null;
  arrivalPrompted: boolean;
  lastDistanceToLineM: number | null; lastMatchStatus: MatchStatus | null;
  lastSpeedMps: number | null;
};
export const MAX_CRUMBS = 20_000;
export const CRUMB_MIN_M = 15, CRUMB_MIN_S = 30;

export const initialHike = (): HikeState => ({lifecycle: 'idle', startedAt: null, finishedAt: null, activeSince: null, pauses: [], filter: initialFilter(), matcher: initialMatcher(),
  offRoute: initialOffRoute(), lastUsableT: null, lastClass: null, lastShown: null, lastMatchedAlong: null, breadcrumbs: [], lastCrumbT: null,
  arrivalPrompted: false, lastDistanceToLineM: null, lastMatchStatus: null, lastSpeedMps: null});

export type HikeEvent =
  | {type: 'start'; t: number}
  | {type: 'pause'; t: number}
  | {type: 'resume'; t: number}
  | {type: 'finish'; t: number}
  | {type: 'fix'; fix: Fix}
  | {type: 'tick'; t: number}
  | {type: 'acknowledge-off-route'; t: number}
  /** The record was restored after the app was interrupted: the gap is marked and the next fix is matched globally. */
  | {type: 'restore'; t: number};
export type HikeNotice =
  | {kind: 'off-route'; event: NonNullable<OffRouteEvent>}
  | {kind: 'arrival'}
  | {kind: 'rejected'; reason: RejectReason}
  | {kind: 'ambiguous'} | {kind: 'relocated'};

const decimate = (crumbs: TrackPoint[]): TrackPoint[] => {
  const half = Math.floor(crumbs.length / 2);
  return [...crumbs.slice(0, half).filter((_, i) => i % 2 === 0), ...crumbs.slice(half)];
};

export function stepHike(line: NavLine, state: HikeState, event: HikeEvent): {state: HikeState; notices: HikeNotice[]} {
  const notices: HikeNotice[] = [];
  switch (event.type) {
    case 'start':
      if (state.lifecycle !== 'idle') return {state, notices};
      return {state: {...initialHike(), lifecycle: 'active', startedAt: event.t, activeSince: event.t}, notices};
    case 'pause':
      if (state.lifecycle !== 'active') return {state, notices};
      return {state: {...state, lifecycle: 'paused', pauses: [...state.pauses, {from: event.t, to: null}], filter: markGap(state.filter, event.t, 'pause'),
        matcher: requestRelocation(state.matcher)}, notices};
    case 'resume': {
      if (state.lifecycle !== 'paused') return {state, notices};
      const pauses = state.pauses.map((p, i) => i === state.pauses.length - 1 && p.to === null ? {...p, to: event.t} : p);
      return {state: {...state, lifecycle: 'active', activeSince: event.t, pauses, filter: resumeFilter(state.filter, event.t), matcher: requestRelocation(state.matcher),
        offRoute: {...initialOffRoute(), acknowledgedAt: state.offRoute.acknowledgedAt}, lastUsableT: null, lastClass: null, lastShown: null}, notices};
    }
    case 'restore': {
      if (state.lifecycle === 'idle' || state.lifecycle === 'finished') return {state, notices};
      return {state: {...state, activeSince: event.t, filter: resumeFilter(markGap(state.filter, event.t, 'interruption'), event.t), matcher: requestRelocation(state.matcher),
        offRoute: initialOffRoute(), lastUsableT: null, lastClass: null, lastShown: null}, notices};
    }
    case 'finish': {
      if (state.lifecycle === 'idle' || state.lifecycle === 'finished') return {state, notices};
      const pauses = state.pauses.map(p => p.to === null ? {...p, to: event.t} : p);
      return {state: {...state, lifecycle: 'finished', finishedAt: event.t, pauses}, notices};
    }
    case 'acknowledge-off-route':
      return {state: {...state, offRoute: acknowledgeOffRoute(state.offRoute, event.t)}, notices};
    case 'tick': {
      if (state.lifecycle !== 'active') return {state, notices};
      const r = tickOffRoute(state.offRoute, event.t);
      if (r.event) notices.push({kind: 'off-route', event: r.event});
      return {state: {...state, offRoute: r.state}, notices};
    }
    case 'fix': {
      // Fixes that arrive while paused, finished or idle are ignored: tracking is supposed to be stopped.
      if (state.lifecycle !== 'active') return {state, notices};
      const accepted = acceptFix(state.filter, event.fix);
      let next: HikeState = {...state, filter: accepted.state};
      const verdict = accepted.verdict;
      if (!verdict.ok) { notices.push({kind: 'rejected', reason: verdict.reason}); return {state: next, notices}; }
      const fix = verdict.fix, cls = verdict.cls;
      next.lastShown = {t: fix.t, latitude: fix.latitude, longitude: fix.longitude, accuracyM: fix.accuracyM ?? 0, cls};
      next.lastSpeedMps = fix.speedMps ?? null;
      if (verdict.gapBefore) { next.matcher = requestRelocation(next.matcher); next.offRoute = {...initialOffRoute(), acknowledgedAt: next.offRoute.acknowledgedAt}; }
      if (cls === 'poor') return {state: next, notices};
      next.lastUsableT = fix.t; next.lastClass = cls;
      const m = matchFix(line, next.matcher, fix);
      next.matcher = m.state; next.lastMatchStatus = m.result.status; next.lastDistanceToLineM = m.result.distanceM;
      if (m.result.relocated && state.matcher.currentAlong !== null) notices.push({kind: 'relocated'});
      if (m.result.status === 'ambiguous') notices.push({kind: 'ambiguous'});
      if (m.result.along !== null) next.lastMatchedAlong = m.result.along;
      if (m.result.distanceM !== null) {
        const o = stepOffRoute(next.offRoute, {t: fix.t, distanceM: m.result.distanceM, accuracyM: fix.accuracyM ?? 0, speedMps: fix.speedMps ?? null});
        next.offRoute = o.state;
        if (o.event) notices.push({kind: 'off-route', event: o.event});
      }
      // Breadcrumb for persistence and the summary: every 15 m or 30 s.
      const last = next.breadcrumbs.at(-1);
      if (!last || haversineMeters({latitude: last[1], longitude: last[2]}, fix) >= CRUMB_MIN_M || fix.t - last[0] >= CRUMB_MIN_S * 1000) {
        let crumbs = [...next.breadcrumbs, [fix.t, fix.latitude, fix.longitude, fix.accuracyM ?? 0] as TrackPoint];
        if (crumbs.length > MAX_CRUMBS) crumbs = decimate(crumbs);
        next.breadcrumbs = crumbs; next.lastCrumbT = fix.t;
      }
      const along = next.matcher.currentAlong;
      if (!next.arrivalPrompted && along !== null && along >= line.lengthMeters - HIKE.ARRIVAL_M &&
          (!line.loop || next.matcher.furthestAlong >= HIKE.LOOP_ARRIVAL_PROGRESS * line.lengthMeters)) {
        next.arrivalPrompted = true; notices.push({kind: 'arrival'});
      }
      return {state: next, notices};
    }
  }
}

export type GpsStatus = 'ok' | 'searching' | 'lost' | 'none';
export type HikeView = {
  lifecycle: Lifecycle;
  /** Position-dependent figures are null until a position is matched, and are frozen (`stale`) while GPS is lost. */
  alongMeters: number | null; walkedMeters: number | null; remainingMeters: number | null; progress: number | null;
  stale: boolean; gps: GpsStatus; accuracy: FixClass | null; accuracyM: number | null;
  offRoute: OffRouteState['status']; offRouteDistanceM: number | null;
  ambiguous: boolean;
  elapsedSeconds: number; movingSeconds: number; trackMeters: number;
  eta: LiveEta | null;
  elevation: {currentMeters: number | null; ascentSoFarMeters: number | null; ascentRemainingMeters: number | null; descentRemainingMeters: number | null} | null;
  arrived: boolean;
};

export function viewOf(line: NavLine, state: HikeState, timeline: PlanTimeline | null, now: number): HikeView {
  const along = state.matcher.currentAlong;
  // Before the first usable fix of a stretch the reference is the moment tracking began: "searching" first, "lost" only after 60 s.
  const reference = state.lastUsableT ?? state.activeSince ?? state.startedAt;
  const sinceUsable = reference === null ? 0 : Math.max(0, (now - reference) / 1000);
  const active = state.lifecycle === 'active';
  const gps: GpsStatus = !active ? 'none' : sinceUsable >= HIKE.GPS_LOST_S ? 'lost' : state.lastUsableT === null || sinceUsable >= HIKE.GPS_STALE_S ? 'searching' : 'ok';
  const stale = active && gps === 'lost' && along !== null;
  const end = state.finishedAt ?? now;
  const paused = state.pauses.reduce((s, p) => s + Math.max(0, (p.to ?? end) - p.from), 0);
  const elapsedSeconds = state.startedAt === null ? 0 : Math.max(0, (end - state.startedAt - paused) / 1000);
  const eta = stale || !active ? null : liveEta(timeline, {now, along, movingSeconds: state.filter.movingSeconds});
  let elevation: HikeView['elevation'] = null;
  if (line.profile && along !== null) {
    const rest = climbBetween(line.profile, along, line.lengthMeters);
    elevation = {currentMeters: elevationAt(line.profile, along), ascentSoFarMeters: climbBetween(line.profile, 0, along).ascent,
      ascentRemainingMeters: rest.ascent, descentRemainingMeters: rest.descent};
  }
  return {lifecycle: state.lifecycle, alongMeters: along, walkedMeters: along, remainingMeters: along === null ? null : Math.max(0, line.lengthMeters - along),
    progress: along === null ? null : Math.min(1, along / line.lengthMeters), stale, gps,
    accuracy: state.lastShown?.cls ?? null, accuracyM: state.lastShown?.accuracyM ?? null,
    offRoute: gps === 'lost' ? 'unknown' : state.offRoute.status, offRouteDistanceM: state.offRoute.status === 'off' ? state.lastDistanceToLineM : null,
    ambiguous: state.matcher.pending !== null && along === null,
    elapsedSeconds, movingSeconds: state.filter.movingSeconds, trackMeters: state.filter.trackMeters, eta, elevation,
    arrived: state.arrivalPrompted};
}
