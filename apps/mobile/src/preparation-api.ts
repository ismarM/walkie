import {
  ApiErrorSchema, PreparationDto, PreparationRequestSchema, PreparationResponseSchema,
  type PreparationRequest, type PreparationResponse,
} from '@walkie/shared';

export type PreparationResult = PreparationResponse & {dto: PreparationDto};

export class PreparationClientError extends Error {
  constructor(message: string, public readonly retryAfterSeconds = 0) { super(message); }
}

const unavailable = 'Priprava trenutno ni na voljo. Načrt ostaja prikazan; poskusite pozneje.';
const invalid = 'Prejetih priporočil ni mogoče prikazati. Poskusite znova.';
const messages: Record<string, string> = {
  INVALID_REQUEST: 'Preverite izbrano pot, datum in nastavitve priprave.',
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

export async function requestPreparation(
  baseUrl: string, input: PreparationRequest, signal?: AbortSignal,
  fetcher: typeof fetch = fetch, timeoutMs = 45000,
): Promise<PreparationResult> {
  let url: URL;
  try {
    url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw Error();
  } catch { throw new PreparationClientError('Povezava za pripravo ni pravilno nastavljena. Obrnite se na skrbnika aplikacije.'); }
  const parsed = PreparationRequestSchema.safeParse(input);
  if (!parsed.success) throw new PreparationClientError(messages.INVALID_REQUEST);
  const body = JSON.stringify(parsed.data);
  if (utf8Bytes(body) > 2048) throw new PreparationClientError(messages.INVALID_REQUEST);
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
      const response = await fetcher(`${url.origin}/api/hikes/preparation`, {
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
      const result = PreparationResponseSchema.safeParse(data);
      if (!result.success) throw new PreparationClientError(invalid);
      const value = result.data;
      const samePoint = (a: PreparationRequest['hike']['start'], b: PreparationRequest['hike']['start']) => a.latitude === b.latitude && a.longitude === b.longitude;
      if (value.requestId !== parsed.data.requestId || value.context.hike.date !== parsed.data.hike.date ||
          !samePoint(value.context.hike.start, parsed.data.hike.start) || !samePoint(value.context.hike.end, parsed.data.hike.end) ||
          value.context.preferences.experience !== parsed.data.preferences.experience ||
          value.context.preferences.availableMinutes !== parsed.data.preferences.availableMinutes) throw new PreparationClientError(invalid);
      return {...value, dto: PreparationDto.fromUnknown(value.suggestions)};
    })()]);
  } catch (error) {
    if (error instanceof PreparationClientError) throw error;
    throw new PreparationClientError('Povezave ni mogoče vzpostaviti. Preverite internetno povezavo in poskusite znova.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
