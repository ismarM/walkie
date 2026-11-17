import { ApiErrorSchema, HikePlanRequestSchema, HikePlanResponseSchema, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';

import { strings } from './strings';

// Only this controlled client error is suitable for direct presentation.
export class PlanClientError extends Error {}

export { requestPreparation } from './preparation-api';

export async function requestPlan(baseUrl: string, input: HikePlanRequest, fetcher: typeof fetch = fetch, timeoutMs = 25000): Promise<HikePlanResponse> {
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new PlanClientError(strings.errors.configuration); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new PlanClientError(strings.errors.configuration);
  const parsed = HikePlanRequestSchema.safeParse(input);
  if (!parsed.success) throw new PlanClientError(strings.errors.invalidInput);
  const body = parsed.data;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(`${baseUrl.replace(/\/$/, '')}/api/hikes/plan`, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body), signal: controller.signal,
    });
    let data: unknown;
    try { data = await response.json(); } catch {
      throw new PlanClientError(response.ok ? strings.errors.invalidResponse : strings.errors.unavailable);
    }
    if (!response.ok) {
      const error = ApiErrorSchema.safeParse(data);
      const code = error.success ? error.data.error.code : null;
      const message = code === 'INVALID_REQUEST' ? strings.errors.invalidInput
        : code === 'ROUTE_NOT_FOUND' ? strings.errors.noRoute : strings.errors.unavailable;
      throw new PlanClientError(message);
    }
    const result = HikePlanResponseSchema.safeParse(data);
    if (!result.success) throw new PlanClientError(strings.errors.invalidResponse);
    return result.data;
  } catch (error) {
    if (controller.signal.aborted) throw new PlanClientError(strings.errors.timeout);
    if (error instanceof TypeError) throw new PlanClientError(strings.errors.network);
    if (error instanceof PlanClientError) throw error;
    throw new PlanClientError(strings.errors.unavailable);
  } finally { clearTimeout(timer); }
}

// Same validated planning endpoint; separate name lets callers distinguish
// read-only catalogue previews from explicit session calculations.
export { requestPlan as requestRoutePreview };
