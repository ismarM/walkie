// UI4 "Vse poti" (docs/product/UI4_VSE_POTI.md): one kind of list item for the photo routes and the catalogue, with search, filters,
// order and walking time. Pure: no I/O, no clock, no network, so the profile and the user's position never leave the device.
import { ROUTE_PROFILE_TAGS, type HomeRoute } from '../catalogue';
import { haversineMeters } from '../geo';
import { HIKING_AREA_LABELS, HIKING_AREAS, HOME_REGION_LABELS, type HikeLength, type HikerAnswers, type HikingArea } from '../hiker-profile';
import { TRAIL_TIMING_VALIDATED, tripSeconds } from '../trail-plan';
import { scoreFields, searchField, searchScore, type DifficultyLevel, type Range } from './query';
import type { RouteSummary } from './schema';
import { verifiedTrail } from '../trail/registry';

type Point = {latitude: number; longitude: number};
export type ListedRoute = {
  id: string; name: string;
  /** Where the facts come from. A photo route is published text; a catalogue route is measured and not reviewed by a person. */
  origin: {kind: 'photo'; route: HomeRoute} | {kind: 'catalogue'; route: RouteSummary};
  areas: readonly HikingArea[]; level: DifficultyLevel;
  /** null = not known. It is left out on screen, never guessed. */
  distanceMeters: number | null; ascentMeters: number | null;
  /** One way (the whole loop for a loop) at the standard pace. A photo route without a verified trail keeps its published time, which can be a range. */
  walkingSeconds: number | null; walkingUpperSeconds: number | null;
  start: Point | null;
  /** Encoded line for the thumbnail and the map; photo routes have none. */
  overview: string | null;
  holds: RouteSummary['holds'];
};

/** With a verified trail: the figures of that line, as "Priprava" plans it (UI5 §4). Without one: the published figures. */
export function listedPhotoRoute(route: HomeRoute): ListedRoute {
  const trail = verifiedTrail(route.id), seconds = trail ? catalogueWalkingSeconds(trail.stats) : null, first = trail?.geometry.coordinates[0];
  return {id: route.id, name: route.name, origin: {kind: 'photo', route}, areas: ROUTE_PROFILE_TAGS[route.id]?.areas ?? [], level: route.difficulty.level,
    ...(trail && seconds !== null ? {distanceMeters: trail.stats.distanceMeters, ascentMeters: trail.stats.ascentMeters, walkingSeconds: seconds, walkingUpperSeconds: null}
      : {distanceMeters: route.distanceMeters ?? null, ascentMeters: route.ascentMeters ?? null, walkingSeconds: route.durationSeconds, walkingUpperSeconds: route.durationUpperSeconds ?? null}),
    start: first ? {latitude: first[1], longitude: first[0]} : route.preset?.start ?? null, overview: null, holds: []};
}
/** The same model and figures as "Priprava" (`buildCatalogueTrailRoute`), so both screens show the same time. No heights = no time. */
export function catalogueWalkingSeconds(route: Pick<RouteSummary, 'distanceMeters' | 'ascentMeters' | 'descentMeters'>, validated = TRAIL_TIMING_VALIDATED): number | null {
  return validated && route.ascentMeters !== null && route.descentMeters !== null ? tripSeconds(route.distanceMeters, route.ascentMeters, route.descentMeters) : null;
}
export function listedCatalogueRoute(route: RouteSummary): ListedRoute {
  return {id: route.id, name: route.name, origin: {kind: 'catalogue', route}, areas: route.area ? [route.area] : [], level: route.difficulty.level,
    distanceMeters: route.distanceMeters, ascentMeters: route.ascentMeters, walkingSeconds: catalogueWalkingSeconds(route), walkingUpperSeconds: null,
    start: route.start, overview: route.overview, holds: route.holds};
}
export const listRoutes = (photos: readonly HomeRoute[], catalogue: readonly RouteSummary[]): ListedRoute[] =>
  [...photos.map(listedPhotoRoute), ...catalogue.map(listedCatalogueRoute)];

export const LENGTH_BANDS = [
  {id: 'l1', label: 'do 5 km', range: {max: 5000}}, {id: 'l2', label: '5–10 km', range: {min: 5000, max: 10000}},
  {id: 'l3', label: '10–15 km', range: {min: 10000, max: 15000}}, {id: 'l4', label: 'nad 15 km', range: {min: 15000}},
] as const;
export const ASCENT_BANDS = [
  {id: 'a1', label: 'do 300 m', range: {max: 300}}, {id: 'a2', label: '300–700 m', range: {min: 300, max: 700}},
  {id: 'a3', label: '700–1200 m', range: {min: 700, max: 1200}}, {id: 'a4', label: 'nad 1200 m', range: {min: 1200}},
] as const;
export type LengthBand = typeof LENGTH_BANDS[number]['id'];
export type AscentBand = typeof ASCENT_BANDS[number]['id'];
export type RouteFilters = {areas: readonly HikingArea[]; levels: readonly DifficultyLevel[]; length: LengthBand | null; ascent: AscentBand | null};
export const NO_FILTERS: RouteFilters = {areas: [], levels: [], length: null, ascent: null};

export type RouteListQuery = {text: string; filters: RouteFilters; near: Point | null; showHeld: boolean};
export type RouteListResult = {
  routes: ListedRoute[];
  /** Routes that pass every other filter but have no known length or ascent to compare. */
  hiddenUnknown: number;
  /** Held routes that match and are left out until the user asks for them. */
  hiddenHeld: number;
};

export function listedScore(item: ListedRoute, text: string): number {
  if (item.origin.kind === 'catalogue') return searchScore(item.origin.route, text);
  const route = item.origin.route, region = ROUTE_PROFILE_TAGS[route.id]?.homeRegion;
  return scoreFields([searchField([route.name], 4), searchField([route.itinerary], 3),
    searchField([route.region, ...item.areas.map(area => HIKING_AREA_LABELS[area].name), region ? HOME_REGION_LABELS[region] : null], 1)], text);
}
const within = (value: number, range: Range) => (range.min === undefined || value >= range.min) && (range.max === undefined || value <= range.max);
export const metersToStart = (item: ListedRoute, from: Point): number | null => item.start ? haversineMeters(from, item.start) : null;

const HOUR = 3600;
/** Length of a hike, as the answers name it (do 2 h, 2–5 h, nad 5 h), by the walking time on its card (the longer one of a published range). null = no time is known. */
export function lengthBand({walkingSeconds, walkingUpperSeconds}: Pick<ListedRoute, 'walkingSeconds' | 'walkingUpperSeconds'>): HikeLength | null {
  const seconds = walkingUpperSeconds ?? walkingSeconds;
  return seconds === null ? null : seconds < 2 * HOUR ? 'short' : seconds <= 5 * HOUR ? 'half-day' : 'full-day';
}

const LENGTH_REASONS: Record<HikeLength, string> = {short: 'Krajši pohod, kot želiš', 'half-day': 'Pohod za pol dneva, kot želiš', 'full-day': 'Celodnevni pohod, kot želiš'};
export type RankReason = {kind: 'area' | 'length' | 'easy'; label: string};
export type RankedRoute = {route: ListedRoute; reasons: RankReason[]; demoted: boolean};
/** F5P rules, one for every route since UI7: facts on the card against the answers. An unknown difficulty is never called easy. */
export function rankReasons(route: ListedRoute, answers: HikerAnswers): RankedRoute {
  const reasons: RankReason[] = [], {level} = route;
  const area = route.areas.find(item => answers.preferredAreas.includes(item));
  if (area) reasons.push({kind: 'area', label: `Tvoje območje: ${HIKING_AREA_LABELS[area].name}`});
  if (answers.hikeLength !== null && lengthBand(route) === answers.hikeLength) reasons.push({kind: 'length', label: LENGTH_REASONS[answers.hikeLength]});
  if (answers.experience === 'beginner' && level === 'easy') reasons.push({kind: 'easy', label: 'Lahka označena pot po viru'});
  const demoted = (answers.experience === 'beginner' && (level === 'demanding' || level === 'very-demanding')) || (answers.experience === 'regular' && level === 'very-demanding');
  return {route, reasons, demoted};
}
/** Only reorders, never hides: held routes last, demoted ones later, then more reasons first, then the given order. */
export function rankRoutes(routes: readonly ListedRoute[], answers: HikerAnswers): RankedRoute[] {
  return routes.map((route, index) => ({...rankReasons(route, answers), index}))
    .sort((a, b) => Number(a.route.holds.length > 0) - Number(b.route.holds.length > 0) || Number(a.demoted) - Number(b.demoted) || b.reasons.length - a.reasons.length || a.index - b.index)
    .map(({index: _index, ...ranked}) => ranked);
}

export const MAX_SAME_AREA_IN_TOP = 3, DIVERSITY_WINDOW = 10;
/** Suggestions for Home: ranked, without held routes, and at most MAX_SAME_AREA_IN_TOP of one area among the first DIVERSITY_WINDOW; the rest keeps its order below. */
export function suggestRoutes(routes: readonly ListedRoute[], answers: HikerAnswers): RankedRoute[] {
  const top: RankedRoute[] = [], deferred: RankedRoute[] = [], perArea = new Map<string, number>();
  for (const item of rankRoutes(routes.filter(route => route.holds.length === 0), answers)) {
    const key = item.route.areas[0] ?? 'none', count = perArea.get(key) ?? 0;
    if (top.length >= DIVERSITY_WINDOW || count >= MAX_SAME_AREA_IN_TOP) { deferred.push(item); continue; }
    top.push(item); perArea.set(key, count + 1);
  }
  return [...top, ...deferred];
}

/** What "Vse poti" shows, on the list and on the map. Nothing disappears silently: both kinds of left-out routes are counted. */
export function queryRoutes(routes: readonly ListedRoute[], query: RouteListQuery, answers: HikerAnswers): RouteListResult {
  const {filters, near} = query, text = query.text.trim();
  const length: Range | undefined = LENGTH_BANDS.find(band => band.id === filters.length)?.range, ascent: Range | undefined = ASCENT_BANDS.find(band => band.id === filters.ascent)?.range;
  const found: ListedRoute[] = [], score = new Map<string, number>();
  let hiddenUnknown = 0, hiddenHeld = 0;
  for (const item of routes) {
    if (filters.areas.length && !item.areas.some(area => filters.areas.includes(area))) continue;
    if (filters.levels.length && !filters.levels.includes(item.level)) continue;
    if (length && item.distanceMeters !== null && !within(item.distanceMeters, length)) continue;
    if (ascent && item.ascentMeters !== null && !within(item.ascentMeters, ascent)) continue;
    if (text) { const value = listedScore(item, text); if (value === 0) continue; score.set(item.id, value); }
    const unknown = (length !== undefined && item.distanceMeters === null) || (ascent !== undefined && item.ascentMeters === null);
    // A search always finds held routes; browsing shows them only on request.
    const held = item.holds.length > 0 && !text && !query.showHeld;
    if (held) { if (!unknown) hiddenHeld++; continue; }
    if (unknown) { hiddenUnknown++; continue; }
    found.push(item);
  }
  const ordered = rankRoutes(found, answers).map(entry => entry.route);
  if (near) {
    const meters = new Map(ordered.map(item => [item.id, metersToStart(item, near) ?? Infinity]));
    ordered.sort((a, b) => { const x = meters.get(a.id)!, y = meters.get(b.id)!; return x === y ? 0 : x - y; });
  } else if (text) ordered.sort((a, b) => score.get(b.id)! - score.get(a.id)!);
  return {routes: ordered, hiddenUnknown, hiddenHeld};
}

/** The areas that have at least one route, in the order of the profile questions. */
export const areasOf = (routes: readonly ListedRoute[]): HikingArea[] => HIKING_AREAS.filter(area => routes.some(item => item.areas.includes(area)));
