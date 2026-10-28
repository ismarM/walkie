import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { HikePlanResponseSchema } from '@walkie/shared';
import { createApp } from '../src/app';
const input = {start:{latitude:46.53,longitude:15.6},end:{latitude:46.52,longitude:15.59},date:'2026-11-05'};
test('health returns the documented response', async () => { const result = await request(createApp()).get('/api/health').expect(200); assert.deepEqual(result.body,{status:'ok'}); });
test('development plan is labeled and matches the shared contract', async () => {
  const result = await request(createApp('development')).post('/api/hikes/plan').send(input).expect(200);
  assert.equal(result.headers['x-walkie-data-source'],'development-mock');
  const plan = HikePlanResponseSchema.parse(result.body);
  assert.deepEqual(plan.route.geometry.coordinates,[[15.6,46.53],[15.59,46.52]]);
  assert.deepEqual(plan.weather,{status:'unavailable',samples:[]});
  assert.deepEqual(plan.pointsOfInterest,{status:'unavailable',items:[]});
});
test('invalid requests return a consistent 400', async () => {
  for (const body of [{}, {...input,date:'2026-02-30'}, {...input,end:input.start}, {...input,start:{latitude:91,longitude:15}}, {...input,date:5}]) {
    const result = await request(createApp('development')).post('/api/hikes/plan').send(body).expect(400);
    assert.equal(result.body.error.code,'INVALID_REQUEST');
  }
});
test('malformed JSON and oversized bodies are handled', async () => {
  for (const [body,status] of [['{',400], [JSON.stringify({value:'x'.repeat(20000)}),413]] as const) {
    const result = await request(createApp()).post('/api/hikes/plan').set('Content-Type','application/json').send(body).expect(status);
    assert.equal(result.body.error.code,'INVALID_REQUEST');
  }
});
test('mock is disabled outside development', async () => {
  for (const environment of ['production','test','staging']) {
    const result = await request(createApp(environment)).post('/api/hikes/plan').send(input).expect(503);
    assert.equal(result.body.error.code,'ROUTING_UNAVAILABLE'); assert.equal(result.headers['x-walkie-data-source'],undefined);
  }
});
test('unknown endpoints use JSON errors', async () => { const result = await request(createApp()).get('/missing').expect(404); assert.equal(result.body.error.code,'INVALID_REQUEST'); });
