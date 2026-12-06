import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlanCancelledError } from '../src/api';
import { PlaceSearchError, searchPlaces } from '../src/places-api';

// F5S mobile client: contract validation, safe errors, cancellation. The query travels in the body, never in the URL.
const ok = {query: 'Bled', coverage: 'local_only', unavailable: [], attributions: ['osm'],
  results: [{id: 'gazetteer:node/1', name: 'Bled', kind: 'place', latitude: 46.37, longitude: 14.11, context: null, elevationMeters: null, source: 'gazetteer', attribution: 'osm'}]};
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), {status, headers})) as typeof fetch;
const kind = (promise: Promise<unknown>) => promise.then(() => 'ok', (error: unknown) => error instanceof PlaceSearchError ? error.kind : error instanceof PlanCancelledError ? 'cancelled' : 'other');

test('a valid response is parsed; the request is a POST with the query only in the JSON body', async () => {
  let seen: {url: string; init: RequestInit} | null = null;
  const fetcher: typeof fetch = async (url, init) => { seen = {url: String(url), init: init!}; return new Response(JSON.stringify(ok)); };
  const response = await searchPlaces('https://api.example/', {query: 'Bled', focus: {latitude: 46.1, longitude: 14.5}}, fetcher);
  assert.equal(response.results[0]!.name, 'Bled');
  assert.equal(seen!.url, 'https://api.example/api/places/search');
  assert.equal(seen!.init.method, 'POST');
  assert.ok(!seen!.url.includes('Bled'));
  assert.deepEqual(JSON.parse(seen!.init.body as string), {query: 'Bled', focus: {latitude: 46.1, longitude: 14.5}});
});
test('errors map to safe kinds: 429 with Retry-After, 400, 503, bad JSON, bad shape, offline, timeout', async () => {
  const call = (fetcher: typeof fetch, timeout = 8000) => searchPlaces('https://api.example', {query: 'Bled'}, fetcher, timeout);
  assert.equal(await kind(call(reply({error: {code: 'PLACES_RATE_LIMITED', message: 'x'}}, 429, {'Retry-After': '7'}))), 'rate_limited');
  await assert.rejects(call(reply({error: {code: 'PLACES_RATE_LIMITED', message: 'x'}}, 429, {'Retry-After': '7'})), (error: PlaceSearchError) => error.retryAfter === 7);
  assert.equal(await kind(call(reply({error: {code: 'INVALID_REQUEST', message: 'x'}}, 400))), 'invalid');
  assert.equal(await kind(call(reply({error: {code: 'PLACES_UNAVAILABLE', message: 'x'}}, 503))), 'unavailable');
  assert.equal(await kind(call(reply('<html>'))), 'unavailable');
  assert.equal(await kind(call(reply({...ok, results: [{...ok.results[0], latitude: 48.2, longitude: 16.4}]}))), 'unavailable', 'a result outside Slovenia fails validation');
  assert.equal(await kind(call(reply({...ok, extra: 1}))), 'unavailable');
  assert.equal(await kind(call((async () => { throw new TypeError('Network request failed'); }) as typeof fetch)), 'offline');
  assert.equal(await kind(call(((_url, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch, 20)), 'timeout');
  assert.equal(await kind(searchPlaces('not a url', {query: 'Bled'}, reply(ok))), 'unavailable');
});
test('cancellation throws PlanCancelledError, before and during the request', async () => {
  const controller = new AbortController(); controller.abort();
  assert.equal(await kind(searchPlaces('https://api.example', {query: 'Bled'}, reply(ok), 8000, controller.signal)), 'cancelled');
  const live = new AbortController();
  const pending = kind(searchPlaces('https://api.example', {query: 'Bled'}, ((_url, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch, 8000, live.signal));
  live.abort();
  assert.equal(await pending, 'cancelled');
});
