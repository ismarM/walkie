import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PreparationDto, PreparationSuggestionsJsonSchema } from '@walkie/shared';
import { createApp } from '../src/app';
import { createPreparationContext, PreparationSizeError, serializeBoundedJson } from '../src/preparation/context';
import { buildPreparationPrompt } from '../src/preparation/prompt';
import { buildMistralRequest, createMistralProvider } from '../src/preparation/provider';
import { createPreparationCooldown, createPreparationUsageGuard, PreparationError } from '../src/preparation/service';
import { preparationRequest, planningResult, now, poi, forecast } from './preparation-fixtures';

// All provider responses and hiking data in this file are synthetic test fixtures.
const key = 'walkie-test-secret-007';
const context = () => createPreparationContext(preparationRequest(), planningResult(), now);
const suggestions = () => ({summary: 'Pripravite se na hojo.', equipment: [{item: 'Obutev', reason: 'Izberite primerno obutev.'}],
  tips: ['Predvidite odmore.'], weatherConsiderations: [], poiSuggestions: [], warnings: [], limitations: ['Stanje poti ni znano.']});
const envelope = (content: unknown = JSON.stringify(suggestions())) => ({model: 'mistral-small-2603',
  choices: [{index: 0, finish_reason: 'stop', message: {role: 'assistant', content}}]});
const response = () => Response.json(envelope());
const signal = () => new AbortController().signal;
const failure = (status: number, code: string, retry?: number) => (error: unknown) => {
  assert.ok(error instanceof PreparationError);
  assert.equal(error.status, status); assert.equal(error.code, code);
  if (retry !== undefined) assert.equal(error.retryAfter, retry);
  assert.ok(!JSON.stringify(error).includes(key)); assert.ok(!error.message.includes(key));
  assert.equal(error.cause, undefined);
  return true;
};
function adapter(fetcher: typeof fetch) {return createMistralProvider({apiKey: key, fetch: fetcher});}
function app(fetcher: typeof fetch, extra: Partial<NonNullable<Parameters<typeof createApp>[3]>> = {}, plan = planningResult()) {
  let retrievals = 0;
  const options = {env: {PREPARATION_MODE: 'mistral', MISTRAL_API_KEY: key},
    clock: () => now, reserve: createPreparationUsageGuard(), cooldown: createPreparationCooldown(),
    mistralGenerate: adapter(fetcher), ...extra};
  return {options, retrievals: () => retrievals, instance: createApp(async () => {retrievals++; return plan.route;},
    async () => plan.weather, async () => plan.pointsOfInterest, options)};
}

test('T3 fixed EU request, versioned model, auth header only, dynamic messages and exact strict schema; one call', async () => {
  let calls = 0;
  const generate = adapter(async (url, init) => {
    calls++;
    assert.equal(url, 'https://api.eu.mistral.ai/v1/chat/completions');
    assert.equal(init?.method, 'POST'); assert.equal(init?.redirect, 'error');
    assert.deepEqual(init?.headers, {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'});
    const wire = JSON.parse(String(init?.body));
    assert.deepEqual(wire, {model: 'mistral-small-2603', messages: buildPreparationPrompt(context()).messages,
      response_format: {type: 'json_schema', json_schema: {name: 'hiking_preparation', strict: true, schema: PreparationSuggestionsJsonSchema}},
      stream: false, n: 1, max_tokens: 4096, service_tier: 'standard_only', reasoning_effort: 'none', temperature: 0});
    assert.equal(String(init?.body).includes(key), false);
    assert.equal(String(init?.body).includes('geometry'), false);
    assert.equal(String(init?.body).includes('preparation_1'), false);
    assert.ok(Buffer.byteLength(String(init?.body)) <= 24 * 1024);
    return response();
  });
  const json = await generate(context(), signal());
  assert.ok(PreparationDto.fromJson(json) instanceof PreparationDto);
  assert.deepEqual(JSON.parse(json), suggestions()); assert.equal(calls, 1);
  const changed = context(); changed.route.distanceMeters = 9000;
  assert.equal(JSON.parse(JSON.parse(buildMistralRequest(changed)).messages[1].content).route.distanceMeters, 9000);
});

test('T3 missing/blank key and invalid input make zero HTTP calls; maximal escaped context stays bounded', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {calls++; return response();};
  for (const apiKey of [undefined, '', ' ']) {
    await assert.rejects(createMistralProvider({apiKey, fetch: fetcher})(context(), signal()), failure(503, 'PREPARATION_UNAVAILABLE'));
  }
  const invalid = context(); invalid.route.distanceMeters = -1;
  await assert.rejects(adapter(fetcher)(invalid, signal()));
  const large = context(); large.pointsOfInterest = {status: 'available', omittedCount: 0,
    items: Array.from({length: 10}, (_, i) => ({id: `osm-node-${i + 1}`, type: 'mountain_hut', name: '\u0000'.repeat(120)}))};
  const wire = buildMistralRequest(large);
  assert.ok(Buffer.byteLength(wire) <= 24576);
  // Exercise exact byte boundaries independently; valid bounded context need not exceed the cap.
  assert.equal(Buffer.byteLength(serializeBoundedJson('č'.repeat(12287), 24576)), 24576);
  assert.throws(() => serializeBoundedJson('č'.repeat(12287) + 'a', 24576), PreparationSizeError);
  assert.equal(calls, 0);
});

const badEnvelopes: [string, () => unknown][] = [
  ['null', () => null], ['array', () => []], ['missing choices', () => ({})],
  ['zero choices', () => ({...envelope(), choices: []})],
  ['multiple choices', () => ({...envelope(), choices: [...envelope().choices, ...envelope().choices]})],
  ['wrong model', () => ({...envelope(), model: 'mistral-small-latest'})],
  ...['length', 'model_length', 'error', 'tool_calls', 'refusal'].map(reason => [reason, () => {
    const e = envelope(); e.choices[0]!.finish_reason = reason; return e;
  }] as [string, () => unknown]),
  ['wrong index', () => ({...envelope(), choices: [{...envelope().choices[0], index: 1}]})],
  ...[null, '', ' ', [], {}, '```json\n{}\n```', '{', 'null', '[]', '{}', JSON.stringify({...suggestions(), summary: ' '}),
    JSON.stringify({...suggestions(), extra: key}), ' '.repeat(16385)].map((content, i) => [`bad content ${i}`, () => envelope(content)] as [string, () => unknown]),
  ...[{refusal: key}, {tool_calls: [{}]}, {tool_calls: 'bad'}, {function_call: {}}, {role: 'user'}].map((fields, i) =>
    [`bad message ${i}`, () => ({...envelope(), choices: [{index: 0, finish_reason: 'stop', message: {...envelope().choices[0]!.message, ...fields}}]})] as [string, () => unknown]),
];
for (const [name, make] of badEnvelopes) test(`T4 rejects ${name} without retry or fallback`, async () => {
  let calls = 0;
  await assert.rejects(adapter(async () => {calls++; return Response.json(make());})(context(), signal()), failure(502, 'PREPARATION_INVALID_RESPONSE'));
  assert.equal(calls, 1);
});

test('T4 body cap counts actual chunked UTF-8 bytes despite false Content-Length; exact 64 KiB allowed', async () => {
  const base = JSON.stringify(envelope());
  for (const excess of [0, 1]) {
    let canceled = false;
    const bytes = new TextEncoder().encode(base + ' '.repeat(65536 - Buffer.byteLength(base) + excess));
    const body = new ReadableStream<Uint8Array>({start(c) {c.enqueue(bytes.slice(0, 200)); c.enqueue(bytes.slice(200)); if (!excess) c.close();},
      cancel() {canceled = true;}});
    const pending = adapter(async () => new Response(body, {headers: {'Content-Length': '1'}}))(context(), signal());
    if (excess) {await assert.rejects(pending, failure(502, 'PREPARATION_INVALID_RESPONSE')); assert.equal(canceled, true);}
    else assert.deepEqual(JSON.parse(await pending), suggestions());
  }
});

for (const body of ['{', '<html>broken</html>']) test(`T4 malformed upstream JSON ${body}`, async () => {
  await assert.rejects(adapter(async () => new Response(body))(context(), signal()), failure(502, 'PREPARATION_INVALID_RESPONSE'));
});
for (const status of [300, 400, 401, 403, 404, 500, 503]) test(`T6 HTTP ${status} is safe, single attempt, body never read`, async () => {
  let calls = 0; let canceled = false;
  const body = new ReadableStream({pull() {throw Error(key);}, cancel() {canceled = true;}});
  await assert.rejects(adapter(async () => {calls++; return new Response(body, {status});})(context(), signal()), failure(503, 'PREPARATION_UNAVAILABLE'));
  assert.equal(calls, 1); assert.equal(canceled, true);
});
for (const [header, expected] of [[null, 60], ['0', 60], ['-1', 60], ['1.5', 60], ['tomorrow', 60], ['2', 2], ['99999999999999999999999999999999999999', 86400]] as const) {
  test(`T7 provider 429 Retry-After ${header} safely maps to ${expected}`, async () => {
    let calls = 0;
    await assert.rejects(adapter(async () => {calls++; return new Response(key, {status: 429, headers: header === null ? {} : {'Retry-After': header}});})(context(), signal()),
      failure(429, 'PREPARATION_RATE_LIMITED', expected));
    assert.equal(calls, 1);
  });
}

test('T6 network and body transport failures are safe unavailable errors', async () => {
  for (const fetcher of [async () => {throw Error(key);}, async () => new Response(new ReadableStream({start(c) {c.error(Error(key));}}))]) {
    await assert.rejects(adapter(fetcher)(context(), signal()), failure(503, 'PREPARATION_UNAVAILABLE'));
  }
});
for (const stage of ['headers', 'body'] as const) test(`T6 exact 20s ${stage} deadline aborts and settles even without fetch cancellation`, async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  let calls = 0; let upstream!: AbortSignal; let canceled = false;
  let finish!: (value: Response) => void;
  const generate = adapter(async (_url, init) => {
    calls++; upstream = init!.signal!;
    if (stage === 'headers') return new Promise<Response>(resolve => {finish = resolve;});
    return new Response(new ReadableStream({cancel() {canceled = true;}}));
  });
  let settled = false;
  const pending = generate(context(), signal());
  const rejected = assert.rejects(pending, failure(504, 'PREPARATION_TIMEOUT')).then(() => {settled = true;});
  // Drain fetch/body startup before advancing the controlled timer.
  for (let i = 0; i < 5; i++) await Promise.resolve();
  t.mock.timers.tick(19999); await Promise.resolve(); assert.equal(settled, false); assert.equal(upstream.aborted, false);
  t.mock.timers.tick(1); await rejected; assert.equal(upstream.aborted, true); assert.equal(calls, 1);
  if (stage === 'body') assert.equal(canceled, true);
  else {finish(response()); await Promise.resolve(); assert.equal(calls, 1);}
});

test('T6 already aborted and caller cancellation never trigger another request', async () => {
  let calls = 0; const controller = new AbortController(); controller.abort();
  await assert.rejects(adapter(async () => {calls++; return response();})(context(), controller.signal), failure(504, 'PREPARATION_TIMEOUT'));
  assert.equal(calls, 0);
  const active = new AbortController();
  const pending = adapter(async () => {calls++; return new Promise(() => {});})(context(), active.signal);
  active.abort(); await assert.rejects(pending, failure(504, 'PREPARATION_TIMEOUT')); assert.equal(calls, 1);
});

test('T8 injected Mistral adapter traverses HTTP, DTO and contextual validation; planning never generates', async () => {
  let calls = 0;
  const h = app(async () => {calls++; return response();});
  const result = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
  assert.equal(result.body.source, 'mistral'); assert.deepEqual(result.body.suggestions, suggestions());
  assert.deepEqual(result.body.context.route, {distanceMeters: 5200, durationSeconds: 7200, elevationGainMeters: null});
  await request(h.instance).post('/api/hikes/plan').send(preparationRequest().hike).expect(200);
  assert.equal(calls, 1);
});

test('T5 real adapter service rejects unknown/duplicate POIs and unavailable weather, accepts fresh known POI', async () => {
  const plan = planningResult(); plan.pointsOfInterest = {status: 'available', items: [poi(1)]};
  for (const bad of [{weatherConsiderations: ['Napoved kaže dež.']},
    {poiSuggestions: [{poiId: 'osm-node-2', suggestion: 'Odmor.'}]},
    {poiSuggestions: Array(2).fill({poiId: 'osm-node-1', suggestion: 'Odmor.'})}]) {
    const h = app(async () => Response.json(envelope(JSON.stringify({...suggestions(), ...bad}))), {}, plan);
    await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(502);
  }
  plan.weather = {status: 'available', samples: [forecast()]};
  const valid = {...suggestions(), weatherConsiderations: ['Preverite napoved.'], poiSuggestions: [{poiId: 'osm-node-1', suggestion: 'Razmislite o odmoru.'}]};
  const h = app(async () => Response.json(envelope(JSON.stringify(valid))), {}, plan);
  const result = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
  assert.deepEqual(result.body.suggestions, valid);
});

test('T7 provider cooldown shared across service instances blocks retrieval, then explicit retry recovers', async () => {
  let time = now.getTime(); let calls = 0;
  const first = app(async () => {calls++; return new Response(key, {status: 429, headers: {'Retry-After': '2'}});}, {clock: () => new Date(time)});
  const second = app(async () => {calls++; return response();}, {clock: () => new Date(time), cooldown: first.options.cooldown});
  const result = await request(first.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(429);
  assert.equal(result.headers['retry-after'], '2');
  time += 1001;
  const blocked = await request(second.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(429);
  assert.equal(blocked.headers['retry-after'], '1'); assert.equal(second.retrievals(), 0); assert.equal(calls, 1);
  time += 999;
  await request(second.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
  assert.equal(calls, 2);
});

test('T8/T11 disabled/mock modes never invoke injected real adapter; key or mode alone cannot activate runtime', async () => {
  let calls = 0;
  for (const env of [{MISTRAL_API_KEY: key}, {PREPARATION_MODE: 'disabled', MISTRAL_API_KEY: key},
    {PREPARATION_MODE: 'mock', NODE_ENV: 'test', MISTRAL_API_KEY: key}, {PREPARATION_MODE: 'mistral'},
    {PREPARATION_MODE: 'mistral', MISTRAL_API_KEY: ' '}]) {
    const h = app(async () => {calls++; return response();}, {env});
    await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(env.PREPARATION_MODE === 'mock' ? 200 : 503);
  }
  assert.equal(calls, 0);
});

test('T11 success and failure paths expose no credentials/provider bodies in HTTP or logs; no retries/fallbacks', async t => {
  const logs: unknown[][] = [];
  for (const method of ['log', 'warn', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => {logs.push(args);});
  const cases: [typeof fetch, number][] = [[async () => response(), 200],
    [async () => new Response(key, {status: 401}), 503], [async () => {throw Error(key);}, 503],
    [async () => new Response(key), 502], [async () => new Response(key, {status: 429}), 429]];
  for (const [fetcher, status] of cases) {
    let calls = 0;
    const h = app(async (...args) => {calls++; return fetcher(...args);});
    const result = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(status);
    assert.equal(JSON.stringify(result.body).includes(key), false); assert.equal(calls, 1);
    if (status !== 200) assert.equal(result.body.source, undefined);
  }
  assert.deepEqual(logs, []);
});

test('Step 5 runtime wiring uses backend environment and real adapter only on explicit preparation; planning stays intact', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    calls++;
    assert.equal(url, 'https://api.eu.mistral.ai/v1/chat/completions');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${key}`);
    const wire = JSON.parse(String(init?.body));
    assert.equal(wire.model, 'mistral-small-2603');
    assert.equal(wire.response_format.json_schema.strict, true);
    assert.equal(JSON.parse(wire.messages[1].content).preferences.experience, 'beginner');
    return response();
  });
  const previous = {PREPARATION_MODE: process.env.PREPARATION_MODE, MISTRAL_API_KEY: process.env.MISTRAL_API_KEY};
  try {
    Object.assign(process.env, {PREPARATION_MODE: 'mistral', MISTRAL_API_KEY: key});
    const plan = planningResult(); const before = structuredClone(plan);
    // No env or generator injection: the same composition used by server.ts.
    const instance = createApp(async () => plan.route, async () => plan.weather, async () => plan.pointsOfInterest,
      {clock: () => now, reserve: createPreparationUsageGuard(), cooldown: createPreparationCooldown()});
    assert.equal(calls, 0);
    await request(instance).get('/api/health').expect(200);
    const original = await request(instance).post('/api/hikes/plan').send(preparationRequest().hike).expect(200);
    assert.equal(calls, 0);
    const input = preparationRequest(); input.preferences.experience = 'beginner';
    const result = await request(instance).post('/api/hikes/preparation').send(input).expect(200);
    assert.equal(result.body.source, 'mistral');
    assert.deepEqual(PreparationDto.fromUnknown(result.body.suggestions).toJSON(), suggestions());
    assert.equal(JSON.stringify(result.body).includes(key), false);
    assert.equal(calls, 1);
    assert.deepEqual(original.body, before); assert.deepEqual(plan, before);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

test('Step 5 default wiring rejects missing keys/unknown modes and never contacts Mistral in disabled/mock modes', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {calls++; throw Error('Unexpected provider access');});
  const environments: NodeJS.ProcessEnv[] = [{MISTRAL_API_KEY: key}, {PREPARATION_MODE: 'disabled', MISTRAL_API_KEY: key},
    {PREPARATION_MODE: 'unknown', MISTRAL_API_KEY: key},
    ...[undefined, '', ' '].map(MISTRAL_API_KEY => ({PREPARATION_MODE: 'mistral', MISTRAL_API_KEY})),
    ...['development', 'test', 'production', undefined].map(NODE_ENV => ({PREPARATION_MODE: 'mock', NODE_ENV,
      get MISTRAL_API_KEY(): string {throw Error('Mock must not read credentials');}}))];
  for (const env of environments) {
    const h = app(async () => {throw Error('Unused injected adapter');}, {env, mistralGenerate: undefined});
    const allowedMock = env.PREPARATION_MODE === 'mock' && ['test', 'development'].includes(env.NODE_ENV ?? '');
    const result = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(allowedMock ? 200 : 503);
    assert.equal(result.body.source, allowedMock ? 'mock' : undefined);
    assert.equal(h.retrievals(), allowedMock ? 1 : 0);
  }
  assert.equal(calls, 0);
});

for (const scenario of ['auth', 'rate limit', 'network', 'malformed JSON', 'schema', 'context', 'timeout'] as const) {
  test(`Step 5 default Mistral wiring: safe ${scenario}, no fallback/retry, original plan preserved`, async t => {
    let calls = 0; const logs: unknown[][] = [];
    for (const method of ['log', 'warn', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => {logs.push(args);});
    t.mock.method(globalThis, 'fetch', async () => {
      calls++;
      switch (scenario) {
        case 'auth': return new Response(key, {status: 401});
        case 'rate limit': return new Response(key, {status: 429, headers: {'Retry-After': '2'}});
        case 'network': throw Error(key);
        case 'malformed JSON': return new Response('{');
        case 'schema': return Response.json(envelope(JSON.stringify({...suggestions(), extra: key})));
        case 'context': return Response.json(envelope(JSON.stringify({...suggestions(), weatherConsiderations: ['Dež.']})));
        case 'timeout': return new Promise<Response>(() => {});
      }
    });
    const plan = planningResult(); const before = structuredClone(plan);
    const h = app(async () => {throw Error('Unused injected adapter');}, {mistralGenerate: undefined,
      ...(scenario === 'timeout' ? {deadlines: {generation: 5}} : {})}, plan);
    const original = await request(h.instance).post('/api/hikes/plan').send(preparationRequest().hike).expect(200);
    const [status, code] = scenario === 'rate limit' ? [429, 'PREPARATION_RATE_LIMITED']
      : scenario === 'timeout' ? [504, 'PREPARATION_TIMEOUT']
      : ['malformed JSON', 'schema', 'context'].includes(scenario) ? [502, 'PREPARATION_INVALID_RESPONSE']
      : [503, 'PREPARATION_UNAVAILABLE'];
    const result = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(status as number);
    assert.equal(result.body.error.code, code); assert.equal(result.body.source, undefined);
    assert.equal(JSON.stringify(result.body).includes(key), false);
    assert.equal(calls, 1);
    if (scenario === 'rate limit') {
      assert.equal(result.headers['retry-after'], '2');
      await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(429);
      assert.equal(h.retrievals(), 2); assert.equal(calls, 1);
    }
    const after = await request(h.instance).post('/api/hikes/plan').send(preparationRequest().hike).expect(200);
    assert.deepEqual(original.body, before); assert.deepEqual(after.body, before); assert.deepEqual(plan, before);
    assert.equal(calls, 1); assert.deepEqual(logs, []);
  });
}

test('Step 5 explicit generator injection takes precedence over runtime construction without fetch', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {throw Error('Injected provider must be used');});
  const h = app(async () => {calls++; return response();});
  await request(h.instance).post('/api/hikes/preparation').send({...preparationRequest(), mode: 'mistral'}).expect(400);
  assert.equal(calls, 0); assert.equal(h.retrievals(), 0);
  await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
  assert.equal(calls, 1);
});

test('Step 5 default Mistral wiring rejects invalid input and routing failures before provider access', async t => {
  let calls = 0; let retrievals = 0;
  t.mock.method(globalThis, 'fetch', async () => {calls++; throw Error('Must not generate without valid context');});
  const instance = createApp(async () => {retrievals++; throw Error(key);},
    async () => planningResult().weather, async () => planningResult().pointsOfInterest,
    {env: {PREPARATION_MODE: 'mistral', MISTRAL_API_KEY: key}, reserve: createPreparationUsageGuard()});
  await request(instance).post('/api/hikes/preparation').send({...preparationRequest(), model: 'other'}).expect(400);
  assert.equal(retrievals, 0);
  const result = await request(instance).post('/api/hikes/preparation').send(preparationRequest()).expect(503);
  assert.equal(result.body.error.code, 'PREPARATION_UNAVAILABLE');
  assert.equal(JSON.stringify(result.body).includes(key), false);
  assert.equal(retrievals, 1); assert.equal(calls, 0);
});

test('Phone grounding: mocked Mistral daily-max response preserves spatial samples and explicit time limitation', async () => {
  const plan = planningResult();
  plan.weather = {status: 'available', samples: [forecast(), {...forecast(), latitude: 46.52, temperatureC: 3}]};
  const expected = {...suggestions(),
    weatherConsiderations: ['Dnevna najvišja napoved pri izbranih mestih znaša 8 °C oziroma 3 °C. Preverite uradno napoved.'],
    limitations: ['Vrednosti so dnevne najvišje napovedi; ne opisujejo vremena ob določeni uri pohoda.',
      'Podatki o točkah ob poti niso na voljo.']};
  let calls = 0;
  const h = app(async (_url, init) => {
    calls++;
    const wire = JSON.parse(String(init?.body));
    assert.match(wire.messages[0].content, /Never infer morning, midday, evening, start\/end-of-hike conditions/);
    assert.deepEqual(JSON.parse(wire.messages[1].content).weather, {status: 'available', samples: [
      {latitude: 46.53, longitude: 15.60, date: '2026-11-12', temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12},
      {latitude: 46.52, longitude: 15.60, date: '2026-11-12', temperatureC: 3, precipitationProbability: 30, windSpeedKmh: 12},
    ]});
    return Response.json(envelope(JSON.stringify(expected)));
  }, {}, plan);
  const result = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
  assert.deepEqual(result.body.suggestions, expected);
  assert.deepEqual(result.body.context.weather, plan.weather);
  assert.deepEqual(result.body.noticeCodes, ['POIS_UNAVAILABLE', 'ELEVATION_UNAVAILABLE']);
  assert.equal(result.body.source, 'mistral'); assert.equal(calls, 1);
});

for (const state of ['unavailable', 'empty', 'complete', 'truncated'] as const) {
  test(`Phone grounding: mocked Mistral preserves ${state} POI facts, notices and limitations`, async () => {
    const plan = planningResult();
    if (state !== 'unavailable') plan.pointsOfInterest = {status: 'available',
      items: state === 'empty' ? [] : Array.from({length: state === 'complete' ? 1 : 12}, (_, index) => poi(index + 1))};
    const limitation = state === 'unavailable' ? 'Podatki o točkah ob poti niso na voljo.'
      : state === 'empty' ? 'Poizvedba ni našla ustreznih točk; to ne dokazuje, da jih v naravi ni.'
      : state === 'truncated' ? 'Priprava upošteva 10 od 12 pridobljenih točk; preostali dve nista vključeni v kontekst.'
      : 'Pridobljene točke ne zagotavljajo popolnega pokritja ali dostopa.';
    const expected = {...suggestions(), limitations: [limitation]};
    let calls = 0;
    const h = app(async (_url, init) => {
      calls++;
      const wire = JSON.parse(String(init?.body));
      assert.match(wire.messages[0].content, /Do not describe unavailable POI data as merely limited, partial or incomplete/);
      const contextPois = JSON.parse(wire.messages[1].content).pointsOfInterest;
      assert.equal(contextPois.status, state === 'unavailable' ? 'unavailable' : 'available');
      assert.equal(contextPois.items.length, state === 'truncated' ? 10 : state === 'complete' ? 1 : 0);
      assert.equal(contextPois.omittedCount, state === 'truncated' ? 2 : 0);
      // Also exercise the existing contextual guard against invented POI references.
      return Response.json(envelope(JSON.stringify(calls === 1 ? expected : {...expected,
        poiSuggestions: [{poiId: 'osm-node-999', suggestion: 'Postanek.'}]})));
    }, {}, plan);
    const result = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(200);
    assert.deepEqual(result.body.suggestions, expected);
    assert.deepEqual(result.body.noticeCodes, ['WEATHER_UNAVAILABLE',
      ...(state === 'unavailable' ? ['POIS_UNAVAILABLE'] : state === 'empty' ? ['NO_POIS_FOUND'] : state === 'truncated' ? ['POIS_TRUNCATED'] : []),
      'ELEVATION_UNAVAILABLE']);
    assert.equal(result.body.source, 'mistral'); assert.equal(calls, 1);
    const invalid = await request(h.instance).post('/api/hikes/preparation').send(preparationRequest()).expect(502);
    assert.equal(invalid.body.error.code, 'PREPARATION_INVALID_RESPONSE'); assert.equal(calls, 2);
  });
}
