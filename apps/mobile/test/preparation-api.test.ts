import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as api from '../src/api';
import { requestForecast } from '../src/api';
import { PreparationClientError } from '../src/preparation-api';
import { forecastFixture, forecastInput as input } from './preparation-fixtures';
const respond = (data: unknown, status = 200, headers?: HeadersInit): typeof fetch => async () => Response.json(data, {status, headers});

// F5 forecast transport (bounded, cancellable, safe messages). F5R: the AI preparation request no longer exists.
test('F5R: the mobile API exposes no AI preparation request', () => {
  assert.equal('requestPreparation' in api, false);
});

test('F5 exact snapshot request: JSON POST to the forecast endpoint, no credential headers and no geometry', async () => {
  let calls = 0;
  const result = await requestForecast('https://test.trycloudflare.com/', input, undefined, async (url, options) => {
    calls++; assert.equal(url, 'https://test.trycloudflare.com/api/hikes/forecast');
    assert.equal(options?.method, 'POST'); assert.deepEqual(options?.headers, {'Content-Type': 'application/json'});
    assert.deepEqual(JSON.parse(options?.body as string), input);
    assert.equal((options?.body as string).includes('coordinates'), false);
    return Response.json(forecastFixture(input));
  });
  assert.equal(calls, 1); assert.equal(result.weather.status, 'available'); assert.equal(result.routeFingerprint, input.route.fingerprint);
});

test('invalid requests and unsafe URLs make zero requests', async () => {
  let calls = 0; const fetcher: typeof fetch = async () => {calls++; throw Error('Unexpected fetch');};
  for (const body of [{...input, route: {}}, {...input, schemaVersion: 1}, {...input, hike: {}}, {...input, preferences: {}}]) {
    await assert.rejects(requestForecast('https://host', body as typeof input, undefined, fetcher), PreparationClientError);
  }
  for (const url of ['invalid', 'ftp://host', 'http://user:secret@host', 'https://host/path', 'https://host?x=1', 'https://host#x']) {
    await assert.rejects(requestForecast(url, input, undefined, fetcher), PreparationClientError);
  }
  assert.equal(calls, 0);
});

test('F5 forecast client validates the response against the exact route and schedule', async () => {
  const body = forecastFixture(input);
  for (const bad of [{...body, requestId: 'other'}, {...body, routeFingerprint: 'f'.repeat(28)}, {...body, scheduleFingerprint: 'x'},
    {...body, schedule: {status: 'unavailable', reason: 'no_departure'}}, {...body, extra: 1},
    {...body, waypointTimeZones: ['Europe/Vienna', 'Europe/Vienna', 'Europe/Vienna']}]) {
    await assert.rejects(requestForecast('https://host', input, undefined, respond(bad)), /Prejete napovedi/);
  }
  await assert.rejects(requestForecast('https://host', {...input, route: {...input.route, extra: 1}} as never, undefined, respond(body)), PreparationClientError);
  // Older plans: zones resolved by the server; null request zones are accepted and the schedule is verified with the returned zones.
  const nozones = {...input.route, waypoints: input.route.waypoints.map(point => ({...point, timeZone: null}))};
  const resolved = await requestForecast('https://host', {...input, route: nozones}, undefined, respond(body));
  assert.deepEqual(resolved.waypointTimeZones, body.waypointTimeZones);
});

test('F5R D5: backend errors map to local messages; FORECAST_RATE_LIMITED and the legacy PREPARATION_RATE_LIMITED both read as a rate limit', async () => {
  for (const [status, code, expected] of [
    [400, 'INVALID_REQUEST', /Preverite/], [429, 'FORECAST_RATE_LIMITED', /omejitev/], [429, 'PREPARATION_RATE_LIMITED', /omejitev/],
    [503, 'FORECAST_UNAVAILABLE', /ni na voljo/], [500, 'INTERNAL_ERROR', /ni na voljo/], [503, 'PREPARATION_UNAVAILABLE', /ni na voljo/],
  ] as const) {
    await assert.rejects(requestForecast('https://host', input, undefined,
      respond({error: {code, message: 'walkie-test-secret-007'}}, status)), error => {
      assert.ok(error instanceof PreparationClientError); assert.match(error.message, expected);
      assert.ok(!error.message.includes('walkie-test-secret-007')); return true;
    });
  }
  await assert.rejects(requestForecast('https://host', input, undefined, async () => {throw new TypeError('walkie-test-secret-007');}), /Povezave ni mogoče vzpostaviti/);
});

test('Retry-After is bounded numeric guidance with a safe default', async () => {
  for (const [header, expected] of [['2', 2], ['999999999999999999999', 86400], ['-1', 60], ['private', 60], ['', 60]] as const) {
    await assert.rejects(requestForecast('https://host', input, undefined,
      respond({error: {code: 'FORECAST_RATE_LIMITED', message: 'Rate limit'}}, 429, {'Retry-After': header})), error => {
      assert.ok(error instanceof PreparationClientError); assert.equal(error.retryAfterSeconds, expected); return true;
    });
  }
});

test('rejects malformed JSON, oversized UTF-8 success and unknown error payload safely', async () => {
  for (const response of [new Response('invalid'), new Response('č'.repeat(16385)), Response.json({secret: 'walkie-test-secret-007'}, {status: 502})]) {
    await assert.rejects(requestForecast('https://host', input, undefined, async () => response), error => {
      assert.ok(error instanceof PreparationClientError); assert.ok(!error.message.includes('walkie-test-secret-007')); return true;
    });
  }
});

for (const stage of ['headers', 'body'] as const) {
  test(`20s deadline settles stalled ${stage} even when transport ignores abort`, async context => {
    context.mock.timers.enable({apis: ['setTimeout']});
    let signal: AbortSignal | null | undefined;
    const fetcher: typeof fetch = async (_url, options) => {
      signal = options?.signal;
      if (stage === 'headers') return new Promise<Response>(() => {});
      return {text: async () => new Promise<string>(() => {})} as Response;
    };
    const rejected = assert.rejects(requestForecast('https://host', input, undefined, fetcher), /predolgo/);
    await Promise.resolve(); context.mock.timers.tick(19999); assert.equal(signal?.aborted, false);
    context.mock.timers.tick(1); await rejected; assert.equal(signal?.aborted, true);
  });
}

test('cancellation settles immediately and pre-aborted requests do not dispatch', async () => {
  const controller = new AbortController(); let calls = 0; let signal: AbortSignal | null | undefined;
  const fetcher: typeof fetch = async (_url, options) => {calls++; signal = options?.signal; return new Promise<Response>(() => {});};
  const pending = assert.rejects(requestForecast('https://host', input, controller.signal, fetcher), /preklicana/);
  controller.abort(); await pending; assert.equal(signal?.aborted, true); assert.equal(calls, 1);
  await assert.rejects(requestForecast('https://host', input, controller.signal, fetcher), /preklicana/);
  assert.equal(calls, 1);
});

test('clears deadline timers on success and failure', async context => {
  context.mock.timers.enable({apis: ['setTimeout']});
  const signals: AbortSignal[] = [];
  for (const ok of [true, false]) {
    const fetcher: typeof fetch = async (_url, options) => {signals.push(options!.signal!); return ok ? Response.json(forecastFixture(input)) : new Response('invalid');};
    if (ok) await requestForecast('https://host', input, undefined, fetcher);
    else await assert.rejects(requestForecast('https://host', input, undefined, fetcher));
  }
  context.mock.timers.tick(20000); assert.ok(signals.every(signal => !signal.aborted));
});
