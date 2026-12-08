import { z } from 'zod';
import { cumulativeMeters, nearestOnLine, type LngLat } from './geo';
import { fingerprintOf } from './fingerprint';
import { MAX_VIA_POINTS } from './contracts';
import { BREAK_STEP_MINUTES, MAX_BREAK_MINUTES, POI_MAX_LENGTH_METERS, POI_MAX_VERTICES, PoiCategorySchema, defaultBreakMinutes, type RoutePoi } from './poi';
import { DURATION_CALIBRATION, provisionalDurationSeconds } from './route-catalogue/classify';
import { RouteDetailSchema, type RouteDetail } from './route-catalogue/schema';
import { SelectedRouteSnapshotSchema, MAX_ROUTE_WAYPOINTS, type DurationModel, type SelectedRouteSnapshot } from './selected-route';
import { TRAIL_DURATION_VALIDATED } from './route-catalogue/duration-validation-record';

// F6b: planning a hike on the actual line of a catalogue trail (docs/product/F6B_CATALOGUE_TRAIL_PLANNING.md).
// Pure: no I/O, no clock, no network, never a route request. The line is the catalogue's own line, unchanged.

/** Catalogue routes all start in Slovenia (a test asserts this for every committed route). */
export const TRAIL_TIME_ZONE = 'Europe/Ljubljana';
/** The model identity. Constants are global and versioned; a change is a new version, never per-route tuning (F6b §7.1). */
export const TRAIL_MODEL: Extract<DurationModel, {id: 'walkie-din33466'}> = {id: 'walkie-din33466', version: 1, calibration: DURATION_CALIBRATION};
export const TRAIL_MIN_STOP_OFFSET_METERS = 75;   // a stop is projected onto the line only if it lies this close
export const TRAIL_MIN_STOP_SPACING_METERS = 100; // two stops cannot share a position
export const TRAIL_HIGHEST_MIN_PROMINENCE_METERS = 150;
export const TRAIL_STOP_EDGE_METERS = 50;         // no stop at the very start or end
/** F6b D12: every ETA from this model needs a committed passing validation for the same model version (fail closed). */
export const TRAIL_TIMING_VALIDATED: boolean = TRAIL_DURATION_VALIDATED;

export type TrailDirection = 'one-way' | 'return-same-way';
export const TrailDirectionSchema = z.enum(['one-way', 'return-same-way']);

/** What a plan keeps of a catalogue route: the detail record without the build checks and description (F6b §6.3). */
export const CatalogueTrailCopySchema = RouteDetailSchema.omit({checks: true, description: true}).extend({
  catalogueVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+$/), copiedAt: z.string().datetime(),
});
export type CatalogueTrailCopy = z.infer<typeof CatalogueTrailCopySchema>;
export function trailCopyOf(detail: RouteDetail, catalogueVersion: string, copiedAt: string): CatalogueTrailCopy {
  const {checks: _checks, description: _description, ...rest} = detail;
  return CatalogueTrailCopySchema.parse({...rest, catalogueVersion, copiedAt});
}

export const TrailStopSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  alongMeters: z.number().finite().nonnegative(),
  label: z.string().trim().min(1).max(100),
  breakMinutes: z.number().int().min(0).max(MAX_BREAK_MINUTES).refine(value => value % BREAK_STEP_MINUTES === 0),
  source: z.enum(['key-point', 'user', 'openstreetmap']),
  category: PoiCategorySchema.optional(),
  osmId: z.string().regex(/^(node|way|relation)\/\d+$/).optional(),
});
export type TrailStop = z.infer<typeof TrailStopSchema>;

// --- timing --------------------------------------------------------------------------------------------------------
/** DIN 33466 time of a stretch in hours, UNcalibrated and unrounded. Used only as the weight that splits a whole-trip total. */
export const dinHours = (distanceMeters: number, ascentMeters: number, descentMeters: number) => {
  const horizontal = distanceMeters / 1000 / 4, vertical = ascentMeters / 300 + descentMeters / 500;
  return Math.max(horizontal, vertical) + Math.min(horizontal, vertical) / 2;
};
/** One whole trip (rounded to 5 minutes, at least 5): exactly the figure the validation compares to published times. */
export const tripSeconds = (distanceMeters: number, ascentMeters: number, descentMeters: number) =>
  provisionalDurationSeconds(distanceMeters, ascentMeters, descentMeters);

type Profile = readonly (readonly [number, number])[];
/** Measured height at a position along the line (linear between profile samples); null without a profile. */
export function elevationAt(profile: Profile, along: number): number | null {
  if (profile.length === 0) return null;
  if (along <= profile[0]![0]) return Math.round(profile[0]![1]);
  const last = profile.length - 1;
  if (along >= profile[last]![0]) return Math.round(profile[last]![1]);
  let i = 1; while (profile[i]![0] < along) i++;
  const [a0, e0] = profile[i - 1]!, [a1, e1] = profile[i]!;
  return Math.round(a1 > a0 ? e0 + (e1 - e0) * (along - a0) / (a1 - a0) : e0);
}
/** Ascent and descent of the stretch [from, to] along a profile, with linear interpolation at the ends. */
export function climbBetween(profile: Profile, from: number, to: number): {ascent: number; descent: number} {
  const at = (along: number) => {
    const last = profile.length - 1;
    if (along <= profile[0]![0]) return profile[0]![1];
    if (along >= profile[last]![0]) return profile[last]![1];
    let i = 1; while (profile[i]![0] < along) i++;
    const [a0, e0] = profile[i - 1]!, [a1, e1] = profile[i]!;
    return a1 === a0 ? e1 : e0 + (e1 - e0) * (along - a0) / (a1 - a0);
  };
  const points: [number, number][] = [[from, at(from)]];
  for (const [along, ele] of profile) if (along > from && along < to) points.push([along, ele]);
  points.push([to, at(to)]);
  let ascent = 0, descent = 0;
  for (let i = 1; i < points.length; i++) { const d = points[i]![1] - points[i - 1]![1]; if (d > 0) ascent += d; else descent -= d; }
  return {ascent, descent};
}

/** Splits `total` seconds over legs in proportion to `weights` (whole seconds, exact sum; remainder to the largest). */
export function allocateSeconds(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map(weight => sum > 0 ? total * weight / sum : total / weights.length);
  const floors = shares.map(Math.floor);
  let rest = total - floors.reduce((a, b) => a + b, 0);
  const order = shares.map((share, index) => ({index, frac: share - Math.floor(share)})).sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (const {index} of order) { if (rest <= 0) break; floors[index]!++; rest--; }
  return floors;
}

// --- geometry helpers ----------------------------------------------------------------------------------------------
type Line = {coordinates: readonly LngLat[]; cumulative: number[]; scale: number; lengthMeters: number};
/** The catalogue's distance is the authority; vertex distances are scaled to it so positions agree with key points and the profile. */
export function lineOf(copy: Pick<CatalogueTrailCopy, 'geometry' | 'distanceMeters'>): Line {
  const coordinates = copy.geometry.coordinates.map(([lon, lat]) => [lon, lat] as const);
  const cumulative = cumulativeMeters(coordinates);
  const raw = cumulative.at(-1) ?? 0;
  const scale = raw > 0 ? copy.distanceMeters / raw : 1;
  return {coordinates, cumulative, scale, lengthMeters: copy.distanceMeters};
}
export function pointAlong(line: Line, alongMeters: number): {latitude: number; longitude: number} {
  const target = Math.max(0, Math.min(line.lengthMeters, alongMeters)) / (line.scale || 1);
  const c = line.cumulative; let i = 1; while (i < c.length - 1 && c[i]! < target) i++;
  const span = c[i]! - c[i - 1]!, t = span > 0 ? (target - c[i - 1]!) / span : 0;
  const [lon0, lat0] = line.coordinates[i - 1]!, [lon1, lat1] = line.coordinates[i]!;
  return {latitude: Math.round((lat0 + (lat1 - lat0) * t) * 1e6) / 1e6, longitude: Math.round((lon0 + (lon1 - lon0) * t) * 1e6) / 1e6};
}
/** Projects a candidate onto the line; null when farther than 75 m (the plan never reroutes to reach it). */
export function projectOntoTrail(copy: Pick<CatalogueTrailCopy, 'geometry' | 'distanceMeters'>, point: {latitude: number; longitude: number}): {alongMeters: number; offsetMeters: number} | null {
  const line = lineOf(copy);
  const hit = nearestOnLine(point, line.coordinates, line.cumulative);
  if (hit.distanceMeters > TRAIL_MIN_STOP_OFFSET_METERS) return null;
  return {alongMeters: Math.round(hit.alongMeters * line.scale), offsetMeters: Math.round(hit.distanceMeters)};
}

/** The automatic "Najvišja točka": the profile maximum when it is at least 150 m above both ends and not within an existing stop's spacing. */
export function highestPoint(copy: Pick<CatalogueTrailCopy, 'profile' | 'distanceMeters'>): {alongMeters: number; elevationMeters: number} | null {
  const profile = copy.profile;
  if (!profile || profile.length < 3) return null;
  let best = profile[0]!;
  for (const entry of profile) if (entry[1] > best[1]) best = entry;
  const first = profile[0]![1], last = profile.at(-1)![1];
  if (best[1] - Math.max(first, last) < TRAIL_HIGHEST_MIN_PROMINENCE_METERS) return null;
  if (best[0] < TRAIL_STOP_EDGE_METERS || copy.distanceMeters - best[0] < TRAIL_STOP_EDGE_METERS) return null;
  return {alongMeters: Math.round(best[0]), elevationMeters: Math.round(best[1])};
}

export type TrailPlanInput = {
  copy: CatalogueTrailCopy; direction: TrailDirection; stops: readonly TrailStop[];
  /** Adds the automatic summit waypoint (default true when the line has one). */
  includeHighest?: boolean;
  /** Break at the turn-around of a return trip (minutes). */
  turnAroundBreakMinutes?: number;
  /** Overrides the committed validation flag (tests only). */
  validated?: boolean;
};
export type TrailPlanIssue = 'too_many_stops' | 'stop_out_of_range' | 'stops_too_close' | 'return_not_offered' | 'invalid_copy' | 'no_geometry';
export const TRAIL_ISSUE_TEXT: Record<TrailPlanIssue, string> = {
  too_many_stops: 'Preveč postankov za to pot.', stop_out_of_range: 'Postanek mora biti na poti, ne na začetku ali cilju.',
  stops_too_close: 'Postanka sta preblizu.', return_not_offered: 'Pot v krogu nima povratka po isti poti.',
  invalid_copy: 'Podatki poti niso veljavni.', no_geometry: 'Pot nima geometrije.',
};
/** Waypoint slots left for stops: 10 minus start, end, the return's final point and the automatic summit. */
export function stopCapacity(direction: TrailDirection, hasHighest: boolean): number {
  return Math.min(MAX_VIA_POINTS, MAX_ROUTE_WAYPOINTS - 2 - (direction === 'return-same-way' ? 1 : 0) - (hasHighest ? 1 : 0));
}
export const returnOffered = (copy: Pick<CatalogueTrailCopy, 'loop'>) => !copy.loop;

export type TrailPlan = {
  route: SelectedRouteSnapshot;
  /** Position of every waypoint along the one-way line (metres), return legs repeat the line backwards. */
  alongMeters: number[];
  summit: {alongMeters: number; elevationMeters: number} | null;
  timing: {available: boolean; reason: 'ok' | 'not_validated' | 'no_elevation'};
};
export type TrailPlanResult = {ok: true; plan: TrailPlan} | {ok: false; issue: TrailPlanIssue};

/**
 * Builds the selected-route snapshot of a catalogue trail. Waypoints: start, stops in line order (the automatic summit is a
 * zero-break stop), the turn-around/end, and for a return trip the start again. Legs split the line by distance; the one whole-trip
 * time is computed once and allocated to legs in proportion to each leg's own DIN time, so moving a stop never changes the total.
 */
export function buildCatalogueTrailRoute(input: TrailPlanInput): TrailPlanResult {
  const copy = input.copy;
  if (!CatalogueTrailCopySchema.safeParse(copy).success) return {ok: false, issue: 'invalid_copy'};
  if (copy.geometry.coordinates.length < 2 || copy.distanceMeters <= 0) return {ok: false, issue: 'no_geometry'};
  if (input.direction === 'return-same-way' && !returnOffered(copy)) return {ok: false, issue: 'return_not_offered'};
  const line = lineOf(copy);
  const total = copy.distanceMeters;
  const summit = input.includeHighest === false ? null : highestPoint(copy);
  const user = [...input.stops].sort((a, b) => a.alongMeters - b.alongMeters);
  if (user.some(stop => stop.alongMeters < TRAIL_STOP_EDGE_METERS || stop.alongMeters > total - TRAIL_STOP_EDGE_METERS)) return {ok: false, issue: 'stop_out_of_range'};
  if (user.some((stop, i) => i > 0 && stop.alongMeters - user[i - 1]!.alongMeters < TRAIL_MIN_STOP_SPACING_METERS)) return {ok: false, issue: 'stops_too_close'};
  // The summit is skipped when a chosen stop already sits at it.
  const useSummit = summit && !user.some(stop => Math.abs(stop.alongMeters - summit.alongMeters) < TRAIL_MIN_STOP_SPACING_METERS) ? summit : null;
  if (user.length > stopCapacity(input.direction, useSummit !== null)) return {ok: false, issue: 'too_many_stops'};

  type Via = {along: number; label: string; breakMinutes: number; source: 'user' | 'openstreetmap'; category?: TrailStop['category']};
  const vias: Via[] = user.map(stop => ({along: stop.alongMeters, label: stop.label, breakMinutes: stop.breakMinutes,
    source: stop.source === 'openstreetmap' ? 'openstreetmap' : 'user', ...(stop.category ? {category: stop.category} : {})}));
  if (useSummit) vias.push({along: useSummit.alongMeters, label: 'Najvišja točka', breakMinutes: 0, source: 'user'});
  vias.sort((a, b) => a.along - b.along);

  const back = input.direction === 'return-same-way';
  const outAlong = [0, ...vias.map(via => via.along), total];
  const alongMeters = back ? [...outAlong, 0] : outAlong;
  const turnLabel = copy.destination.name ?? copy.to ?? 'Obračališče';
  const turnBreak = back ? Math.max(0, Math.min(MAX_BREAK_MINUTES, Math.round((input.turnAroundBreakMinutes ?? 0) / BREAK_STEP_MINUTES) * BREAK_STEP_MINUTES)) : 0;

  const hasElevation = copy.ascentMeters !== null && copy.descentMeters !== null && copy.profile !== null;
  const timed = (input.validated ?? TRAIL_TIMING_VALIDATED) && hasElevation;
  const legCount = alongMeters.length - 1;
  const legMeters = alongMeters.map((value, i) => i === 0 ? 0 : Math.abs(value - alongMeters[i - 1]!)).slice(1);
  let legSeconds: (number | null)[] = legMeters.map(() => null);
  if (timed) {
    const up = copy.ascentMeters!, down = copy.descentMeters!, profile = copy.profile!;
    const outLegs = outAlong.length - 1;
    const weigh = (a: number, b: number, reverse: boolean) => { const c = climbBetween(profile, Math.min(a, b), Math.max(a, b)); return dinHours(Math.abs(b - a), reverse ? c.descent : c.ascent, reverse ? c.ascent : c.descent); };
    const out = allocateSeconds(tripSeconds(total, up, down), Array.from({length: outLegs}, (_, i) => weigh(outAlong[i]!, outAlong[i + 1]!, false)));
    legSeconds = back ? [...out, tripSeconds(total, down, up)] : out;
  }
  const waypoints = alongMeters.map((along, index) => {
    const point = pointAlong(line, along);
    const height = copy.profile ? elevationAt(copy.profile, along) : null;
    return {...point, timeZone: TRAIL_TIME_ZONE, ...(height !== null ? {elevationMeters: height} : {})};
  });
  const stopsOut: SelectedRouteSnapshot['stops'] = [];
  vias.forEach((via, i) => stopsOut.push({waypointIndex: i + 1, label: via.label, breakMinutes: via.breakMinutes, source: via.source, ...(via.category ? {category: via.category} : {})}));
  if (back) stopsOut.push({waypointIndex: outAlong.length - 1, label: turnLabel, breakMinutes: turnBreak, source: 'user'});

  const distanceMeters = legMeters.reduce((a, b) => a + b, 0);
  const durationSeconds = timed ? legSeconds.reduce<number>((a, b) => a + (b ?? 0), 0) : null;
  const ascent = back && copy.ascentMeters !== null && copy.descentMeters !== null ? copy.ascentMeters + copy.descentMeters : copy.ascentMeters;
  const catalogue = {routeId: copy.id, catalogueVersion: copy.catalogueVersion, relationVersion: copy.version, contentHash: copy.contentHash, direction: input.direction};
  const durationModel = timed ? TRAIL_MODEL : null;
  const fingerprint = fingerprintOf({o: 'catalogue-osm', c: [copy.id, copy.catalogueVersion, copy.contentHash], d: input.direction,
    m: durationModel ? [durationModel.id, durationModel.version, durationModel.calibration] : null,
    w: waypoints.map(point => [point.latitude, point.longitude]), l: legMeters.map((meters, i) => [meters, legSeconds[i]])});
  const parsed = SelectedRouteSnapshotSchema.safeParse({
    fingerprint, geometryOrigin: 'catalogue-osm', publishedRouteId: null, matchStatus: 'not_verified', waypoints,
    legs: legMeters.map((meters, i) => ({distanceMeters: meters, durationSeconds: legSeconds[i] ?? null})),
    stats: {distanceMeters, elevationGainMeters: ascent, providerDurationSeconds: durationSeconds, statsSource: 'catalogue-geometry'},
    catalogue, durationModel, stops: stopsOut,
  });
  if (!parsed.success || legCount < 1) return {ok: false, issue: 'invalid_copy'};
  return {ok: true, plan: {route: parsed.data, alongMeters, summit: useSummit,
    timing: {available: timed, reason: timed ? 'ok' : hasElevation ? 'not_validated' : 'no_elevation'}}};
}

// --- F4 POI candidates as trail stops (F6b §9) --------------------------------------------------------------------------
/** The one-way line for POI discovery: 2-D, at most POI_MAX_VERTICES vertices (even stride, ends kept), null when it is too long (> 100 km). */
export function poiLineOf(copy: Pick<CatalogueTrailCopy, 'geometry' | 'distanceMeters'>): {type: 'LineString'; coordinates: [number, number][]} | null {
  if (copy.distanceMeters >= POI_MAX_LENGTH_METERS || copy.geometry.coordinates.length < 2) return null;
  const all = copy.geometry.coordinates.map(([lon, lat]) => [lon, lat] as [number, number]);
  if (all.length <= POI_MAX_VERTICES) return {type: 'LineString', coordinates: all};
  const step = (all.length - 1) / (POI_MAX_VERTICES - 1);
  const picked = Array.from({length: POI_MAX_VERTICES}, (_, i) => all[Math.min(all.length - 1, Math.round(i * step))]!);
  return {type: 'LineString', coordinates: picked};
}
/** A POI becomes a stop only if it can be projected onto the trail within 75 m; the line is never rerouted. `name` is the label to use when OSM has none. */
export function stopFromPoi(copy: Pick<CatalogueTrailCopy, 'geometry' | 'distanceMeters'>, poi: Pick<RoutePoi, 'latitude' | 'longitude' | 'category' | 'name' | 'osmType' | 'osmId' | 'id'>, fallbackLabel: string): TrailStop | null {
  const hit = projectOntoTrail(copy, poi);
  if (!hit) return null;
  return {id: poi.id, alongMeters: hit.alongMeters, label: (poi.name ?? fallbackLabel).slice(0, 100), breakMinutes: defaultBreakMinutes(poi.category),
    source: 'openstreetmap', category: poi.category, osmId: `${poi.osmType}/${poi.osmId}`};
}
