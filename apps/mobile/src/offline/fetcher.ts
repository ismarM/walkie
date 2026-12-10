import { offline } from '@walkie/shared';
import { PackError } from './errors';

// F8-2: how a tile is fetched. A port (the service never touches the network itself), plus the real HTTP adapter for `xyz` sources.
export type TileResponse = {status: number; bytes: Uint8Array; retryAfterS?: number};
export type TileFetcher = (req: {source: offline.LayerSource; tile: offline.TileId; signal: AbortSignal}) => Promise<TileResponse>;

export const xyzUrl = (source: offline.LayerSource, t: offline.TileId): string => {
  if (source.access.type !== 'xyz') throw new PackError('unsupported-source', `Source ${source.id} uses access "${source.access.type}", which this version cannot download.`);
  return source.access.urlTemplate.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y));
};
/** Fails BEFORE any request when a layer cannot be downloaded by this build. */
export const assertDownloadable = (sources: readonly offline.LayerSource[]) => { for (const s of sources) if (s.access.type !== 'xyz') throw new PackError('unsupported-source', `Source ${s.id} uses access "${s.access.type}", which this version cannot download.`); };

export const REQUEST_TIMEOUT_MS = 20_000;
export function httpTileFetcher(deps: {fetch?: typeof fetch; userAgent: string; timeoutMs?: number} = {userAgent: 'Walkie-offline-packs'}): TileFetcher {
  const f = deps.fetch ?? fetch;
  return async ({source, tile, signal}) => {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? REQUEST_TIMEOUT_MS);   // AGENTS: timeouts on external requests
    const onAbort = () => controller.abort();
    signal.addEventListener('abort', onAbort);
    try {
      const res = await f(xyzUrl(source, tile), {signal: controller.signal, headers: {'User-Agent': deps.userAgent}});
      const retry = Number(res.headers.get('retry-after'));
      return {status: res.status, bytes: new Uint8Array(await res.arrayBuffer()), retryAfterS: Number.isFinite(retry) && retry > 0 ? retry : undefined};
    } finally { clearTimeout(timer); signal.removeEventListener('abort', onAbort); }
  };
}
