import { z } from 'zod';
import { inPlaceBounds, type PlaceCandidate, type PlaceKind } from '@walkie/shared';

export type RemoteFailure = 'timeout' | 'rate_limited' | 'upstream' | 'disabled';
export class RemotePlacesError extends Error {
  constructor(public readonly reason: RemoteFailure) { super(`Remote place search failed: ${reason}`); }
}
export type RemoteSearch = (query: string, options: {focus?: {latitude: number; longitude: number}; limit: number; addresses: boolean}) => Promise<PlaceCandidate[]>;

// Hosted ORS geocoder (Pelias). The old api.openrouteservice.org host answers 410 since 2026-11; the paths below were
// verified live on api.heigit.org (docs/testing/LOCATION_SEARCH_VERIFICATION.md S1/S3).
export const ORS_GEOCODE_URL = 'https://api.heigit.org/pelias/v1/autocomplete';
const PLACE_LAYERS = 'venue,street,locality,localadmin,county,neighbourhood,borough';
const properties = z.object({
  gid: z.string().optional(), source: z.string().optional(), source_id: z.string().optional(), layer: z.string(),
  name: z.string().min(1), country_a: z.string().optional(), locality: z.string().optional(), localadmin: z.string().optional(),
  county: z.string().optional(), region: z.string().optional(), housenumber: z.string().optional(), street: z.string().optional(),
  addendum: z.object({geonames: z.object({feature_code: z.string()}).partial().optional()}).partial().optional(),
});
const feature = z.object({geometry: z.object({type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()])}), properties});
const body = z.object({features: z.array(z.unknown())});

const GEONAMES_KIND: Record<string, PlaceKind> = {HUT: 'hut', HUTS: 'hut', RSTN: 'trailhead', PK: 'peak', PKS: 'peak', MT: 'peak', MTS: 'peak', PASS: 'pass', LK: 'lake', LKS: 'lake'};
function kindOf(layer: string, code: string | undefined): PlaceKind {
  if (layer === 'address' || layer === 'street') return 'address';
  if (layer === 'venue' && code && GEONAMES_KIND[code]) return GEONAMES_KIND[code]!;
  return 'place';
}

/** Maps an ORS item to a candidate; null when it is not usable. Never invents fields. */
export function candidateFromOrs(raw: unknown): PlaceCandidate | null {
  const parsed = feature.safeParse(raw);
  if (!parsed.success) return null;
  const {geometry, properties: p} = parsed.data;
  if (p.country_a && p.country_a !== 'SVN') return null;
  const [longitude, latitude] = geometry.coordinates;
  const name = p.layer === 'address' && p.street && p.housenumber ? `${p.street} ${p.housenumber}` : p.name;
  const context = [p.locality ?? p.localadmin ?? p.county, p.region].filter((value, index, all): value is string =>
    Boolean(value) && value !== name && all.indexOf(value) === index).slice(0, 2).join(', ') || null;
  const place: PlaceCandidate = {id: `ors:${p.gid ?? `${p.source}:${p.source_id}`}`.slice(0, 200), name: name.slice(0, 200),
    kind: kindOf(p.layer, p.addendum?.geonames?.feature_code), latitude, longitude, context: context?.slice(0, 200) ?? null,
    elevationMeters: null, source: 'ors', attribution: 'ors'};
  return inPlaceBounds(place) ? place : null;
}

export function createOrsGeocoder(apiKey = process.env.ORS_API_KEY, fetcher: typeof fetch = fetch, timeoutMs = 4000): RemoteSearch {
  return async (query, options) => {
    if (!apiKey?.trim()) throw new RemotePlacesError('disabled');
    const url = new URL(ORS_GEOCODE_URL);
    url.searchParams.set('text', query);
    url.searchParams.set('boundary.country', 'SI');
    url.searchParams.set('size', String(Math.min(10, options.limit + 2)));
    url.searchParams.set('layers', options.addresses ? `${PLACE_LAYERS},address` : PLACE_LAYERS);
    if (options.focus) { url.searchParams.set('focus.point.lat', String(options.focus.latitude)); url.searchParams.set('focus.point.lon', String(options.focus.longitude)); }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(url, {signal: controller.signal, headers: {Authorization: apiKey}});
      if (response.status === 429) throw new RemotePlacesError('rate_limited');
      if (!response.ok) throw new RemotePlacesError('upstream');
      const parsed = body.safeParse(await response.json());
      if (!parsed.success) throw new RemotePlacesError('upstream');
      return parsed.data.features.flatMap(item => candidateFromOrs(item) ?? []);
    } catch (error) {
      if (error instanceof RemotePlacesError) throw error;
      throw new RemotePlacesError(controller.signal.aborted ? 'timeout' : 'upstream');
    } finally { clearTimeout(timer); }
  };
}
