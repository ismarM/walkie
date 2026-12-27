import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CatalogueIndexSchema, RouteDetailSchema, homeRoutes, listedCatalogueRoute, listedPhotoRoute, verifiedTrail, type RouteDetail, type RouteSummary } from '@walkie/shared';
import { HOLD_NOTE, HOLD_TEXT } from '../src/catalogue/catalogue-format';
import { figuresLine } from '../src/my-routes/format';
import { catalogueRouteInfo, photoRouteInfo, summaryRouteInfo, type RouteInfo } from '../src/route-info';

// UI5: the details of all 122 routes, from the committed data.
const ROOT = join(__dirname, '../../../catalogue/v1');
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).files.index.path), 'utf8')));
const details = new Map<string, RouteDetail>(index.routes.map(route => [route.id, RouteDetailSchema.parse(JSON.parse(readFileSync(join(ROOT, index.catalogueVersion, 'routes', `${route.id}.json`), 'utf8')))]));
const photo = (id: string) => photoRouteInfo(homeRoutes.find(route => route.id === id)!);
const valuesOf = (info: RouteInfo) => info.figures.map(figure => figure.value.replace('≈ ', ''));
/** The same three values as the row in "Vse poti" (without its arrows). */
const listed = (route: Parameters<typeof figuresLine>[0]) => figuresLine(route).text.split(' · ').filter(Boolean).map(part => part.replace(/^[↑≈] /, ''));

test('UI5 AC1/AC3: all 122 routes give the parts of the screen, with exactly the figures of the list', () => {
  assert.equal(index.routes.length + homeRoutes.length, 122);
  for (const route of index.routes) {
    const info = catalogueRouteInfo(details.get(route.id)!);
    assert.deepEqual(valuesOf(info), listed(listedCatalogueRoute(route)), route.id);
    assert.deepEqual({...info, line: null, sheet: null}, summaryRouteInfo(route), `${route.id}: nothing at the top changes when the route has loaded`);
    assert.equal(info.line!.coordinates.length, details.get(route.id)!.geometry.coordinates.length);
    assert.match(info.direction, route.loop ? /^Krožna pot$/ : /^V eno smer( · .+ → .+)?$/);
    assert.equal(info.figures.length, route.ascentMeters === null ? 1 : 3, 'unknown values are left out');
    assert.equal(info.line!.profile === null, route.ascentMeters === null);
    assert.equal(info.line!.missing === null, route.ascentMeters !== null, 'a missing profile says why');
  }
  for (const route of homeRoutes) assert.deepEqual(valuesOf(photoRouteInfo(route)), listed(listedPhotoRoute(route)), route.id);
});

test('UI5 AC2: "Nepregledano" on every catalogue route, "Preverjena trasa" only on two photo routes; all 15 held routes say why', () => {
  assert.ok(index.routes.every(route => summaryRouteInfo(route).status === 'unreviewed'));
  assert.deepEqual(homeRoutes.map(route => [route.id, photoRouteInfo(route).status]), [['lovrenska-jezera', 'verified'], ['storzic', 'verified'], ['ojstrica', null], ['piramida', null]]);
  const held = index.routes.filter(route => route.holds.length > 0);
  assert.equal(held.length, 15);
  for (const route of index.routes) assert.deepEqual(summaryRouteInfo(route).holds, route.holds.length ? [...route.holds.map((hold: RouteSummary['holds'][number]) => HOLD_TEXT[hold]), HOLD_NOTE] : []);
});

test('UI5 §3.1/§4: the photo routes: measured figures only with a verified trail, published ones say so, unknown ones are left out', () => {
  assert.deepEqual(valuesOf(photo('lovrenska-jezera')), ['10,2 km', '1.053 m', '4 h 10 min']);
  assert.deepEqual(valuesOf(photo('storzic')), ['3,5 km', '1.010 m', '2 h 45 min']);
  assert.deepEqual(valuesOf(photo('ojstrica')), ['20 min']); assert.deepEqual(valuesOf(photo('piramida')), ['15–30 min']);
  assert.equal(photo('storzic').figuresNote, null); assert.equal(photo('ojstrica').figuresNote, 'Podatki po objavljenem opisu · Turizem Bled');
  assert.equal(photo('lovrenska-jezera').direction, 'V eno smer · Lovrenc na Pohorju → Lovrenška jezera');
  assert.equal(photo('storzic').line!.coordinates.length, verifiedTrail('storzic')!.geometry.coordinates.length);
  assert.deepEqual([photo('ojstrica').line, photo('piramida').line], [null, null]);
  assert.deepEqual([photo('storzic').line!.profile!.min, photo('storzic').line!.profile!.max], [verifiedTrail('storzic')!.stats.minElevationMeters, verifiedTrail('storzic')!.stats.maxElevationMeters]);
});

test('UI5 AC8: the sheet keeps every description, check, source and licence of the old screens', () => {
  for (const route of homeRoutes) {
    const {sheet, photoCredit} = photoRouteInfo(route), trail = verifiedTrail(route.id), urls = sheet!.links.map(link => link.url);
    assert.equal(sheet!.description, route.description);
    for (const text of [route.itinerary, route.tag]) assert.ok(sheet!.facts.includes(text));
    for (const url of [route.source.url, route.photo.url, route.photo.licenseUrl, ...(route.preset?.sources ?? []), ...(route.difficulty.level === 'unknown' ? [] : [route.difficulty.sourceUrl])]) assert.ok(urls.includes(url), url);
    for (const text of [route.photo.author, route.photo.license, route.photo.title]) assert.ok(photoCredit!.includes(text));
    assert.ok(sheet!.published!.some(line => line.includes(route.source.name)));
    if (!trail) continue;
    assert.deepEqual(sheet!.checks.map(check => check.label), trail.checks.map(check => check.label));
    assert.deepEqual(sheet!.points.map(point => point.label), trail.keyPoints.map(point => point.label));
    for (const url of [trail.provenance.relation.url, trail.provenance.licence.url, ...(trail.elevation.status === 'verified' ? [trail.elevation.licence.url] : [])]) assert.ok(urls.includes(url), url);
    assert.ok(trail.elevation.status === 'verified' && photoRouteInfo(route).line!.credit.includes(trail.elevation.attribution));
  }
  // The published figures of the two verified trails are only here.
  assert.equal(photo('storzic').sheet!.published![0], '3,6 km · ≈ 3 h 5 min · ↑ 1.015 m');
  assert.ok(photo('ojstrica').sheet!.published!.includes('Razdalja in vzpon nista navedena.'));
  for (const detail of details.values()) {
    const {sheet, line} = catalogueRouteInfo(detail), urls = sheet!.links.map(link => link.url), {provenance} = detail;
    assert.equal(sheet!.description, detail.description.text);
    assert.deepEqual(sheet!.checks, detail.checks.map(({id, label, passed}) => ({id, label, passed})));
    assert.equal(sheet!.points.length, detail.keyPoints.length);
    for (const url of [provenance.osm.url, provenance.licence.url, ...(provenance.elevation ? [provenance.elevation.licence.url] : [])]) assert.ok(urls.includes(url));
    assert.ok(line!.credit.includes(provenance.attribution));
    if (provenance.municipality) assert.ok(sheet!.credits.some(credit => credit.includes(provenance.municipality!)));
    assert.equal(new Set([...sheet!.checksIntro, ...sheet!.facts, ...sheet!.links.map(link => link.label)]).size, sheet!.checksIntro.length + sheet!.facts.length + sheet!.links.length, 'no line twice');
  }
});
