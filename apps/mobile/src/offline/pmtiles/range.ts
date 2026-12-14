// F8-PMTiles: HTTP range reads. A port, so tests run without a network, plus the real adapter.
export type RangeRequest = {url: string; offset: number; length: number; signal: AbortSignal; /** If set, sent as If-Match: the archive must not have changed. */ etag?: string | null};
export type RangeResponse = {bytes: Uint8Array; etag: string | null; /** Total file size when the server says so. */ total: number | null};
export type RangeReader = (req: RangeRequest) => Promise<RangeResponse>;

/** Non-success HTTP answer. 429/5xx are retried by the download service; the rest are not. */
export class RangeHttpError extends Error {
  constructor(readonly status: number, readonly retryAfterS?: number) { super(`HTTP ${status}`); this.name = 'RangeHttpError'; }
}
/** The archive is not usable as served (no range support, changed during the download, wrong size). Never retried blindly. */
export class RangeProtocolError extends Error {
  constructor(readonly kind: 'no-range-support' | 'archive-changed' | 'bad-response', message: string) { super(message); this.name = 'RangeProtocolError'; }
}

export const MAX_RANGE_BYTES = 8 * 1024 * 1024;
export const RANGE_TIMEOUT_MS = 20_000;

export function httpRangeReader(deps: {fetch?: typeof fetch; userAgent: string; timeoutMs?: number}): RangeReader {
  const f = deps.fetch ?? fetch;
  return async ({url, offset, length, signal, etag}) => {
    if (!url.startsWith('https://')) throw new RangeProtocolError('bad-response', 'Archive URL must use https.');
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > MAX_RANGE_BYTES) throw new RangeError('invalid range request');
    if (signal.aborted) throw new Error('aborted');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? RANGE_TIMEOUT_MS);   // AGENTS: timeouts on external requests
    const onAbort = () => controller.abort();
    signal.addEventListener('abort', onAbort);
    try {
      const headers: Record<string, string> = {Range: `bytes=${offset}-${offset + length - 1}`, 'User-Agent': deps.userAgent, 'Accept-Encoding': 'identity'};
      if (etag && !etag.startsWith('W/')) headers['If-Match'] = etag;   // If-Match needs a strong tag (RFC 9110); a weak one is compared client-side instead
      const res = await f(url, {signal: controller.signal, headers, redirect: 'error'});
      if (res.status === 412) throw new RangeProtocolError('archive-changed', 'The archive changed on the server during the download.');
      if (res.status === 200) { controller.abort(); throw new RangeProtocolError('no-range-support', 'The server ignored the Range header (it would send the whole archive).'); }
      if (res.status !== 206) { const retry = Number(res.headers.get('retry-after')); throw new RangeHttpError(res.status, Number.isFinite(retry) && retry > 0 ? retry : undefined); }
      const cr = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(res.headers.get('content-range') ?? '');
      if (!cr) throw new RangeProtocolError('bad-response', 'Missing or malformed Content-Range.');
      const start = Number(cr[1]), end = Number(cr[2]), total = cr[3] === '*' ? null : Number(cr[3]);
      if (start !== offset || end < start || end - start + 1 > length) throw new RangeProtocolError('bad-response', 'The server answered a different range than requested.');
      const declared = Number(res.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > length) { controller.abort(); throw new RangeProtocolError('bad-response', 'The response is longer than requested.'); }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length !== end - start + 1) throw new RangeProtocolError('bad-response', 'The body length does not match Content-Range.');
      return {bytes, etag: res.headers.get('etag'), total};
    } finally { clearTimeout(timer); signal.removeEventListener('abort', onAbort); }
  };
}
