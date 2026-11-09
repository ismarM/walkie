import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRouter, RoutingError } from '../src/routing/ors';
const input = {start:{latitude:46,longitude:14},end:{latitude:47,longitude:15},date:'2026-11-09'};
const feature = {type:'Feature',geometry:{type:'LineString',coordinates:[[14,46,100],[15,47,200]]},properties:{summary:{distance:1234,duration:567},ascent:110}};
function fetchResponse(data: unknown, status = 200): typeof fetch { return async () => Response.json(data,{status}); }
test('constructs hiking request and normalizes altitude and summary', async () => {
  const route = await createRouter('private', async (url, options) => {
    assert.equal(url,'https://api.openrouteservice.org/v2/directions/foot-hiking/geojson');
    assert.equal(options?.method,'POST');
    assert.deepEqual(options?.headers,{'Content-Type':'application/json',Authorization:'private'});
    assert.deepEqual(JSON.parse(options!.body as string),{coordinates:[[14,46],[15,47]],elevation:true});
    return Response.json({type:'FeatureCollection',features:[feature]});
  })(input);
  assert.deepEqual(route,{distanceMeters:1234,durationSeconds:567,elevationGainMeters:110,geometry:{type:'LineString',coordinates:[[14,46],[15,47]]}});
});
test('missing elevation remains null', async () => {
  const data = {...feature,properties:{summary:feature.properties.summary}};
  assert.equal((await createRouter('key',fetchResponse({type:'FeatureCollection',features:[data]}))(input)).elevationGainMeters,null);
});
test('only explicit provider no-route errors become no-route', async () => {
  for (const code of [2009,2010]) await assert.rejects(createRouter('key',fetchResponse({error:{code}},404))(input),{code:'ROUTE_NOT_FOUND'});
  for (const status of [400,401,403,429,500]) await assert.rejects(createRouter('key',fetchResponse({error:{code:2003}},status))(input),{code:'ROUTING_UNAVAILABLE'});
});
test('missing key, invalid response and network failure are unavailable', async () => {
  const never: typeof fetch = async () => {throw new Error('must not fetch');};
  await assert.rejects(createRouter('',never)(input),{code:'ROUTING_UNAVAILABLE'});
  for (const data of [{}, {type:'FeatureCollection',features:[]}, {type:'FeatureCollection',features:[{...feature,properties:{summary:{distance:-1,duration:5}}}]}]) {
    await assert.rejects(createRouter('key',fetchResponse(data))(input),{code:'ROUTING_UNAVAILABLE'});
  }
  await assert.rejects(createRouter('key',never)(input),RoutingError);
  await assert.rejects(createRouter('key',async () => new Response('bad JSON'))(input),RoutingError);
});
test('upstream timeout aborts and returns safe unavailable error', async () => {
  const pending: typeof fetch = async (_url, options) => new Promise((_resolve,reject) => {
    options?.signal?.addEventListener('abort',() => reject(new Error('private upstream detail')));
  });
  await assert.rejects(createRouter('key',pending,5)(input),{code:'ROUTING_UNAVAILABLE'});
});
