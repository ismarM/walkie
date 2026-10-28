import { ApiErrorSchema, HikePlanRequestSchema, HikePlanResponseSchema, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';

export async function requestMockPlan(baseUrl: string, input: HikePlanRequest, fetcher: typeof fetch = fetch, timeoutMs = 10000): Promise<HikePlanResponse> {
  const url = new URL(baseUrl);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Configure EXPO_PUBLIC_API_URL as an HTTP(S) backend URL.');
  const body = HikePlanRequestSchema.parse(input);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(`${baseUrl.replace(/\/$/, '')}/api/hikes/plan`, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body), signal: controller.signal,
    });
    const data: unknown = await response.json();
    if (!response.ok) {
      const error = ApiErrorSchema.safeParse(data);
      throw new Error(error.success ? error.data.error.message : `Backend returned HTTP ${response.status}.`);
    }
    if (response.headers.get('X-Walkie-Data-Source') !== 'development-mock') throw new Error('Expected an explicitly labeled development mock response.');
    const result = HikePlanResponseSchema.safeParse(data);
    if (!result.success) throw new Error('Backend returned an invalid hiking plan.');
    return result.data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Backend request timed out. Check the backend address and connection.');
    if (error instanceof TypeError) throw new Error('Cannot reach the backend. Check its address, Wi-Fi connection, and whether it is running.');
    throw error;
  } finally { clearTimeout(timer); }
}
