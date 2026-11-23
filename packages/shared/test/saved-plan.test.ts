import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SavedPlanSchema} from '../src/saved-plan';
const start = {latitude:46,longitude:14}, end = {latitude:47,longitude:15};
const saved = {id:'plan-one',name:'Pohod',routeId:null,geometrySource:'openrouteservice',
 orderedWaypoints:[start,end],departureDateTime:null,plannedStops:[],revision:1,
 lastModified:'2026-11-23T10:00:00.000Z',request:{start,end,date:'2026-11-24'},
 results:{route:{distanceMeters:1000,durationSeconds:600,geometry:{type:'LineString',coordinates:[[14,46],[15,47]]}},weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[]}};
test('saved plan roundtrip keeps source, ordered endpoints, revision, unavailable enrichment and GeoJSON order',()=>{
 const plan = SavedPlanSchema.parse(JSON.parse(JSON.stringify(saved)));
 assert.equal(plan.geometrySource,'openrouteservice');
 assert.deepEqual(plan.results.route.geometry.coordinates,[[14,46],[15,47]]);
 assert.deepEqual(plan.orderedWaypoints,[start,end]);
 assert.equal(plan.results.weather.status,'unavailable');
});
test('saved plans reject invalid dates, revision, source and inconsistent waypoints',()=>{
 for(const bad of [{...saved,revision:0},{...saved,geometrySource:'verified-gpx'},
  {...saved,orderedWaypoints:[end,start]}, {...saved,request:{...saved.request,date:'2026-02-30'}}])
  assert.equal(SavedPlanSchema.safeParse(bad).success,false);
});

// F3 AC3: additive schema — F2 records stay valid; Create plans store ordered points.
const via = {latitude:46.5,longitude:14.5};
const created = {...saved, editor:'create', orderedWaypoints:[start,via,end], request:{start,end,date:'2026-11-24',via:[via]},
 results:{...saved.results, route:{...saved.results.route, geometry:{type:'LineString',coordinates:[[14,46],[14.5,46.5],[15,47]]},
  legs:[{distanceMeters:500,durationSeconds:300,startIndex:0,endIndex:1},{distanceMeters:500,durationSeconds:300,startIndex:1,endIndex:2}]}}};
test('F3: legacy F2 two-point plan parses unchanged and has no editor', () => {
 const plan = SavedPlanSchema.parse(saved);
 assert.equal(plan.editor, undefined);
 assert.equal(plan.request.via, undefined);
});
test('F3: multi-point Create plan roundtrips with ordered waypoints and legs', () => {
 const plan = SavedPlanSchema.parse(JSON.parse(JSON.stringify(created)));
 assert.deepEqual(plan.orderedWaypoints, [start, via, end]);
 assert.equal(plan.results.route.legs?.length, 2);
});
test('F3: rejects reordered waypoints, >10 points, via in Planner plans and leg count mismatch', () => {
 const many = Array.from({length:9}, (_, i) => ({latitude:46.1 + i / 100, longitude:14.1}));
 for (const bad of [
  {...created, orderedWaypoints:[start,end,via]},
  {...created, orderedWaypoints:[start,...many,end], request:{...created.request, via:many}},
  {...created, editor:undefined}, {...created, editor:'planner'},
  {...created, results:{...created.results, route:{...created.results.route, legs:[created.results.route.legs[0]]}}},
 ]) assert.equal(SavedPlanSchema.safeParse(bad).success, false);
});
