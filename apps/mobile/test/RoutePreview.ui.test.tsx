import {beforeEach, expect, jest, test} from '@jest/globals';
import {act, renderHook} from '@testing-library/react-native';
import {homeRoutes, type HomeRoute, type HikePlanResponse} from '@walkie/shared';
import {requestRoutePreview} from '../src/api';
import {cachedRoutePreview, resetRoutePreviews, useRoutePreview} from '../src/use-route-preview';

jest.mock('../src/api', () => ({...jest.requireActual<object>('../src/api'), requestRoutePreview: jest.fn()}));
const request = jest.mocked(requestRoutePreview);
const route = homeRoutes.find(item => item.id === 'lovrenska-jezera')!;
const plan: HikePlanResponse = {route: {geometry: {type:'LineString', coordinates:[[15,46],[15.1,46.1]]},
  distanceMeters:1000,durationSeconds:1200,elevationGainMeters:null}, weather:{status:'unavailable',samples:[]},
  pointsOfInterest:{status:'unavailable',items:[]}, warnings:[]};
beforeEach(() => {resetRoutePreviews(); request.mockReset(); process.env.EXPO_PUBLIC_API_URL='https://test.example';});

test('Preview P1: concurrent consumers share one request and reopening uses the successful cache', async () => {
  let resolve!: (value: HikePlanResponse) => void;
  request.mockReturnValueOnce(new Promise(done => {resolve=done;}));
  const a=await renderHook(() => useRoutePreview(route));
  const b=await renderHook(() => useRoutePreview(route));
  expect(request).toHaveBeenCalledTimes(1);
  await a.unmount();
  await act(async()=>resolve(plan));
  expect(b.result.current).toMatchObject({status:'available',plan,routeId:route.id});
  const c=await renderHook(() => useRoutePreview(route));
  expect(c.result.current).toMatchObject({status:'available',plan});
  expect(request).toHaveBeenCalledTimes(1);
});

test('Preview P2: changed endpoints invalidate cache; unsupported presets and associated plans do not request', async () => {
  request.mockResolvedValue(plan);
  const {result,rerender}=await renderHook(({value,enabled}: {value: HomeRoute; enabled: boolean}) => useRoutePreview(value,enabled),
    {initialProps:{value:route,enabled:true}});
  expect(result.current.status).toBe('available');
  const changed={...route,preset:{...route.preset!,end:{latitude:46.5,longitude:15.3}}};
  await rerender({value:changed,enabled:true});
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]![1].end).toEqual({latitude:46.5,longitude:15.3});
  await rerender({value:route,enabled:false});
  await rerender({value:{...route,preset:null},enabled:true});
  expect(result.current.status).toBe('unsupported');
  expect(request).toHaveBeenCalledTimes(2);
});

test('Premium: switching Lovrenška to Storžič rejects late data and caches each complete geometry/statistics pair', async () => {
  const storzic = homeRoutes.find(item => item.id === 'storzic')!;
  let finishLakes!: (value: HikePlanResponse) => void;
  let finishMountain!: (value: HikePlanResponse) => void;
  request.mockReturnValueOnce(new Promise(done => {finishLakes = done;}))
    .mockReturnValueOnce(new Promise(done => {finishMountain = done;}));
  const mountain: HikePlanResponse = {...plan, route: {geometry: {type: 'LineString',
    coordinates: [[14.3906,46.3586],[14.40472,46.35028]]}, distanceMeters: 3700,
    durationSeconds: 9100, elevationGainMeters: 1100}};
  const hook = await renderHook(({value}: {value: HomeRoute}) => useRoutePreview(value), {initialProps: {value: route}});
  await hook.rerender({value: storzic});
  expect(hook.result.current.status).toBe('loading');
  expect(request.mock.calls.map(call => call[1])).toEqual([
    expect.objectContaining({start: route.preset!.start, end: route.preset!.end}),
    expect.objectContaining({start: storzic.preset!.start, end: storzic.preset!.end}),
  ]);
  await act(async () => finishMountain(mountain));
  expect(hook.result.current).toMatchObject({routeId: 'storzic', plan: mountain});
  await act(async () => finishLakes(plan));
  expect(hook.result.current).toMatchObject({routeId: 'storzic', plan: mountain});
  expect(cachedRoutePreview('storzic')?.plan).toBe(mountain);
  expect(cachedRoutePreview(route.id)?.plan).toBe(plan);
  await hook.rerender({value: route});
  expect(hook.result.current).toMatchObject({routeId: route.id, plan});
  expect(request).toHaveBeenCalledTimes(2);
});
