import { FEATURE_TILE_ZOOM, OsmElementSchema, extractFeatures, tileFeatures, tileFrame, type MapFeatures, type MapFrame, type OsmElement, type TileXY } from '@walkie/shared';
import { OVERPASS_HEADERS, overpassUrls } from '../poi-discovery';

// UI3: roads and paths for areas that are not prepared with the catalogue (own routes). Fixed server query; only the
// area's box is sent. Any failure means "no roads available", never a partial map.
export const OVERPASS_MAP_TIMEOUT_MS = 25_000;
const MAX_BODY_BYTES = 40 * 1024 * 1024;
const MAX_ELEMENTS = 60_000;

export function mapFeaturesQuery({south, west, north, east}: MapFrame): string {
  const bbox = [south, west, north, east].map(value => value.toFixed(6)).join(',');
  return `[out:json][timeout:25][bbox:${bbox}];(way[highway];way[waterway~"^(river|stream|canal|riverbank)$"];way[natural~"^(cliff|wood|scree|bare_rock|water)$"];`
    + 'way[landuse~"^(forest|reservoir)$"];way[building];way[aerialway];way[railway~"^(rail|narrow_gauge)$"];way[amenity=parking];'
    + 'relation[type=multipolygon][natural~"^(wood|scree|bare_rock|water)$"];relation[type=multipolygon][landuse~"^(forest|reservoir)$"];relation[type=multipolygon][building];'
    + 'node[information=guidepost];node[amenity~"^(parking|drinking_water)$"];node[natural=spring];node[place];)->.map;'
    + '.map out geom qt;relation[type=route][route~"^(hiking|foot)$"];out body qt;';
}
export const boxOfTiles = (tiles: readonly TileXY[]): MapFrame => tiles.map(tile => tileFrame(tile, FEATURE_TILE_ZOOM)).reduce((a, b) => ({
  west: Math.min(a.west, b.west), south: Math.min(a.south, b.south), east: Math.max(a.east, b.east), north: Math.max(a.north, b.north)}));

async function readLimited(response: Response): Promise<string> {
  if (!response.body) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
export function parseOverpass(text: string): {elements: OsmElement[]; osmBase: string | null} {
  const data = JSON.parse(text) as {remark?: unknown; elements?: unknown; osm3s?: {timestamp_osm_base?: string}};
  // A remark means the query stopped early (time or memory); the answer would silently miss paths.
  if (data.remark || !Array.isArray(data.elements) || data.elements.length > MAX_ELEMENTS) throw new Error('incomplete');
  return {osmBase: data.osm3s?.timestamp_osm_base ?? null,
    elements: data.elements.flatMap(raw => { const element = OsmElementSchema.safeParse(raw); return element.success ? [element.data] : []; })};
}

/** Tries the configured servers in turn within one time budget. */
export async function fetchMapElements(tiles: readonly TileXY[], {fetcher = fetch, endpoints = overpassUrls(), timeoutMs = OVERPASS_MAP_TIMEOUT_MS}:
  {fetcher?: typeof fetch; endpoints?: string[]; timeoutMs?: number} = {}) {
  const body = new URLSearchParams({data: mapFeaturesQuery(boxOfTiles(tiles))}).toString();
  const deadline = Date.now() + timeoutMs;
  let last: unknown = new Error('no_endpoint');
  for (const [index, endpoint] of endpoints.entries()) {
    const remaining = deadline - Date.now();
    if (remaining < 1000 && index > 0) break;
    try {
      const response = await fetcher(endpoint, {method: 'POST', headers: OVERPASS_HEADERS, body,
        signal: AbortSignal.timeout(Math.max(1, Math.round(remaining / (endpoints.length - index))))});
      if (!response.ok) { await response.body?.cancel(); throw new Error(`http_${response.status}`); }
      const result = parseOverpass(await readLimited(response));
      // A server that holds only another country answers without an error and without data; that is not a place without paths.
      if (!result.elements.length) throw new Error('empty');
      return result;
    } catch (error) { last = error; }
  }
  throw last;
}
export async function fetchMapTiles(tiles: readonly TileXY[], options?: Parameters<typeof fetchMapElements>[1]): Promise<Map<string, MapFeatures>> {
  return tileFeatures(extractFeatures((await fetchMapElements(tiles, options)).elements), tiles);
}
