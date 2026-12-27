import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ForecastRequestSchema, HikePlanRequestSchema, PlannedRouteSchema, orderedRequestPoints} from '../src';
const A = {latitude:46,longitude:14}, B = {latitude:46.1,longitude:14.1}, C = {latitude:46.2,longitude:14.2};
test('F3: via is optional and ordered start, via..., end', () => {
 assert.ok(HikePlanRequestSchema.safeParse({start:A,end:C,date:'2026-11-24'}).success);
 const parsed = HikePlanRequestSchema.parse({start:A,end:C,via:[B],date:'2026-11-24'});
 assert.deepEqual(orderedRequestPoints(parsed), [A,B,C]);
 // A non-consecutive revisit (loop through the start area) remains allowed.
 assert.ok(HikePlanRequestSchema.safeParse({start:A,end:C,via:[B,A,B],date:'2026-11-24'}).success);
});
test('UI6 AC5: a round route may end at its start over a point in between; without one, start and end must differ', () => {
 assert.ok(HikePlanRequestSchema.safeParse({start:A,end:A,via:[B],date:'2026-11-24'}).success);
 for (const via of [undefined, [], [A]])
  assert.equal(HikePlanRequestSchema.safeParse({start:A,end:A,via,date:'2026-11-24'}).success, false);
});
test('F3: rejects >8 via and consecutive duplicate points', () => {
 const nine = Array.from({length:9}, (_, i) => ({latitude:45 + i / 10, longitude:13}));
 for (const via of [nine, [A], [C], [B,B]])
  assert.equal(HikePlanRequestSchema.safeParse({start:A,end:C,via,date:'2026-11-24'}).success, false);
});
test('F3: legs must be contiguous and cover the geometry', () => {
 const route = {distanceMeters:2,durationSeconds:2,geometry:{type:'LineString',coordinates:[[14,46],[14.1,46.1],[14.2,46.2]]}};
 const leg = (startIndex: number, endIndex: number) => ({distanceMeters:1,durationSeconds:1,startIndex,endIndex});
 assert.ok(PlannedRouteSchema.safeParse({...route, legs:[leg(0,1),leg(1,2)]}).success);
 for (const legs of [[leg(0,1)], [leg(0,1),leg(0,2)], [leg(0,2),leg(2,3)], [leg(1,2)], []])
  assert.equal(PlannedRouteSchema.safeParse({...route, legs}).success, false);
});
// F5 supersedes F3 decision 2 (docs/product/F5_SMART_PREPARATION.md, D1/D8): preparation no longer
// recalculates start→end. Multi-point routes are supported through the exact route snapshot, and the
// old recalculating hike request (two-point or via) is rejected.
test('F5 supersedes F3 decision 2: a v1 hike request is rejected; via routes use the snapshot (F5R: forecast is the only preparation endpoint)', () => {
 const base = {schemaVersion:1, requestId:'r1'};
 assert.equal(ForecastRequestSchema.safeParse({...base, hike:{start:A,end:C,date:'2026-11-24'}}).success, false);
 assert.equal(ForecastRequestSchema.safeParse({...base, hike:{start:A,end:C,via:[B],date:'2026-11-24'}}).success, false);
});
