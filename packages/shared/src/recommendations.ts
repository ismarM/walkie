import { ROUTE_PROFILE_TAGS, type HomeRoute } from './catalogue';
import { formatHikingDuration } from './hiking-format';
import { HIKE_LENGTH_LABELS, HIKING_AREA_LABELS, HOME_OUTSIDE, HOME_REGION_LABELS, type HikeLength, type HikerAnswers, type HikingArea, type HomeRegion } from './hiker-profile';

// F5P personalized ordering of the editorial catalogue. Pure, deterministic and explainable:
// it only REORDERS real routes using sourced fields (region/area tags, published duration,
// sourced difficulty). It never hides a route, never scores in percent and never treats an
// unknown difficulty as easy.

export type RecommendationReason =
  | {kind: 'area'; label: string}
  | {kind: 'home'; label: string}
  | {kind: 'length'; label: string}
  | {kind: 'easy'; label: string};
export type RankedRoute = {route: HomeRoute; reasons: RecommendationReason[]; demoted: boolean};

const HOUR = 3600;
/** Band of the PUBLISHED one-way duration (the upper bound when the source gives a range). */
export function publishedLengthBand(route: Pick<HomeRoute, 'durationSeconds' | 'durationUpperSeconds'>): HikeLength {
  const seconds = route.durationUpperSeconds ?? route.durationSeconds;
  return seconds < 2 * HOUR ? 'short' : seconds < 5 * HOUR ? 'half-day' : 'full-day';
}

type Tags = {homeRegion: HomeRegion | null; areas: readonly HikingArea[]};
const NO_TAGS: Tags = {homeRegion: null, areas: []};
const tagsOf = (route: HomeRoute, tags: Readonly<Record<string, Tags>>): Tags => tags[route.id] ?? NO_TAGS;

export function recommendationReasons(route: HomeRoute, answers: HikerAnswers, tags: Readonly<Record<string, Tags>> = ROUTE_PROFILE_TAGS): RankedRoute {
  const reasons: RecommendationReason[] = [];
  const own = tagsOf(route, tags);
  const area = own.areas.find(item => answers.preferredAreas.includes(item));
  if (area) reasons.push({kind: 'area', label: `Rad hodiš tod: ${HIKING_AREA_LABELS[area].name}`});
  if (answers.homeRegion !== null && answers.homeRegion !== HOME_OUTSIDE && own.homeRegion === answers.homeRegion) {
    reasons.push({kind: 'home', label: `V tvoji regiji: ${HOME_REGION_LABELS[answers.homeRegion]}`});
  }
  if (answers.hikeLength !== null && publishedLengthBand(route) === answers.hikeLength) {
    const seconds = route.durationUpperSeconds ?? route.durationSeconds;
    reasons.push({kind: 'length', label: `${HIKE_LENGTH_LABELS[answers.hikeLength].name} pohod · ≈ ${formatHikingDuration(seconds).replace(' 0 min', '')} po viru`});
  }
  const level = route.difficulty.level;
  if (answers.experience === 'beginner' && level === 'easy') reasons.push({kind: 'easy', label: 'Lahka označena pot po viru'});
  const demoted = (answers.experience === 'beginner' && (level === 'demanding' || level === 'very-demanding'))
    || (answers.experience === 'regular' && level === 'very-demanding');
  return {route, reasons, demoted};
}

/** Non-demoted first, then more reasons, then the editorial order (stable). An empty profile keeps today's order. */
export function rankHomeRoutes(routes: readonly HomeRoute[], answers: HikerAnswers, tags: Readonly<Record<string, Tags>> = ROUTE_PROFILE_TAGS): RankedRoute[] {
  return routes.map((route, index) => ({...recommendationReasons(route, answers, tags), index}))
    .sort((a, b) => Number(a.demoted) - Number(b.demoted) || b.reasons.length - a.reasons.length || a.index - b.index)
    .map(({index: _index, ...ranked}) => ranked);
}

export const anyRecommendationMatch = (ranked: readonly RankedRoute[]) => ranked.some(item => item.reasons.length > 0);

/** Catalogue routes whose start lies in the given home region (untagged routes never match). */
export function routesInHomeRegion(routes: readonly HomeRoute[], region: HomeRegion, tags: Readonly<Record<string, Tags>> = ROUTE_PROFILE_TAGS): HomeRoute[] {
  return routes.filter(route => tagsOf(route, tags).homeRegion === region);
}
