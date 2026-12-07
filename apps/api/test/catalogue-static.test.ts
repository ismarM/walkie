import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import request from 'supertest';
import { CatalogueIndexSchema, ManifestSchema, RouteDetailSchema, createCatalogueClient, type CatalogueStore } from '@walkie/shared';
import { createApp as realApp } from '../src/app';
import { createPois, createWeather } from '../src/enrichment';
import { catalogueStatic, findCatalogueRoot } from '../src/catalogue/static';

// F6C C2: static serving of the committed catalogue, and the shared client against the real HTTP server.
const REPO_CATALOGUE = resolve(__dirname, '../../../catalogue');
const offline: typeof fetch = async () => { throw new Error('upstream unavailable'); };
const createApp = () => realApp(undefined, createWeather(offline), createPois(offline));
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const manifestText = readFileSync(join(REPO_CATALOGUE, 'v1/manifest.json'), 'utf8');
const manifest = ManifestSchema.parse(JSON.parse(manifestText));
const version = manifest.catalogueVersion;

describe('F6C static catalogue serving (spec §7, §8.1)', () => {
  const previous = process.env.WALKIE_CATALOGUE_DIR;
  process.env.WALKIE_CATALOGUE_DIR = REPO_CATALOGUE;
  after(() => { if (previous === undefined) delete process.env.WALKIE_CATALOGUE_DIR; else process.env.WALKIE_CATALOGUE_DIR = previous; });

  it('serves the manifest with a short revalidation lifetime and an ETag', async () => {
    const result = await request(createApp()).get('/catalogue/v1/manifest.json').expect(200);
    assert.match(result.headers['content-type']!, /^application\/json/);
    assert.equal(result.headers['cache-control'], 'public, max-age=300, must-revalidate');
    assert.equal(result.headers['x-content-type-options'], 'nosniff');
    assert.ok(result.headers.etag);
    assert.deepEqual(ManifestSchema.parse(result.body), manifest);
  });
  it('serves the index and details as immutable files whose bytes match the committed hashes', async () => {
    const app = createApp();
    const index = await request(app).get(`/catalogue/v1/${manifest.files.index.path}`).buffer(true).expect(200);
    assert.equal(index.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(sha256(index.text), manifest.files.index.sha256, 'the served index is exactly the file the manifest pins');
    const parsed = CatalogueIndexSchema.parse(JSON.parse(index.text));
    const first = parsed.routes[0]!;
    const detail = await request(app).get(`/catalogue/v1/${version}/routes/${first.id}.json`).buffer(true).expect(200);
    assert.equal(sha256(detail.text), parsed.details[first.id]!.sha256);
    assert.equal(RouteDetailSchema.parse(JSON.parse(detail.text)).id, first.id);
  });
  it('serves the ODbL export as GeoJSON, immutable, with the bytes the manifest pins', async () => {
    const exported = manifest.files.export!;
    const result = await request(createApp()).get(`/catalogue/v1/${exported.path}`).buffer(true).expect(200);
    assert.match(result.headers['content-type']!, /^application\/geo\+json/);
    assert.equal(result.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(sha256(result.text), exported.sha256);
  });
  it('answers a conditional request with 304 and supports HEAD', async () => {
    const app = createApp();
    const first = await request(app).get('/catalogue/v1/manifest.json').expect(200);
    await request(app).get('/catalogue/v1/manifest.json').set('If-None-Match', first.headers.etag!).expect(304);
    const head = await request(app).head('/catalogue/v1/manifest.json').expect(200);
    assert.equal(head.headers['cache-control'], 'public, max-age=300, must-revalidate');
  });
  it('serves nothing but the documented files: no listing, review sheets, traversal, other methods or unknown routes', async () => {
    const app = createApp();
    const files = readdirSync(join(REPO_CATALOGUE, 'v1', version));
    const review = files.find(name => name.startsWith('review-'))!;
    for (const path of ['/catalogue/v1/', '/catalogue/v1', `/catalogue/v1/${version}/`, `/catalogue/v1/${version}/routes/`, `/catalogue/v1/${version}/${review}`,
      `/catalogue/v1/${version}/routes/osm-r0.json`, '/catalogue/v1/../../package.json', '/catalogue/v1/%2e%2e/%2e%2e/package.json', `/catalogue/v1/${version}/routes/..%2f..%2fmanifest.json`,
      '/catalogue/v1/1999-01-01.1/index.json', '/catalogue/v2/manifest.json']) {
      const result = await request(app).get(path);
      assert.equal(result.status, 404, path);
      if (result.headers['content-type']?.includes('json')) assert.equal(result.body.error?.code ?? 'INVALID_REQUEST', 'INVALID_REQUEST', path);
    }
    const post = await request(app).post('/catalogue/v1/manifest.json').send({}).expect(405);
    assert.equal(post.headers.allow, 'GET, HEAD');
  });
  it('does not disturb the other endpoints', async () => {
    const result = await request(createApp()).get('/api/health').expect(200);
    assert.deepEqual(result.body, {status: 'ok'});
  });
  it('answers 404 (not 500) when no catalogue is installed', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'walkie-empty-'));
    process.env.WALKIE_CATALOGUE_DIR = empty;
    try {
      assert.equal(findCatalogueRoot(), null);
      await request(createApp()).get('/catalogue/v1/manifest.json').expect(404);
    } finally { process.env.WALKIE_CATALOGUE_DIR = REPO_CATALOGUE; }
  });
  it('finds the catalogue from a subdirectory of the repository when no override is set', () => {
    assert.equal(findCatalogueRoot({}, resolve(__dirname, '..')), REPO_CATALOGUE);
    assert.equal(findCatalogueRoot({}, tmpdir()), null);
  });
  it('rejects a catalogue file that is not a valid file name even when present on disk', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'walkie-cat-'));
    mkdirSync(join(dir, 'v1', version, 'routes'), {recursive: true});
    writeFileSync(join(dir, 'v1/manifest.json'), manifestText);
    writeFileSync(join(dir, 'v1', version, 'routes', 'Bad_Name.json'), '{}');
    writeFileSync(join(dir, 'v1', 'secret.json'), '{"secret":true}');
    const express = (await import('express')).default;
    const app = express(); app.use(catalogueStatic(dir));
    await request(app).get(`/catalogue/v1/${version}/routes/Bad_Name.json`).expect(404);
    await request(app).get('/catalogue/v1/secret.json').expect(404);
    await request(app).get('/catalogue/v1/manifest.json').expect(200);
  });
});

describe('F6C catalogue client against the real HTTP server (offline fallback, end to end)', () => {
  const memory = (): CatalogueStore & {data: Map<string, string>} => {
    const data = new Map<string, string>();
    return {data, get: async key => data.get(key) ?? null, set: async (key, value) => { data.set(key, value); }, remove: async key => { data.delete(key); }};
  };
  it('syncs, opens a route, then keeps working after the server goes away', async () => {
    process.env.WALKIE_CATALOGUE_DIR = REPO_CATALOGUE;
    const server = createApp().listen(0);
    const {port} = server.address() as AddressInfo;
    const store = memory();
    const client = createCatalogueClient({baseUrl: `http://127.0.0.1:${port}/catalogue/v1`, fetch: (url, init) => fetch(url, init), store, sha256});
    const synced = await client.sync();
    assert.deepEqual([synced.state, synced.version, synced.index?.routes.length], ['fresh', version, manifest.routeCount]);
    const id = synced.index!.routes[0]!.id;
    const route = await client.getRoute(id);
    assert.deepEqual([route.source, route.detail.id], ['network', id]);
    await new Promise<void>(done => server.close(() => done()));
    const stale = await createCatalogueClient({baseUrl: `http://127.0.0.1:${port}/catalogue/v1`, fetch: (url, init) => fetch(url, init), store, sha256, timeoutsMs: {manifest: 500, index: 500, detail: 500}}).sync();
    assert.deepEqual([stale.state, stale.index?.routes.length, stale.error?.code], ['stale', manifest.routeCount, 'NETWORK']);
  });
});
