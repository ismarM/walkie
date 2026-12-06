import { PlaceSearchRequestSchema, PLACE_QUERY_MAX, type PlaceAttribution, type PlaceCandidate, type PlaceSearchResponse } from '@walkie/shared';
import { createOrsGeocoder, RemotePlacesError, type RemoteFailure, type RemoteSearch } from './ors-geocoder';
import { defaultGazetteer, type Gazetteer, type Scored } from './gazetteer';
import { distanceMeters } from './geo';
import { normalizeName } from './normalize';

export class PlacesRequestError extends Error {
  constructor() { super('Provide a query of 3 to 80 characters, an optional focus point, a limit of 1 to 10 and optional kinds.'); }
}
export type PlaceSearch = (body: unknown) => Promise<PlaceSearchResponse>;
export type PlaceSearchOptions = {
  gazetteer?: Gazetteer; remote?: RemoteSearch; clock?: () => number;
  /** Remote results are cached in process memory only. The ORS terms on caching could not be read (S3), so the TTL is short. */
  cacheTtlMs?: number; cacheSize?: number;
  /** Own quota protection for the hosted provider (observed free quota: 3000/day; see S1). */
  remotePerMinute?: number; remotePerDay?: number;
  /** Local results below this count trigger a remote lookup. */
  remoteBelow?: number;
};
const DUPLICATE_METERS = 150;

/** Merges ranked candidates: same normalised name within 150 m is one place; the richer record wins. */
export function mergeCandidates(scored: Scored[], limit: number): PlaceCandidate[] {
  const kept: Scored[] = [];
  for (const item of [...scored].sort((a, b) => b.score - a.score)) {
    const name = normalizeName(item.place.name);
    const twin = kept.find(other => normalizeName(other.place.name) === name && distanceMeters(other.place, item.place) <= DUPLICATE_METERS);
    if (!twin) { kept.push(item); continue; }
    // Keep the higher-ranked record but never lose elevation or context the other has.
    twin.place = {...twin.place, elevationMeters: twin.place.elevationMeters ?? item.place.elevationMeters, context: twin.place.context ?? item.place.context};
  }
  return kept.slice(0, limit).map(item => item.place);
}

export function createPlaceSearch(options: PlaceSearchOptions = {}): PlaceSearch {
  const gazetteer = options.gazetteer ?? defaultGazetteer();
  const remote = options.remote ?? createOrsGeocoder();
  const now = options.clock ?? Date.now;
  const {cacheTtlMs = 60 * 60 * 1000, cacheSize = 500, remotePerMinute = 40, remotePerDay = 1500, remoteBelow = 5} = options;
  const cache = new Map<string, {expires: number; items: PlaceCandidate[]}>();
  const inFlight = new Map<string, Promise<PlaceCandidate[]>>();
  const calls: number[] = [];

  function allowRemote() {
    const time = now();
    while (calls.length && calls[0]! <= time - 24 * 60 * 60 * 1000) calls.shift();
    const lastMinute = calls.filter(call => call > time - 60 * 1000).length;
    if (lastMinute >= remotePerMinute || calls.length >= remotePerDay) return false;
    calls.push(time);
    return true;
  }
  async function remoteItems(key: string, run: () => Promise<PlaceCandidate[]>): Promise<PlaceCandidate[]> {
    const cached = cache.get(key);
    if (cached && cached.expires > now()) { cache.delete(key); cache.set(key, cached); return cached.items; }
    if (cached) cache.delete(key);
    const pending = inFlight.get(key);
    if (pending) return pending;
    if (!allowRemote()) throw new RemotePlacesError('rate_limited');
    const promise = run().then(items => {
      cache.set(key, {expires: now() + cacheTtlMs, items}); // failures are never cached
      while (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
      return items;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  }

  return async body => {
    const parsed = PlaceSearchRequestSchema.safeParse(body);
    if (!parsed.success) throw new PlacesRequestError();
    const {query, focus, limit, kinds, includeRemote, forceRemote} = parsed.data;
    const local = gazetteer.search(query, {...(kinds ? {kinds} : {}), ...(focus ? {focus} : {}), limit: limit + 4});
    const addressLike = /\d/.test(query);
    const wantRemote = includeRemote && (forceRemote || addressLike || local.length < remoteBelow);
    let scored = local;
    const unavailable: {provider: 'ors'; reason: RemoteFailure}[] = [];
    if (wantRemote) {
      // Focus is rounded to ~5 km so nearby map centres share a cache entry.
      const bucket = focus ? `${focus.latitude.toFixed(1)},${focus.longitude.toFixed(1)}` : '-';
      const key = `${normalizeName(query).slice(0, PLACE_QUERY_MAX)}|${addressLike ? 'a' : 'p'}|${bucket}`;
      try {
        const items = await remoteItems(key, () => remote(query, {...(focus ? {focus} : {}), limit, addresses: addressLike}));
        // Remote results rank below local ones of equal quality; their own order is preserved.
        const wanted = new Set(kinds ?? []);
        scored = [...local, ...items.filter(item => !kinds || wanted.has(item.kind)).map((place, index) => ({place, score: 55 - index}))];
      } catch (error) {
        unavailable.push({provider: 'ors', reason: error instanceof RemotePlacesError ? error.reason : 'upstream'});
      }
    }
    const results = mergeCandidates(scored, limit);
    const attributions = new Set<PlaceAttribution>(results.map(place => place.attribution));
    if (results.some(place => place.source === 'ors')) attributions.add('osm'); // Pelias data is OSM-derived
    return {query, results, unavailable, attributions: [...attributions],
      coverage: !wantRemote ? 'local_only' : unavailable.length ? 'partial' : 'complete'};
  };
}
