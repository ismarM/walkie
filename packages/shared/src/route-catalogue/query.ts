// F6C C2: on-device search, filtering, sorting, nearby and personalised ranking over the catalogue index (spec §8.1, §11).
// Pure and deterministic: no I/O, no clock, no network. The same functions serve the build report and (from C3) the app,
// so the profile answers and the user's position never leave the device.
import { haversineMeters } from '../geo';
import { HIKING_AREA_LABELS, HOME_OUTSIDE, HOME_REGION_LABELS, type HikerAnswers, type HikingArea, type HomeRegion } from '../hiker-profile';
import type { RouteStatus, RouteSummary } from './schema';

export type DifficultyLevel = RouteSummary['difficulty']['level'];
export type Range = {min?: number; max?: number};
export type NearFilter = {latitude: number; longitude: number; radiusMeters: number};
export const CATALOGUE_SORTS = ['recommended', 'relevance', 'distance', 'distance-desc', 'ascent', 'ascent-desc', 'nearest', 'name'] as const;
export type CatalogueSort = typeof CATALOGUE_SORTS[number];

export type CatalogueQuery = {
  text?: string;
  areas?: readonly HikingArea[];
  regions?: readonly HomeRegion[];
  /** `unknown` is only matched when asked for explicitly (spec §8.1). Omit to include every level. */
  difficulty?: readonly DifficultyLevel[];
  distanceMeters?: Range;
  ascentMeters?: Range;
  /** Provisional model duration (DC7); routes without one are excluded when this is set and counted in `excludedUnknown`. */
  durationSeconds?: Range;
  status?: readonly RouteStatus[];
  loop?: boolean;
  /** Where the route ends (peak, hut, lake, ...). */
  destinations?: readonly RouteSummary['destination']['kind'][];
  /** Routes with a hold (road-heavy, very difficult, reviewer flag). Default true; browsing screens turn it off, a text search turns it back on. */
  includeHeld?: boolean;
  /** [west, south, east, north] */
  bbox?: readonly [number, number, number, number];
  near?: NearFilter;
  sort?: CatalogueSort;
};
export type CatalogueResult = {routes: RouteSummary[]; total: number; excludedUnknown: {ascent: number; duration: number}};

const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const distanceMeters = haversineMeters;
const within = (value: number, range: Range) => (range.min === undefined || value >= range.min) && (range.max === undefined || value <= range.max);
const byId = (a: RouteSummary, b: RouteSummary) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Fields the text query looks at, in order of weight. */
function haystack(route: RouteSummary): SearchField[] {
  return [
    {field: fold(route.name), weight: 4},
    {field: fold([route.from, route.to, route.destination.name].filter(Boolean).join(' ')), weight: 3},
    {field: fold([route.operator, route.ref].filter(Boolean).join(' ')), weight: 1},
    {field: fold([route.area ? HIKING_AREA_LABELS[route.area].name : '', route.homeRegion ? HOME_REGION_LABELS[route.homeRegion] : ''].join(' ')), weight: 1},
    {field: fold(route.keyPointNames.join(' ')), weight: 2},
  ];
}

export type SearchField = {field: string; weight: number};
/** Text as the search compares it: no case, no č/š/ž, words separated by one space. */
export const searchField = (parts: readonly (string | null | undefined)[], weight: number): SearchField => ({field: fold(parts.filter(Boolean).join(' ')), weight});

/** 0 = no match. Every query word must appear in some field; earlier words in the name and prefixes score higher. */
export function scoreFields(fields: readonly SearchField[], text: string): number {
  const words = fold(text).split(' ').filter(Boolean);
  if (!words.length) return 1;
  let score = 0;
  for (const word of words) {
    let best = 0;
    for (const {field, weight} of fields) {
      const at = field.indexOf(word);
      if (at < 0) continue;
      const wordStart = at === 0 || field[at - 1] === ' ';
      best = Math.max(best, weight * (wordStart ? 2 : 1) + (at === 0 ? 1 : 0));
    }
    if (best === 0) return 0;
    score += best;
  }
  return score;
}
export const searchScore = (route: RouteSummary, text: string): number => scoreFields(haystack(route), text);

export function filterCatalogue(routes: readonly RouteSummary[], query: CatalogueQuery): {routes: RouteSummary[]; excludedUnknown: CatalogueResult['excludedUnknown']} {
  const excludedUnknown = {ascent: 0, duration: 0};
  const out: RouteSummary[] = [];
  for (const route of routes) {
    if (query.areas?.length && (!route.area || !query.areas.includes(route.area))) continue;
    if (query.regions?.length && (!route.homeRegion || !query.regions.includes(route.homeRegion))) continue;
    if (query.difficulty && !query.difficulty.includes(route.difficulty.level)) continue;
    if (query.status?.length && !query.status.includes(route.status)) continue;
    if (query.loop !== undefined && route.loop !== query.loop) continue;
    if (query.destinations?.length && !query.destinations.includes(route.destination.kind)) continue;
    if (query.includeHeld === false && route.holds.length > 0) continue;
    if (query.distanceMeters && !within(route.distanceMeters, query.distanceMeters)) continue;
    if (query.bbox) {
      const [west, south, east, north] = query.bbox;
      const inBox = (p: {latitude: number; longitude: number}) => p.longitude >= west && p.longitude <= east && p.latitude >= south && p.latitude <= north;
      if (!inBox(route.start) && !inBox(route.end)) continue;
    }
    if (query.near && distanceMeters(query.near, route.start) > query.near.radiusMeters) continue;
    if (query.text && searchScore(route, query.text) === 0) continue;
    // Filters on a figure the route does not have hide the route, and say so (never a silent guess).
    const rangeAscent = query.ascentMeters && (query.ascentMeters.min !== undefined || query.ascentMeters.max !== undefined);
    if (rangeAscent && route.ascentMeters === null) { excludedUnknown.ascent++; continue; }
    if (rangeAscent && !within(route.ascentMeters!, query.ascentMeters!)) continue;
    const rangeDuration = query.durationSeconds && (query.durationSeconds.min !== undefined || query.durationSeconds.max !== undefined);
    if (rangeDuration && route.estimate === null) { excludedUnknown.duration++; continue; }
    if (rangeDuration && !within(route.estimate!.seconds, query.durationSeconds!)) continue;
    out.push(route);
  }
  return {routes: out, excludedUnknown};
}

export function sortCatalogue(routes: readonly RouteSummary[], query: Pick<CatalogueQuery, 'sort' | 'text' | 'near'>): RouteSummary[] {
  const sort = query.sort ?? (query.text ? 'relevance' : 'recommended');
  const copy = [...routes];
  switch (sort) {
    case 'recommended': return copy;   // keeps the index's canonical order
    case 'relevance': return copy.sort((a, b) => searchScore(b, query.text ?? '') - searchScore(a, query.text ?? '') || byId(a, b));
    case 'distance': return copy.sort((a, b) => a.distanceMeters - b.distanceMeters || byId(a, b));
    case 'distance-desc': return copy.sort((a, b) => b.distanceMeters - a.distanceMeters || byId(a, b));
    case 'ascent-desc': return copy.sort((a, b) => (b.ascentMeters ?? -1) - (a.ascentMeters ?? -1) || byId(a, b));  // unknown ascent last
    case 'ascent': return copy.sort((a, b) => (a.ascentMeters ?? Infinity) - (b.ascentMeters ?? Infinity) || byId(a, b));  // unknown ascent last
    case 'nearest': {
      if (!query.near) return copy;
      const near = query.near;
      return copy.sort((a, b) => distanceMeters(near, a.start) - distanceMeters(near, b.start) || byId(a, b));
    }
    case 'name': return copy.sort((a, b) => fold(a.name).localeCompare(fold(b.name)) || byId(a, b));
  }
}

export function queryCatalogue(routes: readonly RouteSummary[], query: CatalogueQuery = {}): CatalogueResult {
  const filtered = filterCatalogue(routes, query);
  return {routes: sortCatalogue(filtered.routes, query), total: filtered.routes.length, excludedUnknown: filtered.excludedUnknown};
}

/** Routes whose start is within `radiusMeters` of the point, nearest first. */
export function nearby(routes: readonly RouteSummary[], point: {latitude: number; longitude: number}, radiusMeters: number, limit = 20): (RouteSummary & {distanceToStartMeters: number})[] {
  return routes.map(route => ({...route, distanceToStartMeters: Math.round(distanceMeters(point, route.start))}))
    .filter(route => route.distanceToStartMeters <= radiusMeters)
    .sort((a, b) => a.distanceToStartMeters - b.distanceToStartMeters || byId(a, b)).slice(0, limit);
}

// ---------------------------------------------------------------------------------------------------------------------
// Personalised ranking (F5P rules, generalised). Only reorders; never hides; `unknown` difficulty is never "easy".
export type RankReason = {kind: 'area' | 'home' | 'easy'; label: string};
export type RankedSummary = {route: RouteSummary; reasons: RankReason[]; demoted: boolean};
export const MAX_SAME_AREA_IN_TOP = 3, DIVERSITY_WINDOW = 10;

/** Ordinary recommendations only offer routes without a hold (road-heavy, very difficult, or flagged by a reviewer). */
export const isRecommendable = (route: RouteSummary) => route.holds.length === 0;

export function rankReasons(route: RouteSummary, answers: HikerAnswers): RankedSummary {
  const reasons: RankReason[] = [];
  if (route.area && answers.preferredAreas.includes(route.area)) reasons.push({kind: 'area', label: `Rad hodiš tod: ${HIKING_AREA_LABELS[route.area].name}`});
  if (answers.homeRegion !== null && answers.homeRegion !== HOME_OUTSIDE && route.homeRegion === answers.homeRegion) reasons.push({kind: 'home', label: `V tvoji regiji: ${HOME_REGION_LABELS[answers.homeRegion]}`});
  const level = route.difficulty.level;
  if (answers.experience === 'beginner' && level === 'easy') reasons.push({kind: 'easy', label: 'Lahka označena pot po viru'});
  // The duration-band reason is deliberately absent: the catalogue's duration is provisional (DC7) and must not drive a recommendation yet.
  const demoted = (answers.experience === 'beginner' && (level === 'demanding' || level === 'very-demanding')) || (answers.experience === 'regular' && level === 'very-demanding');
  return {route, reasons, demoted};
}

/**
 * Routes with a hold are left out unless `includeHeld` is set (they remain available through search and browsing).
 * Non-demoted first, then more reasons, then the input order. Unless the list is already limited to one area, at most
 * MAX_SAME_AREA_IN_TOP routes of one area appear among the first DIVERSITY_WINDOW; the overflow keeps its relative order below.
 */
export function rankCatalogue(routes: readonly RouteSummary[], answers: HikerAnswers, options: {diversify?: boolean; includeHeld?: boolean} = {}): RankedSummary[] {
  const pool = options.includeHeld ? routes : routes.filter(isRecommendable);
  const ranked = pool.map((route, index) => ({...rankReasons(route, answers), index}))
    .sort((a, b) => Number(!isRecommendable(a.route)) - Number(!isRecommendable(b.route)) || Number(a.demoted) - Number(b.demoted) || b.reasons.length - a.reasons.length || a.index - b.index)
    .map(({index: _index, ...item}) => item);
  if (options.diversify === false) return ranked;
  const top: RankedSummary[] = [], deferred: RankedSummary[] = [], perArea = new Map<string, number>();
  for (const item of ranked) {
    const key = item.route.area ?? 'none';
    if (top.length < DIVERSITY_WINDOW && (perArea.get(key) ?? 0) >= MAX_SAME_AREA_IN_TOP) { deferred.push(item); continue; }
    if (top.length < DIVERSITY_WINDOW) { top.push(item); perArea.set(key, (perArea.get(key) ?? 0) + 1); continue; }
    deferred.push(item);
  }
  // `deferred` already holds everything after the window in ranked order, with the overflow interleaved at its ranked position.
  return [...top, ...deferred];
}
