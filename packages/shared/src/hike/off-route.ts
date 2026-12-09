import {HIKE} from './constants';

/** Off-route state machine (spec §5.4/§6.3). It never claims an on-route verdict; `near` only means "within noise of the line". */
export type OffRouteStatus = 'unknown' | 'near' | 'uncertain' | 'off' | 'recovered';
export type OffRouteState = {
  status: OffRouteStatus;
  offCount: number; offSince: number | null; nearCount: number;
  /** Time (ms) the state last became off / recovered. */
  enteredOffAt: number | null; recoveredAt: number | null;
  lastNotifiedDistanceM: number | null; lastNotifiedAt: number | null;
  /** The user tapped "Razumem" at this time (re-notification is measured from here). */
  acknowledgedAt: number | null;
  lastValidFixT: number | null;
};
export type OffRouteClass = 'near' | 'uncertain' | 'off';
export type OffRouteEvent = {kind: 'enter' | 'renotify'; distanceM: number; haptic: boolean} | {kind: 'recovered'} | {kind: 'lost'} | null;

export const initialOffRoute = (): OffRouteState => ({status: 'unknown', offCount: 0, offSince: null, nearCount: 0, enteredOffAt: null, recoveredAt: null,
  lastNotifiedDistanceM: null, lastNotifiedAt: null, acknowledgedAt: null, lastValidFixT: null});

export const nearLimit = (accuracyM: number) => Math.max(HIKE.NEAR_BASE_M, accuracyM);
export const offLimit = (accuracyM: number) => Math.max(HIKE.OFF_BASE_M, HIKE.OFF_ACCURACY_FACTOR * accuracyM);
export function classifyDistance(distanceM: number, accuracyM: number): OffRouteClass {
  if (distanceM <= nearLimit(accuracyM)) return 'near';
  return distanceM > offLimit(accuracyM) ? 'off' : 'uncertain';
}

/** One usable (good/fair) fix with its distance to the matched line. Poor or rejected fixes must not be passed here. */
export function stepOffRoute(state: OffRouteState, input: {t: number; distanceM: number; accuracyM: number; speedMps?: number | null}): {state: OffRouteState; event: OffRouteEvent} {
  const cls = classifyDistance(input.distanceM, input.accuracyM);
  let s: OffRouteState = {...state, lastValidFixT: input.t};
  if (s.status === 'recovered' && s.recoveredAt !== null && input.t - s.recoveredAt >= HIKE.RECOVERED_SHOWN_S * 1000) s = {...s, status: 'near'};
  if (cls === 'near') {
    s = {...s, offCount: 0, offSince: null};
    if (s.status === 'off') {
      const nearCount = s.nearCount + 1;
      if (nearCount >= HIKE.RECOVER_MIN_FIXES) return {state: {...s, status: 'recovered', nearCount: 0, recoveredAt: input.t, lastNotifiedDistanceM: null}, event: {kind: 'recovered'}};
      return {state: {...s, nearCount}, event: null};
    }
    return {state: {...s, nearCount: 0, status: s.status === 'recovered' ? 'recovered' : 'near'}, event: null};
  }
  if (cls === 'uncertain') {
    // Neutral: no warning, no state change shown. A run of off fixes is broken, and so is a recovery run.
    return {state: {...s, offCount: 0, offSince: null, nearCount: 0, status: s.status === 'unknown' ? 'uncertain' : s.status}, event: null};
  }
  // off
  const offSince = s.offSince ?? input.t;
  const offCount = s.offCount + 1;
  s = {...s, offCount, offSince, nearCount: 0};
  if (s.status !== 'off') {
    if (offCount >= HIKE.OFF_MIN_FIXES && input.t - offSince >= HIKE.OFF_MIN_SECONDS * 1000) {
      return {state: {...s, status: 'off', enteredOffAt: input.t, lastNotifiedDistanceM: input.distanceM, lastNotifiedAt: input.t, acknowledgedAt: null},
        event: {kind: 'enter', distanceM: input.distanceM, haptic: true}};
    }
    return {state: s, event: null};
  }
  // Already off: renotify only after the distance grew a lot, or long after "Razumem".
  const grew = s.lastNotifiedDistanceM !== null && input.distanceM - s.lastNotifiedDistanceM >= HIKE.RENOTIFY_DISTANCE_M;
  const base = s.acknowledgedAt;
  const waited = base !== null && s.lastNotifiedAt !== null && input.t - Math.max(base, s.lastNotifiedAt) >= HIKE.RENOTIFY_SECONDS * 1000;
  if (grew || waited) {
    const known = input.speedMps !== undefined && input.speedMps !== null && input.speedMps >= 0;   // -1 means unknown on iOS
    const resting = known && input.speedMps! < HIKE.RESTING_SPEED_MPS;
    return {state: {...s, lastNotifiedDistanceM: input.distanceM, lastNotifiedAt: input.t, acknowledgedAt: null}, event: {kind: 'renotify', distanceM: input.distanceM, haptic: !resting}};
  }
  return {state: s, event: null};
}

export const acknowledgeOffRoute = (state: OffRouteState, t: number): OffRouteState => ({...state, acknowledgedAt: t});

/** No usable fix for GPS_LOST_S: no verdict at all (spec §8.3). Call on a timer / with each tick. */
export function tickOffRoute(state: OffRouteState, now: number): {state: OffRouteState; event: OffRouteEvent} {
  if (state.status === 'unknown' || state.lastValidFixT === null) return {state, event: null};
  if (now - state.lastValidFixT >= HIKE.GPS_LOST_S * 1000) {
    return {state: {...initialOffRoute(), lastValidFixT: state.lastValidFixT, acknowledgedAt: state.acknowledgedAt}, event: {kind: 'lost'}};
  }
  return {state, event: null};
}
