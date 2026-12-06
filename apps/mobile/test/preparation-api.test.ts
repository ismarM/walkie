import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PreparationDto } from '@walkie/shared';
import { requestForecast, requestPreparation } from '../src/api';
import { PreparationClientError } from '../src/preparation-api';
import { preparationInput as input, preparationFixture } from './preparation-fixtures';
const respond = (data: unknown, status = 200, headers?: HeadersInit): typeof fetch => async () => Response.json(data, {status, headers});

test('F5 exact snapshot request and response -> actual DTO, with no credential headers and no geometry', async () => {
  for (const experience of [null, 'beginner', 'regular', 'experienced'] as const) {
    const body = {...input, preferences: {experience, availableMinutes: experience ? 180 : null}};
    let calls = 0;
    const result = await requestPreparation('https://test.trycloudflare.com/', body, undefined, async (url, options) => {
      calls++; assert.equal(url, 'https://test.trycloudflare.com/api/hikes/preparation');
      assert.equal(options?.method, 'POST'); assert.deepEqual(options?.headers, {'Content-Type': 'application/json'});
      assert.deepEqual(JSON.parse(options?.body as string), body);
      assert.equal((options?.body as string).includes('coordinates'), false); // no route geometry is sent
      return Response.json(preparationFixture(body));
    });
    assert.equal(calls, 1); assert.ok(result.dto instanceof PreparationDto);
    assert.deepEqual(result.dto.suggestions, preparationFixture(body).suggestions); assert.equal(result.source, 'mock');
    assert.equal(result.route.fingerprint, input.route.fingerprint);
  }
});

test('007 T1 invalid preferences, provider activation and unsafe URLs make zero requests', async () => {
  let calls = 0; const fetcher: typeof fetch = async () => {calls++; throw Error('Unexpected fetch');};
  for (const body of [{...input, mode: 'mock'}, {...input, source: 'mistral'}, {...input, route: {}}, {...input, schemaVersion: 1}, {...input, hike: {}},
    ...[0, 1441, 1.5, '60'].map(availableMinutes => ({...input, preferences: {experience: null, availableMinutes}}))]) {
    await assert.rejects(requestPreparation('https://host', body as typeof input, undefined, fetcher), PreparationClientError);
  }
  for (const url of ['invalid', 'ftp://host', 'http://user:secret@host', 'https://host/path', 'https://host?x=1', 'https://host#x']) {
    await assert.rejects(requestPreparation(url, input, undefined, fetcher), PreparationClientError);
  }
  assert.equal(calls, 0);
});

for (const [name, mutate] of [
  ['missing provenance', (value) => { delete (value as Partial<typeof value>).source; }],
  ['unknown provenance', (value) => { Object.assign(value, {source: 'unknown'}); }],
  ['correlation', (value) => { value.requestId = 'other'; }],
  ['route fingerprint', (value) => { value.routeFingerprint = 'f'.repeat(28); }],
  ['schedule fingerprint', (value) => { value.scheduleFingerprint = 'other'; }],
  ['schedule differs from the local computation', (value) => { if (value.schedule.status === 'available') value.schedule = {...value.schedule, completion: '2027-07-10T23:00:00+02:00'}; }],
  ['time zones differ from the request', (value) => { value.waypointTimeZones = ['Europe/Vienna', 'Europe/Vienna', 'Europe/Vienna']; }],
  ['unknown stop note', (value) => { value.suggestions.stopNotes[0]!.pointIndex = 2; }],
  ['notices', (value) => { value.noticeCodes = ['NO_STOPS']; }],
  ['weather considerations without weather', (value) => { value.weather = {status: 'unavailable', reason: 'provider_error', points: [], daily: []}; value.noticeCodes = ['WEATHER_UNAVAILABLE']; }],
  ['invalid DTO', (value) => { value.suggestions.summary = ' '; }],
] satisfies [string, (value: ReturnType<typeof preparationFixture>) => void][]) {
  test(`007 T4/T5/T10 rejects invalid response ${name}`, async () => {
    const value = preparationFixture(); mutate(value);
    await assert.rejects(requestPreparation('https://host', input, undefined, respond(value)), /Prejetih priporočil/);
  });
}

test('F5 forecast client validates the response against the exact route and schedule', async () => {
  const fixture = preparationFixture();
  const request = {schemaVersion: 2 as const, requestId: 'forecast_1', route: input.route, schedule: input.schedule};
  const body = {schemaVersion: 2, requestId: 'forecast_1', routeFingerprint: fixture.routeFingerprint, scheduleFingerprint: fixture.scheduleFingerprint,
    waypointTimeZones: fixture.waypointTimeZones, schedule: fixture.schedule, weather: fixture.weather, retrievedAt: fixture.retrievedAt};
  let url = '';
  const ok = await requestForecast('https://host', request, undefined, async (target, options) => { url = String(target); assert.equal(JSON.parse(options!.body as string).route.fingerprint, input.route.fingerprint); return Response.json(body); });
  assert.equal(url, 'https://host/api/hikes/forecast'); assert.equal(ok.weather.status, 'available');
  for (const bad of [{...body, requestId: 'other'}, {...body, routeFingerprint: 'f'.repeat(28)}, {...body, scheduleFingerprint: 'x'},
    {...body, schedule: {status: 'unavailable', reason: 'no_departure'}}, {...body, extra: 1}]) {
    await assert.rejects(requestForecast('https://host', request, undefined, respond(bad)), /Prejetih priporočil/);
  }
  await assert.rejects(requestForecast('https://host', {...request, route: {...input.route, extra: 1}} as never, undefined, respond(body)), PreparationClientError);
  // Older plans: zones resolved by the server; null request zones are accepted and the schedule is verified with the returned zones.
  const nozones = {...input.route, waypoints: input.route.waypoints.map(point => ({...point, timeZone: null}))};
  const resolved = await requestForecast('https://host', {...request, route: nozones}, undefined, respond(body));
  assert.deepEqual(resolved.waypointTimeZones, fixture.waypointTimeZones);
});

test('007 T9 accepts Mistral provenance fixture without activating a provider', async () => {
  const value = preparationFixture(input, 'mistral');
  assert.equal((await requestPreparation('https://host', input, undefined, respond(value))).source, 'mistral');
});

test('007 T6/T9 maps backend errors locally without leaking raw provider messages', async () => {
  for (const [status, code, expected] of [
    [400, 'INVALID_REQUEST', /Preverite/], [429, 'PREPARATION_RATE_LIMITED', /omejitev/],
    [502, 'PREPARATION_INVALID_RESPONSE', /Prejetih/], [503, 'PREPARATION_UNAVAILABLE', /ni na voljo/],
    [504, 'PREPARATION_TIMEOUT', /predolgo/], [500, 'INTERNAL_ERROR', /ni na voljo/],
  ] as const) {
    await assert.rejects(requestPreparation('https://host', input, undefined,
      respond({error: {code, message: 'walkie-test-secret-007'}}, status)), error => {
      assert.ok(error instanceof PreparationClientError); assert.match(error.message, expected);
      assert.ok(!error.message.includes('walkie-test-secret-007')); return true;
    });
  }
  await assert.rejects(requestPreparation('https://host', input, undefined, async () => {throw new TypeError('walkie-test-secret-007');}), /Povezave ni mogoče vzpostaviti/);
});

test('007 T7 Retry-After is bounded numeric guidance with a safe default', async () => {
  for (const [header, expected] of [['2', 2], ['999999999999999999999', 86400], ['-1', 60], ['private', 60], ['', 60]] as const) {
    await assert.rejects(requestPreparation('https://host', input, undefined,
      respond({error: {code: 'PREPARATION_RATE_LIMITED', message: 'Rate limit'}}, 429, {'Retry-After': header})), error => {
      assert.ok(error instanceof PreparationClientError); assert.equal(error.retryAfterSeconds, expected); return true;
    });
  }
});

test('007 T4 rejects malformed JSON, oversized UTF-8 success and unknown error payload safely', async () => {
  for (const response of [new Response('invalid'), new Response('č'.repeat(16385)), Response.json({secret: 'walkie-test-secret-007'}, {status: 502})]) {
    await assert.rejects(requestPreparation('https://host', input, undefined, async () => response), error => {
      assert.ok(error instanceof PreparationClientError); assert.ok(!error.message.includes('walkie-test-secret-007')); return true;
    });
  }
});

for (const stage of ['headers', 'body'] as const) {
  test(`007 T6 45s deadline settles stalled ${stage} even when transport ignores abort`, async context => {
    context.mock.timers.enable({apis: ['setTimeout']});
    let signal: AbortSignal | null | undefined;
    const fetcher: typeof fetch = async (_url, options) => {
      signal = options?.signal;
      if (stage === 'headers') return new Promise<Response>(() => {});
      return {text: async () => new Promise<string>(() => {})} as Response;
    };
    const rejected = assert.rejects(requestPreparation('https://host', input, undefined, fetcher), /predolgo/);
    await Promise.resolve(); context.mock.timers.tick(44999); assert.equal(signal?.aborted, false);
    context.mock.timers.tick(1); await rejected; assert.equal(signal?.aborted, true);
  });
}

test('007 T10 cancellation settles immediately and pre-aborted requests do not dispatch', async () => {
  const controller = new AbortController(); let calls = 0; let signal: AbortSignal | null | undefined;
  const fetcher: typeof fetch = async (_url, options) => {calls++; signal = options?.signal; return new Promise<Response>(() => {});};
  const pending = assert.rejects(requestPreparation('https://host', input, controller.signal, fetcher), /preklicana/);
  controller.abort(); await pending; assert.equal(signal?.aborted, true); assert.equal(calls, 1);
  await assert.rejects(requestPreparation('https://host', input, controller.signal, fetcher), /preklicana/);
  assert.equal(calls, 1);
});

test('007 T6 clears deadline timers on success and failure', async context => {
  context.mock.timers.enable({apis: ['setTimeout']});
  const signals: AbortSignal[] = [];
  for (const ok of [true, false]) {
    const fetcher: typeof fetch = async (_url, options) => {signals.push(options!.signal!); return ok ? Response.json(preparationFixture()) : new Response('invalid');};
    if (ok) await requestPreparation('https://host', input, undefined, fetcher);
    else await assert.rejects(requestPreparation('https://host', input, undefined, fetcher));
  }
  context.mock.timers.tick(45000); assert.ok(signals.every(signal => !signal.aborted));
});
