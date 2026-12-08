import { COLLECTION_IDS, collectionQuery, HIKING_AREA_LABELS, HOME_OUTSIDE, type CatalogueQuery, type CatalogueSort, type CollectionId, type HikerAnswers, type HikingArea,
  type RouteSummary } from '@walkie/shared';
import { DESTINATION_LABEL } from './catalogue-format';

// F6C C4: the Raziskuj filter state and how it becomes a catalogue query. Pure and unit-tested. There is deliberately no walking-time
// filter or sort: the time is provisional and not shown (spec DC7). Ascent filters hide routes without measured elevation and say so.
export type Level = RouteSummary['difficulty']['level'];
export type DestinationKind = RouteSummary['destination']['kind'];
export const LENGTH_BANDS = [
  {id: 'l1', label: 'do 5 km', range: {max: 5000}}, {id: 'l2', label: '5–10 km', range: {min: 5000, max: 10000}},
  {id: 'l3', label: '10–15 km', range: {min: 10000, max: 15000}}, {id: 'l4', label: 'nad 15 km', range: {min: 15000}},
] as const;
export const ASCENT_BANDS = [
  {id: 'a1', label: 'do 300 m', range: {max: 300}}, {id: 'a2', label: '300–700 m', range: {min: 300, max: 700}},
  {id: 'a3', label: '700–1200 m', range: {min: 700, max: 1200}}, {id: 'a4', label: 'nad 1200 m', range: {min: 1200}},
] as const;
export const LEVELS: {id: Level; label: string}[] = [
  {id: 'easy', label: 'Lahka'}, {id: 'demanding', label: 'Zahtevna'}, {id: 'very-demanding', label: 'Zelo zahtevna'}, {id: 'unknown', label: 'Neocenjena'},
];
export const DESTINATIONS: DestinationKind[] = ['peak', 'hut', 'lake', 'saddle', 'viewpoint', 'place', 'church'];
export const SORTS: {id: CatalogueSort; label: string}[] = [
  {id: 'recommended', label: 'Priporočeno'}, {id: 'distance', label: 'Najkrajše'}, {id: 'distance-desc', label: 'Najdaljše'},
  {id: 'nearest', label: 'Najbližje meni'}, {id: 'ascent', label: 'Najmanj vzpona'}, {id: 'ascent-desc', label: 'Največ vzpona'}, {id: 'name', label: 'Ime A–Ž'},
];

export type FilterState = {
  text: string; areas: HikingArea[]; levels: Level[]; length: string | null; ascent: string | null; destinations: DestinationKind[];
  loop: boolean; myRegion: boolean; showHeld: boolean; sort: CatalogueSort;
  /** Exact ranges that a Home collection opened Raziskuj with (they do not match the named bands). Cleared by choosing a band. */
  customLength?: Range; customAscent?: Range;
  /** "Blizu mene": a one-off position fix taken on request (device only) and the radius around it. */
  near?: {latitude: number; longitude: number}; nearKm: number;
};
type Range = {min?: number; max?: number};
export const NEAR_RADII_KM = [10, 25, 50] as const;
export const emptyFilters = (): FilterState => ({text: '', areas: [], levels: [], length: null, ascent: null, destinations: [], loop: false, myRegion: false, showHeld: false, sort: 'recommended', nearKm: 25});

export function toggle<T>(list: readonly T[], value: T): T[] { return list.includes(value) ? list.filter(item => item !== value) : [...list, value]; }

/** Held routes are browsed only on request; a text search always includes them (they are findable, never recommended). */
export function toQuery(state: FilterState, answers: Pick<HikerAnswers, 'homeRegion'>): CatalogueQuery {
  const length = LENGTH_BANDS.find(band => band.id === state.length)?.range ?? state.customLength, ascent = ASCENT_BANDS.find(band => band.id === state.ascent)?.range ?? state.customAscent;
  const region = answers.homeRegion && answers.homeRegion !== HOME_OUTSIDE ? answers.homeRegion : null;
  return {
    ...(state.text.trim() ? {text: state.text} : {}),
    ...(state.areas.length ? {areas: state.areas} : {}),
    ...(state.levels.length ? {difficulty: state.levels} : {}),
    ...(length ? {distanceMeters: length} : {}),
    ...(ascent ? {ascentMeters: ascent} : {}),
    ...(state.destinations.length ? {destinations: state.destinations} : {}),
    ...(state.loop ? {loop: true} : {}),
    ...(state.myRegion && region ? {regions: [region]} : {}),
    ...(state.near ? {near: {...state.near, radiusMeters: state.nearKm * 1000}} : {}),
    includeHeld: state.showHeld || state.text.trim().length > 0,
    sort: state.sort === 'nearest' && !state.near ? 'recommended' : state.sort === 'recommended' && state.text.trim() ? 'relevance' : state.sort,
  };
}

export type Chip = {key: string; label: string; clear: (state: FilterState) => FilterState};
/** What is currently filtering the list, each removable with one tap. The text search is not a chip (it has its own field). */
export function activeChips(state: FilterState): Chip[] {
  const chips: Chip[] = [];
  for (const area of state.areas) chips.push({key: `area:${area}`, label: HIKING_AREA_LABELS[area].name, clear: s => ({...s, areas: s.areas.filter(a => a !== area)})});
  for (const level of state.levels) chips.push({key: `level:${level}`, label: LEVELS.find(l => l.id === level)!.label, clear: s => ({...s, levels: s.levels.filter(l => l !== level)})});
  const length = LENGTH_BANDS.find(b => b.id === state.length); if (length) chips.push({key: 'length', label: length.label, clear: s => ({...s, length: null})});
  const ascent = ASCENT_BANDS.find(b => b.id === state.ascent); if (ascent) chips.push({key: 'ascent', label: `vzpon ${ascent.label}`, clear: s => ({...s, ascent: null})});
  if (state.customLength) chips.push({key: 'custom-length', label: rangeLabel(state.customLength, 'km', 1000), clear: s => { const {customLength: _drop, ...rest} = s; return rest; }});
  if (state.customAscent) chips.push({key: 'custom-ascent', label: `vzpon ${rangeLabel(state.customAscent, 'm', 1)}`, clear: s => { const {customAscent: _drop, ...rest} = s; return rest; }});
  for (const kind of state.destinations) chips.push({key: `dest:${kind}`, label: `cilj: ${DESTINATION_LABEL[kind]}`, clear: s => ({...s, destinations: s.destinations.filter(k => k !== kind)})});
  if (state.loop) chips.push({key: 'loop', label: 'krožne poti', clear: s => ({...s, loop: false})});
  if (state.near) chips.push({key: 'near', label: `blizu mene · ${state.nearKm} km`, clear: s => { const {near: _n, ...rest} = s; return {...rest, sort: s.sort === 'nearest' ? 'recommended' : s.sort}; }});
  if (state.myRegion) chips.push({key: 'region', label: 'v moji regiji', clear: s => ({...s, myRegion: false})});
  if (state.showHeld) chips.push({key: 'held', label: 'tudi poti, ki čakajo na pregled', clear: s => ({...s, showHeld: false})});
  return chips;
}
function rangeLabel(range: Range, unit: string, divisor: number): string {
  const f = (v: number) => String(v / divisor).replace('.', ',');
  return range.min !== undefined && range.max !== undefined ? `${f(range.min)}–${f(range.max)} ${unit}` : range.max !== undefined ? `do ${f(range.max)} ${unit}` : `nad ${f(range.min!)} ${unit}`;
}
export const filterCount = (state: FilterState) => activeChips(state).length;

/** Raziskuj opened from Home: an area or one of the Home collections. Anything else is ignored. */
export type DiscoverPreset = {area?: HikingArea; collection?: CollectionId; query?: string};
export function stateFromPreset(preset: DiscoverPreset | undefined, answers: Pick<HikerAnswers, 'homeRegion'>): FilterState {
  const state = emptyFilters();
  if (!preset) return state;
  if (preset.area) state.areas = [preset.area];
  if (preset.query) state.text = preset.query.slice(0, 80);
  if (preset.collection) {
    const q = collectionQuery(preset.collection, answers);
    if (q) {
      if (q.loop) state.loop = true;
      if (q.destinations) state.destinations = [...q.destinations];
      if (q.regions) state.myRegion = true;
      if (q.sort) state.sort = q.sort;
      if (q.distanceMeters) state.customLength = q.distanceMeters;
      if (q.ascentMeters) state.customAscent = q.ascentMeters;
    }
  }
  return state;
}
export const isCollectionId = (value: unknown): value is CollectionId => typeof value === 'string' && (COLLECTION_IDS as readonly string[]).includes(value);
