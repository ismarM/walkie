import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WeatherResultSchema, PointsOfInterestResultSchema, PlannedRouteSchema, CalendarDateSchema, GeoPointSchema, HikePlanRequestSchema, toGeoJsonCoordinate } from '../src';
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

test('API contract accepts coordinate boundaries and valid leap-century dates', () => {
  for (const value of [{latitude:-90,longitude:-180},{latitude:90,longitude:180}]) assert.equal(GeoPointSchema.safeParse(value).success,true);
  for (const date of ['2000-02-29','2026-01-31','2026-12-31']) assert.equal(CalendarDateSchema.safeParse(date).success,true,date);
  assert.equal(CalendarDateSchema.safeParse('2100-02-29').success,false);
});

test('contract forbids invented weather or POIs when declared unavailable', async () => {
  assert.equal(WeatherResultSchema.safeParse({status:'unavailable',samples:[{latitude:46,longitude:14,date:'2026-11-09',temperatureC:8,precipitationProbability:30,windSpeedKmh:10}]}).success,false);
  assert.equal(PointsOfInterestResultSchema.safeParse({status:'unavailable',items:[{id:'1',name:'Test',type:'shelter',latitude:46,longitude:14}]}).success,false);
  assert.equal(PointsOfInterestResultSchema.safeParse({status:'available',items:[]}).success,true);
  const route = {distanceMeters:1,durationSeconds:1,geometry:{type:'LineString',coordinates:[[14,46],[15,47]]}};
  for (const value of [-1,NaN,Infinity,'100']) {
    assert.equal(PlannedRouteSchema.safeParse({...route,distanceMeters:value}).success,false);
    assert.equal(PlannedRouteSchema.safeParse({...route,durationSeconds:value}).success,false);
  }
});
