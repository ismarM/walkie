import { ApiErrorSchema, RoutePoisRequestSchema, RoutePoisResponseSchema, type RouteGeometry, type RoutePoisResponse } from '@walkie/shared';
import { PlanCancelledError, PlanClientError } from './api';
import { stopStrings, strings } from './strings';

// F4 client for POST /api/hikes/pois. Validates both directions; provider problems
// arrive as coverage statuses in a 200 response, transport problems as PlanClientError.
export async function requestRoutePois(baseUrl: string, geometry: RouteGeometry, includeOptional: boolean,
  fetcher: typeof fetch = fetch, timeoutMs = 45000, cancel?: AbortSignal): Promise<RoutePoisResponse> {
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new PlanClientError(strings.errors.configuration); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new PlanClientError(strings.errors.configuration);
  const parsed = RoutePoisRequestSchema.safeParse({geometry, includeOptional});
  if (!parsed.success) throw new PlanClientError(stopStrings.errors.invalidInput);
  if (cancel?.aborted) throw new PlanCancelledError();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onCancel = () => controller.abort();
  cancel?.addEventListener('abort', onCancel, {once: true});
  try {
    const response = await fetcher(`${baseUrl.replace(/\/$/, '')}/api/hikes/pois`, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(parsed.data), signal: controller.signal,
    });
    let data: unknown;
    try { data = await response.json(); } catch {
      throw new PlanClientError(response.ok ? stopStrings.errors.invalidResponse : stopStrings.errors.unavailable);
    }
    if (!response.ok) {
      const error = ApiErrorSchema.safeParse(data);
      throw new PlanClientError(error.success && error.data.error.code === 'INVALID_REQUEST' ? stopStrings.errors.invalidInput : stopStrings.errors.unavailable);
    }
    const result = RoutePoisResponseSchema.safeParse(data);
    if (!result.success) throw new PlanClientError(stopStrings.errors.invalidResponse);
    return result.data;
  } catch (error) {
    if (cancel?.aborted) throw new PlanCancelledError();
    if (controller.signal.aborted) throw new PlanClientError(stopStrings.errors.timeout);
    if (error instanceof TypeError) throw new PlanClientError(stopStrings.errors.network);
    if (error instanceof PlanClientError) throw error;
    throw new PlanClientError(stopStrings.errors.unavailable);
  } finally { clearTimeout(timer); cancel?.removeEventListener('abort', onCancel); }
}
