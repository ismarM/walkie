import { inPlaceBounds, type PlaceCandidate, type PlaceKind } from '@walkie/shared';
import { normalizeName, tokensOf } from './normalize';
import { distanceMeters } from './geo';
import dataset from '../../data/places-si.json';

/** A candidate with its relevance score; higher is better. */
export type Scored = {place: PlaceCandidate; score: number};
type Row = [id: string, name: string, kind: PlaceKind, latitude: number, longitude: number, elevation: number | null, alt: string[]];
type Entry = {place: PlaceCandidate; names: {text: string; tokens: string[]}[]};

// Words in a query that imply a kind. A hint only boosts; it never filters.
const HINTS: Record<string, PlaceKind> = {dom: 'hut', koca: 'hut', zavetisce: 'hut', bivak: 'hut', vrh: 'peak', spik: 'peak',
  jezero: 'lake', sedlo: 'pass', prelaz: 'pass', preval: 'pass', parkirisce: 'trailhead', izhodisce: 'trailhead'};

export function buildGazetteer(rows: readonly Row[]) {
  const entries: Entry[] = [];
  for (const [id, name, kind, latitude, longitude, elevation, alt] of rows) {
    const place: PlaceCandidate = {id: `gazetteer:${id}`, name, kind, latitude, longitude, context: null,
      elevationMeters: elevation, source: 'gazetteer', attribution: 'osm'};
    if (!inPlaceBounds(place)) continue;
    entries.push({place, names: [name, ...alt].map(text => ({text: normalizeName(text), tokens: tokensOf(text)}))});
  }
  return {size: entries.length, search};

  function search(query: string, options: {kinds?: readonly PlaceKind[]; focus?: {latitude: number; longitude: number}; limit: number}): Scored[] {
    const text = normalizeName(query);
    const tokens = text.split(' ').filter(Boolean);
    if (!text) return [];
    const hinted = new Set(tokens.flatMap(token => HINTS[token] ? [HINTS[token]] : []));
    const scored: Scored[] = [];
    for (const entry of entries) {
      if (options.kinds && !options.kinds.includes(entry.place.kind)) continue;
      let score = 0;
      for (const name of entry.names) {
        let value = 0;
        if (name.text === text) value = 100;
        else if (name.text.startsWith(text)) value = 80;
        else if (tokens.every(token => name.tokens.some(candidate => candidate.startsWith(token)))) value = 60;
        else if (text.length >= 4 && name.text.includes(text)) value = 40;
        // Shorter names that match are more specific ("Triglav" before "Triglavski steber").
        if (value) value -= Math.min(15, Math.max(0, name.text.length - text.length) / 4);
        if (value > score) score = value;
      }
      if (!score) continue;
      if (hinted.has(entry.place.kind)) score += 8;
      if (entry.place.elevationMeters !== null) score += Math.min(4, entry.place.elevationMeters / 700); // prominence tie-break
      if (options.focus) score += Math.max(0, 5 - distanceMeters(options.focus, entry.place) / 20000); // proximity tie-break only
      scored.push({place: entry.place, score});
    }
    return scored.sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name)).slice(0, options.limit);
  }
}
export type Gazetteer = ReturnType<typeof buildGazetteer>;
export const defaultGazetteer = () => buildGazetteer((dataset as unknown as {rows: Row[]}).rows);
