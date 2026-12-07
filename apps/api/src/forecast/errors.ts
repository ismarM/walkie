import type { ApiError } from '@walkie/shared';

/** Safe, client-facing error of the F5 forecast endpoint. Never carries provider bodies. */
export class ForecastError extends Error {
  constructor(public readonly status: number, public readonly code: ApiError['error']['code'], public readonly retryAfter?: number) {
    super(code === 'INVALID_REQUEST' ? 'Invalid forecast request or input too large.' : 'Forecast could not be retrieved.');
  }
}
