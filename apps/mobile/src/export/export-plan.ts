import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, layoutSheets, overviewFrame, type LngLat, type MapSheet, type PlanPreparation, type SelectedRouteSnapshot } from '@walkie/shared';
import { clockLabel, longDateLabel } from '../plan-schedule';
import { exportStrings as t, prepStrings } from '../strings';
import { textWidth } from './svg-text';

// UI3: what the exported pages say. Everything comes from the plan and from `preparePlan`, like the screen; unknown values are
// left out and never estimated (docs/product/UI3_IZVOZ_PDF.md §4).
/** The drawn line of a plan. For a catalogue route this is always the one-way line, also when the plan returns the same way. */
export type ExportSource = {
  line: readonly LngLat[]; returns?: boolean;
  /** Measured heights along `line` (catalogue routes only). */
  profile?: readonly (readonly [number, number])[] | null; highestMeters?: number | null;
  /** Names of the first and last place, when the route itself knows them. */
  start?: string | null; end?: string | null;
  area?: string | null; unreviewed?: boolean; /** The line of a verified trail (UI5). */ verified?: boolean; /** Who made the heights of `profile`. */ heightsCredit?: string | null; holds?: readonly string[];
};
export type ExportPoint = {number: number; name: string; clock: string | null; breakMinutes: number; elevation: string | null; at: LngLat};
export type ExportPlan = {
  name: string; subtitle: string; unreviewed: boolean; verified: boolean; holds: string[]; heightsCredit: string | null;
  line: LngLat[]; returns: boolean; points: ExportPoint[]; stats: {label: string; value: string}[];
  timed: boolean; profile: {points: [number, number][]; total: string; returns: boolean} | null; gear: string[]; gearNote: string | null;
  sheets: MapSheet[]; reducedScale: boolean; exportedOn: string;
};
export type ExportSections = {profile: boolean; timeline: boolean; gear: boolean};

const withPlace = (role: string, place: string | null | undefined) => place ? `${role}, ${place}` : role;

export function buildExportPlan({name, route, prepared, source, names, today}: {
  name: string; route: SelectedRouteSnapshot; prepared: PlanPreparation; source: ExportSource; names: readonly (string | null)[]; today: Date;
}): ExportPlan | null {
  const line = source.line.map(([lon, lat]): LngLat => [lon, lat]);
  if (line.length < 2) return null;
  const schedule = prepared.schedule.status === 'available' ? prepared.schedule : null, last = route.waypoints.length - 1;
  const points = route.waypoints.map((waypoint, index): ExportPoint => {
    const timed = schedule?.points.find(point => point.index === index), stop = route.stops.find(value => value.waypointIndex === index);
    return {number: index + 1, at: [waypoint.longitude, waypoint.latitude],
      name: names[index] ?? stop?.label ?? (index === 0 ? withPlace(prepStrings.startPoint, source.start) : index === last ? withPlace(prepStrings.endPoint, source.returns ? source.start : source.end) : prepStrings.via(index)),
      clock: timed ? clockLabel(timed.arrival ?? timed.departure) : null, breakMinutes: stop?.breakMinutes ?? 0,
      elevation: waypoint.elevationMeters === undefined ? null : `${formatSlovenianNumber(waypoint.elevationMeters)} m`};
  });
  const breakSeconds = points.reduce((sum, point) => sum + point.breakMinutes * 60, 0);
  const walking = schedule ? schedule.totals.adjustedWalkingSeconds : prepared.figures.walkingSeconds;
  const {sheets, reducedScale} = layoutSheets(line, points.map(point => point.at));
  const weather = prepared.forecast?.weather;
  return {
    name, holds: [...source.holds ?? []], unreviewed: source.unreviewed ?? false, verified: source.verified ?? false, heightsCredit: source.heightsCredit ?? null, line, returns: source.returns ?? false, points, sheets, reducedScale,
    subtitle: [source.area, schedule && longDateLabel(schedule.departure), schedule && t.departure(clockLabel(schedule.departure)), source.returns && t.returns].filter(Boolean).join(' · '),
    stats: [
      {label: t.distance, value: formatHikingDistance(route.stats.distanceMeters)},
      ...(route.stats.elevationGainMeters === null ? [] : [{label: t.ascent, value: `${formatSlovenianNumber(route.stats.elevationGainMeters)} m`}]),
      ...(walking === null ? [] : [{label: breakSeconds ? t.timeWithBreaks : t.walkingTime, value: `≈ ${formatHikingDuration(walking + breakSeconds)}`}]),
      ...(source.highestMeters === null || source.highestMeters === undefined ? [] : [{label: t.highest, value: `${formatSlovenianNumber(source.highestMeters)} m`}]),
    ],
    timed: schedule !== null,
    profile: source.profile && source.profile.length > 1 ? {points: source.profile.map(([a, b]) => [a, b]), total: formatHikingDistance(source.profile.at(-1)![0]), returns: source.returns ?? false} : null,
    gear: prepared.checklist.items.map(item => item.label),
    gearNote: schedule && weather && weather.status !== 'unavailable' ? t.gearForecast(weather.retrievedAt) : null,
    exportedOn: `${today.getDate()}. ${today.getMonth() + 1}. ${today.getFullYear()}`,
  };
}
/** The small map takes the height that the rest of page 1 leaves when everything is switched on. It does not depend on the
 * switches, so turning one off never loads a map again. */
export const OVERVIEW_WIDTH_MM = 182;
export function overviewSize(plan: ExportPlan): {width: number; height: number} {
  const head = 27 + (textWidth(plan.name, 8, true) > 148 ? 8 : 0) + (plan.subtitle ? 5 : 0) + (plan.unreviewed || plan.verified ? 5 : 0) + plan.holds.length * 5;
  const middle = Math.max(plan.points.length * 5 + 8, plan.profile ? 36 : 0), gear = Math.ceil(plan.gear.length / 3) * 5.6 + 14;
  return {width: OVERVIEW_WIDTH_MM, height: Math.round(Math.max(60, Math.min(150, 297 - head - middle - gear - 54)))};
}
export const overviewOf = (plan: ExportPlan) => { const {width, height} = overviewSize(plan); return overviewFrame(plan.line, plan.points.map(point => point.at), width, height); };
/** Characters that file systems do not accept are replaced; the plan name stays readable. */
export const exportFileName = (name: string) => `Walkie – ${name.replace(/[\u0000-\u001f/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80).trim() || t.fallbackName}.pdf`;
