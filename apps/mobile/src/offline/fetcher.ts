import { offline } from '@walkie/shared';
import { PackError } from './errors';
import { MAX_TILE_BYTES } from './integrity';

// F8-2: how a tile is fetched. A port (the service never touches the network itself), plus the real HTTP adapter for `xyz` sources.
export type TileResponse = {status: number; bytes: Uint8Array; retryAfterS?: number};
export type TileFetcher = (req: {source: offline.LayerSource; tile: offline.TileId; signal: AbortSignal}) => Promise<TileResponse>;

export const xyzUrl = (source: offline.LayerSource, t: offline.TileId): string => {
  if (source.access.type !== 'xyz') throw new PackError('unsupported-source', `Source ${source.id} uses access "${source.access.type}", which this version cannot download.`);
  const url = source.access.urlTemplate.split('{z}').join(String(t.z)).split('{x}').join(String(t.x)).split('{y}').join(String(t.y));
  if (!url.startsWith('https://')) throw new PackError('unsupported-source', `Source ${source.id} must use https.`);
  return url;
};
/** Fails BEFORE any request when a layer cannot be downloaded by this build. */
/** Fails BEFORE any request when a layer cannot be downloaded by this build (`supported` = the access kinds the injected fetcher handles). */
export const assertDownloadable = (sources: readonly offline.LayerSource[], supported: readonly string[] = ['xyz']) => {
  for (const s of sources) {
    const a = s.access, url = a.type === 'xyz' ? a.urlTemplate : a.type === 'pmtiles-range' ? a.url : a.manifestUrl;
    if (!supported.includes(a.type) || !url.startsWith('https://')) throw new PackError('unsupported-source', `Source ${s.id} uses access "${a.type}", which this version cannot download.`);
  }
};

export const REQUEST_TIMEOUT_MS = 20_000;
export function httpTileFetcher(deps: {fetch?: typeof fetch; userAgent: string; timeoutMs?: number} = {userAgent: 'Walkie-offline-packs'}): TileFetcher {
  const f = deps.fetch ?? fetch;
  return async ({source, tile, signal}) => {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? REQUEST_TIMEOUT_MS);   // AGENTS: timeouts on external requests
    const onAbort = () => controller.abort();
    signal.addEventListener('abort', onAbort);
    try {
      const res = await f(xyzUrl(source, tile), {signal: controller.signal, headers: {'User-Agent': deps.userAgent}});
      const retry = Number(res.headers.get('retry-after')), declared = Number(res.headers.get('content-length'));
      // Refuse an oversized body BEFORE buffering it (a hostile or misconfigured server must not be able to exhaust memory). Without a length header the cap is checked after reading.
      if (Number.isFinite(declared) && declared > MAX_TILE_BYTES) { controller.abort(); throw new PackError('invalid-tile', 'Tile response is larger than the allowed size.', true); }
      return {status: res.status, bytes: new Uint8Array(await res.arrayBuffer()), retryAfterS: Number.isFinite(retry) && retry > 0 ? retry : undefined};
    } finally { clearTimeout(timer); signal.removeEventListener('abort', onAbort); }
  };
}
