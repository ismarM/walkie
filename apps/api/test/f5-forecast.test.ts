import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { ApiErrorSchema, ForecastResponseSchema, computeSchedule } from '@walkie/shared';
import { createApp } from '../src/app';
import { createDaylightService } from '../src/forecast/daylight';
import { createScheduleWeather, withinHorizon } from '../src/forecast/weather';
import { createTimeZoneResolver, resolveWaypointZones } from '../src/timezone/resolver';
import { LJ, now, snapshot, weatherStub } from './fixtures-f5';

const routerNeverCalled = (async () => {throw new Error('AC-R1: ORS must never be called');}) as never;
function harness(status: 'available' | 'partial' | 'unavailable' = 'available', clock: () => Date = () => now) {
  const weather = weatherStub(status);
  const app = createApp(routerNeverCalled, undefined, undefined, {clock},
    undefined, weather.provider, createTimeZoneResolver());
  return {weather, app};
}
const forecastBody = (over: Record<string, unknown> = {}) => ({schemaVersion: 2, requestId: 'forecast_1', route: snapshot(), schedule: {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null}, ...over});

test('timezone resolver: offline, destination-based, all-or-nothing, never defaulting to a country', () => {
  const resolve = createTimeZoneResolver();
  assert.equal(resolve({latitude: 46.3586, longitude: 14.3906}), 'Europe/Ljubljana');
  assert.equal(resolve({latitude: 28.1, longitude: -15.4}), 'Atlantic/Canary');
  assert.equal(resolve({latitude: 48.2, longitude: 16.37}), 'Europe/Vienna');
  assert.equal(createTimeZoneResolver(() => {throw new Error('x');})({latitude: 1, longitude: 1}), null);
  assert.equal(createTimeZoneResolver(() => 'Not/AZone')({latitude: 1, longitude: 1}), null);
  assert.equal(resolveWaypointZones(createTimeZoneResolver((lat) => lat > 0 ? 'Europe/Ljubljana' : 'Not/AZone'), [{latitude: 1, longitude: 1}, {latitude: -1, longitude: 1}]), null);
});
test('AC-T4 forecast horizon is evaluated in the destination zone, not the device zone', () => {
  const instant = new Date('2027-07-09T22:30:00Z'); // 2027-07-10 00:30 in Ljubljana, still 07-09 in UTC/America
  assert.equal(withinHorizon('2027-07-16', LJ, instant), true);   // +6 days there
  assert.equal(withinHorizon('2027-07-17', LJ, instant), false);
  assert.equal(withinHorizon('2027-07-09', LJ, instant), false);  // already yesterday there
  assert.equal(withinHorizon('2027-07-09', 'America/New_York', instant), true);
});
test('AC-W1 hourly provider picks the hour nearest each ETA in its own zone, with sunrise/sunset and the resolved timezone', async () => {
  const schedule = computeSchedule(snapshot(), {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null});
  assert.equal(schedule.status, 'available'); if (schedule.status !== 'available') return;
  const urls: URL[] = [];
  const times = Array.from({length: 48}, (_, i) => `2027-07-${i < 24 ? '10' : '11'}T${String(i % 24).padStart(2, '0')}:00`);
  const provider = createScheduleWeather((async (url: URL) => {
    urls.push(url);
    return Response.json({hourly: {time: times, temperature_2m: times.map((_, i) => i), precipitation_probability: times.map(() => 20), wind_speed_10m: times.map(() => 8)},
      daily: {time: ['2027-07-10', '2027-07-11'], sunrise: ['2027-07-10T05:10', '2027-07-11T05:11'], sunset: ['2027-07-10T20:50', '2027-07-11T20:49']}});
  }) as never, () => now);
  const weather = await provider(schedule, snapshot().waypoints);
  if (weather.status === 'unavailable') throw new Error('weather');
  assert.equal(urls.length, 3);
  for (const url of urls) { assert.equal(url.searchParams.get('timezone'), LJ); assert.ok(url.searchParams.get('hourly')!.includes('precipitation_probability')); }
  // 08:00 → hour 8; 08:40 → hour 9; completion 09:30 is a tie between 09:00 and 10:00 and resolves to the earlier hour.
  assert.deepEqual(weather.points.map(p => [p.pointIndex, p.temperatureC]), [[0, 8], [1, 9], [2, 9]]);
  assert.equal(weather.points[1]!.hour, '2027-07-10T09:00:00+02:00');
  assert.equal(weather.daily[0]!.sunset, '2027-07-10T20:50:00+02:00');
});
test('AC-W1 weather failure, malformed JSON, timeout and outside horizon never produce values', async () => {
  const schedule = computeSchedule(snapshot(), {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null});
  if (schedule.status !== 'available') throw new Error('schedule');
  const run = (fetcher: unknown, clock = () => now, timeout = 50) => createScheduleWeather(fetcher as never, clock, timeout)(schedule, snapshot().waypoints);
  assert.equal((await run(async () => new Response('x', {status: 500}))).status, 'unavailable');
  assert.deepEqual(await run(async () => Response.json({nope: 1})), {status: 'unavailable', reason: 'provider_error', points: [], daily: []});
  assert.deepEqual(await run(() => new Promise(() => {})), {status: 'unavailable', reason: 'provider_error', points: [], daily: []});
  assert.deepEqual(await run(async () => {throw new Error('no');}, () => now), {status: 'unavailable', reason: 'provider_error', points: [], daily: []});
  let calls = 0;
  const far = await run(async () => {calls++; return Response.json({});}, () => new Date('2027-08-20T00:00:00Z'));
  assert.deepEqual(far, {status: 'unavailable', reason: 'outside_horizon', points: [], daily: []}); assert.equal(calls, 0);
});

test('AC-R1 forecast endpoint never calls a router and echoes fingerprints, zones, schedule and weather', async () => {
  const h = harness();
  const response = await request(h.app).post('/api/hikes/forecast').send(forecastBody()).expect(200);
  const body = ForecastResponseSchema.parse(response.body);
  assert.equal(body.routeFingerprint, snapshot().fingerprint);
  assert.deepEqual(body.waypointTimeZones, [LJ, LJ, LJ]);
  assert.equal(body.schedule.status === 'available' && body.schedule.completion, '2027-07-10T09:30:00+02:00');
  assert.equal(body.weather.status, 'available');
  assert.equal(body.scheduleFingerprint, body.schedule.status === 'available' ? body.schedule.fingerprint : null);
});
test('forecast without a departure resolves zones (older plans) and reports no_schedule without calling the weather provider', async () => {
  const h = harness();
  const nozones = snapshot({waypoints: snapshot().waypoints.map(point => ({...point, timeZone: null}))});
  const body = ForecastResponseSchema.parse((await request(h.app).post('/api/hikes/forecast').send(forecastBody({route: nozones, schedule: {departureDateTime: null, pace: null}})).expect(200)).body);
  assert.deepEqual(body.waypointTimeZones, [LJ, LJ, LJ]);
  assert.deepEqual(body.schedule, {status: 'unavailable', reason: 'no_departure'});
  assert.equal(body.weather.status === 'unavailable' && body.weather.reason, 'no_schedule');
  assert.equal(h.weather.calls.length, 0);
});
test('AC-A1 invalid forecast input → 400: tampered legs, wrong zone, bad offset, unknown fields, v1 shape', async () => {
  const h = harness();
  const good = snapshot();
  const bad = [
    forecastBody({route: {...good, legs: [{distanceMeters: 1, durationSeconds: 1}, good.legs[1]]}}),
    forecastBody({route: {...good, waypoints: good.waypoints.map(p => ({...p, timeZone: 'Europe/Vienna'}))}}),
    forecastBody({schedule: {departureDateTime: '2027-07-10T08:00:00+05:00', pace: null}}) /* valid shape, wrong offset → unavailable not 400 */,
    forecastBody({route: {...good, extra: 1}}), forecastBody({schemaVersion: 1}), forecastBody({hike: {}}),
  ];
  const expected = [400, 400, 200, 400, 400, 400];
  for (const [i, body] of bad.entries()) await request(h.app).post('/api/hikes/forecast').send(body).expect(expected[i]!);
  const offset = ForecastResponseSchema.parse((await request(h.app).post('/api/hikes/forecast').send(bad[2]).expect(200)).body);
  assert.deepEqual(offset.schedule, {status: 'unavailable', reason: 'invalid_departure'});
  await request(h.app).post('/api/hikes/forecast').set('Content-Type', 'application/json').send('{').expect(400);
});
test('forecast with partial and unavailable weather keeps the schedule', async () => {
  for (const status of ['partial', 'unavailable'] as const) {
    const body = ForecastResponseSchema.parse((await request(harness(status).app).post('/api/hikes/forecast').send(forecastBody()).expect(200)).body);
    assert.equal(body.schedule.status, 'available'); assert.equal(body.weather.status, status);
  }
});
test('cross-timezone snapshot is accepted when zones match the waypoints (no ORS, per-waypoint zones in the schedule)', async () => {
  const h = createApp(routerNeverCalled, undefined, undefined, {}, undefined, weatherStub().provider,
    createTimeZoneResolver((lat) => lat > 40 ? 'Europe/Ljubljana' : 'Atlantic/Canary'));
  const route = snapshot({waypoints: [{latitude: 46.3, longitude: 14.3, timeZone: LJ}, {latitude: 46.3, longitude: 14.4, timeZone: LJ}, {latitude: 28.1, longitude: -15.4, timeZone: 'Atlantic/Canary'}]});
  const body = ForecastResponseSchema.parse((await request(h).post('/api/hikes/forecast').send(forecastBody({route})).expect(200)).body);
  assert.equal(body.schedule.status === 'available' && body.schedule.points[2]!.timeZone, 'Atlantic/Canary');
  assert.equal(body.schedule.status === 'available' && body.schedule.points[2]!.arrival, '2027-07-10T08:30:00+01:00'); // 09:30 CEST == 08:30 WEST
});
test('/api/hikes/plan adds destination time zones from coordinates; omits them when any point cannot be resolved', async () => {
  const plan = {route: {distanceMeters: 100, durationSeconds: 60, elevationGainMeters: null, geometry: {type: 'LineString', coordinates: [[14.39, 46.35], [14.4, 46.35]]}}};
  const ok = await request(createApp((async () => plan.route) as never, async () => ({status: 'unavailable', samples: []}), async () => ({status: 'unavailable', items: []})))
    .post('/api/hikes/plan').send({start: {latitude: 46.35, longitude: 14.39}, end: {latitude: 46.35, longitude: 14.4}, date: '2027-07-10'}).expect(200);
  assert.deepEqual(ok.body.waypointTimeZones, [LJ, LJ]);
  const none = await request(createApp((async () => plan.route) as never, async () => ({status: 'unavailable', samples: []}), async () => ({status: 'unavailable', items: []}),
    undefined, undefined, undefined, createTimeZoneResolver(() => {throw new Error('x');})))
    .post('/api/hikes/plan').send({start: {latitude: 46.35, longitude: 14.39}, end: {latitude: 46.35, longitude: 14.4}, date: '2027-07-10'}).expect(200);
  assert.equal('waypointTimeZones' in none.body, false);
});

test('F5R: the AI preparation endpoint is gone (404) even with former AI settings; the forecast still works without them', async () => {
  const saved = {mode: process.env.PREPARATION_MODE, key: process.env.MISTRAL_API_KEY};
  process.env.PREPARATION_MODE = 'mistral'; process.env.MISTRAL_API_KEY = 'not-a-real-key';
  const original = globalThis.fetch; let network = 0;
  globalThis.fetch = (async () => {network++; throw new Error('No network');}) as never;
  try {
    const h = harness();
    const gone = await request(h.app).post('/api/hikes/preparation').send({schemaVersion: 2, requestId: 'x'}).expect(404);
    assert.equal(ApiErrorSchema.parse(gone.body).error.code, 'INVALID_REQUEST');
    await request(h.app).post('/api/hikes/forecast').send(forecastBody()).expect(200);
    assert.equal(network, 0); // the stubbed weather provider is the only data source
  } finally {
    globalThis.fetch = original;
    if (saved.mode === undefined) delete process.env.PREPARATION_MODE; else process.env.PREPARATION_MODE = saved.mode;
    if (saved.key === undefined) delete process.env.MISTRAL_API_KEY; else process.env.MISTRAL_API_KEY = saved.key;
  }
});
test('F5R D5: the forecast rate limit (30 per minute) answers FORECAST_RATE_LIMITED with Retry-After', async () => {
  let t = now.getTime();
  const h = harness('available', () => new Date(t));
  for (let i = 0; i < 30; i++) await request(h.app).post('/api/hikes/forecast').send(forecastBody()).expect(200);
  const limited = await request(h.app).post('/api/hikes/forecast').send(forecastBody()).expect(429);
  assert.equal(ApiErrorSchema.parse(limited.body).error.code, 'FORECAST_RATE_LIMITED');
  assert.equal(limited.headers['retry-after'], '60');
  t += 60001;
  await request(h.app).post('/api/hikes/forecast').send(forecastBody()).expect(200);
});

// F6b: a catalogue trail is just another selected-route snapshot. The endpoint makes no routing call for it, resolves its zones itself,
// binds the forecast to its fingerprint, and rejects inconsistent snapshots.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCatalogueTrailRoute, trailCopyOf, type RouteDetail } from '@walkie/shared';
const catalogueSnapshot = (validated: boolean, direction: 'one-way' | 'return-same-way' = 'one-way') => {
  const root = join(__dirname, '../../../catalogue/v1');
  const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion as string;
  const detail = JSON.parse(readFileSync(join(root, version, 'routes', 'osm-r16667332.json'), 'utf8')) as RouteDetail;
  const built = buildCatalogueTrailRoute({copy: trailCopyOf(detail, version, '2026-12-08T10:00:00.000Z'), direction, stops: [], validated});
  if (!built.ok) throw new Error(built.issue);
  return built.plan.route;
};
test('F6b forecast accepts a catalogue-trail snapshot, never routes, and binds the answer to its fingerprint', async () => {
  const h = harness();
  const route = catalogueSnapshot(true);
  const response = await request(h.app).post('/api/hikes/forecast').send(forecastBody({route})).expect(200);
  const body = ForecastResponseSchema.parse(response.body);
  assert.equal(body.routeFingerprint, route.fingerprint);
  assert.equal(body.schedule.status, 'available');
  assert.deepEqual(new Set(body.waypointTimeZones), new Set([LJ]));
  assert.ok(h.weather.calls.length === 1);
});
test('F6b forecast for a catalogue trail without a validated model has no schedule and no weather call (no timing, no guess)', async () => {
  const h = harness();
  const body = ForecastResponseSchema.parse((await request(h.app).post('/api/hikes/forecast').send(forecastBody({route: catalogueSnapshot(false)})).expect(200)).body);
  assert.deepEqual(body.schedule, {status: 'unavailable', reason: 'no_timing_model'});
  assert.equal(h.weather.calls.length, 0);
});
test('F6b forecast rejects inconsistent catalogue snapshots with 400 and still accepts the old ORS snapshot', async () => {
  const h = harness();
  const good = catalogueSnapshot(true);
  for (const route of [{...good, matchStatus: 'verified'}, {...good, durationModel: {id: 'ors'}}, {...good, catalogue: undefined}, {...good, stats: {...good.stats, statsSource: 'ors'}}]) {
    await request(h.app).post('/api/hikes/forecast').send(forecastBody({route})).expect(400);
  }
  await request(h.app).post('/api/hikes/forecast').send(forecastBody()).expect(200);
});

test('F6b D7: a waypoint with a measured elevation asks Open-Meteo for that height; ORS waypoints without one send no elevation', async () => {
  const schedule = computeSchedule(snapshot(), {departureDateTime: '2027-07-10T08:00:00+02:00', pace: null});
  if (schedule.status !== 'available') throw new Error('schedule');
  const urls: URL[] = [];
  const times = Array.from({length: 48}, (_, i) => `2027-07-${i < 24 ? '10' : '11'}T${String(i % 24).padStart(2, '0')}:00`);
  const provider = createScheduleWeather((async (url: URL) => {
    urls.push(url);
    return Response.json({hourly: {time: times, temperature_2m: times.map(() => 5), precipitation_probability: times.map(() => 0), wind_speed_10m: times.map(() => 1)},
      daily: {time: ['2027-07-10', '2027-07-11'], sunrise: ['2027-07-10T05:10', '2027-07-11T05:11'], sunset: ['2027-07-10T20:50', '2027-07-11T20:49']}});
  }) as never, () => now);
  const points = snapshot().waypoints.map((point, i) => i === 1 ? {...point, elevationMeters: 2244} : point);
  await provider(schedule, points);
  assert.equal(urls.length, 3);
  assert.deepEqual(urls.map(url => url.searchParams.get('elevation')), [null, '2244', null]);
});

test('F6b D13: daylight endpoint returns sunrise/sunset in Europe/Ljubljana, validates input, and never invents a value', async () => {
  const calls: URL[] = [];
  const good = (async (url: URL) => { calls.push(url); return Response.json({daily: {time: ['2027-07-10'], sunrise: ['2027-07-10T05:10'], sunset: ['2027-07-10T20:50']}}); }) as never;
  const app = createApp(routerNeverCalled, undefined, undefined, {clock: () => now}, undefined, undefined, undefined, undefined, 60, createDaylightService(good, () => now));
  const ok = await request(app).post('/api/hikes/daylight').send({latitude: 46.3, longitude: 13.8, date: '2027-07-10'}).expect(200);
  assert.equal(ok.body.sunrise, '2027-07-10T05:10:00+02:00'); assert.equal(ok.body.sunset, '2027-07-10T20:50:00+02:00'); assert.equal(ok.body.timeZone, 'Europe/Ljubljana');
  assert.equal(calls[0]!.searchParams.get('timezone'), 'Europe/Ljubljana');
  for (const bad of [{latitude: 10, longitude: 13.8, date: '2027-07-10'}, {latitude: 46.3, longitude: 13.8, date: '2027-12-30'}, {latitude: 46.3, longitude: 13.8, date: '2027-07-10', x: 1}]) {
    assert.equal(ApiErrorSchema.parse((await request(app).post('/api/hikes/daylight').send(bad).expect(400)).body).error.code, 'INVALID_REQUEST');
  }
  const broken = (response: () => Response) => createApp(routerNeverCalled, undefined, undefined, {clock: () => now}, undefined, undefined, undefined, undefined, 60,
    createDaylightService((async () => response()) as never, () => now));
  await request(broken(() => new Response('x', {status: 500}))).post('/api/hikes/daylight').send({latitude: 46.3, longitude: 13.8, date: '2027-07-10'}).expect(503);
  await request(broken(() => Response.json({daily: {time: ['2027-07-10'], sunrise: [null], sunset: [null]}}))).post('/api/hikes/daylight').send({latitude: 46.3, longitude: 13.8, date: '2027-07-10'}).expect(503);
});
