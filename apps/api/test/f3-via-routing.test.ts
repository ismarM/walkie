import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app';
import { createWeather, createPois } from '../src/enrichment';
import { createRouter } from '../src/routing/ors';

// F3 AC1/AC2: intermediate points use the same router and endpoint. ORS is mocked.
const A = {latitude: 46.30, longitude: 14.00}, B = {latitude: 46.31, longitude: 14.02}, C = {latitude: 46.33, longitude: 14.05};
const offline: typeof fetch = async () => { throw new Error('offline'); };
const geometry = [[14.00, 46.30, 500], [14.01, 46.305, 600], [14.02, 46.31, 700], [14.04, 46.32, 650], [14.05, 46.33, 800]];
type Segments = {distance: number; duration: number}[] | null;
// null omits the field entirely (ORS responses without segment data).
function provider(coordinates = geometry, segments: Segments = [{distance: 1500, duration: 1200}, {distance: 2500, duration: 2000}],
  wayPoints = [0, 2, 4]) {
  return {type: 'FeatureCollection', features: [{type: 'Feature', geometry: {type: 'LineString', coordinates},
    properties: {summary: {distance: 4000, duration: 3200}, ascent: 300, ...(segments ? {segments} : {}), way_points: wayPoints}}]};
}

test('F3 AC1: A→B→C sends ordered points and maps legs to ORS segments and way_points', async () => {
  let sent: unknown;
  const route = await createRouter('key', async (_url, options) => {
    sent = JSON.parse(options!.body as string).coordinates;
    return Response.json(provider());
  })({start: A, via: [B], end: C, date: '2026-11-24'});
  assert.deepEqual(sent, [[14.00, 46.30], [14.02, 46.31], [14.05, 46.33]]);
  assert.deepEqual(route.legs, [
    {distanceMeters: 1500, durationSeconds: 1200, startIndex: 0, endIndex: 2},
    {distanceMeters: 2500, durationSeconds: 2000, startIndex: 2, endIndex: 4},
  ]);
  assert.equal(route.distanceMeters, 4000);
});

test('F3 AC1: reordered A→C→B sends the new order and the matching legs', async () => {
  let sent: unknown;
  await createRouter('key', async (_url, options) => {
    sent = JSON.parse(options!.body as string).coordinates;
    return Response.json(provider());
  })({start: A, via: [C], end: B, date: '2026-11-24'});
  assert.deepEqual(sent, [[14.00, 46.30], [14.05, 46.33], [14.02, 46.31]]);
});

test('F3 AC1 regression: without via ORS receives exactly start and end', async () => {
  let sent: unknown;
  const route = await createRouter('key', async (_url, options) => {
    sent = JSON.parse(options!.body as string).coordinates;
    return Response.json(provider(geometry, [{distance: 4000, duration: 3200}], [0, 4]));
  })({start: A, end: C, date: '2026-11-24'});
  assert.deepEqual(sent, [[14.00, 46.30], [14.05, 46.33]]);
  assert.equal(route.legs?.length, 1);
});

test('F3 AC2: inconsistent ORS segments with via points are an invalid response, never synthesized legs', async () => {
  for (const data of [provider(geometry, [{distance: 4000, duration: 3200}], [0, 4]),
    provider(geometry, null, [0, 2, 4]), provider(geometry, [{distance: 1, duration: 1}, {distance: 1, duration: 1}], [0, 3, 2])]) {
    await assert.rejects(createRouter('key', async () => Response.json(data))({start: A, via: [B], end: C, date: '2026-11-24'}),
      (error: {code?: string; reason?: string}) => error.code === 'ROUTING_UNAVAILABLE' && error.reason === 'invalid_response');
  }
});

test('UI6 AC5: a round route A→B→A is routed through the HTTP endpoint', async () => {
  let sent: unknown;
  const app = createApp(createRouter('key', async (_url, options) => {
    sent = JSON.parse(options!.body as string).coordinates;
    return Response.json(provider([[14.00, 46.30, 500], [14.02, 46.31, 700], [14.00, 46.30, 500]], undefined, [0, 1, 2]));
  }), createWeather(offline), createPois(offline));
  const response = await request(app).post('/api/hikes/plan').send({start: A, via: [B], end: A, date: '2026-11-24', routeOnly: true}).expect(200);
  assert.deepEqual(sent, [[14.00, 46.30], [14.02, 46.31], [14.00, 46.30]]);
  assert.equal(response.body.route.legs.length, 2);
});

test('F3 AC2: HTTP endpoint rejects >8 via, consecutive duplicates and invalid via before routing; 503 on bad segments', async () => {
  let calls = 0;
  const app = createApp(async () => { calls++; throw new Error('must not be reached'); }, createWeather(offline), createPois(offline));
  const base = {start: A, end: C, date: '2026-11-24'};
  const nine = Array.from({length: 9}, (_, index) => ({latitude: 46.31 + index / 1000, longitude: 14.02}));
  for (const body of [{...base, via: nine}, {...base, via: [A]}, {...base, via: [B, B]}, {...base, via: [C]},
    {...base, via: [{latitude: 91, longitude: 14}]}, {...base, via: 'B'}]) {
    const response = await request(app).post('/api/hikes/plan').send(body).expect(400);
    assert.equal(response.body.error.code, 'INVALID_REQUEST');
  }
  assert.equal(calls, 0);
  const broken = createApp(createRouter('key', async () => Response.json(provider(geometry, [{distance: 1, duration: 1}], [0, 4]))),
    createWeather(offline), createPois(offline));
  const response = await request(broken).post('/api/hikes/plan').send({...base, via: [B]}).expect(503);
  assert.equal(response.body.error.code, 'ROUTING_UNAVAILABLE');
});

test('F3 AC2: A→B→C via the HTTP endpoint returns legs and keeps weather/POI partial availability', async () => {
  const app = createApp(createRouter('key', async () => Response.json(provider())), createWeather(offline), createPois(offline));
  const response = await request(app).post('/api/hikes/plan').send({start: A, via: [B], end: C, date: '2026-11-24'}).expect(200);
  assert.equal(response.body.route.legs.length, 2);
  assert.equal(response.body.weather.status, 'unavailable');
  assert.equal(response.body.pointsOfInterest.status, 'unavailable');
});
