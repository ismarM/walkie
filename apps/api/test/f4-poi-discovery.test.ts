import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { RoutePoisResponseSchema, POI_MAX_VERTICES, type RoutePoisResponse } from '@walkie/shared';
import { cumulativeMeters } from '@walkie/shared';
import { DEFAULT_OVERPASS_URL, chunkRanges, createPoiDiscovery, overpassQuery, overpassUrl, overpassUrls, paddedBbox } from '../src/poi-discovery';
import { createApp } from '../src/app';
import { createPois } from '../src/enrichment';

// All Overpass responses are injected; no network. Coordinates are synthetic.
type Call = {query: string; url: string};
function overpass(handler: (call: Call, index: number) => unknown | Promise<unknown>) {
  const calls: Call[] = [];
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    // Public Overpass answers 406 to anonymous clients: every request identifies the app.
    assert.match(String((init?.headers as Record<string, string>)['User-Agent']), /^Walkie\//);
    const call = {query: new URLSearchParams(String(init?.body)).get('data')!, url: String(_url)};
    calls.push(call);
    const result = await handler(call, calls.length - 1);
    return result instanceof Response ? result : Response.json(result);
  }) as typeof fetch;
  return {calls, fetcher};
}
/** A straight east-west line at 46.3°N, `n` vertices 10 m apart. */
const line = (n: number, step = 0.00013) => Array.from({length: n}, (_, i) => [14.5 + i * step, 46.3] as [number, number]);
const geometry = (coordinates: [number, number][]) => ({type: 'LineString' as const, coordinates});
const metersNorth = (m: number) => 46.3 + m / 111195;
const node = (id: number, lat: number, lon: number, tags: Record<string, string>) => ({type: 'node', id, lat, lon, tags});
// Retries are immediate in tests; the real default waits 2 s (Retry-After capped at 5 s).
const discovery = (fetcher: typeof fetch, extra = {}) => createPoiDiscovery({fetcher, endpoints: [DEFAULT_OVERPASS_URL],
  now: () => new Date('2026-12-06T10:00:00Z'), retryDelayMs: 0, minRetryBudgetMs: 0, ...extra});
/** ~30 km east-west line (300 vertices ≈100 m apart) → 3 length-based chunks. */
const long = () => line(300, 0.0013);
const valid = (value: RoutePoisResponse) => RoutePoisResponseSchema.parse(value);

// Spec correction §11.5 (2026-12-06): chunks are cut by length (≤12.5 km) and queried by
// padded bounding box. Old expectation: ≤500-vertex chunks with an `around` vertex list.
test('F4 AC1: the line is split by length into contiguous chunks sharing boundary vertices; density is irrelevant', async () => {
  const coordinates = long();
  const cumulative = cumulativeMeters(coordinates);
  const ranges = chunkRanges(cumulative);
  assert.equal(ranges.length, 3);
  assert.equal(ranges[0]![0], 0); assert.equal(ranges.at(-1)![1], coordinates.length);
  for (let i = 1; i < ranges.length; i++) assert.equal(ranges[i]![0], ranges[i - 1]![1] - 1, 'shared boundary vertex');
  for (const [from, to] of ranges) assert.ok(cumulative[to - 1]! - cumulative[from]! <= 12500 + 1e-6);
  assert.deepEqual(chunkRanges([0, 20000]), [[0, 2]], 'a single long segment is its own chunk');
  assert.equal(chunkRanges(cumulativeMeters(line(POI_MAX_VERTICES, 0.0000005))).length, 1, 'dense but short → one chunk');
  const {calls, fetcher} = overpass(() => ({elements: []}));
  const result = valid(await discovery(fetcher)({geometry: geometry(coordinates)}));
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => !call.query.includes('around')));
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.items, []);
  assert.deepEqual([result.coverage.chunks, result.coverage.coveredChunks], [3, 3]);
  assert.equal(result.coverage.coveredMeters, result.coverage.totalMeters);
});

test('F4 AC1: the padded bounding box contains the whole 300 m corridor of its chunk', () => {
  const chunk: [number, number][] = [[14.5, 46.3], [14.52, 46.31]];
  const [south, west, north, east] = paddedBbox(chunk);
  assert.ok(Math.abs((46.3 - south) * 111195 - 300) < 1);
  assert.ok(Math.abs((north - 46.31) * 111195 - 300) < 1);
  assert.ok((14.5 - west) * 111195 * Math.cos(46.31 * Math.PI / 180) >= 299.9);
  assert.ok((east - 14.52) * 111195 * Math.cos(46.31 * Math.PI / 180) >= 299.9);
});

test('F4 AC1: a route longer than 100 km is unavailable without an Overpass call', async () => {
  const {calls, fetcher} = overpass(() => ({elements: []}));
  const long = [[13.5, 46.3], [15.0, 46.3]] as [number, number][]; // ≈115 km
  const result = valid(await discovery(fetcher)({geometry: geometry(long)}));
  assert.deepEqual([result.status, result.reason, calls.length], ['unavailable', 'too_long', 0]);
});

test('F4 AC2: every category maps correctly; benches and picnic sites only on request', async () => {
  const lat = metersNorth(50);
  const elements = [
    node(1, lat, 14.5005, {tourism: 'alpine_hut', name: '  Koča na Planini  '}), node(2, lat, 14.5006, {tourism: 'wilderness_hut'}),
    node(3, lat, 14.5007, {amenity: 'shelter', shelter_type: 'weather_shelter'}), node(4, lat, 14.5008, {tourism: 'viewpoint', ele: '1520.4'}),
    node(5, lat, 14.5009, {amenity: 'drinking_water'}), node(6, lat, 14.501, {natural: 'spring'}),
    node(7, lat, 14.5011, {amenity: 'bench'}), node(8, lat, 14.5012, {tourism: 'picnic_site'}),
    node(9, lat, 14.5013, {shop: 'bakery'}), node(10, lat, 14.5014, {amenity: 'rest_area'}),
  ];
  const {calls, fetcher} = overpass(() => ({elements}));
  const discover = discovery(fetcher);
  const basic = valid(await discover({geometry: geometry(line(20))}));
  assert.deepEqual(basic.items.map(item => [item.osmId, item.category]),
    [[1, 'mountain_hut'], [2, 'wilderness_hut'], [3, 'shelter'], [4, 'viewpoint'], [5, 'drinking_water'], [6, 'spring']]);
  assert.equal(basic.items[0]!.name, 'Koča na Planini');
  assert.equal(basic.items[1]!.name, null, 'missing names are never invented');
  assert.equal(basic.items[2]!.shelterType, 'weather_shelter');
  assert.equal(basic.items[3]!.elevationMeters, 1520);
  assert.ok(!calls[0]!.query.includes('bench') && !calls[0]!.query.includes('picnic_site'));
  assert.ok(calls[0]!.query.includes('nwr["tourism"="wilderness_hut"]') && calls[0]!.query.includes('nwr["natural"="spring"]'));
  const optional = valid(await discover({geometry: geometry(line(20)), includeOptional: true}));
  assert.deepEqual(optional.items.slice(6).map(item => item.category), ['bench', 'picnic_site']);
  assert.ok(calls[1]!.query.includes('nwr["amenity"="bench"]'));
});

test('F4 AC3: corridor boundary, dedupe across chunks, location kind and along-route order', async () => {
  const coordinates = long();
  const elements = [
    node(1, metersNorth(299.5), 14.5001, {tourism: 'viewpoint'}), node(2, metersNorth(301.5), 14.5001, {tourism: 'viewpoint'}),
    {type: 'way', id: 3, center: {lat: metersNorth(20), lon: 14.5005}, tags: {amenity: 'shelter'}},
    {type: 'relation', id: 4, center: {lat: metersNorth(10), lon: 14.5002}, tags: {tourism: 'alpine_hut'}},
    {type: 'way', id: 5, tags: {tourism: 'alpine_hut'}}, // no centre → skipped, never guessed
    {type: 'node', id: -1, lat: 46.3, lon: 14.5, tags: {tourism: 'viewpoint'}}, // malformed → skipped
  ];
  // Both chunks return the same elements: deduplicated by OSM type/ID.
  const {calls, fetcher} = overpass(() => ({elements}));
  const result = valid(await discovery(fetcher)({geometry: geometry(coordinates)}));
  assert.equal(calls.length, 3);
  assert.deepEqual(result.items.map(item => item.id), ['osm-node-1', 'osm-relation-4', 'osm-way-3']);
  assert.deepEqual(result.items.map(item => item.locationKind), ['node', 'area_centre', 'area_centre']);
  assert.ok(Math.abs(result.items[0]!.distanceFromRouteMeters - 300) <= 1);
  assert.ok(result.items[0]!.alongRouteMeters < result.items[1]!.alongRouteMeters);
});

test('F4 AC4: complete, partial and unavailable coverage with safe reasons', async () => {
  const coordinates = long();
  const hut = {elements: [node(1, metersNorth(5), 14.5001, {tourism: 'alpine_hut'})]};
  // Chunk 2 fails on its first attempt and on its single retry.
  const partial = valid(await discovery(overpass((_c, i) => i === 1 || i === 2 ? new Response('busy', {status: 429}) : hut).fetcher)({geometry: geometry(coordinates)}));
  assert.deepEqual([partial.status, partial.reason, partial.coverage.coveredChunks, partial.items.length], ['partial', 'provider_error', 2, 1]);
  assert.ok(partial.coverage.coveredMeters < partial.coverage.totalMeters && partial.coverage.coveredMeters > 0);

  const cases: [(c: Call, i: number) => unknown, string][] = [
    [() => new Response('down', {status: 503}), 'provider_error'],
    [() => new Response('gateway', {status: 504}), 'timeout'],
    [() => new Response('<html>', {status: 200}), 'invalid_response'],
    [() => ({elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 10 seconds.'}), 'timeout'],
    [() => ({elements: [], remark: 'runtime error: out of memory'}), 'provider_error'],
    [() => ({nodes: []}), 'invalid_response'],
    [() => ({elements: Array.from({length: 1001}, (_, i) => node(i + 1, 46.3, 14.5, {}))}), 'too_many_results'],
    [() => { throw new TypeError('fetch failed'); }, 'provider_error'],
  ];
  for (const [handler, reason] of cases) {
    const result = valid(await discovery(overpass(handler).fetcher)({geometry: geometry(line(10))}));
    assert.deepEqual([result.status, result.reason, result.items], ['unavailable', reason, []], reason);
  }
});

test('F4 AC4: the overall deadline stops remaining chunks and reports partial coverage', async () => {
  const coordinates = long();
  const {calls, fetcher} = overpass(async (_c, i) => {
    if (i === 0) return {elements: []};
    await new Promise(resolve => setTimeout(resolve, 200));
    return {elements: []};
  });
  const started = Date.now();
  const result = valid(await discovery(fetcher, {deadlineMs: 80, chunkTimeoutMs: 60})({geometry: geometry(coordinates)}));
  const elapsed = Date.now() - started;
  assert.equal(result.status, 'partial');
  assert.equal(result.reason, 'timeout');
  assert.equal(result.coverage.coveredChunks, 1);
  assert.ok(elapsed < 150, `bounded by the overall deadline (${elapsed} ms), not by the 200 ms provider delay`);
  assert.ok(calls.length <= 4);
  // Once the budget is spent, remaining chunks are not requested at all.
  const none = overpass(() => ({elements: []}));
  const spent = valid(await discovery(none.fetcher, {deadlineMs: 0})({geometry: geometry(coordinates)}));
  assert.deepEqual([spent.status, spent.reason, none.calls.length], ['unavailable', 'timeout', 0]);
});

test('F4 AC6: complete results are cached and coalesced; partial results are not cached', async () => {
  const slow = overpass(async () => { await new Promise(resolve => setTimeout(resolve, 10)); return {elements: []}; });
  const discover = discovery(slow.fetcher);
  const input = {geometry: geometry(line(20))};
  await Promise.all([discover(input), discover(input)]);
  assert.equal(slow.calls.length, 1, 'single-flight');
  await discover(input);
  assert.equal(slow.calls.length, 1, 'cached');
  await discover({...input, includeOptional: true});
  assert.equal(slow.calls.length, 2, 'different categories are a different key');

  const failing = overpass(() => new Response('down', {status: 503}));
  const again = discovery(failing.fetcher);
  await again(input); await again(input);
  assert.equal(failing.calls.length, 4, 'unavailable is never cached (each request: 1 attempt + 1 retry)');

  const expiring = overpass(() => ({elements: []}));
  const short = discovery(expiring.fetcher, {cacheTtlMs: 0});
  await short(input); await short(input);
  assert.equal(expiring.calls.length, 2, 'expired entries are refreshed');
});

test('F4 AC5: endpoint validation and provider failures never become 5xx', async () => {
  const {calls, fetcher} = overpass(() => new Response('down', {status: 503}));
  const app = createApp(undefined, undefined, undefined, undefined, discovery(fetcher));
  const ok = await request(app).post('/api/hikes/pois').send({geometry: geometry(line(20))});
  assert.equal(ok.status, 200);
  assert.equal(valid(ok.body).status, 'unavailable');
  assert.equal(calls.length, 2, 'one attempt + one transient retry');
  for (const body of [{}, {geometry: geometry([[14.5, 46.3]])}, {geometry: geometry([[2.35, 48.85], [2.36, 48.86]])},
    {geometry: geometry(line(20)), query: 'x'}, {geometry: {type: 'Point', coordinates: [14.5, 46.3]}}]) {
    const response = await request(app).post('/api/hikes/pois').send(body);
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'INVALID_REQUEST');
  }
  const dense = await request(app).post('/api/hikes/pois').send({geometry: geometry(line(POI_MAX_VERTICES, 0.0000005))});
  assert.equal(dense.status, 200, 'the densest allowed geometry fits the body limit');
  const tooDense = await request(app).post('/api/hikes/pois').send({geometry: geometry(line(POI_MAX_VERTICES + 1, 0.0000005))});
  assert.equal(tooDense.status, 400);
  assert.equal(calls.length, 2 + 2, 'only the two valid requests reach Overpass (one short chunk each, with a retry)');
});

test('F4: the query is a fixed server template', () => {
  const query = overpassQuery([[14.5, 46.3], [14.6, 46.31]], false);
  assert.match(query, /^\[out:json\]\[timeout:25\]\[bbox:46\.29730\d,14\.49609\d,46\.31269\d,14\.60390\d\];\(/);
  assert.equal(query.endsWith(');out center qt;'), true);
  assert.equal((query.match(/nwr\["[a-z]+"="[a-z_]+"\];/g) ?? []).length, 6);
  assert.equal(query.includes('around'), false);
});

test('F4: legacy Planner enrichment also identifies the app to Overpass (406 regression)', async () => {
  let agent = '';
  await createPois((async (_url: string, init?: RequestInit) => { agent = (init?.headers as Record<string, string>)['User-Agent'] ?? ''; return Response.json({elements: []}); }) as unknown as typeof fetch)(
    {distanceMeters: 100, durationSeconds: 60, geometry: geometry(line(3))});
  assert.match(agent, /^Walkie\//);
});

test('F4: Overpass instance is a server-side setting; only HTTPS without credentials', () => {
  assert.equal(overpassUrl({}), DEFAULT_OVERPASS_URL);
  assert.equal(overpassUrl({OVERPASS_URL: 'https://overpass.kumi.systems/api/interpreter'}), 'https://overpass.kumi.systems/api/interpreter');
  for (const bad of ['http://overpass.example/api', 'https://u:p@overpass.example/api', 'not a url', ' ']) assert.equal(overpassUrl({OVERPASS_URL: bad}), DEFAULT_OVERPASS_URL);
  assert.deepEqual(overpassUrls({OVERPASS_URL: 'https://a.example/api, http://bad.example/api, https://b.example/api'}),
    ['https://a.example/api', 'https://b.example/api']);
  for (const excluded of ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://MAIL.RU/api', 'https://maps.mail.ru./api'])
    assert.deepEqual(overpassUrls({OVERPASS_URL: `${excluded}, https://a.example/api`}), ['https://a.example/api']);
  assert.equal(overpassUrl({OVERPASS_URL: 'https://notmail.ru/api'}), 'https://notmail.ru/api');
});

test('F4 reliability: a fast transient failure is retried once on the same instance', async () => {
  for (const status of [429, 502, 503, 504]) {
    const {calls, fetcher} = overpass((_c, i) => i === 0 ? new Response('busy', {status}) : {elements: [node(1, metersNorth(5), 14.5001, {tourism: 'alpine_hut'})]});
    const result = valid(await discovery(fetcher)({geometry: geometry(line(10))}));
    assert.deepEqual([result.status, result.items.length, calls.length], ['complete', 1, 2], String(status));
  }
  // Network errors are transient too; invalid responses and our own deadline are not retried.
  const network = overpass((_c, i) => { if (i === 0) throw new TypeError('fetch failed'); return {elements: []}; });
  assert.equal(valid(await discovery(network.fetcher)({geometry: geometry(line(10))})).status, 'complete');
  const invalid = overpass(() => new Response('<html>', {status: 200}));
  valid(await discovery(invalid.fetcher)({geometry: geometry(line(10))}));
  assert.equal(invalid.calls.length, 1);
  const slow = overpass(async () => { await new Promise(resolve => setTimeout(resolve, 100)); return {elements: []}; });
  assert.equal(valid(await discovery(slow.fetcher, {chunkTimeoutMs: 20})({geometry: geometry(line(10))})).reason, 'timeout');
  assert.equal(slow.calls.length, 1);
});

test('F4 reliability: the retry honours Retry-After (capped) and never starts without enough budget', async () => {
  const waits = overpass((_c, i) => i === 0 ? new Response('busy', {status: 429, headers: {'Retry-After': '1'}}) : {elements: []});
  const started = Date.now();
  valid(await discovery(waits.fetcher)({geometry: geometry(line(10))}));
  assert.ok(Date.now() - started >= 950, 'waited for Retry-After');
  const budget = overpass(() => new Response('busy', {status: 503}));
  valid(await discovery(budget.fetcher, {minRetryBudgetMs: 60000})({geometry: geometry(line(10))}));
  assert.equal(budget.calls.length, 1, 'no retry when the remaining budget is too small');
});

test('F4 reliability: with several configured instances a failed chunk moves to the next one', async () => {
  const {calls, fetcher} = overpass(call => call.url.includes('first') ? new Response('<html>', {status: 200}) : {elements: [node(1, metersNorth(5), 14.5001, {tourism: 'alpine_hut'})]});
  const result = valid(await discovery(fetcher, {endpoints: ['https://first.example/api', 'https://second.example/api']})({geometry: geometry(line(10))}));
  assert.deepEqual([result.status, result.items.length], ['complete', 1]);
  assert.deepEqual(calls.map(call => new URL(call.url).host), ['first.example', 'second.example']);
});

test('F4 reliability: with two instances a slow first instance leaves time for the second', async () => {
  const {calls, fetcher} = overpass(async call => {
    if (call.url.includes('slow')) { await new Promise(resolve => setTimeout(resolve, 500)); return {elements: []}; }
    return {elements: [node(1, metersNorth(5), 14.5001, {tourism: 'alpine_hut'})]};
  });
  const started = Date.now();
  const result = valid(await discovery(fetcher, {endpoints: ['https://slow.example/api', 'https://fast.example/api'], deadlineMs: 200, chunkTimeoutMs: 200})({geometry: geometry(line(10))}));
  assert.deepEqual([result.status, result.items.length, calls.length], ['complete', 1, 2]);
  assert.ok(Date.now() - started < 250, 'the first attempt only got half of the budget');
});
