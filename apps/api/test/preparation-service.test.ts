import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PreparationDto, PreparationResponseSchema } from '@walkie/shared';
import { createApp } from '../src/app';
import { createPreparationContext, serializeBoundedJson } from '../src/preparation/context';
import { generateMockPreparation } from '../src/preparation/mock';
import { createPreparationService, createPreparationUsageGuard, PreparationError } from '../src/preparation/service';
import { RoutingError } from '../src/routing/ors';
import { preparationRequest, planningResult, now, poi, forecast, deepFreeze } from './preparation-fixtures';

const mockEnv = {PREPARATION_MODE: 'mock', NODE_ENV: 'test'};
type Options = NonNullable<Parameters<typeof createPreparationService>[3]>;
function harness(options: Options = {}, plan = planningResult()) {
  const calls: string[] = [];
  const route = async () => {calls.push('route'); return plan.route;};
  const weather = async () => {calls.push('weather'); return plan.weather;};
  const pois = async () => {calls.push('pois'); return plan.pointsOfInterest;};
  const config = {env: mockEnv, clock: () => now, reserve: createPreparationUsageGuard(), ...options};
  return {calls, service: createPreparationService(route, weather, pois, config),
    app: createApp(route, weather, pois, config)};
}
const errorCode = (status: number, code: string) => (error: unknown) => {
  assert.ok(error instanceof PreparationError);
  assert.equal(error.status, status); assert.equal(error.code, code);
  assert.ok(!error.message.includes('synthetic-private-key'));
  return true;
};

test('T4 mock JSON is deterministic, Slovenian, validated and based on actual context without network or key access', async () => {
  const context = createPreparationContext(preparationRequest(), planningResult(), now);
  deepFreeze(context);
  const originalFetch = globalThis.fetch;
  let network = 0;
  globalThis.fetch = async () => {network++; throw Error('No network allowed');};
  try {
    const json = await generateMockPreparation(context);
    assert.equal(json, await generateMockPreparation(context));
    const dto = PreparationDto.fromJson(json);
    assert.ok(dto instanceof PreparationDto);
    assert.equal(dto.suggestions.summary, 'Demonstracijski predlog za 2026-11-12: načrtovana pot meri 5,2 km, predvidena hoja traja 2 h 0 min.');
    assert.deepEqual(dto.suggestions.weatherConsiderations, []);
    assert.deepEqual(dto.suggestions.poiSuggestions, []);
    assert.match(dto.suggestions.limitations[0]!, /sintetičen/);
    const changed = structuredClone(context);
    changed.route.durationSeconds = 3600; changed.route.distanceMeters = 1000;
    changed.preferences = {experience: 'beginner', availableMinutes: 90};
    const other = PreparationDto.fromJson(await generateMockPreparation(changed)).suggestions;
    assert.match(other.summary, /1,0 km.*1 h 0 min/); assert.match(other.tips[0]!, /1 h 30 min/);
    assert.match(other.tips[1]!, /začetnik/);
    assert.equal(network, 0);
    await assert.rejects(generateMockPreparation({...context, source: 'mistral'}));
  } finally {globalThis.fetch = originalFetch;}
});

test('T1/T5 HTTP success owns synthetic provenance, exact facts, notices and correlation; plan is unchanged', async () => {
  const plan = planningResult(); deepFreeze(plan);
  const h = harness({}, plan);
  const response = await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
  const result = PreparationResponseSchema.parse(response.body);
  assert.equal(result.source, 'mock'); assert.equal(result.requestId, 'preparation_1');
  assert.deepEqual(result.context.route, {distanceMeters: 5200, durationSeconds: 7200, elevationGainMeters: null});
  assert.deepEqual(result.noticeCodes, ['WEATHER_UNAVAILABLE', 'POIS_UNAVAILABLE', 'ELEVATION_UNAVAILABLE']);
  assert.deepEqual(h.calls, ['route', 'weather', 'pois']);
  assert.equal(result.context.hike.date, '2026-11-12');
  assert.equal('geometry' in result.context.route, false);
  const original = await request(h.app).post('/api/hikes/plan').send(preparationRequest().hike).expect(200);
  assert.deepEqual(original.body, plan);
  assert.equal('source' in original.body, false);
});

for (const env of [{}, {NODE_ENV: 'test'}, {PREPARATION_MODE: 'disabled'},
  {PREPARATION_MODE: 'unknown', NODE_ENV: 'test'},
  ...[undefined, 'production', 'staging', 'Development', ''].map(NODE_ENV => ({PREPARATION_MODE: 'mock', NODE_ENV})),
  ...[undefined, '', ' ', 'synthetic-private-key'].map(MISTRAL_API_KEY => ({PREPARATION_MODE: 'mistral', NODE_ENV: 'test', MISTRAL_API_KEY})),
  {NODE_ENV: 'test', MISTRAL_API_KEY: 'synthetic-private-key'},
]) {
  test(`T8 safe configuration rejection: ${JSON.stringify({...env, ...('MISTRAL_API_KEY' in env ? {MISTRAL_API_KEY: '[synthetic]'} : {})})}`, async () => {
    const h = harness({env});
    const result = await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(503);
    assert.equal(result.body.error.code, 'PREPARATION_UNAVAILABLE');
    assert.ok(!JSON.stringify(result.body).includes('synthetic-private-key'));
    assert.deepEqual(h.calls, []);
    await request(h.app).post('/api/hikes/plan').send(preparationRequest().hike).expect(200);
  });
}

test('T8 exact development and test allowlist, mock never reads Mistral credentials', async () => {
  for (const NODE_ENV of ['development', 'test']) {
    const env = {PREPARATION_MODE: 'mock', NODE_ENV,
      get MISTRAL_API_KEY(): string {throw Error('Key must not be accessed');}};
    const result = await harness({env}).service(preparationRequest());
    assert.equal(result.source, 'mock');
  }
});

test('T1 request schema rejects client facts, provider selection and invalid inputs before retrieval', async () => {
  const body = preparationRequest(); const h = harness();
  for (const invalid of [{}, {...body, route: {}}, {...body, weather: {}}, {...body, pointsOfInterest: {}},
    {...body, source: 'mistral'}, {...body, mode: 'mock'}, {...body, model: 'x'},
    {...body, hike: {...body.hike, end: body.hike.start}}, {...body, hike: {...body.hike, date: '2026-02-30'}},
    {...body, preferences: {experience: 'unknown', availableMinutes: 1}},
    {...body, preferences: {experience: null, availableMinutes: '1'}},
    {...body, hike: {...body.hike, start: {latitude: 91, longitude: 15}}}]) {
    const result = await request(h.app).post('/api/hikes/preparation').send(invalid).expect(400);
    assert.equal(result.body.error.code, 'INVALID_REQUEST');
  }
  assert.deepEqual(h.calls, []);
});

test('T1 raw UTF-8 2 KiB request cap accepts boundary, rejects +1 before retrieval; plan keeps 16 KiB parser', async () => {
  const h = harness(); const json = JSON.stringify(preparationRequest());
  const boundary = json + ' '.repeat(2048 - Buffer.byteLength(json));
  await request(h.app).post('/api/hikes/preparation').set('Content-Type', 'application/json').send(boundary).expect(200);
  const count = h.calls.length;
  for (const body of [boundary + ' ', json + 'č'.repeat(1000), '{', 'null']) {
    const response = await request(h.app).post('/api/hikes/preparation').set('Content-Type', 'application/json')
      .send(body).expect(body === '{' || body === 'null' ? 400 : 413);
    assert.equal(response.body.error.code, 'INVALID_REQUEST');
  }
  assert.equal(h.calls.length, count);
  const planJson = JSON.stringify(preparationRequest().hike);
  await request(h.app).post('/api/hikes/plan').set('Content-Type', 'application/json').send(planJson + ' '.repeat(3000)).expect(200);
});

test('T1 invalid and disabled requests do not reserve attempts; valid failures do, with slot recovery', async () => {
  let reservations = 0;
  const reserve = () => {reservations++; return () => {};};
  const h = harness({reserve});
  await assert.rejects(h.service({}), errorCode(400, 'INVALID_REQUEST'));
  await assert.rejects(harness({env: {}, reserve}).service(preparationRequest()), errorCode(503, 'PREPARATION_UNAVAILABLE'));
  assert.equal(reservations, 0);
  await h.service(preparationRequest()); assert.equal(reservations, 1);
});

test('T1 routing failure, malformed normalized route and context fail safely before generation', async () => {
  let generated = 0;
  for (const route of [async () => {throw new RoutingError('ROUTE_NOT_FOUND');},
    async () => {throw Error('synthetic-private-key');},
    async () => ({...planningResult().route, distanceMeters: NaN})]) {
    const service = createPreparationService(route, async () => {throw Error('must not enrich');}, async () => {throw Error('must not enrich');},
      {env: mockEnv, clock: () => now, reserve: createPreparationUsageGuard(), generate: async () => {generated++; return '{}';}});
    await assert.rejects(service(preparationRequest()), errorCode(503, 'PREPARATION_UNAVAILABLE'));
  }
  const badPlan = planningResult(); badPlan.weather = {status: 'available', samples: [forecast(), forecast()]};
  await assert.rejects(harness({generate: async () => {generated++; return '{}';}}, badPlan).service(preparationRequest()), errorCode(503, 'PREPARATION_UNAVAILABLE'));
  assert.equal(generated, 0);
});

test('T1 routing precedes parallel enrichment; independent failures retain the successful section', async () => {
  for (const failed of ['weather', 'pois']) {
    const events: string[] = []; let release!: () => void;
    const both = new Promise<void>(resolve => {release = resolve;});
    const service = createPreparationService(async () => {events.push('route'); return planningResult().route;},
      async () => {events.push('weather'); await both; if (failed === 'weather') throw Error('synthetic-private-key'); return {status: 'available', samples: [forecast()]};},
      async () => {events.push('pois'); release(); if (failed === 'pois') throw Error('synthetic-private-key'); return {status: 'available', items: [poi(1)]};},
      {env: mockEnv, clock: () => now, reserve: createPreparationUsageGuard()});
    const result = await service(preparationRequest());
    assert.deepEqual(events, ['route', 'weather', 'pois']);
    assert.equal(result.context.weather.status, failed === 'weather' ? 'unavailable' : 'available');
    assert.equal(result.context.pointsOfInterest.status, failed === 'pois' ? 'unavailable' : 'available');
    assert.equal(result.suggestions.weatherConsiderations.length, failed === 'weather' ? 0 : 1);
    assert.equal(result.suggestions.poiSuggestions.length, failed === 'pois' ? 0 : 1);
  }
});

for (const violation of ['json', 'fences', 'extra', 'unknown-poi', 'duplicate-poi', 'weather', 'blank', 'too-long', 'provenance']) {
  test(`T4/T5 DTO and contextual rejection: ${violation}`, async () => {
    const plan = planningResult(); plan.pointsOfInterest = {status: 'available', items: [poi(1)]};
    const h = harness({generate: async context => {
      if (violation === 'json') return '{';
      const suggestions = JSON.parse(await generateMockPreparation(context));
      if (violation === 'fences') return '```json\n' + JSON.stringify(suggestions) + '\n```';
      if (violation === 'extra') suggestions.extra = 'synthetic-private-key';
      if (violation === 'provenance') suggestions.source = 'mistral';
      if (violation === 'unknown-poi') suggestions.poiSuggestions[0].poiId = 'osm-node-999';
      if (violation === 'duplicate-poi') suggestions.poiSuggestions.push({...suggestions.poiSuggestions[0]});
      if (violation === 'weather') suggestions.weatherConsiderations = ['Izmišljena napoved'];
      if (violation === 'blank') suggestions.summary = ' ';
      if (violation === 'too-long') suggestions.summary = 'x'.repeat(481);
      return JSON.stringify(suggestions);
    }}, plan);
    const result = await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(502);
    assert.equal(result.body.error.code, 'PREPARATION_INVALID_RESPONSE');
    assert.ok(!JSON.stringify(result.body).includes('synthetic-private-key'));
    await request(h.app).post('/api/hikes/plan').send(preparationRequest().hike).expect(200);
  });
}

test('T4 model content 16 KiB boundary and +1 use UTF-8 bytes, not Content-Length or character count', async () => {
  for (const extra of [0, 1]) {
    const h = harness({generate: async context => {
      const json = await generateMockPreparation(context);
      return json + ' '.repeat(16384 - Buffer.byteLength(json) + extra);
    }});
    await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(extra ? 502 : 200);
  }
  const h = harness({generate: async () => JSON.stringify({summary: 'č'.repeat(9000)})});
  await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(502);
  // Defensive final-envelope guard; valid bounded fields ordinarily fit below this cap.
  assert.equal(Buffer.byteLength(serializeBoundedJson('č'.repeat(16383), 32768)), 32768);
  assert.throws(() => serializeBoundedJson('č'.repeat(16384), 32768));
});

test('T8 provider exception is safe 503 and never switches to the default mock', async () => {
  const h = harness({generate: async () => {throw Error('synthetic-private-key');}});
  const response = await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(503);
  assert.deepEqual(response.body, {error: {code: 'PREPARATION_UNAVAILABLE', message: 'Preparation could not be generated.'}});
});

test('T8 route deadline blocks later stages, enrichment deadline yields unavailable, generation deadline aborts', async () => {
  const never = () => new Promise<never>(() => {});
  const config = {env: mockEnv, clock: () => now, reserve: createPreparationUsageGuard(), deadlines: {route: 5, enrichment: 5, generation: 5, overall: 100}};
  let calls = 0;
  await assert.rejects(createPreparationService(never, async () => {calls++; return planningResult().weather;},
    async () => {calls++; return planningResult().pointsOfInterest;}, config)(preparationRequest()), errorCode(503, 'PREPARATION_UNAVAILABLE'));
  assert.equal(calls, 0);
  const result = await createPreparationService(async () => planningResult().route, never, never, config)(preparationRequest());
  assert.equal(result.context.weather.status, 'unavailable'); assert.equal(result.context.pointsOfInterest.status, 'unavailable');
  let signal: AbortSignal | undefined;
  await assert.rejects(harness({...config, generate: async (_context, current) => {signal = current; return never();}}).service(preparationRequest()), errorCode(504, 'PREPARATION_TIMEOUT'));
  assert.equal(signal?.aborted, true);
});

test('T8 overall deadline settles ignoring abort, prevents late generation and releases reservation', async () => {
  let finish!: (value: ReturnType<typeof planningResult>['route']) => void;
  let generated = 0;
  const reserve = createPreparationUsageGuard();
  const service = createPreparationService(() => new Promise(resolve => {finish = resolve;}),
    async () => planningResult().weather, async () => planningResult().pointsOfInterest,
    {env: mockEnv, clock: () => now, reserve, deadlines: {overall: 5, route: 100}, generate: async () => {generated++; return '{}';}});
  await assert.rejects(service(preparationRequest()), errorCode(504, 'PREPARATION_TIMEOUT'));
  finish(planningResult().route);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(generated, 0);
  await harness({reserve}).service(preparationRequest());
});

test('T8 overall expiry during enrichment cannot initiate generation', async () => {
  let generated = 0;
  const never = () => new Promise<never>(() => {});
  const service = createPreparationService(async () => planningResult().route, never, never,
    {env: mockEnv, clock: () => now, reserve: createPreparationUsageGuard(), deadlines: {overall: 5, enrichment: 100}, generate: async () => {generated++; return '{}';}});
  await assert.rejects(service(preparationRequest()), errorCode(504, 'PREPARATION_TIMEOUT'));
  assert.equal(generated, 0);
});

test('T8 atomic concurrency, six rolling-minute attempts and Retry-After; failures count and recover', async () => {
  let finish!: () => Promise<void>;
  const h = harness({generate: async context => new Promise(resolve => {finish = async () => resolve(await generateMockPreparation(context));})});
  const pending = h.service(preparationRequest());
  await new Promise(resolve => setImmediate(resolve));
  const denied = await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(429);
  assert.equal(denied.body.error.code, 'PREPARATION_RATE_LIMITED'); assert.equal(denied.headers['retry-after'], '1');
  await finish(); await pending;
  const guard = createPreparationUsageGuard();
  const start = now.getTime();
  for (let i = 0; i < 6; i++) guard(start)();
  assert.throws(() => guard(start + 59999), error => errorCode(429, 'PREPARATION_RATE_LIMITED')(error) && (error as PreparationError).retryAfter === 1);
  guard(start + 60000)();
  const failed = harness({generate: async () => {throw Error('failure');}});
  for (let i = 0; i < 6; i++) await assert.rejects(failed.service(preparationRequest()), errorCode(503, 'PREPARATION_UNAVAILABLE'));
  await assert.rejects(failed.service(preparationRequest()), errorCode(429, 'PREPARATION_RATE_LIMITED'));
});

test('T8 100 attempts per UTC day and reset at midnight, separate from rolling window', () => {
  const guard = createPreparationUsageGuard();
  const start = Date.parse('2026-11-09T00:00:00Z');
  for (let i = 0; i < 100; i++) guard(start + i * 60000)();
  assert.throws(() => guard(start + 100 * 60000), error =>
    errorCode(429, 'PREPARATION_RATE_LIMITED')(error) && (error as PreparationError).retryAfter === 80400);
  guard(start + 86400000)();
});

test('T8 default generation deadline is exactly 20 seconds and aborts even an uncooperative generator', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  let started!: () => void;
  const ready = new Promise<void>(resolve => {started = resolve;});
  let signal!: AbortSignal;
  const h = harness({generate: async (_context, current) => {signal = current; started(); return new Promise(() => {});}});
  let settled = false;
  const pending = h.service(preparationRequest());
  const rejected = assert.rejects(pending, errorCode(504, 'PREPARATION_TIMEOUT')).then(() => {settled = true;});
  await ready;
  t.mock.timers.tick(19999); await Promise.resolve(); assert.equal(settled, false); assert.equal(signal.aborted, false);
  t.mock.timers.tick(1); await rejected; assert.equal(signal.aborted, true);
});

test('T8 default overall deadline is exactly 40 seconds across stages and emits safe HTTP 504', async t => {
  // Deliberately extend the route-stage test deadline to isolate the overall cap.
  t.mock.timers.enable({apis: ['setTimeout']});
  let started!: () => void;
  const ready = new Promise<void>(resolve => {started = resolve;});
  let generated = 0;
  const service = createPreparationService(async () => {started(); return new Promise(() => {});},
    async () => planningResult().weather, async () => planningResult().pointsOfInterest,
    {env: mockEnv, clock: () => now, reserve: createPreparationUsageGuard(), deadlines: {route: 60000}, generate: async () => {generated++; return '{}';}});
  let settled = false;
  const rejected = assert.rejects(service(preparationRequest()), errorCode(504, 'PREPARATION_TIMEOUT')).then(() => {settled = true;});
  await ready;
  t.mock.timers.tick(39999); await Promise.resolve(); assert.equal(settled, false);
  t.mock.timers.tick(1); await rejected; assert.equal(generated, 0);
  t.mock.timers.reset();
  const h = harness({deadlines: {generation: 5}, generate: async () => new Promise(() => {})});
  const result = await request(h.app).post('/api/hikes/preparation').send(preparationRequest()).expect(504);
  assert.deepEqual(result.body, {error: {code: 'PREPARATION_TIMEOUT', message: 'Preparation could not be generated.'}});
});

test('T8 process guard is shared across service instances and retrieval failures consume attempts', async () => {
  let started!: () => void;
  const ready = new Promise<void>(resolve => {started = resolve;});
  let finish!: () => void;
  const blocked = new Promise<void>(resolve => {finish = resolve;});
  const config = {env: mockEnv, clock: () => now};
  const first = createPreparationService(async () => {started(); await blocked; throw Error('synthetic-private-key');},
    async () => planningResult().weather, async () => planningResult().pointsOfInterest, config);
  const second = createPreparationService(async () => {throw Error('synthetic-private-key');},
    async () => planningResult().weather, async () => planningResult().pointsOfInterest, config);
  const pending = assert.rejects(first(preparationRequest()), errorCode(503, 'PREPARATION_UNAVAILABLE'));
  await ready;
  await assert.rejects(second(preparationRequest()), errorCode(429, 'PREPARATION_RATE_LIMITED'));
  finish(); await pending;
  for (let i = 0; i < 5; i++) await assert.rejects(second(preparationRequest()), errorCode(503, 'PREPARATION_UNAVAILABLE'));
  await assert.rejects(second(preparationRequest()), errorCode(429, 'PREPARATION_RATE_LIMITED'));
});

test('T11 complete service performs zero LLM network calls and logs no credentials on success or failure', async t => {
  let network = 0;
  const logs: unknown[][] = [];
  t.mock.method(globalThis, 'fetch', async () => {network++; throw Error('Unexpected network');});
  for (const method of ['log', 'warn', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => {logs.push(args);});
  const env = {...mockEnv, MISTRAL_API_KEY: 'synthetic-private-key'};
  const success = await request(harness({env}).app).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
  assert.equal(success.body.source, 'mock');
  assert.equal(JSON.stringify(success.body).includes('synthetic-private-key'), false);
  const failed = await request(harness({env, generate: async () => {throw Error('synthetic-private-key');}}).app)
    .post('/api/hikes/preparation').send(preparationRequest()).expect(503);
  assert.equal(JSON.stringify(failed.body).includes('synthetic-private-key'), false);
  assert.equal(network, 0); assert.deepEqual(logs, []);
});

test('T5 mock success preserves all availability combinations, empty POIs and bounded sorted POI references', async () => {
  for (const hasWeather of [false, true]) for (const count of [null, 0, 11]) {
    const plan = planningResult();
    if (hasWeather) plan.weather = {status: 'available', samples: [forecast()]};
    if (count !== null) plan.pointsOfInterest = {status: 'available', items: Array.from({length: count}, (_, i) => poi(11 - i))};
    const result = await harness({}, plan).service(preparationRequest());
    assert.equal(result.context.weather.status, hasWeather ? 'available' : 'unavailable');
    assert.deepEqual(result.suggestions.poiSuggestions.map(item => item.poiId), count ? ['osm-node-1', 'osm-node-10', 'osm-node-11'] : []);
    assert.equal(result.context.pointsOfInterest.omittedCount, count ? 1 : 0);
    assert.deepEqual(result.noticeCodes, [
      ...(!hasWeather ? ['WEATHER_UNAVAILABLE'] : []),
      ...(count === null ? ['POIS_UNAVAILABLE'] : count === 0 ? ['NO_POIS_FOUND'] : ['POIS_TRUNCATED']),
      'ELEVATION_UNAVAILABLE',
    ]);
    assert.deepEqual(result.context.weather.samples, hasWeather ? [forecast()] : []);
  }
});

test('007 device feedback: synthetic prose never interpolates raw route floating-point values', async () => {
  const context = createPreparationContext(preparationRequest(), planningResult(), now);
  context.route = {distanceMeters: 9876.543210987, durationSeconds: 6789.123456789, elevationGainMeters: 1234.56789};
  context.preferences.availableMinutes = 180;
  const dto = PreparationDto.fromJson(await generateMockPreparation(context));
  assert.equal(dto.suggestions.summary, 'Demonstracijski predlog za 2026-11-12: načrtovana pot meri 9,9 km, predvidena hoja traja 1 h 53 min.');
  assert.equal(dto.suggestions.tips[0], 'Na voljo: 3 h 0 min. Predvidena hoja: 1 h 53 min. Časovna rezerva: 1 h 7 min. Upoštevajte še odmore in morebitne zamude.');
  assert.ok(!JSON.stringify(dto).includes('123456789'));
  assert.equal(context.route.durationSeconds, 6789.123456789);
});

for (const [available, expected] of [
  [70, 'Na voljo: 1 h 10 min. Predvidena hoja: 2 h 10 min. Manjka 1 h 0 min. Izberite krajšo pot ali si zagotovite več časa.'],
  [130, 'Na voljo: 2 h 10 min. Predvidena hoja: 2 h 10 min. Za odmore in morebitne zamude ni časovne rezerve. Izberite krajšo pot ali si zagotovite več časa.'],
  [160, 'Na voljo: 2 h 40 min. Predvidena hoja: 2 h 10 min. Časovna rezerva: 30 min. Upoštevajte še odmore in morebitne zamude.'],
  [null, 'Razpoložljivi čas ni določen. Predvidenemu času hoje dodajte čas za odmore.'],
] as const) {
  test(`007 final feedback: actual mock tip for ${available ?? 'unspecified'} minutes remains valid and handles insufficient time`, async () => {
    const context = createPreparationContext(preparationRequest(), planningResult(), now);
    context.route.durationSeconds = 7800;
    context.preferences.availableMinutes = available;
    const dto = PreparationDto.fromJson(await generateMockPreparation(context));
    assert.equal(dto.suggestions.tips[0], expected);
    if (available !== null && available < 130) {
      assert.ok(!dto.suggestions.tips[0].includes('odmor'));
    }
    assert.equal(context.route.durationSeconds, 7800);
    assert.equal(context.preferences.availableMinutes, available);
  });
}
