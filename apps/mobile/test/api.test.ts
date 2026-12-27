import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestPlan } from '../src/api';
const input = {start:{latitude:46.53,longitude:15.6},end:{latitude:46.52,longitude:15.59},date:'2026-11-05'};
const plan = {route:{distanceMeters:5200,durationSeconds:7200,elevationGainMeters:null,geometry:{type:'LineString',coordinates:[[15.6,46.53],[15.59,46.52]]}},weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[]};
function mockFetch(response: Response): typeof fetch { return (async () => response) as typeof fetch; }
test('route preview: client accepts twenty seconds routing plus eight seconds enrichment', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  const result = requestPlan('https://host', input, async (_url, options) => {
    await new Promise(resolve => setTimeout(resolve, 28000));
    assert.equal(options?.signal?.aborted, false);
    return Response.json(plan);
  });
  context.mock.timers.tick(28000);
  assert.deepEqual(await result, plan);
});
test('client sends documented request and validates route response', async () => {
  const fetcher: typeof fetch = async (url, options) => {
    assert.equal(url,'http://localhost:3000/api/hikes/plan'); assert.equal(options?.method,'POST');
    assert.deepEqual(JSON.parse(options?.body as string),{...input,routeOnly:true});
    return Response.json(plan,{headers:{'X-Walkie-Data-Source':'development-mock'}});
  };
  assert.deepEqual(await requestPlan('http://localhost:3000/',input,fetcher),plan);
});
test('client handles structured backend errors', async () => {
  await assert.rejects(requestPlan('http://localhost',input,mockFetch(Response.json({error:{code:'ROUTING_UNAVAILABLE',message:'Unavailable'}},{status:503}))),{message:'Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.'});
});
test('client rejects invalid success responses', async () => {
  await assert.rejects(requestPlan('http://localhost',input,mockFetch(Response.json({}, {headers:{'X-Walkie-Data-Source':'development-mock'}}))),{message:'Načrta poti ni mogoče prikazati. Poskusi znova.'});
});
test('client handles network failures and malformed JSON', async () => {
  await assert.rejects(requestPlan('http://localhost',input,(async () => {throw new TypeError('fetch failed');}) as typeof fetch),{message:'Povezave ni mogoče vzpostaviti. Preveri internetno povezavo in poskusi znova.'});
  await assert.rejects(requestPlan('http://localhost',input,mockFetch(new Response('invalid'))),{message:'Načrta poti ni mogoče prikazati. Poskusi znova.'});
});
test('client aborts timed out requests', async () => {
  const fetcher: typeof fetch = async (_url, options) => new Promise((_resolve,reject) => {
    options?.signal?.addEventListener('abort',() => reject(new Error('aborted')));
  });
  await assert.rejects(requestPlan('http://localhost',input,fetcher,5),{message:'Načrtovanje je trajalo predolgo. Poskusi znova.'});
});
test('client rejects invalid configuration and input before fetching', async () => {
  const fetcher: typeof fetch = async () => {throw new Error('Must not fetch');};
  await assert.rejects(requestPlan('ftp://localhost',input,fetcher),{message:'Povezava ni nastavljena pravilno. Znova zaženi aplikacijo ali se obrni na skrbnika.'});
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

test('Phase 1: generic HTTP failures show safe Slovenian copy without exposing status or provider payloads', async () => {
  await assert.rejects(requestPlan('https://host',input,mockFetch(Response.json({secret:'private detail'},{status:502}))),{message:'Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.'});
});

test('route preview fix: client deadline allows thirty-five seconds for routing and enrichment', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  let aborted = false;
  const fetcher: typeof fetch = async (_url, options) => new Promise((_resolve,reject) => {
    options?.signal?.addEventListener('abort',() => {aborted=true; reject(new Error('aborted'));});
  });
  const rejected = assert.rejects(requestPlan('https://host',input,fetcher),{message:'Načrtovanje je trajalo predolgo. Poskusi znova.'});
  context.mock.timers.tick(34999); assert.equal(aborted,false);
  context.mock.timers.tick(1); assert.equal(aborted,true);
  await rejected;
});

for (const [code, message] of [
  ['INVALID_REQUEST', 'Preveri izhodišče, cilj in datum pohoda.'],
  ['ROUTE_NOT_FOUND', 'Poti med izbranima točkama ni bilo mogoče najti. Poskusi z drugima točkama.'],
  ['ROUTING_RATE_LIMITED', 'Preveč izračunov naenkrat. Poskusi znova čez minuto.'],
  ['ROUTING_UNAVAILABLE', 'Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.'],
  ['INTERNAL_ERROR', 'Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.'],
]) {
  test(`Phase 1: ${code} maps to exact Slovenian copy and never displays backend text`, async () => {
    await assert.rejects(requestPlan('https://host', input, mockFetch(Response.json({
      error: {code, message: 'private-provider-detail'},
    }, {status: code === 'INVALID_REQUEST' ? 400 : code === 'ROUTE_NOT_FOUND' ? 404 : code === 'ROUTING_RATE_LIMITED' ? 429 : 503}))), {message});
  });
}
test('Phase 1: unknown error codes, non-JSON failures and unexpected transport errors use safe copy', async () => {
  const expected = {message: 'Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.'};
  for (const response of [
    Response.json({error: {code: 'UNKNOWN_PROVIDER_CODE', message: 'private detail'}}, {status: 502}),
    new Response('<html>private proxy error</html>', {status: 502}),
  ]) await assert.rejects(requestPlan('https://host', input, mockFetch(response)), expected);
  await assert.rejects(requestPlan('https://host', input, async () => { throw new Error('private detail'); }), expected);
});
test('Phase 1: malformed URL and invalid request have localized errors and zero fetches', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; return Response.json(plan); };
  await assert.rejects(requestPlan('not a URL', input, fetcher), {
    message: 'Povezava ni nastavljena pravilno. Znova zaženi aplikacijo ali se obrni na skrbnika.',
  });
  await assert.rejects(requestPlan('https://host', {...input, date: '2026-02-30'}, fetcher), {
    message: 'Preveri izhodišče, cilj in datum pohoda.',
  });
  assert.equal(calls, 0);
});
