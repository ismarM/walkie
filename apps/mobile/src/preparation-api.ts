import { ApiErrorSchema, ForecastRequestSchema, ForecastResponseSchema, computeSchedule, type ForecastRequest, type ForecastResponse } from '@walkie/shared';

// F5 forecast client (schedule + hourly weather for the exact route). F5R removed the AI preparation request.

export class PreparationClientError extends Error {
  constructor(message: string, public readonly retryAfterSeconds = 0) { super(message); }
}

const unavailable = 'Napoved trenutno ni na voljo. Časovnica ostaja prikazana; poskusite pozneje.';
const invalid = 'Prejete napovedi ni mogoče prikazati. Poskusite znova.';
const rateLimited = 'Dosežena je omejitev zahtev. Počakajte pred ponovnim poskusom.';
const messages: Record<string, string> = {
  INVALID_REQUEST: 'Preverite izbrano pot in uro odhoda.',
  FORECAST_UNAVAILABLE: unavailable,
  FORECAST_RATE_LIMITED: rateLimited,
  // F5R D5: the pre-F5R name, still sent by an API that has not been updated.
  PREPARATION_RATE_LIMITED: rateLimited,
  TIMEOUT: 'Napoved je trajala predolgo. Poskusite znova.',
};

function utf8Bytes(value: string): number {
  let size = 0;
  for (const character of value) {
    const code = character.codePointAt(0)!;
    size += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return size;
}


// Forecast transport: bounded size/time, cancellable, safe messages, no provider bodies.
async function post<I extends {requestId: string}, O>(baseUrl: string, path: string, input: I, limitBytes: number, timeoutMs: number, signal: AbortSignal | undefined,
  fetcher: typeof fetch, parseResponse: (data: unknown) => O | null): Promise<O> {
  let url: URL;
  try {
    url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw Error();
  } catch { throw new PreparationClientError('Povezava za napoved ni pravilno nastavljena. Obrnite se na skrbnika aplikacije.'); }
  const body = JSON.stringify(input);
  if (utf8Bytes(body) > limitBytes) throw new PreparationClientError(messages.INVALID_REQUEST);
  const controller = new AbortController();
  let timedOut = false;
  let rejectAbort!: (error: Error) => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const cancel = () => {
    controller.abort();
    rejectAbort(new PreparationClientError(timedOut ? messages.TIMEOUT! : 'Zahteva je bila preklicana.'));
  };
  const timer = setTimeout(() => { timedOut = true; cancel(); }, timeoutMs);
  signal?.addEventListener('abort', cancel, {once: true});
  // Race covers both headers and body, including transports that ignore abort.
  try {
    if (signal?.aborted) cancel();
    return await Promise.race([aborted, (async () => {
      if (controller.signal.aborted) throw new PreparationClientError('Zahteva je bila preklicana.');
      const response = await fetcher(`${url.origin}${path}`, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body, signal: controller.signal,
      });
      if (controller.signal.aborted) throw new PreparationClientError('Zahteva je bila preklicana.');
      const text = await response.text();
      if (utf8Bytes(text) > 32768) throw new PreparationClientError(invalid);
      let data: unknown;
      try { data = JSON.parse(text); } catch { throw new PreparationClientError(response.ok ? invalid : unavailable); }
      if (!response.ok) {
        const error = ApiErrorSchema.safeParse(data);
        const retry = response.headers.get('Retry-After');
        const seconds = response.status === 429 && retry && /^[1-9]\d*$/.test(retry) ? Math.min(Number(retry), 86400) : response.status === 429 ? 60 : 0;
        throw new PreparationClientError(error.success ? messages[error.data.error.code] ?? unavailable : unavailable, seconds);
      }
      const result = parseResponse(data);
      if (result === null) throw new PreparationClientError(invalid);
      return result;
    })()]);
  } catch (error) {
    if (error instanceof PreparationClientError) throw error;
    throw new PreparationClientError('Povezave ni mogoče vzpostaviti. Preverite internetno povezavo in poskusite znova.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/** The response must describe exactly the route and schedule that were sent (R8, AC-R1). */
function matchesRequest(input: ForecastRequest, value: ForecastResponse): boolean {
  if (value.requestId !== input.requestId || value.routeFingerprint !== input.route.fingerprint) return false;
  const zones = value.waypointTimeZones;
  if (input.route.waypoints.some((point, index) => point.timeZone !== null && point.timeZone !== zones?.[index])) return false;
  if (zones !== null && zones.length !== input.route.waypoints.length) return false;
  const route = zones ? {...input.route, waypoints: input.route.waypoints.map((point, index) => ({...point, timeZone: zones[index]!}))} : input.route;
  const local = computeSchedule(route, input.schedule);
  return JSON.stringify(local) === JSON.stringify(value.schedule) &&
    (local.status === 'unavailable' || value.scheduleFingerprint === local.fingerprint);
}

export async function requestForecast(baseUrl: string, input: ForecastRequest, signal?: AbortSignal,
  fetcher: typeof fetch = fetch, timeoutMs = 20000): Promise<ForecastResponse> {
  const parsed = ForecastRequestSchema.safeParse(input);
  if (!parsed.success) throw new PreparationClientError(messages.INVALID_REQUEST);
  return post(baseUrl, '/api/hikes/forecast', parsed.data, 8192, timeoutMs, signal, fetcher, data => {
    const result = ForecastResponseSchema.safeParse(data);
    return result.success && matchesRequest(parsed.data, result.data) ? result.data : null;
  });
}
