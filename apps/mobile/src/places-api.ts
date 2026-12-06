import { ApiErrorSchema, PlaceSearchResponseSchema, type PlaceSearchRequest, type PlaceSearchResponse } from '@walkie/shared';
import { PlanCancelledError } from './api';
import { placeStrings } from './strings';

/** Failure of a place search. `kind` drives the UI state; `message` is already safe to show. */
export class PlaceSearchError extends Error {
  constructor(public readonly kind: 'offline' | 'rate_limited' | 'unavailable' | 'timeout' | 'invalid', message: string, public readonly retryAfter?: number) { super(message); }
}

/** POST /api/places/search. The query goes in the body, never in a URL. Throws PlanCancelledError when `cancel` aborts. */
export async function searchPlaces(baseUrl: string, input: PlaceSearchRequest, fetcher: typeof fetch = fetch, timeoutMs = 8000,
  cancel?: AbortSignal): Promise<PlaceSearchResponse> {
  let origin: URL;
  try { origin = new URL(baseUrl); } catch { throw new PlaceSearchError('unavailable', placeStrings.errors.unavailable); }
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash) throw new PlaceSearchError('unavailable', placeStrings.errors.unavailable);
  if (cancel?.aborted) throw new PlanCancelledError();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onCancel = () => controller.abort();
  cancel?.addEventListener('abort', onCancel, {once: true});
  try {
    const response = await fetcher(`${baseUrl.replace(/\/$/, '')}/api/places/search`, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(input), signal: controller.signal});
    let data: unknown;
    try { data = await response.json(); } catch { throw new PlaceSearchError('unavailable', placeStrings.errors.unavailable); }
    if (!response.ok) {
      const code = ApiErrorSchema.safeParse(data);
      const retryAfter = Number(response.headers.get('Retry-After')) || undefined;
      if (response.status === 429) throw new PlaceSearchError('rate_limited', placeStrings.errors.rateLimited, retryAfter);
      if (code.success && code.data.error.code === 'INVALID_REQUEST') throw new PlaceSearchError('invalid', placeStrings.errors.invalid);
      throw new PlaceSearchError('unavailable', placeStrings.errors.unavailable);
    }
    const parsed = PlaceSearchResponseSchema.safeParse(data);
    if (!parsed.success) throw new PlaceSearchError('unavailable', placeStrings.errors.unavailable);
    return parsed.data;
  } catch (error) {
    if (cancel?.aborted) throw new PlanCancelledError();
    if (error instanceof PlaceSearchError) throw error;
    if (controller.signal.aborted) throw new PlaceSearchError('timeout', placeStrings.errors.timeout);
    throw new PlaceSearchError('offline', placeStrings.errors.offline);
  } finally { clearTimeout(timer); cancel?.removeEventListener('abort', onCancel); }
}
