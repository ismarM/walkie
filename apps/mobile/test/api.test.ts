import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestMockPlan } from '../src/api';
const input = {start:{latitude:46.53,longitude:15.6},end:{latitude:46.52,longitude:15.59},date:'2026-11-05'};
const plan = {route:{distanceMeters:5200,durationSeconds:7200,elevationGainMeters:null,geometry:{type:'LineString',coordinates:[[15.6,46.53],[15.59,46.52]]}},weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[]};
function mockFetch(response: Response): typeof fetch { return (async () => response) as typeof fetch; }
test('client sends documented request and validates mock response', async () => {
  const fetcher: typeof fetch = async (url, options) => {
    assert.equal(url,'http://localhost:3000/api/hikes/plan'); assert.equal(options?.method,'POST');
    assert.deepEqual(JSON.parse(options?.body as string),input);
    return Response.json(plan,{headers:{'X-Walkie-Data-Source':'development-mock'}});
  };
  assert.deepEqual(await requestMockPlan('http://localhost:3000/',input,fetcher),plan);
});
test('client handles structured backend errors', async () => {
  await assert.rejects(requestMockPlan('http://localhost',input,mockFetch(Response.json({error:{code:'ROUTING_UNAVAILABLE',message:'Unavailable'}},{status:503}))),/Unavailable/);
});
test('client rejects invalid or unlabeled success responses', async () => {
  await assert.rejects(requestMockPlan('http://localhost',input,mockFetch(Response.json(plan))),/explicitly labeled/);
  await assert.rejects(requestMockPlan('http://localhost',input,mockFetch(Response.json({}, {headers:{'X-Walkie-Data-Source':'development-mock'}}))),/invalid hiking plan/);
});
test('client handles network failures and malformed JSON', async () => {
  await assert.rejects(requestMockPlan('http://localhost',input,(async () => {throw new TypeError('fetch failed');}) as typeof fetch),/Cannot reach/);
  await assert.rejects(requestMockPlan('http://localhost',input,mockFetch(new Response('invalid'))));
});
test('client aborts timed out requests', async () => {
  const fetcher: typeof fetch = async (_url, options) => new Promise((_resolve,reject) => {
    options?.signal?.addEventListener('abort',() => reject(new Error('aborted')));
  });
  await assert.rejects(requestMockPlan('http://localhost',input,fetcher,5),/timed out/);
});
test('client rejects invalid configuration and input before fetching', async () => {
  const fetcher: typeof fetch = async () => {throw new Error('Must not fetch');};
  await assert.rejects(requestMockPlan('ftp://localhost',input,fetcher),/HTTP/);
  await assert.rejects(requestMockPlan('http://localhost',{...input,date:'invalid'},fetcher));
});
