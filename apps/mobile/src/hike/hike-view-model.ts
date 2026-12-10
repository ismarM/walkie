import { formatHikingDistance, formatHikingDuration } from '@walkie/shared';
import type { HikeSnapshot } from './hike-controller';
import { clockOf, hikeStrings as t } from './hike-strings';

// Pure presentation rules of the active hike screen (testable without React): which single banner shows, what the GPS chip says,
// and which figures exist. Anything that depends on a position is `null` until one is matched, and is labelled "last known" when stale.
export type Banner =
  | {kind: 'interrupted'; text: string; settings: boolean; retry: boolean}
  | {kind: 'reduced'; text: string; settings: boolean}
  | {kind: 'gps-lost'; text: string}
  | {kind: 'off-route'; text: string; hint: string; show: boolean; acknowledge: boolean}
  | {kind: 'far'; text: string}
  | {kind: 'determining'; text: string}
  | {kind: 'arrived'; text: string}
  | {kind: 'background-gap'; text: string; dismiss: boolean}
  | {kind: 'recovered'; text: string}
  | {kind: 'save-error'; text: string};

export function pickBanner(s: HikeSnapshot): Banner | null {
  const v = s.view;
  if (!v || (s.phase !== 'running' && s.phase !== 'paused')) return null;
  if (s.interruption) return {kind: 'interrupted', text: t.interrupted, settings: s.interruption !== 'location_error', retry: true};
  if (s.reducedAccuracy) return {kind: 'reduced', text: t.reduced, settings: true};
  if (s.phase === 'paused') return s.saveError ? {kind: 'save-error', text: t.saveError} : null;
  if (v.gps === 'lost') return {kind: 'gps-lost', text: t.gps.lost};
  const state = s.state!;
  if (v.offRoute === 'off') return {kind: 'off-route', text: t.offRoute(v.offRouteDistanceM), hint: t.offRouteHint, show: true, acknowledge: state.offRoute.acknowledgedAt === null};
  if (v.alongMeters === null && state.lastDistanceToLineM !== null && state.lastDistanceToLineM > 500 && !v.ambiguous) return {kind: 'far', text: t.farFromStart(state.lastDistanceToLineM)};
  if (v.ambiguous) return {kind: 'determining', text: t.determining};
  if (v.arrived) return {kind: 'arrived', text: t.arrived};
  if (s.backgroundGap) return {kind: 'background-gap', text: t.backgroundGap(clockOf(s.backgroundGap.fromT), clockOf(s.backgroundGap.toT)), dismiss: true};
  if (v.offRoute === 'recovered') return {kind: 'recovered', text: t.recovered};
  if (s.saveError) return {kind: 'save-error', text: t.saveError};
  return null;
}

export type Chip = {text: string; tone: 'green' | 'amber' | 'red' | 'neutral'; icon: 'crosshairs-gps' | 'crosshairs-question' | 'pause-circle-outline' | 'crosshairs-off'};
export function gpsChip(s: HikeSnapshot): Chip {
  const v = s.view;
  if (!v || s.phase === 'paused') return {text: t.gps.paused, tone: 'neutral', icon: 'pause-circle-outline'};
  if (s.interruption) return {text: t.gps.none, tone: 'red', icon: 'crosshairs-off'};
  if (v.gps === 'lost') return {text: t.gps.lost, tone: 'amber', icon: 'crosshairs-off'};
  if (v.gps === 'searching' || v.accuracy === null) return {text: t.gps.searching, tone: 'amber', icon: 'crosshairs-question'};
  return {text: t.gps.ok(v.accuracy, v.accuracyM ?? 0), tone: v.accuracy === 'good' ? 'green' : 'amber', icon: 'crosshairs-gps'};
}

export type Figures = {walked: string; remaining: string; arrival: string | null; arrivalLabel: string; drift: string | null; next: string | null; elevation: string | null; staleNote: string | null; etaBasis: boolean};
export function figuresOf(s: HikeSnapshot): Figures | null {
  const v = s.view;
  if (!v) return null;
  const dash = t.noPosition;
  const eta = v.eta;
  const lastFix = s.state?.lastUsableT ?? null;
  return {
    walked: v.walkedMeters === null ? dash : formatHikingDistance(v.walkedMeters),
    remaining: v.remainingMeters === null ? dash : formatHikingDistance(v.remainingMeters),
    arrivalLabel: eta ? t.arrival : t.walkingTime,
    arrival: eta ? t.ratherOn(clockOf(eta.finishAt)) : null,
    drift: eta ? t.drift(eta.driftSeconds) : null,
    next: eta?.next ? t.next(eta.next.label, eta.next.distanceMeters, clockOf(eta.next.arriveAt), eta.next.isEnd) : null,
    elevation: v.elevation ? t.elevation(v.elevation.currentMeters, v.elevation.ascentRemainingMeters) || null : null,
    staleNote: v.stale && lastFix !== null ? t.lastKnown(Math.floor((s.now - lastFix) / 60_000)) : null,
    etaBasis: eta !== null,
  };
}
export const elapsedText = (seconds: number) => formatHikingDuration(Math.max(60, Math.round(seconds / 60) * 60));
