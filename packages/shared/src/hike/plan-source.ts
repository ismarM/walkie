import {buildSelectedRoute, type SelectedRouteSnapshot} from '../selected-route';
import {computeSchedule} from '../schedule';
import {buildCatalogueTrailRoute, TRAIL_TIMING_VALIDATED} from '../trail-plan';
import type {StoredPlan} from '../saved-trail-plan';
import {toIsoInZone} from '../time-zone';
import type {PacePreset} from '../pace';
import {buildTimeline, type PlanTimeline, type TimelinePoint} from './eta';
import type {NavLine} from './nav-line';
import {navSourceFromCatalogue, navSourceFromOrs, profileWeigh, type NavSource} from './sources';
import type {CatalogueTrailCopy, TrailDirection, TrailStop} from '../trail-plan';
import type {SavedPlan} from '../saved-plan';

/** Everything a hike needs from a plan, self-contained: after this nothing is read from the plan, the catalogue or the network. */
export type HikePlanRef = {kind: 'ors' | 'catalogue-trail'; planId: string | null; name: string};
export type HikeSource = {
  plan: HikePlanRef; line: NavLine; alongs: number[];
  /** Planned walking and break time per waypoint; null when the plan has no timing (no ETA is then shown). */
  points: TimelinePoint[] | null;
  plannedElapsedSeconds: number | null; plannedWalkingSeconds: number | null;
  /** Total planned ascent in metres (plan figure). */
  ascentMeters: number | null;
  /** The line is a verified trail (UI5). Only the start screen uses it; it is not stored with the hike. */
  verifiedLine?: boolean;
};
export const timelineOfSource = (source: Pick<HikeSource, 'line' | 'alongs' | 'points'>): PlanTimeline | null =>
  source.points ? buildTimeline(source.alongs, source.points, source.line.kind === 'catalogue-trail' ? profileWeigh(source.line) : null) : null;

/**
 * The plan's timing for a hike that starts `now`: the schedule is rebuilt with the actual start as the departure (a plan with
 * no departure still works), keeping the plan's pace. Only walking time and breaks are used, never the clock times.
 */
function pointsAt(route: SelectedRouteSnapshot, pace: PacePreset | null, now: number) {
  const zone = route.waypoints[0]?.timeZone ?? null;
  if (zone === null) return null;
  const schedule = computeSchedule(route, {departureDateTime: toIsoInZone(now, zone), pace});
  if (schedule.status !== 'available') return null;
  return {points: schedule.points.map(p => ({walkingSecondsFromPrevious: p.walkingSecondsFromPrevious, breakMinutes: p.breakMinutes, label: p.label})),
    elapsed: schedule.totals.elapsedSeconds, walking: schedule.totals.adjustedWalkingSeconds};
}

export type TrailInput = {copy: CatalogueTrailCopy; direction: TrailDirection; stops: readonly TrailStop[]; includeHighest: boolean; turnAroundBreakMinutes: number;
  pace: PacePreset | null; name: string; planId: string | null};
export function hikeSourceFromTrail(input: TrailInput, now: number, validated: boolean = TRAIL_TIMING_VALIDATED): HikeSource | null {
  const built = buildCatalogueTrailRoute({copy: input.copy, direction: input.direction, stops: input.stops, includeHighest: input.includeHighest,
    turnAroundBreakMinutes: input.turnAroundBreakMinutes, validated});
  if (!built.ok) return null;
  const source = navSourceFromCatalogue({copy: input.copy, plan: built.plan, direction: input.direction});
  if (!source) return null;
  const timing = built.plan.timing.available ? pointsAt(built.plan.route, input.pace, now) : null;
  return {plan: {kind: 'catalogue-trail', planId: input.planId, name: input.name}, line: source.line, alongs: source.alongs, points: timing?.points ?? null,
    plannedElapsedSeconds: timing?.elapsed ?? null, plannedWalkingSeconds: timing?.walking ?? null, ascentMeters: built.plan.route.stats.elevationGainMeters ?? null,
    ...(input.copy.status === 'reviewed' ? {verifiedLine: true} : {})};
}

export type OrsInput = Pick<SavedPlan, 'request' | 'results' | 'plannedStops' | 'orderedWaypoints'> & {pace: PacePreset | null; name: string; planId: string | null; zones: string[] | null};
export function hikeSourceFromOrs(input: OrsInput, now: number): HikeSource | null {
  const route = buildSelectedRoute({request: input.request, plan: input.results, stops: input.plannedStops, waypointTimeZones: input.zones});
  if (!route) return null;
  const geometry = input.results.route;
  const legs = geometry.legs;
  const source: NavSource | null = navSourceFromOrs({coordinates: geometry.geometry.coordinates.map(c => [c[0]!, c[1]!] as const), distanceMeters: geometry.distanceMeters,
    elevationGainMeters: geometry.elevationGainMeters ?? null, legEndIndexes: legs ? legs.map(l => l.endIndex) : null,
    stops: input.plannedStops.map(s => ({waypointIndex: s.waypointIndex, label: s.label, breakMinutes: s.breakMinutes}))});
  if (!source || source.alongs.length !== route.waypoints.length) return null;
  const timing = pointsAt(route, input.pace, now);
  return {plan: {kind: 'ors', planId: input.planId, name: input.name}, line: source.line, alongs: source.alongs, points: timing?.points ?? null,
    plannedElapsedSeconds: timing?.elapsed ?? null, plannedWalkingSeconds: timing?.walking ?? null, ascentMeters: geometry.elevationGainMeters ?? null};
}

/** A stored plan of either kind (saved ORS plan, saved catalogue-trail plan). Self-contained: reads nothing else. */
export function hikeSourceFromStored(stored: StoredPlan, now: number): HikeSource | null {
  if (stored.kind === 'ors') {
    const p = stored.plan;
    return hikeSourceFromOrs({request: p.request, results: p.results, plannedStops: p.plannedStops, orderedWaypoints: p.orderedWaypoints, pace: p.pace ?? null, name: p.name, planId: p.id,
      zones: p.waypointTimeZones ?? p.results.waypointTimeZones ?? null}, now);
  }
  const p = stored.plan;
  return hikeSourceFromTrail({copy: p.trail, direction: p.direction, stops: p.stops, includeHighest: p.includeHighest, turnAroundBreakMinutes: p.turnAroundBreakMinutes,
    pace: p.pace ?? null, name: p.name, planId: p.id}, now);
}
