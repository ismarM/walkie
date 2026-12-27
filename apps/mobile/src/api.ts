import { ApiErrorSchema, HikePlanRequestSchema, HikePlanResponseSchema, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';

import { strings } from './strings';

// Also imported by Node contract tests, where React Native's global is absent.
declare const __DEV__: boolean;

// Only this controlled client error is suitable for direct presentation.
export class PlanClientError extends Error {}
// A caller-initiated cancellation; not an error to present as a failure.
export class PlanCancelledError extends Error {}

export { requestForecast } from './preparation-api';

/** UI6: always asks for the route only; no screen shows the daily weather or the points of interest of this answer. */
export async function requestPlan(baseUrl: string, input: HikePlanRequest, fetcher: typeof fetch = fetch, timeoutMs = 35000,
  cancel?: AbortSignal): Promise<HikePlanResponse> {
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new PlanClientError(strings.errors.configuration); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new PlanClientError(strings.errors.configuration);
  const parsed = HikePlanRequestSchema.safeParse(input);
  if (!parsed.success) throw new PlanClientError(strings.errors.invalidInput);
  const body = parsed.data;
  if (cancel?.aborted) throw new PlanCancelledError();
  const controller = new AbortController();
  const started = Date.now();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onCancel = () => controller.abort();
  cancel?.addEventListener('abort', onCancel, {once: true});
  try {
    const response = await fetcher(`${baseUrl.replace(/\/$/, '')}/api/hikes/plan`, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({...body, routeOnly: true}), signal: controller.signal,
    });
    if (typeof __DEV__ !== 'undefined' && __DEV__) console.info('Walkie planning response', {
      apiOrigin: url.origin, requestId: response.headers.get('X-Walkie-Request-Id'),
      status: response.status, elapsedMs: Date.now() - started,
    });
    let data: unknown;
    try { data = await response.json(); } catch {
      throw new PlanClientError(response.ok ? strings.errors.invalidResponse : strings.errors.unavailable);
    }
    if (!response.ok) {
      const error = ApiErrorSchema.safeParse(data);
      const code = error.success ? error.data.error.code : null;
      const message = code === 'INVALID_REQUEST' ? strings.errors.invalidInput
        : code === 'ROUTE_NOT_FOUND' ? strings.errors.noRoute : code === 'ROUTING_RATE_LIMITED' ? strings.errors.rateLimited : strings.errors.unavailable;
      throw new PlanClientError(message);
    }
    const result = HikePlanResponseSchema.safeParse(data);
    if (!result.success) throw new PlanClientError(strings.errors.invalidResponse);
    return result.data;
  } catch (error) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) console.info('Walkie planning failed', {
      apiOrigin: url.origin, elapsedMs: Date.now() - started,
      reason: cancel?.aborted ? 'cancelled' : controller.signal.aborted ? 'timeout'
        : error instanceof PlanClientError ? 'rejected_response' : error instanceof TypeError ? 'network' : 'unexpected_transport',
    });
    if (cancel?.aborted) throw new PlanCancelledError();
    if (controller.signal.aborted) throw new PlanClientError(strings.errors.timeout);
    if (error instanceof TypeError) throw new PlanClientError(strings.errors.network);
    if (error instanceof PlanClientError) throw error;
    throw new PlanClientError(strings.errors.unavailable);
  } finally { clearTimeout(timer); cancel?.removeEventListener('abort', onCancel); }
}

// Same validated planning endpoint; separate name lets callers distinguish
// read-only catalogue previews from explicit session calculations.
export { requestPlan as requestRoutePreview };
