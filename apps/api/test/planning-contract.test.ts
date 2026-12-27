import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { createApp as realApp } from '../src/app';
import { createWeather, createPois } from '../src/enrichment';
const offline: typeof fetch = async () => { throw new Error('Mock upstream unavailable'); };
const createApp = (route?: Parameters<typeof realApp>[0]) => realApp(route, createWeather(offline), createPois(offline));
import { createRouter } from '../src/routing/ors';
import { requestPlan } from '../../mobile/src/api';

const input = {start:{latitude:46.53,longitude:15.6},end:{latitude:46.52,longitude:15.59},date:'2026-11-09'};
const providerPlan = {type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:[[15.6,46.53,250],[15.595,46.525,330],[15.59,46.52,280]]},properties:{summary:{distance:4321,duration:6789},ascent:80}}]};

test('002 AC2: all invalid boundary requests are rejected before provider access', async () => {
  let calls = 0;
  const app = createApp(async () => { calls++; throw new Error('Provider must not be reached'); });
  const invalid = [null, [], {}, {...input,start:null}, {...input,end:undefined},
    {...input,start:{latitude:'46',longitude:15}}, {...input,start:{latitude:90.01,longitude:0}},
    {...input,end:{latitude:0,longitude:-180.01}}, {...input,end:input.start},
    ...['2026-02-29','2026-04-31','2026-00-10','2026-11-00','2026-1-09','2026-11-09T00:00:00Z'].map(date => ({...input,date}))];
  for (const body of invalid) {
    const response = await request(app).post('/api/hikes/plan').set('Content-Type','application/json').send(JSON.stringify(body)).expect(400);
    assert.deepEqual(Object.keys(response.body),['error']);
    assert.equal(response.body.error.code,'INVALID_REQUEST');
  }
  assert.equal(calls,0);
});

test('002 AC3/5/8: real client -> HTTP -> routing adapter -> mocked provider preserves contract', async () => {
  let calls = 0;
  const app = createApp(createRouter('test-private-key', async (_url, options) => {
    calls++;
    assert.deepEqual(JSON.parse(options!.body as string).coordinates,[[15.6,46.53],[15.59,46.52]]);
    return Response.json(providerPlan);
  }));
  const server = app.listen(0,'127.0.0.1');
  try {
    await new Promise<void>(resolve => server.once('listening',resolve));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const plan = await requestPlan('http://127.0.0.1:' + address.port,input);
    assert.deepEqual(plan,{
      route:{distanceMeters:4321,durationSeconds:6789,elevationGainMeters:80,geometry:{type:'LineString',coordinates:[[15.6,46.53],[15.595,46.525],[15.59,46.52]]}},
      weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[],
      waypointTimeZones:['Europe/Ljubljana','Europe/Ljubljana'], // F5 additive: destination zone per ordered point
    });
    assert.equal(calls,1);
    assert.ok(!JSON.stringify(plan).includes('test-private-key'));
  } finally { await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve())); }
});

test('002 AC6/8: provider failures never return synthetic data, retry, or leak credentials', async () => {
  for (const [status,body,expected] of [
    [404,{error:{code:2009,message:'test-private-key'}},404],
    [404,{error:{code:2010}},404], [404,{},503],
    [401,{error:{code:2009}},503], [403,{},503], [429,{},429], [500,{},503],
    [200,{type:'FeatureCollection',features:[]},503],
  ] as const) {
    let calls = 0;
    const app = createApp(createRouter('test-private-key',async () => {calls++; return Response.json(body,{status});}));
    const response = await request(app).post('/api/hikes/plan').send(input).expect(expected);
    assert.deepEqual(Object.keys(response.body),['error']);
    assert.equal(response.body.error.code,expected === 404 ? 'ROUTE_NOT_FOUND' : expected === 429 ? 'ROUTING_RATE_LIMITED' : 'ROUTING_UNAVAILABLE');
    assert.ok(!JSON.stringify(response.body).includes('test-private-key'));
    assert.equal(calls,1);
  }
});

test('002: missing credentials returns 503 with no upstream call in every environment', async () => {
  const previous = process.env.NODE_ENV;
  try {
    for (const environment of ['development','test','production']) {
      process.env.NODE_ENV = environment;
      let calls = 0;
      const app = createApp(createRouter('',async () => {calls++; throw new Error('must not call');}));
      await request(app).get('/api/health').expect(200,{status:'ok'});
      const response = await request(app).post('/api/hikes/plan').send(input).expect(503);
      assert.equal(calls,0);
      assert.equal(response.headers['x-walkie-data-source'],undefined);
      assert.equal(response.body.error.code,'ROUTING_UNAVAILABLE');
    }
  } finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; }
});
