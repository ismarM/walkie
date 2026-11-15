import assert from 'node:assert/strict';
import test from 'node:test';
import { HikePlanRequestSchema } from '@walkie/shared';
import { filterHomeRoutes, homeRoutePreset, homeRoutes, missingRouteFacts, publishedRouteSummary } from '../src/home-routes';

test('Home H2: catalogue search matches name, region and itinerary with accents, case and whitespace', () => {
  assert.deepEqual(filterHomeRoutes(homeRoutes, ' STORZIC ').map(route => route.id), ['storzic']);
  assert.deepEqual(filterHomeRoutes(homeRoutes, 'blejski').map(route => route.id), ['ojstrica']);
  assert.deepEqual(filterHomeRoutes(homeRoutes, 'lovrenc POHORJU').map(route => route.id), ['lovrenska-jezera']);
  assert.deepEqual(filterHomeRoutes(homeRoutes, 'maribor').map(route => route.id), ['piramida']);
  assert.deepEqual(filterHomeRoutes(homeRoutes, 'neobstojeca pot'), []);
  assert.equal(filterHomeRoutes(homeRoutes, '  ').length, 4);
});

test('Phase 1C published summaries retain source values and explain missing fields without substituting summit height', () => {
  assert.equal(publishedRouteSummary(homeRoutes[0]!), '10,4 km · ≈ 3 h 35 min · ↑ 1.050 m');
  assert.equal(publishedRouteSummary(homeRoutes[1]!), '3,6 km · ≈ 3 h 5 min · ↑ 1.015 m');
  assert.equal(publishedRouteSummary(homeRoutes[2]!), '≈ 20 min');
  assert.equal(publishedRouteSummary(homeRoutes[3]!), '≈ 15–30 min');
  assert.equal(missingRouteFacts(homeRoutes[0]!),null);
  assert.equal(missingRouteFacts(homeRoutes[2]!), 'Razdalja in vzpon nista navedena.');
  assert.equal(missingRouteFacts({...homeRoutes[2]!,distanceMeters:1000}), 'Vzpon ni naveden.');
  assert.equal(missingRouteFacts({...homeRoutes[2]!,ascentMeters:0}), 'Razdalja ni navedena.');
  assert.equal(missingRouteFacts({...homeRoutes[2]!,ascentMeters:0,distanceMeters:0}), null);
  assert.equal(publishedRouteSummary({...homeRoutes[2]!,ascentMeters:0,distanceMeters:0}), '0,0 km · ≈ 20 min · ↑ 0 m');
});

test('Home H3: published facts retain their source and one-way meaning without fabricated missing metrics', () => {
  const [lakes, mountain, bled, city] = homeRoutes;
  assert.equal(lakes!.distanceMeters, 10420);
  assert.equal(lakes!.durationSeconds, 12900);
  assert.equal(lakes!.ascentMeters, 1050);
  assert.equal(mountain!.summitMeters, 2132);
  // Phase 1B verifies the exact Škarjev rob itinerary rather than mixing hut estimates.
  assert.equal(mountain!.distanceMeters, 3590);
  assert.equal(mountain!.durationSeconds, 11100);
  assert.equal(mountain!.ascentMeters, 1015);
  assert.equal(mountain!.difficulty.level, 'demanding');
  assert.equal(lakes!.difficulty.level, 'easy');
  assert.equal(bled!.durationSeconds, 1200);
  assert.equal(bled!.summitMeters, 611);
  assert.equal(bled!.ascentMeters, undefined);
  assert.equal(bled!.difficulty.level, 'unknown');
  assert.equal(city!.durationSeconds, 900);
  assert.equal(city!.durationUpperSeconds, 1800);
  assert.equal(city!.summitMeters, 386);
  assert.equal(city!.distanceMeters, undefined);
  assert.equal(city!.difficulty.level, 'easy');
  for (const route of homeRoutes) {
    assert.match(route.source.url, /^https:\/\//);
    assert.equal(route.source.checked, '2026-11-13');
    assert.ok(route.photo.author && route.photo.license && route.photo.licenseUrl);
    assert.match(route.itinerary, /enosmerno|brez povratka/);
  }
});

test('Home H4: presets use independently checked latitude/longitude points and preserve the selected date', () => {
  assert.deepEqual(homeRoutePreset(homeRoutes[0]!, '2028-02-29'), {
    start: {latitude: 46.53480, longitude: 15.37920}, end: {latitude: 46.48336, longitude: 15.31557}, date: '2028-02-29',
  });
  assert.deepEqual(homeRoutePreset(homeRoutes[3]!, '2028-02-29'), {
    start: {latitude: 46.564, longitude: 15.6481}, end: {latitude: 46.5680831, longitude: 15.6523331}, date: '2028-02-29',
  });
  for (const route of homeRoutes.filter(route => route.preset)) assert.equal(HikePlanRequestSchema.safeParse(homeRoutePreset(route, '2028-02-29')).success, true);
  assert.equal(homeRoutePreset(homeRoutes[2]!, '2028-02-29'), null);
  assert.equal(homeRoutePreset(homeRoutes[0]!, '2026-02-30'), null);
  assert.equal(homeRoutePreset({...homeRoutes[0]!, preset: {start: {latitude: 999, longitude: 15}, end: {latitude: 46, longitude: 15}, sources: []}}, '2028-02-29'), null);
});
