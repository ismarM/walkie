import { ASCENT_BANDS, HIKING_AREA_LABELS, LENGTH_BANDS, NO_FILTERS, type DifficultyLevel, type RouteFilters } from '@walkie/shared';
import { allRoutesStrings as t } from '../strings';

// UI4 §3.1, §3.4: the four filter groups of "Vse poti" as chips. What they match is in the shared `queryRoutes`.
export const LEVELS: readonly {id: DifficultyLevel; label: string}[] = [
  {id: 'easy', label: 'Lahka'}, {id: 'demanding', label: 'Zahtevna'}, {id: 'very-demanding', label: 'Zelo zahtevna'}, {id: 'unknown', label: 'Neocenjena'},
];
export function toggle<T>(list: readonly T[], value: T): T[] { return list.includes(value) ? list.filter(item => item !== value) : [...list, value]; }

export type Chip = {key: string; label: string; clear: (filters: RouteFilters) => RouteFilters};
/** What is filtering the list, each removable with one tap. The text search has its own field. */
export function activeChips(filters: RouteFilters): Chip[] {
  const length = LENGTH_BANDS.find(band => band.id === filters.length), ascent = ASCENT_BANDS.find(band => band.id === filters.ascent);
  return [
    ...filters.areas.map(area => ({key: `area:${area}`, label: HIKING_AREA_LABELS[area].name, clear: (f: RouteFilters) => ({...f, areas: f.areas.filter(item => item !== area)})})),
    ...(length ? [{key: 'length', label: length.label, clear: (f: RouteFilters) => ({...f, length: null})}] : []),
    ...filters.levels.map(level => ({key: `level:${level}`, label: LEVELS.find(item => item.id === level)!.label, clear: (f: RouteFilters) => ({...f, levels: f.levels.filter(item => item !== level)})})),
    ...(ascent ? [{key: 'ascent', label: t.ascentChip(ascent.label), clear: (f: RouteFilters) => ({...f, ascent: null})}] : []),
  ];
}
export const isFiltered = (filters: RouteFilters) => activeChips(filters).length > 0;
export { NO_FILTERS };

/** How "Vse poti" opens. From the search field on Home the keyboard is up at once. */
export type DiscoverPreset = {search: true};
