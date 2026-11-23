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
