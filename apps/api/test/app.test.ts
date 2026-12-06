import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { HikePlanResponseSchema } from '@walkie/shared';
import { createApp as realApp } from '../src/app';
import { createWeather, createPois } from '../src/enrichment';
const offline: typeof fetch = async () => { throw new Error('Mock upstream unavailable'); };
const createApp = (route?: Parameters<typeof realApp>[0]) => realApp(route, createWeather(offline), createPois(offline));
import { createMockPlan } from '../src/fixture';
import { RoutingError } from '../src/routing/ors';
const route = async (input: Parameters<typeof createMockPlan>[0]) => createMockPlan(input).route;
const input = {start:{latitude:46.53,longitude:15.6},end:{latitude:46.52,longitude:15.59},date:'2026-11-05'};
test('health returns the documented response', async () => { const result = await request(createApp()).get('/api/health').expect(200); assert.deepEqual(result.body,{status:'ok'}); });
test('injected route matches the shared contract', async () => {
  const result = await request(createApp(route)).post('/api/hikes/plan').send(input).expect(200);
  assert.equal(result.headers['x-walkie-data-source'],undefined);
  const plan = HikePlanResponseSchema.parse(result.body);
  assert.deepEqual(plan.route.geometry.coordinates,[[15.6,46.53],[15.59,46.52]]);
  assert.deepEqual(plan.weather,{status:'unavailable',samples:[]});
  assert.deepEqual(plan.pointsOfInterest,{status:'unavailable',items:[]});
});
test('invalid requests return a consistent 400', async () => {
  for (const body of [{}, {...input,date:'2026-02-30'}, {...input,end:input.start}, {...input,start:{latitude:91,longitude:15}}, {...input,date:5}]) {
    const result = await request(createApp(route)).post('/api/hikes/plan').send(body).expect(400);
    assert.equal(result.body.error.code,'INVALID_REQUEST');
  }
});
test('malformed JSON and oversized bodies are handled', async () => {
  for (const [body,status] of [['{',400], [JSON.stringify({value:'x'.repeat(20000)}),413]] as const) {
    const result = await request(createApp()).post('/api/hikes/plan').set('Content-Type','application/json').send(body).expect(status);
    assert.equal(result.body.error.code,'INVALID_REQUEST');
  }
});
test('routing errors and unexpected errors use safe envelopes', async () => {
  for (const [error, status, code] of [
    [new RoutingError('ROUTE_NOT_FOUND'),404,'ROUTE_NOT_FOUND'],
    [new RoutingError('ROUTING_UNAVAILABLE'),503,'ROUTING_UNAVAILABLE'],
    [new Error('secret'),500,'INTERNAL_ERROR'],
  ] as const) {
    const result = await request(createApp(async () => {throw error;})).post('/api/hikes/plan').send(input).expect(status);
    assert.equal(result.body.error.code,code);
    assert.ok(!JSON.stringify(result.body).includes('secret'));
  }
});
test('invalid input never calls provider', async () => {
  await request(createApp(async () => {throw new Error('must not call');})).post('/api/hikes/plan').send({}).expect(400);
});
test('unknown endpoints use JSON errors', async () => { const result = await request(createApp()).get('/missing').expect(404); assert.equal(result.body.error.code,'INVALID_REQUEST'); });

test('planning diagnostics correlate success and failure without logging request or provider bodies', async context => {
  const logs: unknown[][] = [];
  context.mock.method(console, 'info', (...values: unknown[]) => { logs.push(values); });
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    for (const [router, status] of [[route, 200], [async () => {throw new Error('private-provider-body');}, 500]] as const) {
      const response = await request(createApp(router)).post('/api/hikes/plan').send(input).expect(status);
      const requestId = response.headers['x-walkie-request-id'];
      assert.match(requestId, /^[\da-f-]{36}$/);
      const fields = logs.at(-1)?.[1] as Record<string, unknown>;
      assert.deepEqual(Object.keys(fields).sort(), ['elapsedMs', 'requestId', 'status']);
      assert.equal(fields.requestId, requestId);
      assert.equal(fields.status, status);
      assert.ok(Number(fields.elapsedMs) >= 0);
    }
    assert.ok(!JSON.stringify(logs).includes('private-provider-body'));
    assert.ok(!JSON.stringify(logs).includes(String(input.start.latitude)));
  } finally {if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous;}
});
