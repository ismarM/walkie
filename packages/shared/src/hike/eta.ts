import {HIKE} from './constants';
import type {NavLine} from './nav-line';

/**
 * The plan's own timing along the line (spec §7). Knots are the planned waypoints; walking time between knots is split by
 * `weigh` (the catalogue's additive minutes for a stretch) or by distance. Nothing here estimates the walker's pace:
 * the live ETA is the plan plus the delay accumulated so far, which is `now + remaining planned time`.
 */
export type TimelineKnot = {alongMeters: number; walkSeconds: number; breakSeconds: number; label: string | null};
export type PlanTimeline = {knots: TimelineKnot[]; weigh: ((fromAlong: number, toAlong: number) => number) | null};

export type TimelinePoint = {walkingSecondsFromPrevious: number; breakMinutes: number; label?: string | null};
/** `alongs[i]` is the position of schedule point i on the (expanded) line. Returns null if the inputs do not line up. */
export function buildTimeline(alongs: readonly number[], points: readonly TimelinePoint[], weigh: PlanTimeline['weigh'] = null): PlanTimeline | null {
  if (alongs.length !== points.length || alongs.length < 2) return null;
  if (alongs.some((a, i) => !Number.isFinite(a) || (i > 0 && a < alongs[i - 1]!))) return null;
  let walk = 0;
  const knots = points.map((p, i) => {
    if (!Number.isFinite(p.walkingSecondsFromPrevious) || p.walkingSecondsFromPrevious < 0 || !Number.isFinite(p.breakMinutes) || p.breakMinutes < 0) return null;
    walk += i === 0 ? 0 : p.walkingSecondsFromPrevious;
    return {alongMeters: alongs[i]!, walkSeconds: walk, breakSeconds: i === 0 || i === points.length - 1 ? 0 : p.breakMinutes * 60, label: p.label ?? null};
  });
  if (knots.some(k => k === null)) return null;
  return {knots: knots as TimelineKnot[], weigh};
}

const totalWalk = (tl: PlanTimeline) => tl.knots.at(-1)!.walkSeconds;

/** Planned walking seconds (breaks excluded) from the start to `along`. */
export function plannedWalkingAt(tl: PlanTimeline, along: number): number {
  const k = tl.knots;
  if (along <= k[0]!.alongMeters) return 0;
  if (along >= k.at(-1)!.alongMeters) return totalWalk(tl);
  let i = 1; while (k[i]!.alongMeters < along) i++;
  const a = k[i - 1]!, b = k[i]!;
  const legSeconds = b.walkSeconds - a.walkSeconds, legMeters = b.alongMeters - a.alongMeters;
  if (legMeters <= 0) return b.walkSeconds;
  let fraction = (along - a.alongMeters) / legMeters;
  if (tl.weigh) { const total = tl.weigh(a.alongMeters, b.alongMeters); if (total > 0) fraction = Math.min(1, Math.max(0, tl.weigh(a.alongMeters, along) / total)); }
  return a.walkSeconds + legSeconds * fraction;
}

/** A stop's planned break counts as still ahead only while the walker is not yet at it. */
const reached = (k: TimelineKnot, along: number) => along >= k.alongMeters - HIKE.AT_STOP_M;
const breaksAhead = (tl: PlanTimeline, along: number) => tl.knots.reduce((s, k) => s + (reached(k, along) ? 0 : k.breakSeconds), 0);

export type LiveEta = {
  /** Epoch ms: now + remaining planned walking + remaining planned breaks. Includes all delay so far. */
  finishAt: number; remainingSeconds: number;
  /** Positive = behind the plan, negative = ahead (moving time compared with the plan's walking time at this position). */
  driftSeconds: number;
  next: {label: string | null; alongMeters: number; distanceMeters: number; arriveAt: number; isEnd: boolean} | null;
};
export function liveEta(tl: PlanTimeline | null, input: {now: number; along: number | null; movingSeconds: number}): LiveEta | null {
  if (!tl || input.along === null || !Number.isFinite(input.now)) return null;
  const along = input.along;
  const walkAt = plannedWalkingAt(tl, along);
  const remaining = Math.max(0, totalWalk(tl) - walkAt) + breaksAhead(tl, along);
  const nextKnot = tl.knots.find((k, i) => i > 0 && !reached(k, along)) ?? null;
  let next: LiveEta['next'] = null;
  if (nextKnot) {
    const between = tl.knots.filter(k => !reached(k, along) && k.alongMeters < nextKnot.alongMeters).reduce((s, k) => s + k.breakSeconds, 0);
    const seconds = Math.max(0, nextKnot.walkSeconds - walkAt) + between;
    next = {label: nextKnot.label, alongMeters: nextKnot.alongMeters, distanceMeters: Math.max(0, nextKnot.alongMeters - along), arriveAt: input.now + seconds * 1000, isEnd: nextKnot === tl.knots.at(-1)};
  }
  return {finishAt: input.now + remaining * 1000, remainingSeconds: remaining, driftSeconds: input.movingSeconds - walkAt, next};
}

export const aheadOf = (line: NavLine, along: number) => Math.max(0, line.lengthMeters - along);
