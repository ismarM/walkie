import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeRoutes } from '../src/home-routes';
import { resolveRouteDetails, supportedPreset } from '../src/route-details';

const storzic = homeRoutes[1]!;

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

test('M2B B4, UI6 §5: only two valid, different sourced points can start a route', () => {
  assert.equal(supportedPreset(storzic),storzic.preset);
  assert.equal(supportedPreset(homeRoutes[2]!),null);
  assert.equal(supportedPreset({...storzic,preset:{...storzic.preset!,start:{latitude:NaN,longitude:14}}}),null);
  assert.equal(supportedPreset({...storzic,preset:{...storzic.preset!,end:storzic.preset!.start}}),null);
});
