import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeRoutes } from '../src/home-routes';
import { associatedRoutePlan, plannerHandoff, planningSelectionKey, resolveRouteDetails, supportedPreset, type PlanningReference } from '../src/route-details';

const storzic = homeRoutes[1]!;
const empty: PlanningReference = {selectedRoute:null,start:null,end:null,date:'2028-02-29',plan:null,plannedHike:null,planRevision:0,loading:false};
// Synthetic test response, never a published trace.
const response = {route:{distanceMeters:2400,durationSeconds:4020,elevationGainMeters:1016,geometry:{type:'LineString' as const,coordinates:[[14,46],[15,47]] as [number,number][]}},
  weather:{status:'unavailable' as const,samples:[]},pointsOfInterest:{status:'unavailable' as const,items:[]},warnings:[]};
const selected = {...empty,selectedRoute:storzic,start:storzic.preset!.start,end:storzic.preset!.end};
const planned: PlanningReference = {...selected,planRevision:5,plan:response,plannedHike:{start:selected.start,end:selected.end,date:selected.date}};

test('M2B B1: exact stable catalogue IDs resolve, unknown and malformed values never fall back', () => {
  for (const route of homeRoutes) {
    const details = resolveRouteDetails(route.id)!;
    assert.equal(details.route,route);
    assert.deepEqual(details.geometry,{status:'unavailable',reason:'not-sourced'});
    assert.deepEqual(details.waypoints,{status:'unavailable',reason:'not-sourced'});
  }
  for (const id of ['unknown','toString','__proto__','Storžič',' storzic',null,undefined,4,{}]) assert.equal(resolveRouteDetails(id),null);
  const sparse = resolveRouteDetails('ojstrica')!.route;
  assert.equal(sparse.distanceMeters,undefined); assert.equal(sparse.ascentMeters,undefined);
  assert.deepEqual(sparse.difficulty,{level:'unknown'}); assert.equal(sparse.preset,null);
  assert.equal(sparse.summitMeters,611);
});

test('M2B B4: preset handoff protects drafts/results and resumes the same selection without invalidation', () => {
  assert.equal(plannerHandoff(storzic,empty),'apply');
  assert.equal(plannerHandoff(storzic,{...empty,start:{latitude:46,longitude:14}}),'confirm');
  assert.equal(plannerHandoff(storzic,{...empty,plan:response}),'confirm');
  assert.equal(plannerHandoff(storzic,{...empty,loading:true}),'confirm');
  assert.equal(plannerHandoff(storzic,selected),'resume');
  assert.equal(plannerHandoff(storzic,planned),'resume');
  assert.equal(plannerHandoff(homeRoutes[3]!,planned),'confirm');
  assert.equal(plannerHandoff(homeRoutes[2]!,planned),'manual');
  assert.equal(supportedPreset({...storzic,preset:{...storzic.preset!,start:{latitude:NaN,longitude:14}}}),null);
  assert.equal(supportedPreset({...storzic,preset:{...storzic.preset!,end:storzic.preset!.start}}),null);
});

test('M2B B5: associated data requires explicit route identity, current inputs/date and a completed valid revision', () => {
  const association = associatedRoutePlan('storzic',planned)!;
  assert.equal(association.routeId,'storzic'); assert.equal(association.revision,5);
  assert.equal(association.plan,response); assert.equal(association.hike,planned.plannedHike);
  assert.equal(associatedRoutePlan('piramida',planned),null);
  for (const changed of [
    {selectedRoute:null}, {selectedRoute:homeRoutes[2]!}, {plan:null}, {plannedHike:null},
    {planRevision:-1}, {planRevision:1.5}, {loading:true}, {date:'2028-03-01'}, {date:'invalid'},
    {start:{latitude:46,longitude:14}}, {end:{latitude:46,longitude:14}},
  ]) assert.equal(associatedRoutePlan('storzic',{...planned,...changed}),null);
  // Equal anchors alone cannot assign an unrelated manual plan to a catalogue route.
  assert.equal(associatedRoutePlan('storzic',{...planned,selectedRoute:null}),null);
  assert.equal(planned.plan!.route.distanceMeters,2400);
  assert.equal(storzic.distanceMeters,3590);
});

test('M2B B4: replacement snapshot changes with revision, inputs, date and selected catalogue ID', () => {
  const key = planningSelectionKey(planned);
  for (const changed of [{planRevision:6},{date:'2028-03-01'},{start:null},{end:null},{selectedRoute:null}]) {
    assert.notEqual(planningSelectionKey({...planned,...changed}),key);
  }
  assert.equal(planningSelectionKey({...planned,loading:true}),key);
});
