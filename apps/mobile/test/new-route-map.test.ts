import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropIndex, inView, pointUnderTap, tapMeters } from '../src/new-route-map';
import { MIN_INTERVAL_MS, SETTLE_MS, autoDelay } from '../src/use-auto-calculate';

// UI6 (docs/product/UI6_NOVA_POT.md): the pure rules behind the map, the list and the automatic calculation.
const region = {latitude: 46.3, longitude: 14, latitudeDelta: 0.1, longitudeDelta: 0.2};

test('UI6 AC5: a tap selects the nearest pin under the finger; the reach follows the zoom', () => {
  const points = [{id: 'a', point: {latitude: 46.3, longitude: 14}}, {id: 'b', point: {latitude: 46.301, longitude: 14}}];
  const within = tapMeters(region, 500);
  assert.ok(Math.abs(within - 445) < 1);
  assert.equal(pointUnderTap(points, {latitude: 46.3008, longitude: 14}, within), 1);
  assert.equal(pointUnderTap(points, {latitude: 46.31, longitude: 14}, within), null);
  assert.equal(pointUnderTap([], {latitude: 46.3, longitude: 14}, within), null);
  assert.ok(tapMeters({latitudeDelta: 0.01}, 500) < within / 9);
});

test('UI6 AC13: the whole line counts as visible only when every vertex is inside the map', () => {
  assert.equal(inView([{latitude: 46.34, longitude: 14.09}, {latitude: 46.26, longitude: 13.91}], region), true);
  assert.equal(inView([{latitude: 46.3, longitude: 14}, {latitude: 46.36, longitude: 14}], region), false);
  assert.equal(inView([{latitude: 46.3, longitude: 14.11}], region), false);
});

test('UI6 AC6: a dragged row drops where its middle is, also between rows of different height', () => {
  const rows = [{y: 0, height: 50}, {y: 50, height: 80}, {y: 130, height: 50}];
  assert.equal(dropIndex(rows, 0, 0), 0);
  assert.equal(dropIndex(rows, 0, 60), 0); assert.equal(dropIndex(rows, 0, 70), 1);
  assert.equal(dropIndex(rows, 0, 500), 2);
  assert.equal(dropIndex(rows, 2, -200), 0);
  assert.equal(dropIndex(rows, 1, 10), 1);
  assert.equal(dropIndex([undefined, rows[1]], 0, 90), 0, 'a row that was not measured stays');
});

test('UI6 AC2/AC3: one second after the last change, and at least three seconds between two starts', () => {
  assert.equal(SETTLE_MS, 1000); assert.equal(MIN_INTERVAL_MS, 3000);
  assert.equal(autoDelay(10_000, null), 1000);
  assert.equal(autoDelay(10_000, 9_500), 2500);
  assert.equal(autoDelay(10_000, 7_900), 1000);
  assert.equal(autoDelay(10_000, 2_000), 1000);
});
