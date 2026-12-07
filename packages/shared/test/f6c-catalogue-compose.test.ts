import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CatalogueBuildError, composeRoute, reviewSample, reviewState, routeHolds } from '../src/route-catalogue/compose';
import { decodePolyline } from '../src/route-catalogue/geometry';
import { RouteDetailSchema, RouteSummarySchema } from '../src/route-catalogue/schema';
import { CONFIG, FILE_META, source } from './f6c-fixtures';
import { densify } from '../src/trail/pipeline';

describe('F6C route composition (spec §6)', () => {
  it('builds a valid summary and detail with measured figures, key points and provenance', () => {
    const {summary, detail, area, elevationUsable} = composeRoute(source(), FILE_META, CONFIG, 'unreviewed');
    assert.equal(RouteSummarySchema.safeParse(summary).success, true);
    assert.equal(RouteDetailSchema.safeParse(detail).success, true);
    assert.equal(area, 'julijske-alpe'); assert.equal(elevationUsable, true);
    assert.equal(summary.id, 'osm-r100'); assert.equal(summary.kind, 'osm'); assert.equal(summary.homeRegion, null);
    assert.ok(Math.abs(summary.distanceMeters - 3000) < 40, `${summary.distanceMeters}`);
    assert.ok(summary.ascentMeters! > 740 && summary.ascentMeters! <= 800, `ascent ${summary.ascentMeters}`);
    assert.equal(summary.descentMeters, 0);
    assert.equal(summary.maxElevationMeters, 1500); assert.equal(summary.minElevationMeters, 700);
    assert.deepEqual(summary.difficulty, {level: 'demanding', basis: 'sac-scale', sacScale: 'T2'});
    assert.deepEqual(summary.estimate && [summary.estimate.model, summary.estimate.provisional], ['din33466-x0.75', true]);
    assert.deepEqual(summary.destination, {kind: 'peak', name: 'Testna gora'});
    assert.deepEqual(summary.keyPointNames, ['Testna gora', 'Testna koča']);
    assert.deepEqual(detail.keyPoints.map(point => point.kind), ['hut', 'peak'], 'key points are ordered along the route');
    assert.equal(detail.provenance.licence.name, 'ODbL 1.0'); assert.match(detail.provenance.attribution, /OpenStreetMap/);
    assert.equal(detail.provenance.elevation?.licence.name, 'CC BY 4.0');
    assert.ok(detail.profile && detail.profile.length <= 200, 'profile'); assert.ok(detail.profile![0]![1] >= 700 && detail.profile![0]![1] <= 710, `profile start ${detail.profile![0]![1]}`);
    assert.deepEqual([detail.geometry.coordinates[0]![0], detail.geometry.coordinates[0]![1]], [summary.start.longitude, summary.start.latitude]);
    assert.ok(detail.geometry.coordinates.every(c => typeof c[2] === 'number'), 'every vertex has a measured elevation');
    const overview = decodePolyline(summary.overview);
    assert.ok(overview.length >= 2 && overview.length <= 48);
  });
  it('is deterministic and the content hash follows the content', () => {
    const a = composeRoute(source(), FILE_META, CONFIG, 'unreviewed').summary, b = composeRoute(source(), FILE_META, CONFIG, 'unreviewed').summary;
    assert.equal(a.contentHash, b.contentHash);
    const lower = source(100); if (lower.elevation.status === 'verified') lower.elevation.samples = lower.elevation.samples.map(v => v - 10);
    assert.notEqual(composeRoute(lower, FILE_META, CONFIG, 'unreviewed').summary.contentHash, a.contentHash);
  });
  it('drops all elevation figures when a spot height disagrees by more than 15 m (C8), keeping the line', () => {
    const bad = source();
    if (bad.elevation.status === 'verified') bad.elevation.spotHeights = [{osmId: 'node/1', name: 'Testna gora', osmEle: 1500, dmvMax: 1470, distanceMeters: 3}];
    const {summary, detail, elevationUsable} = composeRoute(bad, FILE_META, CONFIG, 'unreviewed');
    assert.equal(elevationUsable, false);
    assert.deepEqual([summary.ascentMeters, summary.descentMeters, summary.maxElevationMeters, summary.estimate, detail.profile], [null, null, null, null, null]);
    assert.ok(detail.geometry.coordinates.every(c => c[2] === null));
    assert.equal(detail.provenance.elevation, null);
    const c8 = detail.checks.find(check => check.id === 'C8')!;
    assert.equal(c8.passed, false); assert.match(c8.detail, /differ by more than 15 m/);
  });
  it('drops elevation when two samples jump more than the artefact limit', () => {
    const jumpy = source();
    if (jumpy.elevation.status === 'verified') jumpy.elevation.samples[20] = jumpy.elevation.samples[20]! + 200;
    assert.equal(composeRoute(jumpy, FILE_META, CONFIG, 'unreviewed').summary.ascentMeters, null);
  });
  it('reports unavailable elevation without inventing a value', () => {
    const none = source(100, {elevation: {status: 'unavailable', reason: 'GURS DMV has no data for 5 of 100 line points.'}});
    const {summary, detail} = composeRoute(none, FILE_META, CONFIG, 'unreviewed');
    assert.equal(summary.ascentMeters, null); assert.equal(summary.estimate, null);
    assert.match(detail.checks.find(c => c.id === 'C8')!.detail, /no data for 5/);
  });
  it('refuses stale elevation samples that do not belong to the line', () => {
    const stale = source();
    if (stale.elevation.status === 'verified') stale.elevation.samples = stale.elevation.samples.slice(1);
    assert.throws(() => composeRoute(stale, FILE_META, CONFIG, 'unreviewed'), CatalogueBuildError);
  });
  it('honours the stored orientation', () => {
    const reversed = source(100, {reversed: true});
    if (reversed.elevation.status === 'verified') reversed.elevation.samples = [...reversed.elevation.samples].reverse();
    const forward = composeRoute(source(), FILE_META, CONFIG, 'unreviewed').summary, back = composeRoute(reversed, FILE_META, CONFIG, 'unreviewed').summary;
    assert.deepEqual(back.start, forward.end);
    assert.equal(back.ascentMeters, 0); assert.ok(back.descentMeters! > 740);
  });
  it('makes shared names unique and carries the review status', () => {
    const named = composeRoute(source(), FILE_META, CONFIG, 'checked', {disambiguate: 'ends'}).summary;
    assert.equal(named.name, 'Start – Testna gora (Start – Testna gora)');
    assert.equal(named.status, 'checked');
  });
  it('records every check with a stable id', () => {
    const ids = composeRoute(source(), FILE_META, CONFIG, 'unreviewed').detail.checks.map(check => check.id);
    assert.deepEqual(ids, ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11']);
  });
  it('stores elevation samples for exactly the densified line', () => {
    const stored = source().elevation;
    assert.equal(stored.status === 'verified' ? stored.samples.length : -1, densify(source().ways[0]!.coords).length);
  });
});

describe('F6C home region (statistical region of the start)', () => {
  it('copies the municipality and region found at build time, and leaves both null when unknown', () => {
    const known = composeRoute(source(100, {municipality: 'Bohinj', homeRegion: 'gorenjska'}), FILE_META, CONFIG, 'unreviewed');
    assert.equal(known.summary.homeRegion, 'gorenjska');
    assert.equal(known.detail.provenance.municipality, 'Bohinj');
    const unknown = composeRoute(source(101), FILE_META, CONFIG, 'unreviewed');
    assert.deepEqual([unknown.summary.homeRegion, unknown.detail.provenance.municipality], [null, null]);
  });
});

describe('F6C recommendation holds', () => {
  it('holds road-heavy, T5/T6 and reviewer-flagged routes, and nothing else', () => {
    assert.deepEqual(routeHolds({pavedShare: 0.1, sacScale: 'T3', editorial: false}), []);
    assert.deepEqual(routeHolds({pavedShare: 0.4, sacScale: null, editorial: false}), ['road-heavy']);
    assert.deepEqual(routeHolds({pavedShare: 0, sacScale: 'T5', editorial: false}), ['very-difficult']);
    assert.deepEqual(routeHolds({pavedShare: 0.5, sacScale: 'T6', editorial: true}), ['road-heavy', 'very-difficult', 'review-flag']);
  });
  it('writes the holds into the route and applies the editorial list by relation id', () => {
    const plain = composeRoute(source(100), FILE_META, CONFIG, 'unreviewed');
    assert.deepEqual(plain.summary.holds, []);
    const flagged = composeRoute(source(100), FILE_META, {...CONFIG, editorialHolds: {'100': 'reviewer note'}}, 'unreviewed');
    assert.deepEqual(flagged.summary.holds, ['review-flag']);
    const roads = composeRoute(source(101, {ways: [{id: 1, tags: {highway: 'tertiary'}, coords: source(101).ways[0]!.coords}]}), FILE_META, CONFIG, 'unreviewed');
    assert.deepEqual(roads.summary.holds, ['road-heavy']);
  });
});

describe('F6C batch review (spec §5.4)', () => {
  const ids = Array.from({length: 60}, (_, i) => `osm-r${1000 + i}`);
  it('draws a seeded sample of at least 5 routes or 10 %, deterministically', () => {
    const sample = reviewSample(ids, CONFIG.review);
    assert.equal(sample.length, 6);
    assert.deepEqual(sample, reviewSample([...ids].reverse(), CONFIG.review), 'independent of input order');
    assert.equal(reviewSample(ids.slice(0, 20), CONFIG.review).length, 5);
    assert.equal(reviewSample(ids.slice(0, 3), CONFIG.review).length, 3);
    assert.notDeepEqual(sample, reviewSample(ids, {...CONFIG.review, seed: 'other'}));
  });
  it('is pending until a named reviewer signs exactly the current sample', () => {
    const sample = reviewSample(ids, CONFIG.review);
    assert.equal(reviewState(ids, null, CONFIG.review).state, 'pending');
    const signed = {batch: 'julijske-alpe', result: 'passed' as const, reviewer: 'Test Reviewer', reviewedAt: '2026-12-08', sampleIds: sample};
    assert.deepEqual(reviewState(ids, signed, CONFIG.review), {state: 'passed', sampleIds: sample, reviewer: 'Test Reviewer', reviewedAt: '2026-12-08'});
    assert.equal(reviewState(ids, {...signed, sampleIds: sample.slice(1)}, CONFIG.review).state, 'pending', 'a different sample does not count');
    assert.equal(reviewState(ids, {...signed, reviewer: ' '}, CONFIG.review).state, 'pending', 'an unnamed sign-off does not count');
    assert.equal(reviewState(ids.filter(id => id !== sample[0]), signed, CONFIG.review).state, 'pending', 'removing a sampled route invalidates the sign-off');
    assert.equal(reviewState(ids, {...signed, result: 'failed'}, CONFIG.review).state, 'failed');
  });
});
