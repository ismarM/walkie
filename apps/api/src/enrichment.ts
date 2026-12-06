import { z } from 'zod';
import { OVERPASS_HEADERS, overpassUrl } from './poi-discovery';
import { GeoPointSchema, WeatherSampleSchema, type PlannedRoute, type GeoPoint, type WeatherResult, type PointsOfInterestResult, type PointOfInterest } from '@walkie/shared';
const rad = (n: number) => n * Math.PI / 180;
const earth = 6371000;
export function distance(a: GeoPoint, b: GeoPoint) {
  const h = Math.sin(rad(b.latitude-a.latitude)/2)**2 + Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 2*earth*Math.asin(Math.sqrt(Math.min(1,h)));
}
const points = (route: PlannedRoute) => route.geometry.coordinates.map(([longitude,latitude]) => ({latitude,longitude}));
export function sampleRoute(route: PlannedRoute): GeoPoint[] {
  const all = points(route); const cumulative = [0];
  for(let i=1;i<all.length;i++) cumulative.push(cumulative[i-1]! + distance(all[i-1]!,all[i]!));
  const half = cumulative[cumulative.length-1]!/2;
  let middle=0;
  // Equal geodesic segments can accumulate a few floating-point rounding units.
  // Keep the earlier vertex when the difference is within numerical precision.
  const precision = Number.EPSILON * cumulative[cumulative.length-1]! * 8;
  for(let i=1;i<all.length;i++) if(Math.abs(cumulative[middle]!-half)-Math.abs(cumulative[i]!-half)>precision) middle=i;
  return [all[0]!,all[middle]!,all[all.length-1]!].filter((p,i,a)=>a.findIndex(q=>q.latitude===p.latitude && q.longitude===p.longitude)===i);
}
export function supportsForecast(date: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Ljubljana',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const part = (key: string) => parts.find(p=>p.type===key)!.value;
  const today = Date.parse(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`);
  const days = (Date.parse(`${date}T00:00:00Z`)-today)/86400000;
  return days>=0 && days<=6;
}
async function bounded<T>(operation: (signal: AbortSignal)=>Promise<T>, timeout: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([operation(controller.signal),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('Timeout'));},timeout);})]); }
  finally {clearTimeout(timer);controller.abort();}
}
export function createWeather(fetcher: typeof fetch = fetch, clock = ()=>new Date(), timeout = 8000) {
  return async (route: PlannedRoute, date: string): Promise<WeatherResult> => {
    if(!supportsForecast(date,clock())) return {status:'unavailable',samples:[]};
    try { return await bounded(async signal => {
      const samples = await Promise.all(sampleRoute(route).map(async point => {
        const url = new URL('https://api.open-meteo.com/v1/forecast');
        url.search = new URLSearchParams({latitude:String(point.latitude),longitude:String(point.longitude),daily:'temperature_2m_max,precipitation_probability_max,wind_speed_10m_max',timezone:'Europe/Ljubljana',temperature_unit:'celsius',wind_speed_unit:'kmh',start_date:date,end_date:date}).toString();
        const response = await fetcher(url,{signal}); if(!response.ok) throw new Error('Weather HTTP failure');
        const data = z.object({daily:z.object({time:z.tuple([z.literal(date)]),temperature_2m_max:z.tuple([z.number().finite()]),precipitation_probability_max:z.tuple([z.number().finite()]),wind_speed_10m_max:z.tuple([z.number().finite()])})}).parse(await response.json()).daily;
        return WeatherSampleSchema.parse({...point,date,temperatureC:data.temperature_2m_max[0],precipitationProbability:data.precipitation_probability_max[0],windSpeedKmh:data.wind_speed_10m_max[0]});
      })); return {status:'available',samples};
    },timeout); } catch { return {status:'unavailable',samples:[]}; }
  };
}
// Local tangent-plane segment distance: appropriate for the bounded Slovenia corridor.
export function corridorDistance(p: GeoPoint, route: PlannedRoute) {
  const xy = (q: GeoPoint) => [earth*rad(q.longitude-p.longitude)*Math.cos(rad(p.latitude)),earth*rad(q.latitude-p.latitude)] as const;
  const all=points(route); let result=Infinity;
  for(let i=1;i<all.length;i++) {
    const [ax,ay]=xy(all[i-1]!); const [bx,by]=xy(all[i]!); const dx=bx-ax,dy=by-ay;
    const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy || 1)));
    result=Math.min(result,Math.hypot(ax+t*dx,ay+t*dy));
  } return result < 1e-9 ? 0 : result;
}
const categories = [['tourism','alpine_hut','mountain_hut'],['amenity','drinking_water','drinking_water'],['amenity','shelter','shelter'],['tourism','viewpoint','viewpoint']] as const;
export function createPois(fetcher: typeof fetch = fetch, timeout = 8000) {
  return async (route: PlannedRoute): Promise<PointsOfInterestResult> => {
    const started = Date.now();
    let upstreamStatus: number | undefined;
    const report = (reason: string) => console.warn('Walkie automatic POI unavailable', {
      reason, upstreamStatus, vertices: route.geometry.coordinates.length, elapsedMs: Date.now() - started,
    });
    if(route.distanceMeters>100000 || route.geometry.coordinates.length>500) {
      report(route.distanceMeters>100000 ? 'route_too_long' : 'too_many_vertices');
      return {status:'unavailable',items:[]};
    }
    try { return await bounded(async signal => {
      const line=points(route).map(p=>`${p.latitude},${p.longitude}`).join(',');
      const query=`[out:json][timeout:7];(${categories.map(([key,value])=>`nwr["${key}"="${value}"](around:500,${line});`).join('')});out center;`;
      const response=await fetcher(overpassUrl(),{method:'POST',signal,headers:OVERPASS_HEADERS,body:new URLSearchParams({data:query}).toString()});
      upstreamStatus = response.status;
      if(!response.ok) throw new Error('POI HTTP failure');
      const data=z.object({remark:z.never().optional(),error:z.never().optional(),elements:z.array(z.unknown()).max(1000)}).parse(await response.json());
      const items: PointOfInterest[]=[]; const seen=new Set<string>();
      for(const raw of data.elements) {
        const tags=z.object({tags:z.record(z.string(),z.string()).optional()}).parse(raw).tags ?? {};
        const category=categories.find(([key,value])=>tags[key]===value); if(!category) continue;
        const element=z.object({type:z.enum(['node','way','relation']),id:z.number().int().positive(),lat:z.number().optional(),lon:z.number().optional(),center:z.object({lat:z.number(),lon:z.number()}).optional()}).parse(raw);
        const location=element.type==='node'?element:element.center;
        const point=GeoPointSchema.parse({latitude:location?.lat,longitude:location?.lon});
        const id=`osm-${element.type}-${element.id}`;
        if(!seen.has(id) && corridorDistance(point,route)<=500) { seen.add(id);items.push({...point,id,type:category[2],name:tags.name?.trim() || category[2].replaceAll('_',' ')}); }
      }
      return {status:'available',items};
    },timeout); } catch (error) {
      report(upstreamStatus !== undefined && upstreamStatus >= 400 ? 'upstream_http'
        : error instanceof Error && error.message === 'Timeout' ? 'timeout'
        : error instanceof TypeError ? 'network' : 'invalid_response');
      return {status:'unavailable',items:[]};
    }
  };
}
