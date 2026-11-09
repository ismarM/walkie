import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestPlan } from '../src/api';
const input = {start:{latitude:46.53,longitude:15.6},end:{latitude:46.52,longitude:15.59},date:'2026-11-05'};
const plan = {route:{distanceMeters:5200,durationSeconds:7200,elevationGainMeters:null,geometry:{type:'LineString',coordinates:[[15.6,46.53],[15.59,46.52]]}},weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[]};
function mockFetch(response: Response): typeof fetch { return (async () => response) as typeof fetch; }
test('client sends documented request and validates route response', async () => {
  const fetcher: typeof fetch = async (url, options) => {
    assert.equal(url,'http://localhost:3000/api/hikes/plan'); assert.equal(options?.method,'POST');
    assert.deepEqual(JSON.parse(options?.body as string),input);
    return Response.json(plan,{headers:{'X-Walkie-Data-Source':'development-mock'}});
  };
  assert.deepEqual(await requestPlan('http://localhost:3000/',input,fetcher),plan);
});
test('client handles structured backend errors', async () => {
  await assert.rejects(requestPlan('http://localhost',input,mockFetch(Response.json({error:{code:'ROUTING_UNAVAILABLE',message:'Unavailable'}},{status:503}))),/Unavailable/);
});
test('client rejects invalid success responses', async () => {
  await assert.rejects(requestPlan('http://localhost',input,mockFetch(Response.json({}, {headers:{'X-Walkie-Data-Source':'development-mock'}}))),/invalid hiking plan/);
});
test('client handles network failures and malformed JSON', async () => {
  await assert.rejects(requestPlan('http://localhost',input,(async () => {throw new TypeError('fetch failed');}) as typeof fetch),/Cannot reach/);
  await assert.rejects(requestPlan('http://localhost',input,mockFetch(new Response('invalid'))));
});
test('client aborts timed out requests', async () => {
  const fetcher: typeof fetch = async (_url, options) => new Promise((_resolve,reject) => {
    options?.signal?.addEventListener('abort',() => reject(new Error('aborted')));
  });
  await assert.rejects(requestPlan('http://localhost',input,fetcher,5),/timed out/);
});
test('client rejects invalid configuration and input before fetching', async () => {
  const fetcher: typeof fetch = async () => {throw new Error('Must not fetch');};
  await assert.rejects(requestPlan('ftp://localhost',input,fetcher),/HTTP/);
  await assert.rejects(requestPlan('http://localhost',{...input,date:'invalid'},fetcher));
});

test('002 HTTPS tunnel works without obsolete mock header', async () => {
  let calls = 0;
  const result = await requestPlan('https://walkie-test.trycloudflare.com',input,async (url) => {
    calls++; assert.equal(url,'https://walkie-test.trycloudflare.com/api/hikes/plan');
    return Response.json(plan);
  });
  assert.deepEqual(result,plan); assert.equal(calls,1);
});

test('002 rejects unsafe URL configuration before fetching', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {calls++; return Response.json(plan);};
  for (const url of ['ftp://host','http://user:password@host','https://host?query=1','https://host#fragment']) {
    await assert.rejects(requestPlan(url,input,fetcher));
  }
  assert.equal(calls,0);
});

test('002 generic HTTP failures retain status without exposing unknown provider payloads', async () => {
  await assert.rejects(requestPlan('https://host',input,mockFetch(Response.json({secret:'private detail'},{status:502}))),{message:'Backend returned HTTP 502.'});
});

test('003 client deadline allows twenty-five seconds for routing and enrichment', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  let aborted = false;
  const fetcher: typeof fetch = async (_url, options) => new Promise((_resolve,reject) => {
    options?.signal?.addEventListener('abort',() => {aborted=true; reject(new Error('aborted'));});
  });
  const rejected = assert.rejects(requestPlan('https://host',input,fetcher),/timed out/);
  context.mock.timers.tick(24999); assert.equal(aborted,false);
  context.mock.timers.tick(1); assert.equal(aborted,true);
  await rejected;
});
