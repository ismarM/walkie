import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { CatalogueError, createCatalogueClient, type CatalogueFetch, type CatalogueStore } from '../src/route-catalogue/client';
import { composeRoute } from '../src/route-catalogue/compose';
import { CatalogueIndexSchema, ManifestSchema, RouteDetailSchema } from '../src/route-catalogue/schema';
import { CONFIG, FILE_META, source } from './f6c-fixtures';

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const memoryStore = (): CatalogueStore & {data: Map<string, string>} => {
  const data = new Map<string, string>();
  return {data, get: async key => data.get(key) ?? null, set: async (key, value) => { data.set(key, value); }, remove: async key => { data.delete(key); }};
};

/** Builds a tiny but fully valid catalogue release of the given version, served from memory. */
function release(version: string, ids: number[]) {
  const composed = ids.map(id => composeRoute(source(id), FILE_META, CONFIG, 'unreviewed', {disambiguate: 'id'}));
  const files = new Map<string, string>();
  const details: Record<string, {sha256: string; bytes: number}> = {};
  for (const item of composed) {
    const text = JSON.stringify(RouteDetailSchema.parse(item.detail));
    files.set(`${version}/routes/${item.summary.id}.json`, text);
    details[item.summary.id] = {sha256: sha256(text), bytes: Buffer.byteLength(text)};
  }
  const indexText = JSON.stringify(CatalogueIndexSchema.parse({format: 1, catalogueVersion: version, routes: composed.map(c => c.summary), details}));
  files.set(`${version}/index.json`, indexText);
  const manifest = ManifestSchema.parse({
    format: 1, catalogueVersion: version, osmBase: '2026-12-06T21:21:20Z', licence: {name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/'}, attribution: '© OpenStreetMap contributors',
    elevation: {dataset: 'GURS DMV 5 m', licence: {name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/'}, attribution: 'GURS'},
    regions: {dataset: 'Eurostat', licence: {name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/'}, attribution: '© Eurostat'},
    routeCount: ids.length, counts: {byStatus: {}, byArea: {}, byDifficulty: {}}, batches: [],
    files: {index: {path: `${version}/index.json`, sha256: sha256(indexText), bytes: Buffer.byteLength(indexText)}, routes: {pattern: `${version}/routes/{id}.json`, count: ids.length}},
  });
  files.set('manifest.json', JSON.stringify(manifest));
  return {files, ids: composed.map(c => c.summary.id)};
}

function server(initial: ReturnType<typeof release>) {
  const state = {current: initial, online: true, requests: [] as string[], mutate: (_path: string, text: string) => text};
  const fetch: CatalogueFetch = async (url, init) => {
    const path = url.replace('https://static.test/catalogue/v1/', '');
    state.requests.push(path);
    if (!state.online) throw new Error('offline');
    if (init.signal.aborted) throw new Error('aborted');
    const text = state.current.files.get(path);
    if (text === undefined) return {ok: false, status: 404, text: async () => ''};
    return {ok: true, status: 200, text: async () => state.mutate(path, text)};
  };
  return {state, fetch};
}
const make = (srv: ReturnType<typeof server>, store = memoryStore(), extra = {}) =>
  ({store, client: createCatalogueClient({baseUrl: 'https://static.test/catalogue/v1', fetch: srv.fetch, store, sha256, now: () => 1_000, ...extra})});

describe('F6C catalogue client: sync (spec §8.2, §9.2)', () => {
  it('downloads the manifest, then the index, verifies both and reports fresh', async () => {
    const srv = server(release('2026-12-06.1', [1, 2]));
    const {client} = make(srv);
    const state = await client.sync();
    assert.deepEqual([state.state, state.version, state.index?.routes.length, state.updated, state.checkedAt, state.error], ['fresh', '2026-12-06.1', 2, true, 1000, null]);
    assert.deepEqual(srv.state.requests, ['manifest.json', '2026-12-06.1/index.json']);
  });
  it('asks only for the manifest when the version has not changed', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client} = make(srv);
    await client.sync(); srv.state.requests.length = 0;
    const again = await client.sync();
    assert.deepEqual([again.state, again.updated, srv.state.requests], ['fresh', false, ['manifest.json']]);
  });
  it('first paint from the cache needs no network', async () => {
    const srv = server(release('2026-12-06.1', [1, 2]));
    const store = memoryStore();
    await make(srv, store).client.sync();
    const offline = make(server(release('2026-01-01.1', [])), store).client;   // a new client instance, as after an app restart
    const state = await offline.cached();
    assert.deepEqual([state.state, state.version, state.index?.routes.length], ['stale', '2026-12-06.1', 2]);
  });
  it('keeps the last good catalogue and says stale when the server is unreachable', async () => {
    const srv = server(release('2026-12-06.1', [1, 2]));
    const {client, store} = make(srv);
    await client.sync();
    srv.state.online = false;
    const state = await client.sync();
    assert.deepEqual([state.state, state.version, state.index?.routes.length, state.error?.code, state.checkedAt], ['stale', '2026-12-06.1', 2, 'NETWORK', 1000]);
    // and after a restart with no network
    const restarted = await make(srv, store).client.sync();
    assert.equal(restarted.state, 'stale'); assert.equal(restarted.index?.routes.length, 2);
  });
  it('is unavailable (not empty-but-fine) when nothing is cached and the server is down', async () => {
    const srv = server(release('2026-12-06.1', [1])); srv.state.online = false;
    const state = await make(srv).client.sync();
    assert.deepEqual([state.state, state.index, state.error?.code], ['unavailable', null, 'NETWORK']);
  });
  it('installs a newer version and keeps the previous one until the one after replaces it', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client, store} = make(srv);
    await client.sync();
    srv.state.current = release('2026-12-07.1', [1, 2]);
    const second = await client.sync();
    assert.deepEqual([second.version, second.updated, second.index?.routes.length], ['2026-12-07.1', true, 2]);
    assert.ok(store.data.has('index@2026-12-06.1'), 'the previous index stays as a fallback');
    srv.state.current = release('2026-12-08.1', [1, 2, 3]);
    await client.sync();
    assert.ok(!store.data.has('index@2026-12-06.1'), 'two versions back is removed');
    assert.ok(store.data.has('index@2026-12-07.1') && store.data.has('index@2026-12-08.1'));
  });
  it('refuses an index whose hash differs from the manifest and keeps the cached catalogue', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client, store} = make(srv);
    await client.sync();
    srv.state.current = release('2026-12-07.1', [1, 2]);
    srv.state.mutate = (path, text) => path.endsWith('index.json') ? text.replace('Testna', 'Hacked') : text;
    const state = await client.sync();
    assert.deepEqual([state.state, state.version, state.error?.code], ['stale', '2026-12-06.1', 'INTEGRITY']);
    assert.ok(!store.data.has('index@2026-12-07.1'), 'nothing of the failed update is stored');
    assert.equal(JSON.parse(store.data.get('manifest')!).catalogueVersion, '2026-12-06.1');
  });
  it('refuses a manifest or index that does not match the format, and an older catalogue than the one held', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client} = make(srv);
    await client.sync();
    srv.state.mutate = (path, text) => path === 'manifest.json' ? text.replace('"format":1', '"format":2') : text;
    assert.equal((await client.sync()).error?.code, 'INVALID');
    srv.state.mutate = (_path, text) => text;
    srv.state.current = release('2026-11-01.1', [1]);
    const old = await client.sync();
    assert.deepEqual([old.state, old.version, old.error?.code], ['stale', '2026-12-06.1', 'OLDER_VERSION']);
  });
  it('treats a corrupted cache as empty rather than trusting it', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const store = memoryStore();
    await make(srv, store).client.sync();
    store.data.set('index@2026-12-06.1', store.data.get('index@2026-12-06.1')!.replace('Testna', 'Broken'));
    srv.state.online = false;
    const state = await make(srv, store).client.sync();
    assert.equal(state.state, 'unavailable');
  });
  it('times out a hanging server', async () => {
    const hanging: CatalogueFetch = (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    const client = createCatalogueClient({baseUrl: 'https://static.test/catalogue/v1', fetch: hanging, store: memoryStore(), sha256, timeoutsMs: {manifest: 20, index: 20, detail: 20}});
    const state = await client.sync();
    assert.deepEqual([state.state, state.error?.code], ['unavailable', 'TIMEOUT']);
  });
});

describe('F6C catalogue client: route details and offline use (spec §9.2)', () => {
  it('downloads a detail once, verifies it against the index and serves it from the cache afterwards', async () => {
    const srv = server(release('2026-12-06.1', [1, 2]));
    const {client} = make(srv);
    await client.sync();
    const id = srv.state.current.ids[0]!;
    const first = await client.getRoute(id);
    assert.deepEqual([first.source, first.outdated, first.detail.id, first.detail.geometry.type], ['network', false, id, 'LineString']);
    srv.state.requests.length = 0; srv.state.online = false;
    const second = await client.getRoute(id);
    assert.deepEqual([second.source, srv.state.requests.length], ['cache', 0]);
  });
  it('a route that was never opened asks for a connection when offline', async () => {
    const srv = server(release('2026-12-06.1', [1, 2]));
    const {client} = make(srv);
    await client.sync(); srv.state.online = false;
    await assert.rejects(client.getRoute(srv.state.current.ids[1]!), (error: unknown) => error instanceof CatalogueError && error.code === 'NEEDS_CONNECTION');
  });
  it('rejects a detail whose bytes differ from the index digest and stores nothing', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client, store} = make(srv);
    await client.sync();
    srv.state.mutate = (path, text) => path.includes('/routes/') ? text.replace('Testna', 'Hacked') : text;
    await assert.rejects(client.getRoute(srv.state.current.ids[0]!), (error: unknown) => error instanceof CatalogueError && error.code === 'INTEGRITY');
    assert.ok(![...store.data.keys()].some(key => key.startsWith('route@')));
  });
  it('rejects ids outside the catalogue and malformed ids without any request', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client} = make(srv);
    await client.sync(); srv.state.requests.length = 0;
    await assert.rejects(client.getRoute('osm-r999999'), (error: unknown) => error instanceof CatalogueError && error.code === 'NOT_FOUND');
    await assert.rejects(client.getRoute('../manifest'), (error: unknown) => error instanceof CatalogueError && error.code === 'INVALID');
    assert.equal(srv.state.requests.length, 0);
  });
  it('falls back to an outdated cached copy when the newer version of an opened route cannot be fetched', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client} = make(srv);
    await client.sync();
    const id = srv.state.current.ids[0]!;
    await client.getRoute(id);
    srv.state.current = release('2026-12-07.1', [1]);
    await client.sync();
    srv.state.online = false;
    const result = await client.getRoute(id);
    assert.deepEqual([result.source, result.outdated, result.version], ['cache', true, '2026-12-06.1']);
  });
  it('shares one download between simultaneous requests for the same route', async () => {
    const srv = server(release('2026-12-06.1', [1]));
    const {client} = make(srv);
    await client.sync(); srv.state.requests.length = 0;
    const id = srv.state.current.ids[0]!;
    await Promise.all([client.getRoute(id), client.getRoute(id), client.getRoute(id)]);
    assert.equal(srv.state.requests.filter(r => r.includes('/routes/')).length, 1);
  });
  it('evicts the least recently used details over budget but never a pinned route', async () => {
    const srv = server(release('2026-12-06.1', [1, 2, 3, 4]));
    const ids = srv.state.current.ids;
    const size = srv.state.current.files.get(`2026-12-06.1/routes/${ids[0]}.json`)!.length;
    const {client, store} = make(srv, memoryStore(), {maxDetailBytes: Math.floor(size * 2.5), pinned: () => [ids[0]!]});
    await client.sync();
    for (const id of ids) await client.getRoute(id);
    const kept = [...store.data.keys()].filter(key => key.startsWith('route@')).map(key => key.split('/')[1]);
    assert.ok(kept.includes(ids[0]!), 'pinned route stays');
    assert.ok(kept.includes(ids[3]!), 'the newest stays');
    assert.ok(!kept.includes(ids[1]!), 'the oldest unpinned route is evicted');
    assert.ok(kept.length <= 3);
  });
  it('prefetch reports failures per id without throwing', async () => {
    const srv = server(release('2026-12-06.1', [1, 2]));
    const {client} = make(srv);
    await client.sync();
    const [a, b] = srv.state.current.ids;
    const result = await client.prefetch([a!, 'osm-r424242', b!]);
    assert.deepEqual(result.cached, [a, b]);
    assert.deepEqual(result.failed, [{id: 'osm-r424242', code: 'NOT_FOUND'}]);
  });
});
