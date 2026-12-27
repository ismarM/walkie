import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommonActions, StackRouter } from '@react-navigation/routers';
import { MY_ROUTES_TABS, destinationAction, readDestination, type Destination, type ScreenContracts } from '../src/navigation';

const options = {routeNames: ['home', 'newRoute', 'preparation', 'routeDetails', 'catalogue', 'savedPlans'], routeParamList: {}, routeGetIdList: {}};
function session() {
  const router = StackRouter({initialRouteName: 'home'});
  let state = router.getInitialState(options);
  return {
    names: () => state.routes.map(route => route.name),
    current: () => readDestination(state.routes[state.index]),
    open(destination: Destination) {
      const next = router.getStateForAction(state, destinationAction(destination), options);
      assert.ok(next); state = router.getRehydratedState(next, options);
    },
    back() {
      const next = router.getStateForAction(state, CommonActions.goBack(), options);
      if (next) state = router.getRehydratedState(next, options);
      return next !== null;
    },
  };
}

test('M2A A1: built-in stack preserves typed params and reverses contextual history', () => {
  const navigation = session();
  assert.equal(navigation.back(), false);
  navigation.open({name: 'newRoute', params: undefined});
  navigation.open({name: 'preparation', params: {plan: 'create'}});
  assert.deepEqual(navigation.current(), {name: 'preparation', params: {plan: 'create'}});
  assert.deepEqual(navigation.names(), ['home', 'newRoute', 'preparation']);
  assert.equal(navigation.back(), true);
  assert.deepEqual(navigation.current(), {name: 'newRoute', params: undefined});
  assert.equal(navigation.back(), true);
  assert.equal(navigation.back(), false);
});

test('M2A A1: repeated destinations, preparation reopening and tab root shortcuts never duplicate history', () => {
  const navigation = session();
  for (let i = 0; i < 3; i++) navigation.open({name: 'newRoute', params: undefined});
  for (let i = 0; i < 3; i++) navigation.open({name: 'preparation', params: {plan: 'create'}});
  assert.deepEqual(navigation.names(), ['home', 'newRoute', 'preparation']);
  navigation.open({name: 'newRoute', params: undefined});
  assert.deepEqual(navigation.names(), ['home', 'newRoute']);
  navigation.open({name: 'preparation', params: {plan: 'trail', routeId: 'osm-r8'}});
  assert.deepEqual(navigation.current(), {name: 'preparation', params: {plan: 'trail', routeId: 'osm-r8'}});
  navigation.open({name: 'home', params: undefined});
  assert.deepEqual(navigation.names(), ['home']);
  navigation.open({name: 'newRoute', params: undefined});
  assert.deepEqual(navigation.names(), ['home', 'newRoute']);
});

test('M2A A1, UI6 §6: malformed references, removed destinations and unimplemented destinations are rejected', () => {
  for (const params of [undefined, null, '7', {}, {planRevision: 7}, {plan: 'planner'}, {plan: 'planner', planRevision: 7}, {plan: 'create', planRevision: 7}]) {
    assert.throws(() => readDestination({name: 'preparation', params}));
  }
  assert.deepEqual(readDestination({name: 'routeDetails', params: {routeId: 'storzic'}}), {name: 'routeDetails', params: {routeId: 'storzic'}});
  for (const routeId of ['', ' ', 123, null, 'x'.repeat(101)]) assert.throws(() => readDestination({name:'routeDetails',params:{routeId}}));
  for (const name of ['unknown', 'planner', 'createRoute']) assert.throws(() => readDestination({name}));
});

// Compile-only assertions enforce the public destination contract in strict mode.
function destinationTypes() {
  destinationAction({name: 'preparation', params: {plan: 'create'}});
  const details: ScreenContracts['routeDetails'] = {routeId: 'storzic'};
  // @ts-expect-error preparation requires a plan
  destinationAction({name: 'preparation', params: undefined});
  // @ts-expect-error domain responses do not belong in navigation params
  destinationAction({name: 'newRoute', params: {route: {}}});
  destinationAction({name: 'routeDetails', params: details});
  // @ts-expect-error Details requires a stable route ID
  destinationAction({name: 'routeDetails', params: {planRevision: 1}});
}
void destinationTypes;


test('M2B B6: Details IDs update without duplicates and contextual Back returns through every destination', () => {
  const navigation = session();
  navigation.open({name:'routeDetails',params:{routeId:'storzic'}});
  navigation.open({name:'routeDetails',params:{routeId:'storzic'}});
  navigation.open({name:'routeDetails',params:{routeId:'ojstrica'}});
  assert.deepEqual(navigation.names(), ['home','routeDetails']);
  assert.deepEqual(navigation.current(), {name:'routeDetails',params:{routeId:'ojstrica'}});
  navigation.open({name:'newRoute',params:undefined});
  navigation.open({name:'preparation',params:{plan: 'create'}});
  assert.equal(navigation.back(),true); assert.equal(navigation.current().name,'newRoute');
  assert.equal(navigation.back(),true); assert.deepEqual(navigation.current(),{name:'routeDetails',params:{routeId:'ojstrica'}});
  assert.equal(navigation.back(),true); assert.equal(navigation.current().name,'home');
  assert.equal(navigation.back(),false);
});


test('M3C catalogue and sourced details keep identifier-only history and validate remote origin', () => {
  const navigation=session();
  navigation.open({name:'catalogue',params:undefined});
  navigation.open({name:'routeDetails',params:{routeId:'storzic',source:'server'}});
  assert.deepEqual(navigation.current(),{name:'routeDetails',params:{routeId:'storzic',source:'server'}});
  navigation.back();
  assert.deepEqual(navigation.current(),{name:'catalogue',params:undefined});
  assert.throws(() => readDestination({name:'routeDetails',params:{routeId:'storzic',source:'other'}}));
});

test('F3, UI6 §6: "Nova pot" and its 3D view are valid destinations; the 3D view takes no other source', () => {
  assert.deepEqual(readDestination({name: 'newRoute'}), {name: 'newRoute', params: undefined});
  assert.deepEqual(readDestination({name: 'navigationPreview'}), {name: 'navigationPreview', params: undefined});
  assert.throws(() => readDestination({name: 'navigationPreview', params: {source: 'planner'}}));
  assert.throws(() => readDestination({name: 'navigationPreview', params: {source: 'createRoute'}}));
  assert.deepEqual(readDestination({name: 'navigationPreview', params: {routeId: 'storzic', geometry: []}}), {name: 'navigationPreview', params: {routeId: 'storzic'}});
});

test('F6C C3 navigation: catalogue details are a validated source and invalid sources are still refused', () => {
  assert.deepEqual(readDestination({name: 'routeDetails', params: {routeId: 'osm-r123', source: 'catalogue'}}), {name: 'routeDetails', params: {routeId: 'osm-r123', source: 'catalogue'}});
  assert.deepEqual(readDestination({name: 'routeDetails', params: {routeId: 'x', source: 'server'}}), {name: 'routeDetails', params: {routeId: 'x', source: 'server'}});
  assert.throws(() => readDestination({name: 'routeDetails', params: {routeId: 'osm-r1', source: 'elsewhere'}}));
});

test('UI1 AC1: "Moje poti" takes an optional known tab; the removed hike history and unknown tabs are rejected', () => {
  assert.deepEqual(readDestination({name: 'savedPlans'}), {name: 'savedPlans', params: undefined});
  for (const tab of MY_ROUTES_TABS) assert.deepEqual(readDestination({name: 'savedPlans', params: {tab}}), {name: 'savedPlans', params: {tab}});
  for (const params of [{}, {tab: 'other'}, {tab: 1}, {tab: 'plans', plan: {}}, 'plans']) assert.throws(() => readDestination({name: 'savedPlans', params}));
  assert.throws(() => readDestination({name: 'hikeHistory'}));
});

test('UI2 AC1: "Priprava" takes exactly one of the two plans; anything else and the removed trail plan screen are rejected', () => {
  for (const params of [{plan: 'create'}, {plan: 'trail', routeId: 'osm-r123'}] as const) {
    assert.deepEqual(readDestination({name: 'preparation', params}), {name: 'preparation', params});
    assert.doesNotThrow(() => destinationAction({name: 'preparation', params}));
  }
  for (const params of [{plan: 'other'}, {plan: 'create', planRevision: 1}, {plan: 'create', routeId: 'x'}, {plan: 'trail'}, {plan: 'trail', routeId: ' '}, {plan: 'trail', routeId: 'x', planRevision: 1},
    {plan: 'planner', planRevision: 1, routeId: 'x'}, {plan: 'planner', planRevision: 1, route: {}}]) assert.throws(() => readDestination({name: 'preparation', params}), JSON.stringify(params));
  assert.throws(() => readDestination({name: 'trailPlan', params: {routeId: 'osm-r123'}}));
});
test('UI2 AC1: "Priprava" opened from "Moje poti" goes back to it, and another plan replaces it instead of stacking', () => {
  const navigation = session();
  navigation.open({name: 'savedPlans', params: {tab: 'plans'}});
  navigation.open({name: 'preparation', params: {plan: 'create'}});
  navigation.open({name: 'preparation', params: {plan: 'trail', routeId: 'osm-r1'}});
  assert.deepEqual(navigation.current(), {name: 'preparation', params: {plan: 'trail', routeId: 'osm-r1'}});
  assert.equal(navigation.back(), true); assert.equal(navigation.current().name, 'savedPlans');
});
