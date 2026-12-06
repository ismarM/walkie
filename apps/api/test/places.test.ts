import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { PlaceSearchResponseSchema, type PlaceCandidate } from '@walkie/shared';
import { createApp } from '../src/app';
import { buildGazetteer, defaultGazetteer } from '../src/places/gazetteer';
import { candidateFromOrs, createOrsGeocoder, RemotePlacesError, type RemoteSearch } from '../src/places/ors-geocoder';
import { createPlaceSearch, mergeCandidates, PlacesRequestError } from '../src/places/service';
import { normalizeName } from '../src/places/normalize';

const rows = [
  ['node/1', 'Triglav', 'peak', 46.3783, 13.8366, 2864, []],
  ['node/2', 'Škrlatica', 'peak', 46.4328, 13.821, 2740, ['Skrlatica']],
  ['node/3', 'Aljažev dom v Vratih', 'hut', 46.409, 13.8434, 1015, []],
  ['node/4', 'Triglavski steber', 'peak', 46.3827, 13.8318, 2470, []],
  ['node/5', 'Črna prst', 'peak', 46.2, 13.9, 1844, []],
  ['node/6', 'Črna prst', 'peak', 46.3, 14.4, 1200, []],
  ['node/7', 'Zasavska koča', 'hut', 46.3, 14.3, null, []],
] as never;
const gazetteer = buildGazetteer(rows);
const ors = (over: Partial<PlaceCandidate> = {}): PlaceCandidate => ({id: 'ors:x', name: 'Bled', kind: 'place', latitude: 46.37, longitude: 14.11,
  context: 'Bled', elevationMeters: null, source: 'ors', attribution: 'ors', ...over});
const never: RemoteSearch = async () => { throw new Error('remote must not be called'); };
function counting(items: PlaceCandidate[] = [ors()]) { const calls: string[] = []; const remote: RemoteSearch = async query => { calls.push(query); return items; }; return {calls, remote}; }

test('AC-A1 invalid requests are rejected', async () => {
  const search = createPlaceSearch({gazetteer, remote: never});
  for (const body of [{}, {query: 'ab'}, {query: 'x'.repeat(81)}, {query: 'abc\u0007'}, {query: 'abc', limit: 0}, {query: 'abc', limit: 11}, {query: 'abc', extra: 1}, {query: 'abc', kinds: ['nope']}, null]) {
    await assert.rejects(search(body), PlacesRequestError);
  }
  // A bad focus is ignored, not an error.
  const ok = await search({query: 'triglav', focus: {latitude: 500, longitude: 0}, includeRemote: false});
  assert.equal(ok.results[0]!.name, 'Triglav');
});
test('AC-A5 diacritic- and case-insensitive matching', async () => {
  const search = createPlaceSearch({gazetteer, remote: never});
  const names = await Promise.all(['skrlatica', 'SKRLATICA', 'Škrlatica'].map(async query => (await search({query, includeRemote: false})).results[0]!.name));
  assert.deepEqual(names, ['Škrlatica', 'Škrlatica', 'Škrlatica']);
  assert.equal(normalizeName('  Črna   prst! '), 'crna prst');
});
test('AC-A6 ranking: exact over prefix, kind hint boosts, duplicates merge', async () => {
  const search = createPlaceSearch({gazetteer, remote: never});
  const triglav = await search({query: 'triglav', includeRemote: false});
  assert.deepEqual(triglav.results.map(place => place.name), ['Triglav', 'Triglavski steber']);
  const hut = await search({query: 'koča zasavska', includeRemote: false});
  assert.equal(hut.results[0]!.kind, 'hut');
  const dup = mergeCandidates([{place: ors({name: 'Triglav', latitude: 46.3784, longitude: 13.8367, context: 'Kranjska Gora'}), score: 50},
    {place: {...ors({name: 'triglav', latitude: 46.3783, longitude: 13.8366, elevationMeters: 2864, source: 'gazetteer', attribution: 'osm'}), context: null}, score: 90}], 8);
  assert.equal(dup.length, 1);
  assert.equal(dup[0]!.source, 'gazetteer');
  assert.equal(dup[0]!.context, 'Kranjska Gora', 'merged record keeps context the other source had');
  assert.equal(dup[0]!.elevationMeters, 2864);
});
test('AC-A6 same-name places stay separate and carry elevation', async () => {
  const result = await createPlaceSearch({gazetteer, remote: never})({query: 'Črna prst', includeRemote: false});
  assert.deepEqual(result.results.map(place => place.elevationMeters).sort(), [1200, 1844]);
});
test('AC-A7 local-first: enough local results make no remote call; digits and force do', async () => {
  const many = buildGazetteer(Array.from({length: 6}, (_, i) => [`node/${i}`, `Krn ${i}`, 'peak', 46.2 + i / 100, 13.6, 2000, []]) as never);
  const one = counting();
  const search = createPlaceSearch({gazetteer: many, remote: one.remote});
  assert.equal((await search({query: 'Krn'})).coverage, 'local_only');
  assert.equal(one.calls.length, 0);
  assert.equal((await search({query: 'Krn 5'})).coverage, 'complete');
  assert.equal((await search({query: 'Krn', forceRemote: true})).coverage, 'complete');
  assert.equal(one.calls.length, 2);
  const none = createPlaceSearch({gazetteer: many, remote: never});
  assert.equal((await none({query: 'Krn 5', includeRemote: false})).coverage, 'local_only');
});
test('AC-A4 provider failures degrade to partial and are not cached', async () => {
  for (const reason of ['timeout', 'rate_limited', 'upstream'] as const) {
    let fail = true; let calls = 0;
    const remote: RemoteSearch = async () => { calls++; if (fail) throw new RemotePlacesError(reason); return [ors()]; };
    const search = createPlaceSearch({gazetteer, remote});
    const broken = await search({query: 'Bled'});
    assert.equal(broken.coverage, 'partial');
    assert.deepEqual(broken.unavailable, [{provider: 'ors', reason}]);
    fail = false;
    const healed = await search({query: 'Bled'});
    assert.equal(healed.coverage, 'complete');
    assert.equal(calls, 2, 'failure was not cached');
    PlaceSearchResponseSchema.parse(healed);
  }
  const unexpected = await createPlaceSearch({gazetteer, remote: async () => { throw new Error('boom'); }})({query: 'Triglavski'});
  assert.deepEqual(unexpected.unavailable, [{provider: 'ors', reason: 'upstream'}]);
  assert.equal(unexpected.results[0]!.name, 'Triglavski steber', 'local results survive');
});
test('AC-A8 cache: one call within the TTL, new call after it or for another focus bucket; bounded', async () => {
  let time = 0; const one = counting();
  const search = createPlaceSearch({gazetteer, remote: one.remote, clock: () => time, cacheTtlMs: 1000, cacheSize: 2, remotePerMinute: 1000});
  await search({query: 'Bled'}); await search({query: ' bled '});
  assert.equal(one.calls.length, 1);
  await search({query: 'Bled', focus: {latitude: 46.0, longitude: 14.5}});
  assert.equal(one.calls.length, 2, 'different focus bucket');
  time = 2000; await search({query: 'Bled'});
  assert.equal(one.calls.length, 3, 'expired');
  await search({query: 'Kobarid'}); await search({query: 'Bovec'}); await search({query: 'Bled'});
  assert.equal(one.calls.length, 6, 'evicted by the size bound');
});
test('AC-A8 identical in-flight queries share one remote call', async () => {
  let calls = 0; let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  const search = createPlaceSearch({gazetteer, remote: async () => { calls++; await gate; return [ors()]; }});
  const both = Promise.all([search({query: 'Bled'}), search({query: 'Bled'})]);
  release(); await both;
  assert.equal(calls, 1);
});
test('AC-A9 quota protection skips the remote provider and says why', async () => {
  const one = counting(); let time = 0;
  const search = createPlaceSearch({gazetteer, remote: one.remote, clock: () => time, remotePerMinute: 2});
  await search({query: 'Bled'}); await search({query: 'Bovec'});
  const limited = await search({query: 'Kobarid'});
  assert.equal(one.calls.length, 2);
  assert.deepEqual(limited.unavailable, [{provider: 'ors', reason: 'rate_limited'}]);
  time = 61000; assert.equal((await search({query: 'Kobarid'})).coverage, 'complete');
});
test('AC-A2 results are inside Slovenia and attribution follows the sources', async () => {
  const outside = ors({name: 'Wien', latitude: 48.2, longitude: 16.37});
  assert.equal(PlaceSearchResponseSchema.safeParse({query: 'x', results: [outside], coverage: 'complete', unavailable: [], attributions: []}).success, false);
  const response = await createPlaceSearch({gazetteer, remote: async () => [ors()]})({query: 'Triglav forced', forceRemote: true});
  assert.deepEqual(response.attributions.sort(), ['ors', 'osm']);
  const local = await createPlaceSearch({gazetteer, remote: never})({query: 'Triglav', includeRemote: false});
  assert.deepEqual(local.attributions, ['osm']);
});
test('ORS adapter maps [lon, lat] correctly and drops malformed or foreign items', () => {
  const feature = (extra: object = {}, coordinates: unknown = [14.113, 46.369]) => ({type: 'Feature', geometry: {type: 'Point', coordinates},
    properties: {gid: 'openstreetmap:venue:node/1', layer: 'venue', name: 'Bled', country_a: 'SVN', localadmin: 'Bled', region: 'Upper Carniola', ...extra}});
  const mapped = candidateFromOrs(feature())!;
  assert.deepEqual([mapped.latitude, mapped.longitude, mapped.kind, mapped.context], [46.369, 14.113, 'place', 'Upper Carniola']);
  assert.equal(candidateFromOrs(feature({addendum: {geonames: {feature_code: 'HUT'}}}))!.kind, 'hut');
  assert.equal(candidateFromOrs(feature({layer: 'address', street: 'Cankarjeva cesta', housenumber: '1'}))!.name, 'Cankarjeva cesta 1');
  assert.equal(candidateFromOrs(feature({country_a: 'AUT'})), null);
  assert.equal(candidateFromOrs(feature({}, [16.37, 48.2])), null, 'outside bounds');
  assert.equal(candidateFromOrs(feature({}, ['x', 1])), null);
  assert.equal(candidateFromOrs({}), null);
});
test('ORS adapter: request shape, timeout, 429, 5xx and invalid body', async () => {
  const seen: URL[] = [];
  const good: typeof fetch = async (url, init) => { seen.push(new URL(String(url))); assert.equal((init!.headers as Record<string, string>).Authorization, 'secret');
    return new Response(JSON.stringify({features: [{type: 'Feature', geometry: {type: 'Point', coordinates: [14.1, 46.37]}, properties: {layer: 'locality', name: 'Bled', country_a: 'SVN'}}, {broken: true}]})); };
  const items = await createOrsGeocoder('secret', good)('Bled', {limit: 5, addresses: false, focus: {latitude: 46.1, longitude: 14.5}});
  assert.equal(items.length, 1);
  assert.equal(seen[0]!.hostname, 'api.heigit.org'); assert.equal(seen[0]!.pathname, '/pelias/v1/autocomplete');
  assert.equal(seen[0]!.searchParams.get('boundary.country'), 'SI'); assert.equal(seen[0]!.searchParams.get('focus.point.lat'), '46.1');
  assert.ok(!seen[0]!.searchParams.get('layers')!.includes('address'));
  await createOrsGeocoder('secret', good)('Cankarjeva 1', {limit: 5, addresses: true});
  assert.ok(seen[1]!.searchParams.get('layers')!.includes('address'));
  const reason = async (fetcher: typeof fetch, key: string | undefined = 'secret', timeout = 4000) => createOrsGeocoder(key, fetcher, timeout)('Bled', {limit: 5, addresses: false}).then(() => 'ok', (error: RemotePlacesError) => error.reason);
  assert.equal(await reason(async () => new Response('', {status: 429})), 'rate_limited');
  assert.equal(await reason(async () => new Response('', {status: 503})), 'upstream');
  assert.equal(await reason(async () => new Response('{"x":1}')), 'upstream');
  assert.equal(await reason(async () => new Response('<html>'), 'secret'), 'upstream');
  assert.equal(await reason(good, ''), 'disabled');
  assert.equal(await reason((_url, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted')))), 'secret', 20), 'timeout');
});
test('the bundled dataset finds the headline hiking places', async () => {
  const real = defaultGazetteer();
  assert.ok(real.size > 5000);
  for (const [query, name] of [['Triglav', 'Triglav'], ['skrlatica', 'Škrlatica'], ['Storžič', 'Storžič'], ['aljazev dom', 'Aljažev dom v Vratih']] as const) {
    assert.equal(real.search(query, {limit: 3})[0]!.place.name, name);
  }
});

const appWith = (search = createPlaceSearch({gazetteer, remote: never}), perMinute = 60) =>
  createApp(undefined, undefined, undefined, undefined, undefined, undefined, undefined, search, perMinute);
test('POST /api/places/search validates, serves and limits', async () => {
  const app = appWith();
  const ok = await request(app).post('/api/places/search').send({query: 'triglav', includeRemote: false}).expect(200);
  PlaceSearchResponseSchema.parse(ok.body);
  for (const body of [{}, {query: 'ab'}, {query: 'abc', limit: 99}]) assert.equal((await request(app).post('/api/places/search').send(body).expect(400)).body.error.code, 'INVALID_REQUEST');
  await request(app).post('/api/places/search').set('Content-Type', 'application/json').send(JSON.stringify({query: 'x'.repeat(2000)})).expect(413);
  const limited = appWith(undefined, 2);
  await request(limited).post('/api/places/search').send({query: 'triglav'}).expect(200);
  await request(limited).post('/api/places/search').send({query: 'triglav'}).expect(200);
  const blocked = await request(limited).post('/api/places/search').send({query: 'triglav'}).expect(429);
  assert.equal(blocked.body.error.code, 'PLACES_RATE_LIMITED'); assert.ok(Number(blocked.headers['retry-after']) >= 1);
  const broken = appWith(async () => { throw new Error('x'); });
  assert.equal((await request(broken).post('/api/places/search').send({query: 'triglav'}).expect(503)).body.error.code, 'PLACES_UNAVAILABLE');
});
test('AC-A10 queries and coordinates are never logged', async () => {
  const lines: string[] = [];
  const spies = (['log', 'info', 'warn', 'error'] as const).map(name => { const original = console[name]; console[name] = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); }; return () => { console[name] = original; }; });
  try {
    await request(appWith(createPlaceSearch({gazetteer, remote: async () => { throw new Error('upstream down'); }}))).post('/api/places/search')
      .send({query: 'Skrivnostna lokacija', focus: {latitude: 46.123, longitude: 14.456}}).expect(200);
  } finally { spies.forEach(restore => restore()); }
  assert.ok(!lines.join('\n').match(/Skrivnostna|46\.123|14\.456/), lines.join('\n'));
});
