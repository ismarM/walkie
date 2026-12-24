import { MapAreaRequestSchema, MapAreaResponseSchema, type MapAreaRequest, type MapAreaResponse } from '@walkie/shared';

/** UI3 client for POST /api/hikes/map-area. Null means the map of this area could not be loaded; the page then says so. */
export async function requestMapArea(baseUrl: string | undefined, input: MapAreaRequest, cancel: AbortSignal, fetcher: typeof fetch = fetch, timeoutMs = 45000): Promise<MapAreaResponse | null> {
  const parsed = MapAreaRequestSchema.safeParse(input);
  if (!baseUrl || !/^https?:\/\//.test(baseUrl) || !parsed.success || cancel.aborted) return null;
  const controller = new AbortController(), abort = () => controller.abort(), timer = setTimeout(abort, timeoutMs);
  cancel.addEventListener('abort', abort, {once: true});
  try {
    const response = await fetcher(`${baseUrl.replace(/\/$/, '')}/api/hikes/map-area`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(parsed.data), signal: controller.signal});
    if (!response.ok) return null;
    const result = MapAreaResponseSchema.safeParse(await response.json());
    return result.success ? result.data : null;
  } catch { return null; }
  finally { clearTimeout(timer); cancel.removeEventListener('abort', abort); }
}
