import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRouter, RoutingError } from '../src/routing/ors';
const input = {start:{latitude:46,longitude:14},end:{latitude:47,longitude:15},date:'2026-11-09'};
const feature = {type:'Feature',geometry:{type:'LineString',coordinates:[[14,46,100],[15,47,200]]},properties:{summary:{distance:1234,duration:567},ascent:110}};
function fetchResponse(data: unknown, status = 200): typeof fetch { return async () => Response.json(data,{status}); }
test('constructs hiking request and normalizes altitude and summary', async () => {
  const route = await createRouter('private', async (url, options) => {
    assert.equal(url,'https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson');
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

test('route preview: a valid provider response after fifteen seconds is accepted', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  const result = createRouter('key', async (_url, options) => {
    await new Promise(resolve => setTimeout(resolve, 15000));
    assert.equal(options?.signal?.aborted, false);
    return Response.json({type:'FeatureCollection', features:[feature]});
  })(input);
  context.mock.timers.tick(15000);
  assert.equal((await result).distanceMeters, 1234);
});

test('Phase 1C route audit: provider time and cumulative ascent pass through without catalogue or altitude-difference substitution', async () => {
  // Synthetic provider fixtures using the user's displayed figures, not recorded live traces.
  for (const [distance, duration, ascent] of [[10400,7440,1162],[2400,4020,1016]]) {
    const data={...feature,properties:{summary:{distance,duration},ascent},
      geometry:{type:'LineString',coordinates:[[14,46,500],[14.01,46.01,900],[14.02,46.02,800],[15,47,1000]]}};
    const result=await createRouter('test-only',fetchResponse({type:'FeatureCollection',features:[data]}))(input);
    assert.equal(result.distanceMeters,distance);
    assert.equal(result.durationSeconds,duration);
    assert.equal(result.elevationGainMeters,ascent);
    assert.deepEqual(result.geometry.coordinates,[[14,46],[14.01,46.01],[14.02,46.02],[15,47]]);
  }
});
test('only explicit provider no-route errors become no-route', async () => {
  for (const code of [2009,2010]) await assert.rejects(createRouter('key',fetchResponse({error:{code}},404))(input),{code:'ROUTE_NOT_FOUND'});
  await assert.rejects(createRouter('key',async()=>new Response('slow down',{status:429}))(input),{code:'ROUTING_RATE_LIMITED',upstreamStatus:429});   // UI6 §4
  for (const status of [400,401,403,500]) await assert.rejects(createRouter('key',fetchResponse({error:{code:2003}},status))(input),{code:'ROUTING_UNAVAILABLE'});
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
  await assert.rejects(createRouter('key',pending,5)(input),{code:'ROUTING_UNAVAILABLE',reason:'timeout'});
});

test('route preview diagnostics distinguish HTTP, configuration, network and malformed responses without raw errors', async () => {
  await assert.rejects(createRouter('',fetchResponse({}))(input), {reason:'missing_key'});
  await assert.rejects(createRouter('key',async () => {throw new TypeError('private network detail');})(input),
    {reason:'network',message:'Routing is unavailable. Check server configuration or try again later.'});
  await assert.rejects(createRouter('key',async () => new Response('<html>private upstream body</html>',{status:502}))(input),
    {reason:'upstream_http',upstreamStatus:502,message:'Routing is unavailable. Check server configuration or try again later.'});
  await assert.rejects(createRouter('key',fetchResponse({}))(input), {reason:'invalid_response',upstreamStatus:200});
});

test('002 provider schema rejects invalid geometry and statistics rather than inventing data', async () => {
  for (const invalid of [
    {...feature,geometry:{type:'Point',coordinates:[14,46]}},
    {...feature,geometry:{type:'LineString',coordinates:[[14,46]]}},
    {...feature,geometry:{type:'LineString',coordinates:[[181,46],[15,47]]}},
    {...feature,geometry:{type:'LineString',coordinates:[[14,91],[15,47]]}},
    {...feature,properties:{summary:{distance:10,duration:-1}}},
    {...feature,properties:{summary:{distance:'10',duration:1}}},
    {...feature,properties:{summary:{distance:10,duration:1},ascent:-1}},
  ]) {
    await assert.rejects(createRouter('key',fetchResponse({type:'FeatureCollection',features:[invalid]}))(input),{code:'ROUTING_UNAVAILABLE'});
  }
});

test('route preview fix: default provider deadline is twenty seconds, including response body reading', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  let aborted = false;
  const fetcher: typeof fetch = async (_url, options) => ({
    ok:true,
    json: () => new Promise((_resolve,reject) => {
      options?.signal?.addEventListener('abort',() => {aborted=true; reject(new Error('aborted'));});
    }),
  }) as Response;
  const result = createRouter('key',fetcher)(input);
  const rejected = assert.rejects(result,{code:'ROUTING_UNAVAILABLE'});
  await Promise.resolve();
  context.mock.timers.tick(19999); assert.equal(aborted,false);
  context.mock.timers.tick(1); assert.equal(aborted,true);
  await rejected;
});
