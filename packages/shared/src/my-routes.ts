import type { LngLat } from './geo';
import type { FinishedHike } from './hike';
import { SavedPlanSchema } from './saved-plan';
import { SavedTrailPlanSchema, trailSnapshotOf, type StoredPlan } from './saved-trail-plan';
import { routeFigures } from './selected-route';
import { calendarDateInZone } from './time-zone';

// UI1 "Moje poti" (docs/product/UI1_MOJE_POTI.md): ordering, figures and year totals. Pure: the caller passes the clock.
// Everything comes from the stored plan or the recorded hike; a missing figure stays null and is never estimated.
export const MY_ROUTES_ZONE = 'Europe/Ljubljana';

export type StoredPlanResult = {ok: true; stored: StoredPlan} | {ok: false; reason: 'unreadable' | 'unsupported'};
/** Reads a stored record of either plan kind. A record of a newer app version is reported, never dropped. */
export function parseStoredPlan(payload: string): StoredPlanResult {
  let value: unknown;
  try { value = JSON.parse(payload); } catch { return {ok: false, reason: 'unreadable'}; }
  const trail = SavedTrailPlanSchema.safeParse(value);
  if (trail.success) return {ok: true, stored: {kind: 'catalogue-trail', plan: trail.data}};
  const ors = SavedPlanSchema.safeParse(value);
  return ors.success ? {ok: true, stored: {kind: 'ors', plan: ors.data}} : {ok: false, reason: 'unsupported'};
}

/** The hike day and, when a departure is set, its local clock time. A trail plan without a departure has no day. */
export function planDay(stored: StoredPlan): {date: string; time: string | null} | null {
  const departure = stored.plan.departureDateTime;
  // The stored ISO string carries the start point's own offset, so its digits are the local date and time.
  if (departure !== null) return {date: departure.slice(0, 10), time: departure.slice(11, 16)};
  return stored.kind === 'ors' ? {date: stored.plan.request.date, time: null} : null;
}

/** The next hike (today or later in Ljubljana), then upcoming, undated and past plans (newest past first). */
export function arrangePlans(plans: readonly StoredPlan[], now: number): {next: StoredPlan | null; others: StoredPlan[]} {
  const today = calendarDateInZone(now, MY_ROUTES_ZONE);
  const entries = plans.map(stored => ({stored, day: planDay(stored)}));
  // A plan without a departure time comes after the timed plans of the same day.
  const key = (day: {date: string; time: string | null}) => `${day.date}T${day.time ?? '99:99'}`;
  const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  const recent = (a: StoredPlan, b: StoredPlan) => compare(b.plan.lastModified, a.plan.lastModified) || compare(a.plan.id, b.plan.id);
  const dated = entries.flatMap(({stored, day}) => day ? [{stored, key: key(day), past: day.date < today}] : []);
  const upcoming = dated.filter(entry => !entry.past).sort((a, b) => compare(a.key, b.key) || recent(a.stored, b.stored)).map(entry => entry.stored);
  const past = dated.filter(entry => entry.past).sort((a, b) => compare(b.key, a.key) || recent(a.stored, b.stored)).map(entry => entry.stored);
  const undated = entries.filter(entry => entry.day === null).map(entry => entry.stored).sort(recent);
  return {next: upcoming[0] ?? null, others: [...upcoming.slice(1), ...undated, ...past]};
}

export type PlanFigures = {distanceMeters: number; ascentMeters: number | null; walkingSeconds: number | null};
/** The figures the plan's own screen shows: whole trip (there and back when planned so), walking time at the plan's pace. */
export function planFigures(stored: StoredPlan): PlanFigures | null {
  if (stored.kind === 'ors') {
    const figures = routeFigures(stored.plan.results.route, stored.plan.pace);
    return {distanceMeters: figures.distanceMeters, ascentMeters: figures.elevationGainMeters, walkingSeconds: figures.walkingSeconds};
  }
  const built = trailSnapshotOf(stored.plan);
  if (!built.ok) return null;
  const {stats} = built.plan.route;
  const figures = routeFigures({distanceMeters: stats.distanceMeters, elevationGainMeters: stats.elevationGainMeters, durationSeconds: stats.providerDurationSeconds}, stored.plan.pace);
  return {distanceMeters: figures.distanceMeters, ascentMeters: figures.elevationGainMeters, walkingSeconds: figures.walkingSeconds};
}

/** The stored line as [longitude, latitude] points, for the small drawing. */
export function planLine(stored: StoredPlan): LngLat[] {
  const coordinates = stored.kind === 'ors' ? stored.plan.results.route.geometry.coordinates : stored.plan.trail.geometry.coordinates;
  return coordinates.map(point => [point[0]!, point[1]!] as const);
}
/** The recorded track as [longitude, latitude] points. */
export const trackLine = (hike: FinishedHike): LngLat[] => hike.track.map(([, latitude, longitude]) => [longitude, latitude] as const);

/** Distance along the route; the recorded track only when the position on the route is unknown. */
export const hikeDistanceMeters = (hike: FinishedHike): number => hike.summary.routeWalkedMeters ?? hike.summary.trackMeters;
export const hikeYear = (hike: FinishedHike): number => Number(calendarDateInZone(hike.summary.startedAt, MY_ROUTES_ZONE).slice(0, 4));
export const hikeYears = (hikes: readonly FinishedHike[]): number[] => [...new Set(hikes.map(hikeYear))].sort((a, b) => b - a);

export type YearTotals = {hikes: number; distanceMeters: number; ascentMeters: number | null; hikesWithAscent: number};
/** Totals of one year. Ascent adds only hikes with a measured profile ascent, and says how many those are. */
export function yearTotals(hikes: readonly FinishedHike[], year: number): YearTotals {
  const chosen = hikes.filter(hike => hikeYear(hike) === year);
  const ascents = chosen.flatMap(hike => hike.summary.profileAscentMeters === null ? [] : [hike.summary.profileAscentMeters]);
  return {hikes: chosen.length, distanceMeters: chosen.reduce((sum, hike) => sum + hikeDistanceMeters(hike), 0),
    ascentMeters: ascents.length ? ascents.reduce((sum, value) => sum + value, 0) : null, hikesWithAscent: ascents.length};
}
