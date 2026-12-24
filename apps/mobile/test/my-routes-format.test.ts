import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SavedPlanSchema, type StoredPlan } from '@walkie/shared';
import { figuresLine, planDateLabel } from '../src/my-routes/format';
import { myRoutesStrings as t } from '../src/strings';

const stored = (departureDateTime: string | null): StoredPlan => ({kind: 'ors', plan: SavedPlanSchema.parse({id: 'a', name: 'A', routeId: null, geometrySource: 'openrouteservice',
  orderedWaypoints: [{latitude: 46, longitude: 14}, {latitude: 46.1, longitude: 14.1}], departureDateTime, plannedStops: [], revision: 1, lastModified: '2027-01-01T10:00:00.000Z',
  request: {start: {latitude: 46, longitude: 14}, end: {latitude: 46.1, longitude: 14.1}, date: '2027-06-05'}, waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana'],
  results: {route: {distanceMeters: 1, durationSeconds: 1, geometry: {type: 'LineString', coordinates: [[14, 46], [14.1, 46.1]]}}, weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []}})});

test('UI1: the date line shows the stored local day and departure', () => {
  assert.equal(planDateLabel(stored('2027-05-15T08:00:00+02:00')), 'Sobota, 15. 5. 2027 · odhod 8.00');
  assert.equal(planDateLabel(stored(null)), 'Sobota, 5. 6. 2027');
});
test('UI1: missing ascent or time is left out, never shown as zero', () => {
  assert.equal(figuresLine({distanceMeters: 10200, ascentMeters: 1053, walkingSeconds: 15000}).text, '10,2 km · ↑ 1.053 m · ≈ 4 h 10 min');
  assert.deepEqual(figuresLine({distanceMeters: 10200, ascentMeters: null, walkingSeconds: null}), {text: '10,2 km', spoken: 'Dolžina: 10,2 km'});
});
test('UI1: Slovenian plurals', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 11, 101, 102].map(t.hikes), ['pohod', 'pohoda', 'pohodi', 'pohodi', 'pohodov', 'pohodov', 'pohod', 'pohoda']);
  assert.equal(t.partialAscent(2, 3), 'vzpon (2 od 3 pohodov)');
  assert.equal(t.partialAscent(0, 1), 'vzpon (0 od 1 pohoda)');
});
