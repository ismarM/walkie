import React from 'react';
import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { requestPlan } from '../src/api';
import type { HikePlanResponse } from '@walkie/shared';
import App from '../App';

// Mock only the native map boundary. Screen state, controls and effects are real.
jest.mock('react-native-maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  const fit = jest.fn();
  return {
    __esModule: true,
    default: React.forwardRef((props: object, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({fitToCoordinates: fit}));
      return React.createElement(View, {...props, testID:'native-map'});
    }),
    Marker: (props: object) => React.createElement(View, {...props,testID:'marker'}),
    Polyline: (props: object) => React.createElement(View, {...props,testID:'route-line'}),
    fit,
  };
});
jest.mock('../src/api', () => ({requestPlan: jest.fn()}));
const request = jest.mocked(requestPlan);
const fit = (jest.requireMock('react-native-maps') as {fit: ReturnType<typeof jest.fn>}).fit;
const plan: HikePlanResponse = {
  route:{distanceMeters:4321,durationSeconds:6789,elevationGainMeters:null,geometry:{type:'LineString',coordinates:[[14,46],[14.2,46.4],[15,47]]}},
  weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[],
};
const oldUrl = process.env.EXPO_PUBLIC_API_URL;
beforeEach(() => { process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com'; });
afterEach(() => { if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl; });
async function choosePoints() {
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:46,longitude:14}}});
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:47,longitude:15}}});
}
async function mountReady() {
  await render(<App />);
  await fireEvent(screen.getByTestId('native-map'),'mapReady');
  await choosePoints();
}
function deferred() {
  let resolve!: (value: HikePlanResponse) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<HikePlanResponse>((yes,no) => {resolve=yes; reject=no;});
  return {promise,resolve,reject};
}

test('002 AC1/2: starts empty, validates dates and distinct endpoints, and permits replacement', async () => {
  await render(<App />);
  expect(screen.getByText('No route planned yet.')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Plan hike'})).toBeDisabled();
  await choosePoints();
  const markers = screen.getAllByTestId('marker');
  expect(markers.map(marker => marker.props.title)).toEqual(['Start','Destination']);
  expect(markers[0].props.pinColor).not.toBe(markers[1].props.pinColor);
  expect(screen.getByRole('button',{name:'Plan hike'})).toBeEnabled();
  await fireEvent.changeText(screen.getByLabelText('Hiking date YYYY-MM-DD'),'2026-02-30');
  expect(screen.getByRole('button',{name:'Plan hike'})).toBeDisabled();
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(request).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Hiking date YYYY-MM-DD'),'2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Select start'}));
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:47,longitude:15}}});
  expect(screen.getByRole('button',{name:'Plan hike'})).toBeDisabled();
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
  expect(screen.getByRole('button',{name:'Plan hike'})).toBeEnabled();
  expect(screen.getByText('Destination: 48.00000, 16.00000')).toBeTruthy();
});

test('002 AC3/4/5: shows loading, suppresses duplicate taps, then displays accurate units and full route', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByLabelText('Planning hike')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Planning…'})).toBeDisabled();
  await userEvent.press(screen.getByRole('button',{name:'Planning…'}));
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(plan));
  expect(screen.getByText('Distance: 4.3 km')).toBeTruthy();
  expect(screen.getByText('Estimated duration: 113 minutes')).toBeTruthy();
  expect(screen.getByText('Elevation gain: Unavailable')).toBeTruthy();
  expect(screen.getByText('Weather forecast — daily maxima')).toBeTruthy();
  expect(screen.getByRole('link')).toBeTruthy();
  const points = [{latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15}];
  expect(screen.getByTestId('route-line').props.coordinates).toEqual(points);
  expect(fit).toHaveBeenCalledWith(points,expect.objectContaining({edgePadding:expect.objectContaining({top:expect.any(Number),bottom:expect.any(Number)})}));
  fit.mockClear();
  await userEvent.press(screen.getByRole('button',{name:'Fit route'}));
  expect(fit).toHaveBeenCalledTimes(1);
});

test('002 AC4: waits for map readiness before fitting the route', async () => {
  request.mockResolvedValueOnce(plan);
  await render(<App />); await choosePoints();
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByTestId('route-line')).toBeTruthy();
  expect(fit).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('native-map'),'mapReady');
  expect(fit).toHaveBeenCalledTimes(1);
});

test('002 AC6: errors retain inputs and allow successful retry without invented data', async () => {
  request.mockRejectedValueOnce(new Error('No hiking route was found.')).mockResolvedValueOnce({...plan,route:{...plan.route,elevationGainMeters:123}});
  await mountReady();
  await fireEvent.changeText(screen.getByLabelText('Hiking date YYYY-MM-DD'),'2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByRole('alert')).toHaveTextContent('No hiking route was found.');
  expect(screen.queryByTestId('route-line')).toBeNull();
  expect(screen.getByText('Start: 46.00000, 14.00000')).toBeTruthy();
  expect(screen.getByLabelText('Hiking date YYYY-MM-DD')).toHaveDisplayValue('2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Elevation gain: 123 m')).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith('https://test.trycloudflare.com',{start:{latitude:46,longitude:14},end:{latitude:47,longitude:15},date:'2028-02-29'});
});

for (const result of ['resolve','reject'] as const) {
  test('002 AC7: ignores stale ' + result + ' after input change while newer request is pending', async () => {
    const first = deferred(); const second = deferred();
    request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await mountReady();
    await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
    await fireEvent.changeText(screen.getByLabelText('Hiking date YYYY-MM-DD'),'2028-02-29');
    await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
    await act(async () => { if(result === 'resolve') first.resolve(plan); else first.reject(new Error('Obsolete failure')); });
    expect(screen.getByLabelText('Planning hike')).toBeTruthy();
    expect(screen.queryByTestId('route-line')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => second.resolve({...plan,route:{...plan.route,distanceMeters:9000}}));
    expect(screen.getByText('Distance: 9.0 km')).toBeTruthy();
  });
}

test('002 AC7: editing endpoints or date clears an already displayed plan', async () => {
  request.mockResolvedValue(plan);
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
  expect(screen.queryByTestId('route-line')).toBeNull();
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByTestId('route-line')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Hiking date YYYY-MM-DD'),'2028-02-29');
  expect(screen.queryByTestId('route-line')).toBeNull();
});

test('002: missing backend configuration gives an actionable error and makes no request', async () => {
  delete process.env.EXPO_PUBLIC_API_URL;
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByRole('alert')).toHaveTextContent(/Set EXPO_PUBLIC_API_URL/);
  expect(request).not.toHaveBeenCalled();
});

test('003 U1 forecasts and category markers preserve route fit; edits clear enrichment', async () => {
  const enriched: HikePlanResponse = {...plan,
    weather:{status:'available',samples:[{latitude:46,longitude:14,date:'2026-11-09',temperatureC:8,precipitationProbability:30,windSpeedKmh:12}]},
    pointsOfInterest:{status:'available',items:(['mountain_hut','drinking_water','shelter','viewpoint'] as const).map((type,index)=>({id:String(index),name:`Place ${index}`,type,latitude:46.1,longitude:14.1}))},
  };
  request.mockResolvedValueOnce(enriched);
  await mountReady();await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByText(/2026-11-09 at 46.0000, 14.0000: temperature 8 °C; precipitation probability 30%; wind 12 km\/h/)).toBeTruthy();
  const markers=screen.getAllByTestId('marker');expect(markers).toHaveLength(6);
  expect(markers.slice(2).map(marker=>marker.props.title)).toEqual(['Place 0','Place 1','Place 2','Place 3']);
  expect(markers[2].props.coordinate.latitude).toBe(46.1);
  expect(screen.getByText(/Forecasts: Open-Meteo/)).toBeTruthy();
  expect(fit).toHaveBeenCalledWith([{latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15}],expect.anything());
  await fireEvent.changeText(screen.getByLabelText('Hiking date YYYY-MM-DD'),'2026-11-10');
  expect(screen.getAllByTestId('marker')).toHaveLength(2);expect(screen.queryByText(/temperature 8 °C/)).toBeNull();
});

test('003 U2 distinguishes empty POIs from unavailable enrichment while retaining route',async()=>{
  request.mockResolvedValueOnce({...plan,pointsOfInterest:{status:'available',items:[]}});
  await mountReady();await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByText('No nearby points of interest found.')).toBeTruthy();
  expect(screen.getByText(/Weather unavailable/)).toBeTruthy();expect(screen.getByTestId('route-line')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Hiking date YYYY-MM-DD'),'2026-11-10');
  request.mockResolvedValueOnce(plan);await userEvent.press(screen.getByRole('button',{name:'Plan hike'}));
  expect(screen.getByText('Points of interest unavailable. The route remains usable.')).toBeTruthy();expect(screen.getByTestId('route-line')).toBeTruthy();
});
