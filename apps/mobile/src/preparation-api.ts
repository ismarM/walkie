import {
  ApiErrorSchema, ForecastRequestSchema, ForecastResponseSchema, PreparationDto, PreparationRequestSchema, PreparationResponseSchema,
  computeSchedule, expectedNoticeCodes,
  type ForecastRequest, type ForecastResponse, type PreparationPreferences, type PreparationRequest, type PreparationResponse, type SelectedRouteSnapshot,
} from '@walkie/shared';

export type PreparationResult = PreparationResponse & {dto: PreparationDto; route: SelectedRouteSnapshot; preferences: PreparationPreferences};

export class PreparationClientError extends Error {
  constructor(message: string, public readonly retryAfterSeconds = 0) { super(message); }
}

const unavailable = 'Priprava trenutno ni na voljo. Načrt ostaja prikazan; poskusite pozneje.';
const invalid = 'Prejetih priporočil ni mogoče prikazati. Poskusite znova.';
const messages: Record<string, string> = {
  INVALID_REQUEST: 'Preverite izbrano pot, uro odhoda in nastavitve priprave.',
  FORECAST_UNAVAILABLE: 'Napoved trenutno ni na voljo. Časovnica ostaja prikazana; poskusite pozneje.',
  PREPARATION_UNAVAILABLE: unavailable,
  PREPARATION_INVALID_RESPONSE: invalid,
  PREPARATION_TIMEOUT: 'Priprava je trajala predolgo. Poskusite znova.',
  PREPARATION_RATE_LIMITED: 'Dosežena je omejitev zahtev. Počakajte pred ponovnim poskusom.',
};

function utf8Bytes(value: string): number {
  let size = 0;
  for (const character of value) {
    const code = character.codePointAt(0)!;
    size += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return size;
}


// One transport for both F5 endpoints: bounded size/time, cancellable, safe messages, no provider bodies.
async function post<I extends {requestId: string}, O>(baseUrl: string, path: string, input: I, limitBytes: number, timeoutMs: number, signal: AbortSignal | undefined,
  fetcher: typeof fetch, parseResponse: (data: unknown) => O | null): Promise<O> {
  let url: URL;
  try {
    url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw Error();
  } catch { throw new PreparationClientError('Povezava za pripravo ni pravilno nastavljena. Obrnite se na skrbnika aplikacije.'); }
  const body = JSON.stringify(input);
  if (utf8Bytes(body) > limitBytes) throw new PreparationClientError(messages.INVALID_REQUEST);
  const controller = new AbortController();
  let timedOut = false;
  let rejectAbort!: (error: Error) => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const cancel = () => {
    controller.abort();
    rejectAbort(new PreparationClientError(timedOut ? messages.PREPARATION_TIMEOUT : 'Priprava je bila preklicana.'));
  };
  const timer = setTimeout(() => { timedOut = true; cancel(); }, timeoutMs);
  signal?.addEventListener('abort', cancel, {once: true});
  // Race covers both headers and body, including transports that ignore abort.
  try {
    if (signal?.aborted) cancel();
    return await Promise.race([aborted, (async () => {
      if (controller.signal.aborted) throw new PreparationClientError('Priprava je bila preklicana.');
      const response = await fetcher(`${url.origin}${path}`, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body, signal: controller.signal,
      });
      if (controller.signal.aborted) throw new PreparationClientError('Priprava je bila preklicana.');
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
function matchesRequest(input: ForecastRequest | PreparationRequest, value: ForecastResponse): boolean {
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

export async function requestPreparation(baseUrl: string, input: PreparationRequest, signal?: AbortSignal,
  fetcher: typeof fetch = fetch, timeoutMs = 45000): Promise<PreparationResult> {
  const parsed = PreparationRequestSchema.safeParse(input);
  if (!parsed.success) throw new PreparationClientError(messages.INVALID_REQUEST);
  return post(baseUrl, '/api/hikes/preparation', parsed.data, 8192, timeoutMs, signal, fetcher, data => {
    const result = PreparationResponseSchema.safeParse(data);
    if (!result.success || !matchesRequest(parsed.data, result.data)) return null;
    const value = result.data;
    const known = new Set(parsed.data.route.stops.map(stop => stop.waypointIndex));
    const notes = value.suggestions.stopNotes.map(note => note.pointIndex);
    const notices = expectedNoticeCodes({schedule: value.schedule, weather: value.weather,
      elevationGainMeters: parsed.data.route.stats.elevationGainMeters, stopCount: parsed.data.route.stops.length});
    if (new Set(notes).size !== notes.length || notes.some(index => !known.has(index)) ||
        (value.weather.status === 'unavailable' && value.suggestions.weatherConsiderations.length > 0) ||
        JSON.stringify(notices) !== JSON.stringify(value.noticeCodes)) return null;
    return {...value, dto: PreparationDto.fromUnknown(value.suggestions), route: parsed.data.route, preferences: parsed.data.preferences};
  });
}

