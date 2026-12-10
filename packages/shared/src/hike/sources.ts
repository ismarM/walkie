import {cumulativeMeters, type LngLat} from '../geo';
import {climbBetween, legWeight, type CatalogueTrailCopy, type TrailDirection, type TrailPlan} from '../trail-plan';
import {buildTimeline, type PlanTimeline, type TimelinePoint} from './eta';
import {buildNavLine, type NavLine, type NavWaypoint} from './nav-line';

export type NavSource = {line: NavLine; /** Along-position of every planned waypoint (same order as the schedule points). */ alongs: number[]};

/**
 * Catalogue trail plan -> NavLine. Waypoint positions come from `TrailPlan.alongMeters` (one-way); for a return-same-way plan the
 * final waypoint (the start again) sits at 2L on the expanded line.
 */
export function navSourceFromCatalogue(input: {copy: CatalogueTrailCopy; plan: TrailPlan; direction: TrailDirection}): NavSource | null {
  const {copy, plan, direction} = input;
  const L = copy.distanceMeters, back = direction === 'return-same-way';
  const one = plan.alongMeters;
  const alongs = one.map((a, i) => back && i === one.length - 1 ? 2 * L : a);
  const stops = plan.route.stops;
  const lastIndex = one.length - 1, turnIndex = back ? lastIndex - 1 : -1;
  const waypoints: NavWaypoint[] = alongs.map((along, i) => {
    const stop = stops.find(s => s.waypointIndex === i);
    const isSummit = plan.summit !== null && stop?.label === 'Najvišja točka' && Math.abs(plan.summit.alongMeters - one[i]!) < 1;
    const role = i === 0 ? 'start' : i === lastIndex ? 'end' : i === turnIndex ? 'turnaround' : isSummit ? 'summit' : 'stop';
    return {alongMeters: along, label: stop?.label ?? null, role, breakMinutes: stop?.breakMinutes ?? 0};
  });
  const line = buildNavLine({kind: 'catalogue-trail', coordinates: copy.geometry.coordinates.map(([lon, lat]) => [lon, lat] as LngLat), lengthMeters: L,
    waypoints, loop: copy.loop, returnSameWay: back, profile: copy.profile, ascentTotalMeters: plan.route.stats.elevationGainMeters ?? null});
  return line ? {line, alongs} : null;
}

/** The additive-minutes weight of a stretch of the (expanded) line, so planned time within a leg follows the profile. */
export function profileWeigh(line: NavLine): PlanTimeline['weigh'] {
  const profile = line.profile;
  if (!profile) return null;
  return (from, to) => {
    const climb = climbBetween(profile, Math.min(from, to), Math.max(from, to));
    // A descent walked backwards is an ascent: the expanded profile already runs in walking direction.
    return Math.max(0.0001, legWeight(Math.abs(to - from), climb.ascent, climb.descent));
  };
}

export type OrsNavInput = {
  coordinates: readonly LngLat[]; distanceMeters: number; elevationGainMeters: number | null;
  /** Vertex index at the end of each leg (legs are contiguous, the last ends at the last vertex). */
  legEndIndexes: readonly number[] | null;
  /** Intermediate stops, `waypointIndex` ≥ 1 counted over all ordered waypoints. */
  stops: readonly {waypointIndex: number; label: string; breakMinutes: number}[];
  startLabel?: string | null; endLabel?: string | null;
};
/** ORS plan -> NavLine. Elevation stays a plan total only: no profile, no invented remaining ascent. */
export function navSourceFromOrs(input: OrsNavInput): NavSource | null {
  const raw = cumulativeMeters(input.coordinates);
  const rawLength = raw.at(-1) ?? 0;
  if (!(rawLength > 0) || !(input.distanceMeters > 0)) return null;
  const scale = input.distanceMeters / rawLength;
  const ends = input.legEndIndexes ?? [input.coordinates.length - 1];
  const alongs = [0, ...ends.map(i => raw[Math.min(raw.length - 1, Math.max(0, i))]! * scale)];
  alongs[alongs.length - 1] = input.distanceMeters;
  const last = alongs.length - 1;
  const waypoints: NavWaypoint[] = alongs.map((along, i) => {
    const stop = input.stops.find(s => s.waypointIndex === i);
    return {alongMeters: along, label: i === 0 ? input.startLabel ?? null : i === last ? input.endLabel ?? null : stop?.label ?? null,
      role: i === 0 ? 'start' : i === last ? 'end' : 'stop', breakMinutes: i === 0 || i === last ? 0 : stop?.breakMinutes ?? 0};
  });
  const line = buildNavLine({kind: 'ors', coordinates: input.coordinates, lengthMeters: input.distanceMeters, waypoints, ascentTotalMeters: input.elevationGainMeters});
  return line ? {line, alongs} : null;
}

/** Schedule points -> timeline on a NavSource. `null` when the plan has no schedule (fail closed: no ETA at all). */
export function timelineOf(source: NavSource, points: readonly TimelinePoint[] | null): PlanTimeline | null {
  if (!points) return null;
  return buildTimeline(source.alongs, points, source.line.kind === 'catalogue-trail' ? profileWeigh(source.line) : null);
}
