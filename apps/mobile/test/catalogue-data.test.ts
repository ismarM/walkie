import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createCatalogueClient, CatalogueIndexSchema, RouteDetailSchema, sha256Hex, type CatalogueFetch } from '@walkie/shared';
import { catalogueBaseUrl } from '../src/catalogue/catalogue-config';
import { catalogueNote, checkedDate, difficultyOf, itineraryOf, measuredFigures, routeTitleLine, STATUS_LABEL, UNREVIEWED_LABEL } from '../src/catalogue/catalogue-format';
import { createFileCatalogueStore, fileNameFor, type CatalogueFiles } from '../src/catalogue/file-store';
import { cataloguePreviewLine } from '../src/catalogue/preview-line';

const ROOT = join(__dirname, '../../../catalogue/v1');
const manifestText = readFileSync(join(ROOT, 'manifest.json'), 'utf8');
const version = JSON.parse(manifestText).catalogueVersion as string;
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'index.json'), 'utf8')));
const detailOf = (id: string) => RouteDetailSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'routes', `${id}.json`), 'utf8')));

test('F6C C3 config: the catalogue URL is the API origin plus /catalogue/v1, and unsafe URLs give none', () => {
  assert.equal(catalogueBaseUrl('https://abc.trycloudflare.com'), 'https://abc.trycloudflare.com/catalogue/v1');
  assert.equal(catalogueBaseUrl('http://192.168.1.5:3001/'), 'http://192.168.1.5:3001/catalogue/v1');
  assert.equal(catalogueBaseUrl('https://host/api/'), 'https://host/api/catalogue/v1');
  for (const bad of [undefined, '', 'not a url', 'ftp://host', 'https://user:pw@host', 'https://host?x=1', 'https://host#a']) assert.equal(catalogueBaseUrl(bad), null, String(bad));
});

test('F6C C3 file store: keys map to flat file names and nothing can escape the catalogue directory', () => {
  assert.equal(fileNameFor('manifest'), 'manifest.json');
  assert.equal(fileNameFor('route@2026-12-06.1/osm-r12'), 'route@2026-12-06.1__osm-r12.json');
  for (const bad of ['../x', 'a/../b', '', ' x', 'x y', 'a\\b', '/abs', 'x'.repeat(121), 'ž']) assert.throws(() => fileNameFor(bad), String(bad));
  const mem = new Map<string, string>();
  const files: CatalogueFiles = {read: async n => mem.get(n) ?? null, write: async (n, t) => { mem.set(n, t); }, remove: async n => { mem.delete(n); }};
  const store = createFileCatalogueStore(files);
  return (async () => {
    assert.equal(await store.get('manifest'), null);
    await store.set('manifest', '{}'); assert.equal(await store.get('manifest'), '{}'); assert.deepEqual([...mem.keys()], ['manifest.json']);
    await store.remove('manifest'); assert.equal(await store.get('manifest'), null);
    await assert.rejects(store.set('../evil', 'x'));
  })();
});

test('F6C C3: the shared client works on the file store with the device SHA-256, survives a restart and goes offline', async () => {
  const mem = new Map<string, string>();
  const files: CatalogueFiles = {read: async n => mem.get(n) ?? null, write: async (n, t) => { mem.set(n, t); }, remove: async n => { mem.delete(n); }};
  let online = true;
  const fetcher: CatalogueFetch = async url => {
    if (!online) throw new Error('offline');
    const path = url.replace('https://dev.test/catalogue/v1/', '');
    const text = path === 'manifest.json' ? manifestText : readFileSync(join(ROOT, path), 'utf8');
    return {ok: true, status: 200, text: async () => text};
  };
  const make = () => createCatalogueClient({baseUrl: 'https://dev.test/catalogue/v1', fetch: fetcher, store: createFileCatalogueStore(files), sha256: sha256Hex});
  const first = await make().sync();
  assert.deepEqual([first.state, first.index?.routes.length], ['fresh', index.routes.length]);
  const id = index.routes[0]!.id;
  const opened = await make().getRoute(id);
  assert.deepEqual([opened.source, opened.detail.id], ['network', id]);
  online = false;
  const restarted = make();
  assert.equal((await restarted.cached()).index?.routes.length, index.routes.length, 'first paint after restart needs no network');
  assert.equal((await restarted.sync()).state, 'stale');
  assert.equal((await restarted.getRoute(id)).source, 'cache', 'an opened route works offline');
  const other = index.routes[1]!.id;
  await assert.rejects(restarted.getRoute(other), /connection/i);
});

test('F6C C3 format: only measured figures, never a walking time; difficulty only from tags', () => {
  const route = index.routes.find(r => r.ascentMeters !== null && r.difficulty.level !== 'unknown')!;
  const figures = measuredFigures(route);
  assert.deepEqual(figures.map(f => f.key), ['distance', 'ascent', 'descent', 'highest']);
  assert.ok(figures.every(f => !/ur|min|h\b/.test(f.value)), 'no time unit appears');
  const noElevation = index.routes.find(r => r.ascentMeters === null)!;
  assert.deepEqual(measuredFigures(noElevation).map(f => f.key), ['distance'], 'missing elevation shows no ascent, no highest point');
  assert.deepEqual(difficultyOf({...route, difficulty: {level: 'unknown', basis: null, sacScale: null}}), {level: 'unknown'});
  const known = difficultyOf(route);
  assert.ok(known.level !== 'unknown' && known.classification.includes('sac_scale') && known.sourceUrl.startsWith('https://www.openstreetmap.org/relation/'));
  assert.equal(STATUS_LABEL.unreviewed, UNREVIEWED_LABEL);
  assert.ok(routeTitleLine(route).includes('·'));
  assert.equal(itineraryOf({from: 'A', to: 'B', loop: false}), 'A → B · enosmerno');
  assert.equal(itineraryOf({from: null, to: null, loop: true}), 'Krožna pot');
});

test('F6C C3 format: the offline note is calm, dated and absent when nothing needs saying', () => {
  const at = Date.UTC(2026, 11, 7, 12);
  assert.equal(checkedDate(at), '7. 12. 2026');
  assert.equal(catalogueNote({status: 'ready', freshness: 'stale', checkedAt: at, routeCount: 10}), 'Prikazujem shranjene poti · posodobljeno 7. 12. 2026');
  assert.equal(catalogueNote({status: 'ready', freshness: 'stale', checkedAt: null, routeCount: 10}), 'Prikazujem shranjene poti');
  assert.equal(catalogueNote({status: 'ready', freshness: 'fresh', checkedAt: at, routeCount: 10}), null);
  assert.equal(catalogueNote({status: 'unavailable', freshness: null, checkedAt: null, routeCount: 0}), 'Več poti se naloži, ko bo povezava na voljo.');
  assert.equal(catalogueNote({status: 'loading', freshness: null, checkedAt: null, routeCount: 0}), null);
  assert.equal(catalogueNote({status: 'unconfigured', freshness: null, checkedAt: null, routeCount: 0}), null);
});

test('F6C C3 3D: a catalogue route previews its own line with measured figures and an unreviewed caption, never "verified"', () => {
  const summary = index.routes.find(r => r.ascentMeters !== null)!;
  const detail = detailOf(summary.id);
  const line = cataloguePreviewLine(detail);
  assert.equal(line.coordinates.length, detail.geometry.coordinates.length);
  assert.deepEqual(line.coordinates[0], {latitude: detail.geometry.coordinates[0]![1], longitude: detail.geometry.coordinates[0]![0]});
  assert.ok(line.caption.includes(UNREVIEWED_LABEL));
  assert.ok(!/preverjen/i.test(`${line.caption} ${line.sheetTitle} ${line.note.replace('ni preverjen', '')}`), 'does not call itself verified');
  assert.deepEqual(line.metrics.map(m => m[1]), ['Dolžina', 'Vzpon', 'Najvišje']);
  assert.ok(line.note.includes('Časa ne prikazujemo'));
});

test('F6C C3 data: every route in the committed index opens through the same validation the device uses', () => {
  for (const summary of index.routes) {
    const detail = detailOf(summary.id);
    assert.equal(detail.id, summary.id);
    assert.equal(detail.status, 'unreviewed', `${summary.id} is never shown as verified`);
  }
});
