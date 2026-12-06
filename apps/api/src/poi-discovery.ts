import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  GeoPointSchema, OPTIONAL_POI_CATEGORIES, POI_CHUNK_VERTICES, POI_CORRIDOR_METERS, POI_MAX_ITEMS, POI_MAX_LENGTH_METERS,
  POI_QUERY_VERSION, cumulativeMeters, nearestOnLine,
  type PoiCategory, type PoiReason, type RoutePoi, type RoutePoisRequest, type RoutePoisResponse,
} from '@walkie/shared';

// F4 geometry-based POI discovery (docs/product/F4_POI_STOPS.md §3). The client sends
// only a validated line; it never controls the provider URL, query, radius or tags.
type Coordinate = [number, number];
export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
/** Server-side instance choice (OVERPASS_URL); only HTTPS URLs without credentials are accepted. */
export function overpassUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.OVERPASS_URL?.trim();
  if (!value) return DEFAULT_OVERPASS_URL;
  try { const url = new URL(value); if (url.protocol === 'https:' && !url.username && !url.password) return url.toString(); } catch { /* fall through */ }
  return DEFAULT_OVERPASS_URL;
}
/** Public Overpass rejects anonymous clients (HTTP 406); identify the app, never the user. */
export const OVERPASS_HEADERS = {'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Walkie/0.1 (student hiking planner; https://github.com/ismarM/walkie)'};
const CATEGORY_TAGS: readonly (readonly [PoiCategory, string, string])[] = [
  ['mountain_hut', 'tourism', 'alpine_hut'], ['wilderness_hut', 'tourism', 'wilderness_hut'], ['shelter', 'amenity', 'shelter'],
  ['viewpoint', 'tourism', 'viewpoint'], ['drinking_water', 'amenity', 'drinking_water'], ['spring', 'natural', 'spring'],
  ['bench', 'amenity', 'bench'], ['picnic_site', 'tourism', 'picnic_site'],
];
const MAX_RAW_ELEMENTS = 1000;

/** Adjacent vertex ranges of at most POI_CHUNK_VERTICES that share their boundary vertex. */
export function chunkRanges(vertexCount: number, size = POI_CHUNK_VERTICES): [number, number][] {
  const ranges: [number, number][] = [];
  for (let start = 0; start < vertexCount - 1; start += size - 1) ranges.push([start, Math.min(start + size, vertexCount)]);
  return ranges;
}

export function overpassQuery(chunk: readonly Coordinate[], includeOptional: boolean, corridor = POI_CORRIDOR_METERS) {
  const line = chunk.map(([lon, lat]) => `${lat},${lon}`).join(',');
  const selectors = CATEGORY_TAGS.filter(([category]) => includeOptional || !OPTIONAL_POI_CATEGORIES.includes(category))
    .map(([, key, value]) => `nwr["${key}"="${value}"](around:${corridor},${line});`).join('');
  return `[out:json][timeout:25];(${selectors});out center;`;
}

class ChunkFailure extends Error { constructor(readonly reason: PoiReason) { super(reason); } }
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
    } catch { throw new ChunkFailure(controller.signal.aborted ? 'timeout' : 'provider_error'); }
    if (!response.ok) throw new ChunkFailure(response.status === 504 ? 'timeout' : 'provider_error');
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

type Options = {endpoint?: string; fetcher?: typeof fetch; now?: () => Date; deadlineMs?: number; chunkTimeoutMs?: number; cacheTtlMs?: number; cacheSize?: number};

export function createPoiDiscovery({endpoint = overpassUrl(), fetcher = fetch, now = () => new Date(), deadlineMs = 40000, chunkTimeoutMs = 30000,
  cacheTtlMs = 60 * 60 * 1000, cacheSize = 50}: Options = {}) {
  // D6: bounded process-local response cache (complete results only) + single-flight.
  const cache = new Map<string, {expires: number; value: RoutePoisResponse}>();
  const inflight = new Map<string, Promise<RoutePoisResponse>>();

  async function discover(request: RoutePoisRequest): Promise<RoutePoisResponse> {
    const coordinates = request.geometry.coordinates as Coordinate[];
    const includeOptional = request.includeOptional ?? false;
    const cumulative = cumulativeMeters(coordinates);
    const totalMeters = Math.round(cumulative.at(-1)!);
    const ranges = chunkRanges(coordinates.length);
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
        const elements = await fetchChunk(fetcher, endpoint, overpassQuery(coordinates.slice(from, to), includeOptional), Math.min(chunkTimeoutMs, remaining));
        for (const element of elements) {
          const poi = normalize(element, includeOptional, coordinates, cumulative);
          if (poi && !found.has(poi.id)) found.set(poi.id, poi);
        }
        coveredMeters += cumulative[to - 1]! - cumulative[from]!;
        coveredChunks++;
      } catch (error) {
        const reason = error instanceof ChunkFailure ? error.reason : 'provider_error';
        // Safe diagnostics only: no coordinates, query text or provider body.
        console.warn('Walkie POI chunk failed', {reason, chunk: index + 1, chunks: ranges.length, endpoint: new URL(endpoint).host});
        failure ??= reason;
      }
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
