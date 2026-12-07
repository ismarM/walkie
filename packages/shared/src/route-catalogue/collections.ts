// F6C C4: Home collections ("regional collections and interesting hikes"), derived only from measured catalogue fields.
// A collection is a rule over real data, never an editorial claim: its subtitle states the rule. Held routes (road-heavy,
// very difficult, reviewer flag) are never part of a collection. A collection with fewer than MIN_COLLECTION routes is not shown.
import { HIKING_AREA_LABELS, HOME_OUTSIDE, HOME_REGION_LABELS, type HikerAnswers } from '../hiker-profile';
import { filterCatalogue, isRecommendable, sortCatalogue, type CatalogueQuery } from './query';
import type { RouteSummary } from './schema';

export const MIN_COLLECTION = 3, MAX_COLLECTION = 6;
export type CollectionId = 'region' | 'short-gentle' | 'loops' | 'big-climbs' | 'huts' | 'lakes';
export const COLLECTION_IDS: readonly CollectionId[] = ['region', 'short-gentle', 'loops', 'big-climbs', 'huts', 'lakes'];
export type Collection = {id: CollectionId; title: string; subtitle: string; query: CatalogueQuery; routes: RouteSummary[]; total: number};

/** The Raziskuj filter a collection opens with. `region` needs the user's home region, so it is resolved with the answers. */
export function collectionQuery(id: CollectionId, answers: Pick<HikerAnswers, 'homeRegion'> = {homeRegion: null}): CatalogueQuery | null {
  switch (id) {
    case 'region': return answers.homeRegion && answers.homeRegion !== HOME_OUTSIDE ? {regions: [answers.homeRegion], includeHeld: false, sort: 'recommended'} : null;
    case 'short-gentle': return {distanceMeters: {max: 4000}, ascentMeters: {max: 250}, includeHeld: false, sort: 'distance'};
    case 'loops': return {loop: true, includeHeld: false, sort: 'recommended'};
    case 'big-climbs': return {ascentMeters: {min: 900}, includeHeld: false, sort: 'ascent-desc'};
    case 'huts': return {destinations: ['hut'], includeHeld: false, sort: 'recommended'};
    case 'lakes': return {destinations: ['lake'], includeHeld: false, sort: 'recommended'};
  }
}

const TEXT: Record<CollectionId, {title: string; subtitle: string}> = {
  region: {title: 'Poti v regiji', subtitle: 'začetek v tvoji statistični regiji'},
  'short-gentle': {title: 'Kratke in blage poti', subtitle: 'do 4 km in manj kot 250 m izmerjenega vzpona'},
  loops: {title: 'Krožne poti', subtitle: 'vrneš se tja, kjer si začel'},
  'big-climbs': {title: 'Za močne noge', subtitle: 'več kot 900 m izmerjenega vzpona'},
  huts: {title: 'Do koče', subtitle: 'poti s kočo kot ciljem'},
  lakes: {title: 'Ob jezerih', subtitle: 'poti z jezerom kot ciljem'},
};

export function buildCollections(routes: readonly RouteSummary[], answers: Pick<HikerAnswers, 'homeRegion'>): Collection[] {
  const pool = routes.filter(isRecommendable);
  const out: Collection[] = [];
  for (const id of COLLECTION_IDS) {
    const query = collectionQuery(id, answers);
    if (!query) continue;
    const matches = sortCatalogue(filterCatalogue(pool, query).routes, query);
    if (matches.length < MIN_COLLECTION) continue;
    const title = id === 'region' && answers.homeRegion && answers.homeRegion !== HOME_OUTSIDE ? `Poti v regiji · ${HOME_REGION_LABELS[answers.homeRegion]}` : TEXT[id].title;
    out.push({id, title, subtitle: TEXT[id].subtitle, query, routes: matches.slice(0, MAX_COLLECTION), total: matches.length});
  }
  return out;
}

/** "Po gorstvih": one entry per area that has routes, for the Home entry into Raziskuj. */
export function areaSummary(routes: readonly RouteSummary[]) {
  const counts = new Map<string, number>();
  for (const route of routes) if (route.area) counts.set(route.area, (counts.get(route.area) ?? 0) + 1);
  return [...counts].map(([area, count]) => ({area: area as NonNullable<RouteSummary['area']>, name: HIKING_AREA_LABELS[area as NonNullable<RouteSummary['area']>].name, count}))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
