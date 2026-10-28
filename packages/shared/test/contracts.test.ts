import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalendarDateSchema, GeoPointSchema, HikePlanRequestSchema, toGeoJsonCoordinate } from '../src';
const point = {latitude: 46.53, longitude: 15.6};
test('coordinate conversion preserves GeoJSON longitude/latitude order', () => assert.deepEqual(toGeoJsonCoordinate(point), [15.6, 46.53]));
test('calendar dates reject normalized invalid days and accept leap years', () => {
  for (const date of ['2026-02-29','2026-04-31','2026-13-01','2026-1-01','garbage']) assert.equal(CalendarDateSchema.safeParse(date).success, false, date);
  assert.equal(CalendarDateSchema.safeParse('2028-02-29').success, true);
});
test('coordinates must be finite numbers in range', () => {
  for (const latitude of [NaN, Infinity, -91, 91, '46']) assert.equal(GeoPointSchema.safeParse({...point, latitude}).success, false);
  for (const longitude of [-181,181,Infinity]) assert.equal(GeoPointSchema.safeParse({...point,longitude}).success,false);
});
test('identical points are rejected', () => assert.equal(HikePlanRequestSchema.safeParse({start:point,end:point,date:'2026-11-05'}).success,false));
