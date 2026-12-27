import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { type PlannedRoute } from '@walkie/shared';
import { createWeather, createPois, sampleRoute, supportsForecast, corridorDistance } from '../src/enrichment';
import { createApp } from '../src/app';
const route: PlannedRoute={distanceMeters:3000,durationSeconds:1000,geometry:{type:'LineString',coordinates:[[15,46],[15.01,46],[15.04,46]]}};
const clock=()=>new Date('2026-11-09T12:00:00Z');
const daily={time:['2026-11-09'],temperature_2m_max:[8],precipitation_probability_max:[30],wind_speed_10m_max:[12]};
const input={start:{latitude:46,longitude:15},end:{latitude:46,longitude:15.04},date:'2026-11-09'};
const mock=(data:unknown,status=200):typeof fetch=>async()=>Response.json(data,{status});
test('W1 representative sampling uses cumulative distance and deduplicates',()=>{
 assert.deepEqual(sampleRoute(route),[{latitude:46,longitude:15},{latitude:46,longitude:15.01},{latitude:46,longitude:15.04}]);
 assert.deepEqual(sampleRoute({...route,geometry:{type:'LineString',coordinates:[[15,46],[15,46]]}}),[{latitude:46,longitude:15}]);
});
test('W2 normalizes daily maxima and explicit query units/date/coordinates',async()=>{
 let calls=0;
 const weather=createWeather(async(url)=>{calls++;const u=new URL(String(url));assert.equal(u.searchParams.get('timezone'),'Europe/Ljubljana');assert.equal(u.searchParams.get('wind_speed_unit'),'kmh');assert.equal(u.searchParams.get('start_date'),input.date);return Response.json({daily});},clock);
 const result=await weather(route,input.date);assert.equal(calls,3);
 assert.deepEqual(result,{status:'available',samples:[15,15.01,15.04].map(longitude=>({latitude:46,longitude,date:input.date,temperatureC:8,precipitationProbability:30,windSpeedKmh:12}))});
});
test('W3 forecast horizon uses Ljubljana calendar including midnight and DST',async()=>{
 for(const date of ['2026-11-09','2026-11-15']) assert.equal(supportsForecast(date,clock()),true);
 for(const date of ['2026-11-08','2026-11-16']) assert.equal(supportsForecast(date,clock()),false);
 assert.equal(supportsForecast('2026-11-10',new Date('2026-11-09T23:30Z')),true);
 assert.equal(supportsForecast('2026-10-25',new Date('2026-10-24T22:30Z')),true);
 let calls=0;assert.deepEqual(await createWeather(async()=>{calls++;throw Error();},clock)(route,'2026-11-16'),{status:'unavailable',samples:[]});assert.equal(calls,0);
});
test('W4/W5 malformed, missing, wrong dates, HTTP/network and one-sample failures are unavailable',async()=>{
 for(const data of [{},{daily:{...daily,time:['2026-11-10']}},{daily:{...daily,temperature_2m_max:[null]}},{daily:{...daily,precipitation_probability_max:[101]}},{daily:{...daily,wind_speed_10m_max:[-1]}}]) assert.equal((await createWeather(mock(data),clock)(route,input.date)).status,'unavailable');
 for(const fetcher of [mock({},429),(async()=>{throw Error();}) as typeof fetch,(async()=>new Response('bad')) as typeof fetch]) assert.equal((await createWeather(fetcher,clock)(route,input.date)).status,'unavailable');
 let calls=0;assert.equal((await createWeather(async()=>{if(++calls===2)throw Error();return Response.json({daily});},clock)(route,input.date)).status,'unavailable');assert.equal(calls,3);
});
test('P1/P2 POI categories, centers, names, deduplication and empty success',async()=>{
 const elements=[{type:'node',id:1,lat:46,lon:15,tags:{tourism:'alpine_hut',amenity:'shelter',name:'Hut'}},{type:'way',id:2,center:{lat:46,lon:15},tags:{amenity:'drinking_water'}},{type:'relation',id:3,center:{lat:46,lon:15},tags:{amenity:'shelter'}},{type:'node',id:4,lat:46,lon:15,tags:{tourism:'viewpoint'}}];
 const result=await createPois(async(url,options)=>{assert.equal(url,'https://overpass-api.de/api/interpreter');assert.equal(options?.method,'POST');const query=new URLSearchParams(String(options?.body)).get('data')!;assert.ok(query.includes('(around:500,46,15,46,15.01,46,15.04)'));assert.ok(query.endsWith('out center;'));return Response.json({elements:[...elements,elements[0],{tags:{shop:'bakery'}}]});})(route);
 assert.equal(result.status,'available');assert.deepEqual(result.items.map(p=>[p.id,p.type,p.name]),[['osm-node-1','mountain_hut','Hut'],['osm-way-2','drinking_water','drinking water'],['osm-relation-3','shelter','shelter'],['osm-node-4','viewpoint','viewpoint']]);
 assert.deepEqual(await createPois(mock({elements:[]}))(route),{status:'available',items:[]});
});
test('P3/P4 invalid elements, response limits and bounded routes',async()=>{
 for(const data of [{},{remark:'timeout',elements:[]},{elements:[{type:'node',id:1,tags:{tourism:'viewpoint'}}]},{elements:Array(1001).fill({})}]) assert.deepEqual(await createPois(mock(data))(route),{status:'unavailable',items:[]});
 let calls=0;const pois=createPois(async()=>{calls++;return Response.json({elements:[]});});
 await pois({...route,distanceMeters:100001});await pois({...route,geometry:{type:'LineString',coordinates:Array(501).fill([15,46])}});assert.equal(calls,0);
 assert.equal((await pois({...route,distanceMeters:100000,geometry:{type:'LineString',coordinates:Array(500).fill([15,46])}})).status,'available');
 assert.equal(calls,1);assert.equal((await createPois(mock({elements:Array(1000).fill({tags:{shop:'bakery'}})}))(route)).status,'available');
 assert.equal(corridorDistance({latitude:46,longitude:15.02},route),0);
 const elements=[{type:'node',id:1,lat:46.001,lon:15.02,tags:{tourism:'viewpoint'}},{type:'node',id:2,lat:46.01,lon:15.02,tags:{tourism:'viewpoint'}}];assert.deepEqual((await createPois(mock({elements}))(route)).items.map(p=>p.id),['osm-node-1']);
});
test('W5/P5 deadlines cover stalled headers and body without retry',async context=>{
 context.mock.timers.enable({apis:['setTimeout']});
 for(const body of [false,true]) for(const kind of ['weather','pois']) {
  let calls=0;let signal:AbortSignal|null|undefined;
  const fetcher:typeof fetch=async(_url,options)=>{calls++;signal=options?.signal;if(body)return {ok:true,json:()=>new Promise(()=>{})} as Response;return new Promise(()=>{});};
  const pending=kind==='weather'?createWeather(fetcher,clock)(route,input.date):createPois(fetcher)(route);
  await Promise.resolve();context.mock.timers.tick(7999);assert.equal(signal?.aborted,false);context.mock.timers.tick(1);
  assert.equal((await pending).status,'unavailable');assert.equal(signal?.aborted,true);assert.equal(calls,kind==='weather'?3:1);
 }
});
test('I1 independent real adapter failures preserve route and successful section',async()=>{
 for(const weatherFails of [false,true]) for(const poisFail of [false,true]) {
 const app=createApp(async()=>route,createWeather(mock(weatherFails?{}:{daily}),clock),createPois(mock(poisFail?{}:{elements:[]})));
 const response=await request(app).post('/api/hikes/plan').send(input).expect(200);
 assert.deepEqual(response.body.route,route);assert.equal(response.body.weather.status,weatherFails?'unavailable':'available');assert.equal(response.body.pointsOfInterest.status,poisFail?'unavailable':'available');assert.deepEqual(response.body.warnings,[]);
 }
});
test('I2 invalid input and route failure never call enrichment',async()=>{
 let calls=0;const fetcher:typeof fetch=async()=>{calls++;throw Error();};
 const app=createApp(async()=>{throw Error();},createWeather(fetcher,clock),createPois(fetcher));
 await request(app).post('/api/hikes/plan').send({}).expect(400);await request(app).post('/api/hikes/plan').send(input).expect(500);assert.equal(calls,0);
});

test('UI6 AC11: routeOnly answers with the route and calls neither provider; false or absent answers as before',async()=>{
 let calls=0;const counted=(body:unknown):typeof fetch=>async()=>{calls++;return Response.json(body);};
 const app=createApp(async()=>route,createWeather(counted({daily}),clock),createPois(counted({elements:[]})));
 const only=await request(app).post('/api/hikes/plan').send({...input,routeOnly:true}).expect(200);
 assert.deepEqual(only.body.route,route);assert.deepEqual(only.body.weather,{status:'unavailable',samples:[]});assert.deepEqual(only.body.pointsOfInterest,{status:'unavailable',items:[]});
 assert.equal(calls,0);
 await request(app).post('/api/hikes/plan').send({...input,routeOnly:'yes'}).expect(400);assert.equal(calls,0);
 for(const body of [input,{...input,routeOnly:false}]) {
  const full=await request(app).post('/api/hikes/plan').send(body).expect(200);assert.equal(full.body.weather.status,'available');assert.equal(full.body.pointsOfInterest.status,'available');
 }
});
test('I3 both adapters start before either enrichment completes',async()=>{
 let weatherStarted=false,poisStarted=false;
 let finishWeather!:()=>void,finishPois!:()=>void;
 const weatherFetch:typeof fetch=async()=>{weatherStarted=true;await new Promise<void>(r=>{finishWeather=r;});return Response.json({daily});};
 const single={...route,geometry:{type:'LineString' as const,coordinates:[[15,46],[15,46]] as [number,number][]}};
 const poisFetch:typeof fetch=async()=>{poisStarted=true;await new Promise<void>(r=>{finishPois=r;});return Response.json({elements:[]});};
 const app=createApp(async()=>single,createWeather(weatherFetch,clock),createPois(poisFetch));
 const pending=request(app).post('/api/hikes/plan').send(input).then(r=>r);
 for(let i=0;i<100 && !poisStarted;i++) await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(weatherStarted,true);assert.equal(poisStarted,true);finishWeather();finishPois();assert.equal((await pending).status,200);
});

test('P4 corridor includes exactly 500 meters and excludes just outside',async()=>{
 const latitude=46 + 500/6371000*180/Math.PI;
 const elements=[{type:'node',id:1,lat:latitude,lon:15.02,tags:{tourism:'viewpoint'}},{type:'node',id:2,lat:latitude+0.000001,lon:15.02,tags:{tourism:'viewpoint'}}];
 assert.deepEqual((await createPois(mock({elements}))(route)).items.map(p=>p.id),['osm-node-1']);
});

test('W1 halfway route sampling ties choose the earlier vertex', () => {
  // Three equal equatorial segments put halfway between the two interior vertices.
  // The expected vertex is specified independently of the distance implementation.
  const tied: PlannedRoute = {...route, geometry: {type:'LineString', coordinates:[[0,0],[1,0],[2,0],[3,0]]}};
  assert.deepEqual(sampleRoute(tied), [
    {latitude:0,longitude:0}, {latitude:0,longitude:1}, {latitude:0,longitude:3},
  ]);
  // Genuine differences on either side of the tie must still select the nearest.
  for (const [end, expected] of [[3.000001,2],[2.999999,1]]) {
    assert.deepEqual(sampleRoute({...tied,geometry:{type:'LineString',coordinates:[[0,0],[1,0],[2,0],[end!,0]]}})[1],
      {latitude:0,longitude:expected});
  }
});

// Exercise the real adapter through HTTP as well as directly. Every failure must
// preserve the route and successful forecast, without exposing upstream details.
async function assertOverpassFailure(fetcher: typeof fetch) {
  let calls = 0;
  const counted: typeof fetch = async (url, options) => { calls++; return fetcher(url, options); };
  const pois = createPois(counted);
  assert.deepEqual(await pois(route), {status:'unavailable',items:[]});
  assert.equal(calls,1, 'adapter must not retry');
  const app = createApp(async () => route, createWeather(mock({daily}),clock), pois);
  const response = await request(app).post('/api/hikes/plan').send(input).expect(200);
  assert.equal(calls,2, 'one additional call for the HTTP plan, with no retry');
  assert.deepEqual(response.body, {
    route,
    weather:{status:'available',samples:[15,15.01,15.04].map(longitude => ({
      latitude:46,longitude,date:input.date,temperatureC:8,precipitationProbability:30,windSpeedKmh:12,
    }))},
    pointsOfInterest:{status:'unavailable',items:[]},warnings:[],
    waypointTimeZones:['Europe/Ljubljana','Europe/Ljubljana'], // F5 additive: destination zone per ordered point
  });
}

test('P5 Overpass HTTP errors return unavailable and preserve the plan', async () => {
  for (const status of [400,429,500,503]) {
    // Even a parseable empty elements array cannot make an HTTP error available.
    await assertOverpassFailure(mock({elements:[],detail:'private upstream detail'},status));
  }
});

test('P5 Overpass network failures return unavailable and preserve the plan', async () => {
  await assertOverpassFailure(async () => { throw new TypeError('private upstream network detail'); });
});

test('P3/P5 Overpass malformed JSON returns unavailable and preserves the plan', async () => {
  await assertOverpassFailure(async () => new Response('{invalid JSON', {
    status:200, headers:{'Content-Type':'application/json'},
  }));
});
