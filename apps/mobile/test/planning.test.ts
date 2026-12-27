import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequestVersion, localCalendarDate, mapCoordinates } from '../src/planning';
test('map coordinate conversion preserves correct axes', () => {
  assert.deepEqual(mapCoordinates({type:'LineString',coordinates:[[14,46],[15,47]]}),[{latitude:46,longitude:14},{latitude:47,longitude:15}]);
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
