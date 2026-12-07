import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { HOME_REGIONS } from '../src/hiker-profile';
import { reviewSample } from '../src/route-catalogue/compose';
import { CatalogueIndexSchema, ManifestSchema, RouteDetailSchema, type RouteDetail } from '../src/route-catalogue/schema';
import type { SourceFile } from '../src/route-catalogue/types';
import { buildRelease, type RejectionsFile } from '../../../scripts/catalogue/release';
import { CONFIG, FILE_META, source, sourceFile } from './f6c-fixtures';

const rejections: RejectionsFile = {osmBase: FILE_META.osmBase, pbf: {file: 'test.pbf', sha256: 'abc'}, extractedRelations: 5, structuralSurvivors: 3, published: 2,
  items: [{relationId: 5, version: 1, name: 'X', code: 'no-name', check: 'C10', detail: 'No usable name.'}, {relationId: 6, version: 1, name: 'Y', code: 'end-not-destination', check: 'C4', detail: 'A section.'},
    {relationId: 7, version: 1, name: 'Z', code: 'duplicate', check: 'C5', detail: 'Overlaps relation 100 by 100 %.'}]};
const inputs = (reviews = {}) => ({config: CONFIG, sources: [sourceFile([source(100), source(101)])], reviews, rejections});
const parse = (files: Record<string, string>, path: string) => JSON.parse(files[path]!);

describe('F6C release build (offline, deterministic)', () => {
  it('writes the manifest, index, per-route details, report and review sheet', () => {
    const files = buildRelease(inputs());
    assert.deepEqual(Object.keys(files).sort(), ['catalogue/v1/2026-12-06.1/catalogue.geojson', 'catalogue/v1/2026-12-06.1/index.json', 'catalogue/v1/2026-12-06.1/report.json', 'catalogue/v1/2026-12-06.1/review-julijske-alpe.md',
      'catalogue/v1/2026-12-06.1/routes/osm-r100.json', 'catalogue/v1/2026-12-06.1/routes/osm-r101.json', 'catalogue/v1/manifest.json']);
    const manifest = ManifestSchema.parse(parse(files, 'catalogue/v1/manifest.json'));
    assert.equal(manifest.catalogueVersion, '2026-12-06.1'); assert.equal(manifest.routeCount, 2);
    assert.equal(manifest.files.index.sha256, createHash('sha256').update(files['catalogue/v1/2026-12-06.1/index.json']!).digest('hex'));
    assert.equal(manifest.files.index.bytes, Buffer.byteLength(files['catalogue/v1/2026-12-06.1/index.json']!));
    assert.equal(CatalogueIndexSchema.parse(parse(files, 'catalogue/v1/2026-12-06.1/index.json')).routes.length, 2);
  });
  it('is byte-for-byte reproducible', () => assert.deepEqual(buildRelease(inputs()), buildRelease(inputs())));
  it('marks routes unreviewed until a human signs the exact sample, then checked', () => {
    assert.equal(ManifestSchema.parse(parse(buildRelease(inputs()), 'catalogue/v1/manifest.json')).counts.byStatus.unreviewed, 2);
    const sampleIds = reviewSample(['osm-r100', 'osm-r101'], CONFIG.review);
    const signed = {'julijske-alpe': {batch: 'julijske-alpe', result: 'passed' as const, reviewer: 'Test Reviewer', reviewedAt: '2026-12-08', sampleIds}};
    const manifest = ManifestSchema.parse(parse(buildRelease(inputs(signed)), 'catalogue/v1/manifest.json'));
    assert.deepEqual(manifest.counts.byStatus, {checked: 2});
    assert.equal(manifest.batches[0]!.review.reviewer, 'Test Reviewer');
    const wrong = ManifestSchema.parse(parse(buildRelease(inputs({'julijske-alpe': {...signed['julijske-alpe'], sampleIds: ['osm-r100']}})), 'catalogue/v1/manifest.json'));
    assert.deepEqual(wrong.counts.byStatus, {unreviewed: 2});
  });
  it('disambiguates routes that share a display name', () => {
    const names = (parse(buildRelease(inputs()), 'catalogue/v1/2026-12-06.1/index.json').routes as {name: string}[]).map(route => route.name);
    assert.equal(new Set(names).size, 2);
  });
  it('reports the funnel, rejection reasons and diversity', () => {
    const report = parse(buildRelease(inputs()), 'catalogue/v1/2026-12-06.1/report.json');
    assert.deepEqual(report.funnel, {extractedRelations: 5, structuralSurvivors: 3, published: 2, rejectedByReason: {duplicate: 1, 'end-not-destination': 1, 'no-name': 1}});
    assert.equal(report.published.byArea['julijske-alpe'].routes, 2);
    assert.equal(report.published.all.destination.peak, 2);
    assert.equal(report.rejections.length, 3);
  });
  it('fails loudly on stale or inconsistent inputs instead of publishing them', () => {
    const stale: SourceFile = {...sourceFile([source(100)]), osmBase: '2025-01-01T00:00:00Z'};
    assert.throws(() => buildRelease({...inputs(), sources: [stale]}), /rerun prepare/);
    const elsewhere = {...CONFIG, batches: [{id: 'julijske-alpe', area: 'pohorje-kozjak' as const, bbox: [0, 0, 1, 1] as [number, number, number, number]}]};
    assert.throws(() => buildRelease({...inputs(), config: elsewhere}), /belongs to area/);
    assert.throws(() => buildRelease({...inputs(), sources: [sourceFile([source(100)]), sourceFile([source(100)], 'other')]}), /Unknown batch|Duplicate/);
  });
});

// The committed data under catalogue/v1 (built from data/catalogue). These are the C1 acceptance checks on real output.
const ROOT = join(__dirname, '../../..');
const MANIFEST = join(ROOT, 'catalogue/v1/manifest.json');
describe('F6C committed catalogue release', () => {
  const manifest = ManifestSchema.parse(JSON.parse(readFileSync(MANIFEST, 'utf8')));
  const base = join(ROOT, 'catalogue/v1', manifest.catalogueVersion);
  const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(base, 'index.json'), 'utf8')));
  const details = new Map(index.routes.map(route => [route.id, RouteDetailSchema.parse(JSON.parse(readFileSync(join(base, 'routes', `${route.id}.json`), 'utf8')))]));
  const report = JSON.parse(readFileSync(join(base, 'report.json'), 'utf8'));
  const routeFiles = readdirSync(join(base, 'routes'));

  it('has a manifest that matches the index file and the route files exactly', () => {
    assert.equal(manifest.files.index.sha256, createHash('sha256').update(readFileSync(join(base, 'index.json'))).digest('hex'));
    assert.equal(index.routes.length, manifest.routeCount); assert.equal(routeFiles.length, manifest.routeCount);
    assert.ok(manifest.routeCount >= 50, 'the pilot catalogue is a real one');
    assert.equal(new Set(index.routes.map(route => route.id)).size, index.routes.length);
    assert.equal(new Set(index.routes.map(route => route.name)).size, index.routes.length, 'display names are unique');
  });
  it('records source, licence, retrieval snapshot and verification for every route (AC1)', () => {
    for (const [id, detail] of details) {
      assert.equal(detail.provenance.osm.url, `https://www.openstreetmap.org/relation/${id.slice(5)}`);
      assert.equal(detail.provenance.licence.name, 'ODbL 1.0'); assert.match(detail.provenance.attribution, /OpenStreetMap contributors/);
      assert.equal(detail.provenance.osmBase, manifest.osmBase); assert.ok(detail.checks.length === 11);
      for (const check of detail.checks.filter(item => ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C10', 'C11'].includes(item.id))) assert.equal(check.passed, true, `${id} ${check.id}`);
      if (detail.provenance.elevation) { assert.equal(detail.provenance.elevation.licence.name, 'CC BY 4.0'); assert.match(detail.provenance.elevation.attribution, /Geodetska uprava/); }
    }
  });
  it('never invents a figure: no published values, measured values only, nulls stay null (AC4)', () => {
    for (const [id, detail] of details) {
      const summary = index.routes.find(route => route.id === id)!;
      assert.equal('published' in summary, false);
      assert.equal(summary.estimate === null, summary.ascentMeters === null, `${id} estimate follows measured ascent`);
      if (summary.estimate) { assert.equal(summary.estimate.provisional, true); assert.equal(summary.estimate.model, 'din33466-x0.75'); }
      if (summary.ascentMeters === null) {
        assert.deepEqual([summary.descentMeters, summary.maxElevationMeters, detail.profile], [null, null, null]);
        assert.ok(detail.geometry.coordinates.every(c => c[2] === null), `${id}: no elevation on any vertex`);
      } else assert.ok(detail.geometry.coordinates.every(c => c[2] !== null), `${id}: elevation on every vertex`);
      assert.equal(summary.homeRegion === null, detail.provenance.municipality === null, `${id}: a region comes with its municipality`);
      if (summary.homeRegion) assert.ok((HOME_REGIONS as readonly string[]).includes(summary.homeRegion), `${id}: a known statistical region`);
      assert.ok(summary.difficulty.level !== 'easy' || summary.difficulty.basis === 'sac-scale', `${id}: easy only from sac_scale`);
      assert.ok(summary.difficulty.level !== 'unknown' || summary.difficulty.basis === null);
    }
  });
  it('has a route format fit for planning, GPS navigation and offline use', () => {
    for (const [id, detail] of details) {
      const line = detail.geometry.coordinates;
      assert.ok(line.length >= 2 && line.length <= 3993, id);
      assert.ok(line.every(c => c[0] >= 13 && c[0] <= 16.7 && c[1] >= 45.3 && c[1] <= 46.95), `${id}: GeoJSON [lon, lat] inside Slovenia`);
      const summary = index.routes.find(route => route.id === id)!;
      assert.deepEqual([line[0]![0], line[0]![1]], [summary.start.longitude, summary.start.latitude]);
      assert.deepEqual([line.at(-1)![0], line.at(-1)![1]], [summary.end.longitude, summary.end.latitude]);
      assert.ok(detail.keyPoints.every((point, i, all) => i === 0 || point.alongMeters >= all[i - 1]!.alongMeters), `${id}: key points ordered along the route`);
      assert.ok(detail.keyPoints.every(point => point.alongMeters <= summary.distanceMeters + 5));
      assert.match(detail.contentHash, /^[0-9a-f]{28}$/);
      assert.ok(Buffer.byteLength(readFileSync(join(base, 'routes', `${id}.json`))) < 120_000, `${id}: detail ≤ 120 KB`);
    }
  });
  it('lists every extracted relation exactly once, as published or rejected with a reason (AC3)', () => {
    const rejected = report.rejections as {relationId: number; code: string; detail: string; check: string}[];
    assert.equal(new Set(rejected.map(item => item.relationId)).size, rejected.length);
    assert.equal(rejected.length + manifest.routeCount, report.funnel.extractedRelations);
    assert.ok(rejected.every(item => item.code && item.detail && /^C\d+$/.test(item.check)));
    const published = new Set(index.routes.map(route => Number(route.id.slice(5))));
    assert.ok(rejected.every(item => !published.has(item.relationId)));
    for (const editorial of [1675080, 16114976]) assert.equal(published.has(editorial), false, 'editorial routes are not published twice');
  });
  it('keeps every route in its batch area and never marks an unsigned batch as checked', () => {
    for (const batch of manifest.batches) {
      const routes = index.routes.filter(route => route.batch === batch.id);
      assert.equal(routes.length, batch.routes);
      assert.ok(routes.every(route => route.area === batch.area));
      assert.ok(routes.every(route => route.status === (batch.review.state === 'passed' ? 'checked' : 'unreviewed')));
      assert.ok(batch.review.sampleIds.length >= Math.min(5, routes.length));
    }
  });
  it('gives every pilot route the statistical region of its start (Eurostat LAU–NUTS), or says nothing', () => {
    const withRegion = index.routes.filter(route => route.homeRegion !== null).length;
    assert.ok(withRegion / index.routes.length >= 0.95, `${withRegion} of ${index.routes.length} routes have a region`);
    assert.equal(manifest.regions.licence.name, 'CC BY 4.0');
    const expected: Record<string, string[]> = {'julijske-alpe': ['gorenjska', 'goriska'], 'pohorje-kozjak': ['podravska', 'koroska', 'savinjska']};
    for (const route of index.routes) if (route.homeRegion && route.area) assert.ok(expected[route.area]!.includes(route.homeRegion), `${route.id}: ${route.area} start in ${route.homeRegion}`);
  });
  it('pins every detail file by hash in the index, so a downloaded route can be verified (C2 delivery contract)', () => {
    assert.deepEqual(Object.keys(index.details).sort(), index.routes.map(route => route.id).sort());
    for (const route of index.routes) {
      const bytes = readFileSync(join(base, 'routes', `${route.id}.json`));
      assert.equal(index.details[route.id]!.sha256, createHash('sha256').update(bytes).digest('hex'), route.id);
      assert.equal(index.details[route.id]!.bytes, bytes.length, route.id);
    }
    assert.match(manifest.files.routes.pattern, /^\d{4}-\d{2}-\d{2}\.\d+\/routes\/\{id\}\.json$/);
    assert.equal(manifest.files.index.path, `${manifest.catalogueVersion}/index.json`);
  });
  it('publishes the ODbL derived-database export, pinned by the manifest, with licence notice and every route', () => {
    const exported = manifest.files.export!;
    assert.ok(exported, 'the manifest lists the export');
    const bytes = readFileSync(join(ROOT, 'catalogue/v1', exported.path));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), exported.sha256);
    assert.equal(bytes.length, exported.bytes);
    const geo = JSON.parse(bytes.toString('utf8'));
    assert.equal(geo.type, 'FeatureCollection');
    assert.equal(geo.licence.name, 'ODbL 1.0');
    assert.match(geo.notice, /Derived Database of OpenStreetMap/);
    assert.ok(geo.attribution.includes('© OpenStreetMap contributors') && geo.attribution.some((a: string) => a.includes('CC BY 4.0')));
    assert.deepEqual(geo.features.map((f: {id: string}) => f.id).sort(), index.routes.map(r => r.id).sort());
    for (const feature of geo.features) {
      assert.equal(feature.geometry.type, 'LineString');
      assert.deepEqual(feature.geometry, details.get(feature.id)!.geometry, 'the export carries the published line');
      assert.equal(feature.properties.osm.url, `https://www.openstreetmap.org/relation/${feature.properties.osm.relationId}`);
      assert.equal(feature.properties.status, 'unreviewed');
    }
  });
  it('stays inside the size budgets (spec §12): summary, index, detail and release', () => {
    const indexBytes = readFileSync(join(base, 'index.json')).length;
    const perRoute = indexBytes / index.routes.length;
    // Spec §12 rev. 4: measured at 118 routes, a summary with its detail digest is about 1.16 KB raw and 0.33 KB gzipped
    // (the encoded overview and the hashes do not compress), so the 1 000-route budget is 1.3 MB raw / 400 KB gzipped.
    assert.ok(perRoute <= 1300, `index ${Math.round(perRoute)} B per route (summary + a 100 B detail digest)`);
    assert.ok(indexBytes * (1000 / index.routes.length) <= 1.3 * 1024 * 1024, 'the index projects to ≤ 1.3 MB at 1 000 routes');
    assert.ok(gzipSync(readFileSync(join(base, 'index.json'))).length * (1000 / index.routes.length) <= 400 * 1024, 'the gzipped index projects to ≤ 400 KB at 1 000 routes');
    for (const route of index.routes) assert.ok(index.details[route.id]!.bytes <= 120 * 1024, `${route.id} detail ≤ 120 KB`);
    for (const route of index.routes) assert.ok(JSON.stringify(route).length <= 1400, `${route.id} summary ≤ 1.4 KB`);
    const total = [join(base, 'index.json'), join(base, 'report.json'), join(base, 'catalogue.geojson'), ...routeFiles.map(name => join(base, 'routes', name))].reduce((sum, file) => sum + readFileSync(file).length, 0);
    assert.ok(total <= 25 * 1024 * 1024, 'release ≤ 25 MB');
    const manifestBytes = readFileSync(join(ROOT, 'catalogue/v1/manifest.json')).length;
    assert.ok(manifestBytes <= 8 * 1024, `the manifest is fetched on every start: ${manifestBytes} B`);
  });
  it('commits the exact sources the release is built from (AC2)', () => {
    const dir = join(ROOT, 'data/catalogue/sources');
    const ids = readdirSync(dir).filter(name => name.endsWith('.json.gz')).flatMap(name => (JSON.parse(gunzipSync(readFileSync(join(dir, name))).toString()) as SourceFile).routes.map(route => `osm-r${route.relation.id}`));
    assert.deepEqual([...ids].sort(), index.routes.map(route => route.id).sort());
    assert.ok(existsSync(join(ROOT, 'data/catalogue/README.md')), 'the register and reproduction steps are committed');
  });
});
void ({} as RouteDetail);
