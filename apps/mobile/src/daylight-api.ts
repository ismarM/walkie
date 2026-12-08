import { DaylightRequestSchema, DaylightResponseSchema, type DaylightResponse } from '@walkie/shared';

// F6b D13 client: sunrise/sunset at the trail start. Validates both directions; any failure is a message, never a made-up time.
export class DaylightError extends Error {}
export async function requestDaylight(baseUrl: string, input: {latitude: number; longitude: number; date: string}, fetcher: typeof fetch = fetch, timeoutMs = 10000): Promise<DaylightResponse> {
  const parsed = DaylightRequestSchema.safeParse(input);
  if (!parsed.success) throw new DaylightError('invalid');
  let origin: string;
  try { const url = new URL(baseUrl); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error(); origin = url.origin; } catch { throw new DaylightError('config'); }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(`${origin}/api/hikes/daylight`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(parsed.data), signal: controller.signal});
    if (!response.ok) throw new DaylightError('unavailable');
    const result = DaylightResponseSchema.safeParse(await response.json());
    if (!result.success) throw new DaylightError('invalid');
    return result.data;
  } catch (error) { throw error instanceof DaylightError ? error : new DaylightError('network'); } finally { clearTimeout(timer); }
}
