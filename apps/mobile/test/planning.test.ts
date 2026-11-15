import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequestVersion, localCalendarDate, mapCoordinates, mapSelectionHint, routeWeatherSamples } from '../src/planning';
test('map coordinate conversion preserves correct axes', () => {
  assert.deepEqual(mapCoordinates({type:'LineString',coordinates:[[14,46],[15,47]]}),[{latitude:46,longitude:14},{latitude:47,longitude:15}]);
});

test('Phase 1C map instructions distinguish unselected points, replacements and fully populated presets', () => {
  const start={latitude:46,longitude:14}, end={latitude:47,longitude:15};
  assert.equal(mapSelectionHint('start',null,null),'Dotakni se zemljevida in izberi izhodišče.');
  assert.equal(mapSelectionHint('end',null,null),'Dotakni se zemljevida in izberi cilj.');
  assert.equal(mapSelectionHint('start',start,null),'Izhodišče je izbrano. Dotakni se zemljevida za zamenjavo izhodišča.');
  assert.equal(mapSelectionHint('end',start,null),'Dotakni se zemljevida in izberi cilj.');
  assert.equal(mapSelectionHint('start',null,end),'Dotakni se zemljevida in izberi izhodišče.');
  assert.equal(mapSelectionHint('end',null,end),'Cilj je izbran. Dotakni se zemljevida za zamenjavo cilja.');
  assert.equal(mapSelectionHint('start',start,end),'Obe točki sta izbrani. Dotakni se zemljevida za zamenjavo izhodišča.');
  assert.equal(mapSelectionHint('end',start,end),'Obe točki sta izbrani. Dotakni se zemljevida za zamenjavo cilja.');
});
test('local date uses local calendar components', () => {
  assert.equal(localCalendarDate(new Date(2026,0,2,23,59)),'2026-01-02');
});
test('input edits and new requests invalidate old results', () => {
  const versions = createRequestVersion();
  const first = versions.next();
  assert.ok(versions.isCurrent(first));
  const second = versions.next();
  assert.ok(!versions.isCurrent(first));
  assert.ok(versions.isCurrent(second));
  versions.next();
  assert.ok(!versions.isCurrent(second));
});

test('Phase 2A assigns forecasts spatially without shifting deduplicated endpoints into middle', () => {
  const geometry = {type: 'LineString' as const, coordinates: [[14,46],[14.2,46.4],[15,47]] as [number,number][]};
  const start = {latitude:46,longitude:14,date:'2026-11-10',temperatureC:0,precipitationProbability:0,windSpeedKmh:0};
  const middle = {...start,latitude:46.4,longitude:14.2,temperatureC:-2.5};
  const end = {...start,latitude:47,longitude:15,temperatureC:8};
  assert.deepEqual(routeWeatherSamples(geometry,[start,middle,end]), [start,middle,end]);
  assert.deepEqual(routeWeatherSamples(geometry,[start,end]), [start,undefined,end]);
  assert.deepEqual(routeWeatherSamples(geometry,[start]), [start,undefined,undefined]);
  assert.deepEqual(routeWeatherSamples(geometry,[]), [undefined,undefined,undefined]);
  assert.deepEqual(routeWeatherSamples({...geometry,coordinates:[[14,46],[14.2,46.4],[14,46]]},[start,middle]), [start,middle,start]);
});
