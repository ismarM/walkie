import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  GeoPointSchema, OPTIONAL_POI_CATEGORIES, POI_CHUNK_METERS, POI_CORRIDOR_METERS, POI_MAX_ITEMS, POI_MAX_LENGTH_METERS,
  POI_QUERY_VERSION, cumulativeMeters, nearestOnLine,
  type PoiCategory, type PoiReason, type RoutePoi, type RoutePoisRequest, type RoutePoisResponse,
} from '@walkie/shared';

// F4 geometry-based POI discovery (docs/product/F4_POI_STOPS.md §3). The client sends
// only a validated line; it never controls the provider URL, query, radius or tags.
type Coordinate = [number, number];
export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
/**
 * Server-side instance choice: OVERPASS_URL may list one or more comma-separated HTTPS
 * URLs (tried in order on failure). Invalid entries are ignored; default overpass-api.de.
 * Servers under mail.ru are never used (project decision, 2026-12-25), even when listed.
 */
const EXCLUDED_HOST = /(^|\.)mail\.ru\.?$/;
export function overpassUrls(env: NodeJS.ProcessEnv = process.env): string[] {
  const valid = (env.OVERPASS_URL ?? '').split(',').map(value => value.trim()).filter(Boolean).flatMap(value => {
    try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !EXCLUDED_HOST.test(url.hostname) ? [url.toString()] : []; } catch { return []; }
  });
  return valid.length ? [...new Set(valid)].slice(0, 3) : [DEFAULT_OVERPASS_URL];
}
export const overpassUrl = (env: NodeJS.ProcessEnv = process.env) => overpassUrls(env)[0]!;
/** Public Overpass rejects anonymous clients (HTTP 406); identify the app, never the user. */
export const OVERPASS_HEADERS = {'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Walkie/0.1 (student hiking planner; https://github.com/ismarM/walkie)'};
const CATEGORY_TAGS: readonly (readonly [PoiCategory, string, string])[] = [
  ['mountain_hut', 'tourism', 'alpine_hut'], ['wilderness_hut', 'tourism', 'wilderness_hut'], ['shelter', 'amenity', 'shelter'],
  ['viewpoint', 'tourism', 'viewpoint'], ['drinking_water', 'amenity', 'drinking_water'], ['spring', 'natural', 'spring'],
  ['bench', 'amenity', 'bench'], ['picnic_site', 'tourism', 'picnic_site'],
];
const MAX_RAW_ELEMENTS = 1000;

/**
 * Adjacent vertex ranges [from, to) sharing their boundary vertex, each covering at most
 * `maxMeters` of line (a single longer segment forms its own chunk). Every vertex is covered.
 */
export function chunkRanges(cumulative: readonly number[], maxMeters = POI_CHUNK_METERS): [number, number][] {
  const ranges: [number, number][] = [];
  let start = 0;
  for (let i = 1; i < cumulative.length; i++) {
    if (i === cumulative.length - 1 || cumulative[i + 1]! - cumulative[start]! > maxMeters) { ranges.push([start, i + 1]); start = i; }
  }
  return ranges;
}

/** Bounding box [south, west, north, east] of a chunk, padded by the corridor width. */
export function paddedBbox(chunk: readonly Coordinate[], corridor = POI_CORRIDOR_METERS): [number, number, number, number] {
  const lats = chunk.map(([, lat]) => lat), lons = chunk.map(([lon]) => lon);
  const south = Math.min(...lats), north = Math.max(...lats);
  const padLat = corridor / 111195, padLon = corridor / (111195 * Math.cos(Math.max(Math.abs(south), Math.abs(north)) * Math.PI / 180));
  return [south - padLat, Math.min(...lons) - padLon, north + padLat, Math.max(...lons) + padLon];
}

/**
 * Fixed server template: exact tags inside the chunk's padded bounding box. This uses the
 * Overpass tag+spatial index (much cheaper than `around` over hundreds of vertices); every
 * element is then filtered against the full line at the exact corridor distance.
 */
export function overpassQuery(chunk: readonly Coordinate[], includeOptional: boolean, corridor = POI_CORRIDOR_METERS) {
  const bbox = paddedBbox(chunk, corridor).map(value => value.toFixed(6)).join(',');
  const selectors = CATEGORY_TAGS.filter(([category]) => includeOptional || !OPTIONAL_POI_CATEGORIES.includes(category))
    .map(([, key, value]) => `nwr["${key}"="${value}"];`).join('');
  return `[out:json][timeout:25][bbox:${bbox}];(${selectors});out center qt;`;
}

/** `transient`: fast gateway/rate-limit/network failures worth one bounded retry. */
class ChunkFailure extends Error {
  constructor(readonly reason: PoiReason, readonly transient = false, readonly retryAfterMs?: number) { super(reason); }
}
const TRANSIENT_STATUSES = new Set([429, 502, 503, 504]);
const ElementSchema = z.object({
  type: z.enum(['node', 'way', 'relation']), id: z.number().int().positive(),
  lat: z.number().optional(), lon: z.number().optional(), center: z.object({lat: z.number(), lon: z.number()}).optional(),
  tags: z.record(z.string(), z.string()).optional(),
});
type Element = z.infer<typeof ElementSchema>;

async function fetchChunk(fetcher: typeof fetch, endpoint: string, query: string, timeoutMs: number): Promise<Element[]> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Hard deadline even if the provider stalls while streaming the body.
  const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new ChunkFailure('timeout')); }, timeoutMs); });
  try { return await Promise.race([requestChunk(fetcher, endpoint, query, controller), deadline]); }
  finally { clearTimeout(timer); controller.abort(); }
}
async function requestChunk(fetcher: typeof fetch, endpoint: string, query: string, controller: AbortController): Promise<Element[]> {
  {
    let response: Response;
    try {
      response = await fetcher(endpoint, {method: 'POST', signal: controller.signal,
        headers: OVERPASS_HEADERS, body: new URLSearchParams({data: query}).toString()});
    } catch { throw controller.signal.aborted ? new ChunkFailure('timeout') : new ChunkFailure('provider_error', true); }
    if (!response.ok) {
      const retryAfter = Number(response.headers.get('Retry-After'));
      throw new ChunkFailure(response.status === 504 ? 'timeout' : 'provider_error', TRANSIENT_STATUSES.has(response.status),
        Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter * 1000 : undefined);
    }
    let data: unknown;
    try { data = await response.json(); } catch { throw new ChunkFailure(controller.signal.aborted ? 'timeout' : 'invalid_response'); }
    // Overpass reports runtime errors (timeout, memory) as a "remark" next to partial data.
    const parsed = z.object({remark: z.string().optional(), elements: z.array(z.unknown())}).safeParse(data);
    if (!parsed.success) throw new ChunkFailure('invalid_response');
    if (parsed.data.remark) throw new ChunkFailure(/timed? ?out/i.test(parsed.data.remark) ? 'timeout' : 'provider_error');
    if (parsed.data.elements.length > MAX_RAW_ELEMENTS) throw new ChunkFailure('too_many_results');
    // Individual malformed or unrelated elements are skipped; they are never repaired.
    return parsed.data.elements.flatMap(raw => { const element = ElementSchema.safeParse(raw); return element.success ? [element.data] : []; });
  }
}

function normalize(element: Element, includeOptional: boolean, coordinates: Coordinate[], cumulative: number[]): RoutePoi | null {
  const tags = element.tags ?? {};
  const match = CATEGORY_TAGS.find(([category, key, value]) => tags[key] === value && (includeOptional || !OPTIONAL_POI_CATEGORIES.includes(category)));
  if (!match) return null;
  const location = element.type === 'node' ? {lat: element.lat, lon: element.lon} : element.center;
  const point = GeoPointSchema.safeParse({latitude: location?.lat, longitude: location?.lon});
  if (!point.success) return null;
  const position = nearestOnLine(point.data, coordinates, cumulative);
  if (position.distanceMeters > POI_CORRIDOR_METERS + 1e-6) return null;
  const name = tags.name?.trim().slice(0, 200) || null;
  const elevation = Number(tags.ele);
  const shelterType = match[0] === 'shelter' && /^[a-z_]{1,40}$/.test(tags.shelter_type ?? '') ? tags.shelter_type : undefined;
  return {
    id: `osm-${element.type}-${element.id}`, osmType: element.type, osmId: element.id, category: match[0], name,
    latitude: point.data.latitude, longitude: point.data.longitude,
    locationKind: element.type === 'node' ? 'node' : 'area_centre',
    distanceFromRouteMeters: Math.round(position.distanceMeters), alongRouteMeters: Math.round(position.alongMeters),
    ...(shelterType ? {shelterType} : {}),
    ...(tags.ele !== undefined && Number.isFinite(elevation) && elevation > -500 && elevation < 9000 ? {elevationMeters: Math.round(elevation)} : {}),
  };
}

type Options = {endpoints?: string[]; fetcher?: typeof fetch; now?: () => Date; deadlineMs?: number; chunkTimeoutMs?: number;
  cacheTtlMs?: number; cacheSize?: number; retryDelayMs?: number; minRetryBudgetMs?: number};

export function createPoiDiscovery({endpoints = overpassUrls(), fetcher = fetch, now = () => new Date(), deadlineMs = 40000, chunkTimeoutMs = 30000,
  cacheTtlMs = 60 * 60 * 1000, cacheSize = 50, retryDelayMs = 2000, minRetryBudgetMs = 8000}: Options = {}) {
  /**
   * One chunk with bounded attempts: with several instances, each failure moves to the next
   * one; with a single instance, only a fast transient failure (429/502/503/504/network) is
   * retried once after a short wait (Retry-After capped at 5 s). Never beyond the deadline.
   */
  async function fetchWithRetry(query: string, started: number, chunk: number, chunks: number): Promise<Element[]> {
    const attempts = endpoints.length > 1 ? endpoints : [endpoints[0]!, endpoints[0]!];
    let last: unknown;
    for (let attempt = 0; attempt < attempts.length; attempt++) {
      const remaining = deadlineMs - (Date.now() - started);
      if (remaining <= 0 || (attempt > 0 && remaining < minRetryBudgetMs)) break;
      const endpoint = attempts[attempt]!;
      // With several instances the remaining budget is shared, so a failover still has time.
      const share = endpoints.length > 1 ? remaining / (attempts.length - attempt) : remaining;
      try { return await fetchChunk(fetcher, endpoint, query, Math.min(chunkTimeoutMs, share)); }
      catch (error) {
        last = error;
        const failure = error instanceof ChunkFailure ? error : new ChunkFailure('provider_error');
        // Safe diagnostics only: no coordinates, query text or provider body.
        console.warn('Walkie POI chunk failed', {reason: failure.reason, transient: failure.transient, attempt: attempt + 1, chunk, chunks, endpoint: new URL(endpoint).host});
        const sameInstance = attempts[attempt + 1] === endpoint;
        if (sameInstance && !failure.transient) break;
        if (sameInstance) await new Promise(resolve => setTimeout(resolve, Math.min(failure.retryAfterMs ?? retryDelayMs, 5000)));
      }
    }
    throw last ?? new ChunkFailure('timeout');
  }
  // D6: bounded process-local response cache (complete results only) + single-flight.
  const cache = new Map<string, {expires: number; value: RoutePoisResponse}>();
  const inflight = new Map<string, Promise<RoutePoisResponse>>();

  async function discover(request: RoutePoisRequest): Promise<RoutePoisResponse> {
    const coordinates = request.geometry.coordinates as Coordinate[];
    const includeOptional = request.includeOptional ?? false;
    const cumulative = cumulativeMeters(coordinates);
    const totalMeters = Math.round(cumulative.at(-1)!);
    const ranges = chunkRanges(cumulative);
    const base = {corridorMeters: POI_CORRIDOR_METERS, source: 'openstreetmap' as const,
      attribution: '© OpenStreetMap contributors' as const, queryVersion: POI_QUERY_VERSION};
    if (totalMeters > POI_MAX_LENGTH_METERS) return {...base, status: 'unavailable', reason: 'too_long', retrievedAt: now().toISOString(),
      coverage: {coveredMeters: 0, totalMeters, chunks: ranges.length, coveredChunks: 0}, items: []};

    const started = Date.now();
    const found = new Map<string, RoutePoi>();
    let coveredMeters = 0, coveredChunks = 0, failure: PoiReason | null = null;
    // Sequential requests: bounded load on the shared public Overpass instance.
    for (const [index, [from, to]] of ranges.entries()) {
      const remaining = deadlineMs - (Date.now() - started);
      if (remaining <= 0) { failure ??= 'timeout'; continue; }
      try {
        const elements = await fetchWithRetry(overpassQuery(coordinates.slice(from, to), includeOptional), started, index + 1, ranges.length);
        for (const element of elements) {
          const poi = normalize(element, includeOptional, coordinates, cumulative);
          if (poi && !found.has(poi.id)) found.set(poi.id, poi);
        }
        coveredMeters += cumulative[to - 1]! - cumulative[from]!;
        coveredChunks++;
      } catch (error) { failure ??= error instanceof ChunkFailure ? error.reason : 'provider_error'; }
    }
    let items = [...found.values()];
    if (items.length > POI_MAX_ITEMS) {
      // Keep the closest items; the list is then explicitly incomplete.
      items = items.sort((a, b) => a.distanceFromRouteMeters - b.distanceFromRouteMeters).slice(0, POI_MAX_ITEMS);
      failure ??= 'too_many_results';
    }
    items.sort((a, b) => a.alongRouteMeters - b.alongRouteMeters || a.distanceFromRouteMeters - b.distanceFromRouteMeters);
    const coverage = {coveredMeters: Math.round(coveredMeters), totalMeters, chunks: ranges.length, coveredChunks};
    const retrievedAt = now().toISOString();
    if (coveredChunks === 0) return {...base, status: 'unavailable', reason: failure ?? 'provider_error', retrievedAt, coverage, items: []};
    return {...base, status: failure ? 'partial' : 'complete', reason: failure, retrievedAt, coverage, items};
  }

  return async (request: RoutePoisRequest): Promise<RoutePoisResponse> => {
    const key = createHash('sha256').update(JSON.stringify([POI_QUERY_VERSION, request.includeOptional ?? false, request.geometry.coordinates])).digest('hex');
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) { cache.delete(key); cache.set(key, cached); return cached.value; }
    if (cached) cache.delete(key);
    const pending = inflight.get(key);
    if (pending) return pending;
    const promise = discover(request).then(value => {
      if (value.status === 'complete') {
        cache.set(key, {expires: Date.now() + cacheTtlMs, value});
        while (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
      }
      return value;
    }).finally(() => inflight.delete(key));
    inflight.set(key, promise);
    return promise;
  };
}
export type PoiDiscovery = ReturnType<typeof createPoiDiscovery>;
