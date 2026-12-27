import AsyncStorage from '@react-native-async-storage/async-storage';
jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid:'regression-user', providerData:[]}, initializing:false}),
}));
jest.mock('../src/favorite-storage', () => {
 const actual = jest.requireActual<typeof import('../src/favorite-storage')>('../src/favorite-storage');
 return {...actual, accountFavoriteStorage: () => actual.favoriteStorage};
});
import * as catalogueRemote from '../src/catalogue/remote';
import { homeRoutes } from '@walkie/shared';
import { resolveRouteDetails } from '../src/route-details';
import React from 'react';
import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, renderHook, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { File, Paths } from 'expo-file-system';
import { PlanClientError, requestPlan } from '../src/api';
import type { HikePlanResponse } from '@walkie/shared';
import { leaveDetails, openPlanner, openRemoteCatalogue } from './planner-entry';
import { confirmSchedule, openSchedule } from './preparation-actions';
import App from '../App';
import { favoriteStorage } from '../src/favorite-storage';
import { usePlanningSession } from '../src/use-planning-session';
import * as ReactNative from 'react-native';
import { HikingResults } from '../src/components/HikingResults';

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
jest.mock('../src/api', () => ({
  PlanClientError: jest.requireActual<typeof import('../src/api')>('../src/api').PlanClientError,
  requestRoutePreview: jest.fn(async () => {throw new Error('preview offline');}),
  requestPlan: jest.fn(),
  // F5: the forecast endpoint answers like the server (zones resolved from coordinates, schedule/weather from the request).
  requestForecast: jest.fn(async (_url: string, input: any) => jest.requireActual<typeof import('./preparation-fixtures')>('./preparation-fixtures').forecastFixture(input)),
}));
const request = jest.mocked(requestPlan);
const fit = (jest.requireMock('react-native-maps') as {fit: ReturnType<typeof jest.fn>}).fit;
const plan: HikePlanResponse = {
  route:{distanceMeters:4321,durationSeconds:6789,elevationGainMeters:null,geometry:{type:'LineString',coordinates:[[14,46],[14.2,46.4],[15,47]]}},
  weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[],
};
const oldUrl = process.env.EXPO_PUBLIC_API_URL;
beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
  const favorites = new File(Paths.document, 'walkie-favorites-v1.json');
  if (favorites.exists) favorites.delete();
});
afterEach(() => { if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl; });
// Home is now the approved entry screen. Legacy scenarios enter the unchanged planner.
async function renderPlanner() {
  await render(<App />);
  await openPlanner();
}

test('Home H1: starts with routes, no hidden map mount and no automatic network requests', async () => {
  await render(<App />);
  expect(screen.getByTestId('home-screen')).toBeTruthy();
  expect(screen.getByRole('tab', {name:'Domov'})).toBeSelected();
  expect(screen.queryByTestId('native-map', {includeHiddenElements:true})).toBeNull();
  expect(screen.queryByTestId('preparation-screen', {includeHiddenElements:true})).toBeNull();
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(4);
  expect(request).not.toHaveBeenCalled();
});

test('Home H4: selecting a route with sourced points populates the real planner without requesting or replacing the date', async () => {
  await renderPlanner();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2028-02-29');
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Piramida (Maribor)'}));
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pohod'}));
  expect(screen.getByRole('tab', {name: 'Poti'})).toBeSelected();
  expect(screen.queryByLabelText('Išči poti')).toBeNull();
  expect(screen.getAllByTestId('marker').map(marker => marker.props.coordinate)).toEqual([
    {latitude:46.564,longitude:15.6481}, {latitude:46.5680831,longitude:15.6523331},
  ]);
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue('2028-02-29');
  expect(screen.getByText(/Izračun lahko sledi drugi poti/)).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(plan);
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(request).toHaveBeenCalledWith('https://test.trycloudflare.com', {
    start:{latitude:46.564,longitude:15.6481},end:{latitude:46.5680831,longitude:15.6523331},date:'2028-02-29',
  });
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
});

test('Home H4: selecting a route without coordinates opens manual planning and never fabricates a preset', async () => {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Ojstrica'}));
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pohod'}));
  expect(screen.getByText(/Za ta predlog ni preverjenih koordinat/)).toBeTruthy();
  expect(screen.queryAllByTestId('marker')).toHaveLength(0);
  expect(screen.getByRole('button', {name:'Načrtuj pot'})).toBeDisabled();
  await choosePoints();
  expect(screen.getByRole('button', {name:'Načrtuj pot'})).toBeEnabled();
  expect(request).not.toHaveBeenCalled();
});

test('Phase 1C preset provenance, context-aware instructions and provider results never claim the published approach is loaded', async () => {
  // Synthetic response: preserves the reported distinction without claiming a live route replay.
  request.mockResolvedValueOnce({...plan,route:{...plan.route,distanceMeters:2400,durationSeconds:4020,elevationGainMeters:1016}});
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Piramida (Maribor)'}));
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pohod'}));
  expect(screen.getByText('Objavljen opis iz kataloga')).toBeTruthy();
  expect(screen.getByText('≈ 15–30 min')).toBeTruthy();
  expect(screen.getByText(/objavljena trasa ni naložena/)).toBeTruthy();
  expect(screen.getByText(/Objavljena zahtevnost ne velja samodejno za izračun ORS/)).toBeTruthy();
  expect(screen.getByText('Obe točki sta izbrani. Dotakni se zemljevida za zamenjavo izhodišča.')).toBeTruthy();
  expect(screen.queryByText('Dotakni se zemljevida in izberi izhodišče.')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name:'Izberi cilj'}));
  expect(screen.getByText('Obe točki sta izbrani. Dotakni se zemljevida za zamenjavo cilja.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(screen.getByRole('header', {name:'Izračun ORS med izbranima točkama'})).toBeTruthy();
  expect(screen.getByLabelText('Razdalja: 2,4 km')).toBeTruthy();
  expect(screen.getByLabelText('Predviden čas hoje: 1 h 7 min')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon: 1.016 m')).toBeTruthy();
  expect(screen.getByText(/Čas ORS je ocena usmerjevalnika in je lahko/)).toBeTruthy();
  expect(screen.getByText(/Vzpon je višinska ocena ORS za izračunano traso/)).toBeTruthy();
  // Published figures remain separate, while the actual response stays untouched.
  expect(screen.getByText('≈ 15–30 min')).toBeTruthy();
  expect(screen.getByTestId('route-line').props.coordinates).toEqual([
    {latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15},
  ]);
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  expect(screen.getByText('Objavljen opis iz kataloga')).toBeTruthy();
  expect(screen.queryByTestId('route-line')).toBeNull();
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:46.4,longitude:14.5}}});
  expect(screen.queryByText('Objavljen opis iz kataloga')).toBeNull(); expect(request).toHaveBeenCalledTimes(1);
});

test('Phase 1C bottom navigation remains outside Home scroll content with accessible actions and a reachable footer', async () => {
  await render(<App />);
  const scroll=screen.getByTestId('home-scroll');
  expect(within(scroll).queryByRole('tab')).toBeNull();
  const navigation=screen.getByRole('tab',{name:'Domov'}).parent!;
  expect(navigation.props.accessibilityRole).toBe('tablist');
  expect(navigation.parent).toBe(screen.getByTestId('home-screen').parent);
  expect(screen.getByTestId('home-screen')).toHaveStyle({flex:1});
  expect(scroll.props.contentContainerStyle.paddingBottom).toBeGreaterThanOrEqual(24);
  expect(screen.getByRole('tab',{name:'Domov'})).toHaveStyle({minWidth:48,minHeight:54});
  expect(within(scroll).getByTestId('home-suggestions')).toBeTruthy();
  expect(screen.queryByRole('button',{name:/Tools|Settings|Nastavitve/})).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

test('Home H5: returning Home preserves plan, date, map, preparation preferences/checklist and disclosure', async () => {
  await plannedScreen();
  await setAvailableTime('180');
  await enterPreparation();
  await fireEvent.press(screen.getByRole('checkbox', {name:WATER}));
  await fireEvent.press(screen.getByRole('button', {name:`Zakaj: ${WATER}`}));
  const previousDate = retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)', {includeHiddenElements:true}).props.value;
  const fits = fit.mock.calls.length;
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByTestId('native-map')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name:'Vse poti'}));
  await fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'), 'maribor');
  await openPlanner();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue(previousDate);
  expect(fit).toHaveBeenCalledTimes(fits);
  expect(screen.getByTestId('route-line').props.coordinates).toEqual([
    {latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15},
  ]);
  await enterPreparation();
  expect(screen.getByRole('checkbox', {name:WATER}).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', {name:`Zakaj: ${WATER}`}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText(WATER_REASON)).toBeTruthy();
  expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');
  expect(await availableTime()).toBe('180');
  expect(request).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(4);
});

test('Phase 1B saving a favorite and searching all routes preserve the existing plan and preparation state without generation', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox', {name:WATER}));
  await fireEvent.press(screen.getByRole('button', {name:`Zakaj: ${WATER}`}));
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  const heart=()=>screen.getByRole('button', {name:'Dodaj med priljubljene: Lovrenška jezera'});
  await waitFor(()=>expect(heart()).toBeEnabled());
  await fireEvent.press(heart());
  expect(screen.getByRole('tab', {name:'Domov'})).toBeSelected();
  expect(screen.getByRole('button', {name:'Odstrani iz priljubljenih: Lovrenška jezera'})).toBeSelected();
  await fireEvent.press(screen.getByRole('button', {name:'Vse poti'}));
  await fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'), 'lovrenska');
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(1);
  await openPlanner();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  await enterPreparation();
  expect(screen.getByRole('checkbox', {name:WATER}).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', {name:`Zakaj: ${WATER}`}).props.accessibilityState.expanded).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});

test('Home H5: a pending planning result can complete on Home; a new preset rejects obsolete completion', async () => {
  const first=deferred(); request.mockReturnValueOnce(first.promise);
  await mountReady();
  await userEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  await act(async () => first.resolve(plan));
  expect(screen.getByTestId('home-screen')).toBeTruthy();
  await openPlanner();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  const obsolete=deferred(); request.mockReturnValueOnce(obsolete.promise);
  await userEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Piramida (Maribor)'}));
  const confirmation = jest.spyOn(ReactNative.Alert, 'alert');
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pohod'}));
  const replace = confirmation.mock.calls.at(-1)![2]!.find(button => button.text === 'Zamenjaj izbiro')!;
  await act(async () => replace.onPress!());
  confirmation.mockRestore();
  await act(async () => obsolete.resolve(plan));
  expect(screen.queryByTestId('route-line')).toBeNull();
  expect(screen.queryByLabelText('Razdalja: 4,3 km')).toBeNull();
  expect(screen.getAllByTestId('marker').map(marker => marker.props.coordinate)).toEqual([
    {latitude:46.564,longitude:15.6481},{latitude:46.5680831,longitude:15.6523331},
  ]);
  expect(screen.getByRole('button', {name:'Načrtuj pot'})).toBeEnabled();
});

test('Home H5: Android Back returns planner to Home without invalidation, and Home leaves the OS handler alone', async () => {
  const handlers: Array<Parameters<typeof ReactNative.BackHandler.addEventListener>[1]> = [];
  const remove=jest.fn();
  const subscription=jest.spyOn(ReactNative.BackHandler,'addEventListener').mockImplementation((_event,callback)=>{handlers.push(callback);return {remove};});
  try {
    const app = await render(<App />);
    expect(handlers).toHaveLength(1);
    expect(handlers[0]!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(false);
    await openPlanner();
    await choosePoints();
    await act(async () => {expect(handlers.at(-1)!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(true);});
    expect(screen.getByTestId('route-details-screen')).toBeTruthy(); // UI1: the first Planner visit came from Details.
    await act(async () => {expect(handlers.at(-1)!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(true);});
    expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(screen.getByRole('tab', {name:'Domov'})).toBeSelected();
    expect(handlers[0]!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(false);
    await openPlanner();
    expect(screen.getAllByTestId('marker')).toHaveLength(2);
    await app.unmount(); expect(remove).toHaveBeenCalledTimes(1);
  } finally {subscription.mockRestore();}
});
async function choosePoints() {
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:46,longitude:14}}});
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:47,longitude:15}}});
}
async function mountReady() {
  await renderPlanner();
  await fireEvent(screen.getByTestId('native-map'),'mapReady');
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
  await choosePoints();
}
function markersDescriptions() { return screen.getAllByTestId('marker').slice(2).map(marker => marker.props.description); }
function deferred() {
  let resolve!: (value: HikePlanResponse) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<HikePlanResponse>((yes,no) => {resolve=yes; reject=no;});
  return {promise,resolve,reject};
}

test('002 AC1/2: starts empty, validates dates and distinct endpoints, and permits replacement', async () => {
  await renderPlanner();
  expect(screen.getByText('Tvoja pot se začne tukaj. Izberi točki na zemljevidu in načrtuj pohod.')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeDisabled();
  await choosePoints();
  const markers = screen.getAllByTestId('marker');
  expect(markers.map(marker => marker.props.title)).toEqual(['Izhodišče','Cilj']);
  expect(markers[0].props.pinColor).not.toBe(markers[1].props.pinColor);
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeEnabled();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-02-30');
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeDisabled();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(request).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Izberi izhodišče'}));
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:47,longitude:15}}});
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeDisabled();
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeEnabled();
  await fireEvent.press(screen.getByRole('button',{name:'Koordinate izbire'}));
  expect(screen.getByText('Cilj: 48,00000; 16,00000')).toBeTruthy();
});

test('002 AC3/4/5: shows loading, suppresses duplicate taps, then displays accurate units and full route', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Načrtovanje poti poteka')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Načrtujem pot…'})).toBeDisabled();
  expect(screen.getByRole('button',{name:'Načrtujem pot…'}).props.accessibilityState.busy).toBe(true);
  await userEvent.press(screen.getByRole('button',{name:'Načrtujem pot…'}));
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(plan));
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getByLabelText('Predviden čas hoje: 1 h 53 min')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon: Ni na voljo')).toBeTruthy();
  expect(screen.getByText('Napoved na poti')).toBeTruthy();
  expect(screen.getByRole('link')).toBeTruthy();
  const points = [{latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15}];
  expect(screen.getByTestId('route-line').props.coordinates).toEqual(points);
  expect(fit).toHaveBeenCalledWith(points,expect.objectContaining({edgePadding:expect.objectContaining({top:expect.any(Number),bottom:expect.any(Number)})}));
  fit.mockClear();
  await userEvent.press(screen.getByRole('button',{name:'Prikaži celotno pot'}));
  expect(fit).toHaveBeenCalledTimes(1);
});

test('002 AC4: waits for map readiness before fitting the route', async () => {
  request.mockResolvedValueOnce(plan);
  await renderPlanner(); await choosePoints();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByTestId('route-line')).toBeTruthy();
  expect(fit).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
  await fireEvent(screen.getByTestId('native-map'),'mapReady');
  expect(fit).toHaveBeenCalledTimes(1);
});

test('002 AC6: errors retain inputs and allow successful retry without invented data', async () => {
  request.mockRejectedValueOnce(new PlanClientError('Poti med izbranima točkama ni bilo mogoče najti. Poskusi z drugima točkama.')).mockResolvedValueOnce({...plan,route:{...plan.route,elevationGainMeters:123}});
  await mountReady();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByRole('alert')).toHaveTextContent('Poti med izbranima točkama ni bilo mogoče najti. Poskusi z drugima točkama.');
  expect(screen.queryByTestId('route-line')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Koordinate izbire'}));
  expect(screen.getByText('Izhodišče: 46,00000; 14,00000')).toBeTruthy();
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue('2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByLabelText('Vzpon: 123 m')).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith('https://test.trycloudflare.com',{start:{latitude:46,longitude:14},end:{latitude:47,longitude:15},date:'2028-02-29'});
});

for (const result of ['resolve','reject'] as const) {
  test('002 AC7: ignores stale ' + result + ' after input change while newer request is pending', async () => {
    const first = deferred(); const second = deferred();
    request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await mountReady();
    await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
    await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
    await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
    await act(async () => { if(result === 'resolve') first.resolve(plan); else first.reject(new Error('Obsolete failure')); });
    expect(screen.getByLabelText('Načrtovanje poti poteka')).toBeTruthy();
    expect(screen.queryByTestId('route-line')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => second.resolve({...plan,route:{...plan.route,distanceMeters:9000}}));
    expect(screen.getByLabelText('Razdalja: 9,0 km')).toBeTruthy();
  });
}

// F5S D4 (approved specification correction, docs/product/LOCATION_SEARCH.md): editing an endpoint no longer clears the
// displayed route. It stays visible as an outdated (stale) line until the user recalculates. Changing the date still clears it.
test('002 AC7 (F5S D4): editing an endpoint keeps the displayed plan as stale; recalculating replaces it; a date edit clears it', async () => {
  request.mockResolvedValue(plan);
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByTestId('route-line')).toBeTruthy();
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
  expect(screen.getByTestId('route-line')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Pripravi se na pohod'})).toBeNull();
  expect(screen.getByText(/Prejšnji izračun — ne ustreza več/)).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('route-line')).toBeTruthy();
  expect(screen.queryByText(/Prejšnji izračun — ne ustreza več/)).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  expect(screen.queryByTestId('route-line')).toBeNull();
});

test('002: missing backend configuration gives an actionable error and makes no request', async () => {
  delete process.env.EXPO_PUBLIC_API_URL;
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByRole('alert')).toHaveTextContent(/Povezava ni nastavljena pravilno/);
  expect(request).not.toHaveBeenCalled();
});

test('003 U1 forecasts and category markers preserve route fit; edits clear enrichment', async () => {
  const enriched: HikePlanResponse = {...plan,
    weather:{status:'available',samples:[{latitude:46,longitude:14,date:'2026-11-09',temperatureC:8,precipitationProbability:30,windSpeedKmh:12}]},
    pointsOfInterest:{status:'available',items:(['mountain_hut','drinking_water','shelter','viewpoint'] as const).map((type,index)=>({id:String(index),name:`Place ${index}`,type,latitude:46.1,longitude:14.1}))},
  };
  request.mockResolvedValueOnce(enriched);
  await mountReady();await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti napovedi'}));
  expect(screen.getByText('2026-11-09 · 46,0000; 14,0000')).toBeTruthy();
  for(const value of ['8,0 °C','Padavine 30 %','Veter 12 km/h']) expect(within(screen.getByTestId('route-weather-0')).getByText(value)).toBeTruthy();
  expect(markersDescriptions()).toEqual(['Planinska koča', 'Pitna voda', 'Zavetje', 'Razgledna točka']);
  const markers=screen.getAllByTestId('marker');expect(markers).toHaveLength(6);
  expect(markers.slice(2).map(marker=>marker.props.title)).toEqual(['Place 0','Place 1','Place 2','Place 3']);
  expect(markers[2].props.coordinate.latitude).toBe(46.1);
  expect(screen.getByText(/Napoved: Open-Meteo/)).toBeTruthy();
  expect(fit).toHaveBeenCalledWith([{latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15}],expect.anything());
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-11-10');
  expect(screen.getAllByTestId('marker')).toHaveLength(2);expect(screen.queryByTestId('route-weather-0')).toBeNull();
});

test('003 U2 distinguishes empty POIs from unavailable enrichment while retaining route',async()=>{
  request.mockResolvedValueOnce({...plan,pointsOfInterest:{status:'available',items:[]}});
  await mountReady();await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByText('V bližini poti ni bilo najdenih točk.')).toBeTruthy();
  expect(screen.getByText(/Vremenska napoved ni na voljo/)).toBeTruthy();expect(screen.getByTestId('route-line')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-11-10');
  request.mockResolvedValueOnce(plan);await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByText('Podatki o točkah ob poti niso na voljo. Načrt poti ostaja prikazan.')).toBeTruthy();expect(screen.getByTestId('route-line')).toBeTruthy();
});

async function plannedScreen() {
  request.mockResolvedValue(plan);
  await mountReady();
  await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  await enterPreparation();
}
const retainedPlanner = () => within(screen.getByTestId('planner-screen', {includeHiddenElements:true}));
const retainedRoute = () => retainedPlanner().getByTestId('route-line', {includeHiddenElements:true});
const retainedMetric = (label: string) => retainedPlanner().getByLabelText(label, {includeHiddenElements:true});
async function backToPlanner() {
  const back=screen.queryByRole('button',{name:'Nazaj'});if(back) {await fireEvent.press(back);
    await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});}
}
async function enterPreparation() {
  const action=screen.queryByRole('button',{name:'Pripravi se na pohod'});if(action) await fireEvent.press(action);
}

/** "Razpoložljivi čas" is a field of the schedule sheet (UI2 §3.3); no departure is set here. */
async function setAvailableTime(minutes: string) {
  const sheet = await openSchedule();
  await fireEvent.changeText(sheet.getByLabelText('Ura odhoda'), '');
  await fireEvent.changeText(sheet.getByLabelText('Razpoložljivi čas v minutah'), minutes); await confirmSchedule();
}
async function availableTime() {
  const sheet = await openSchedule(), {value} = sheet.getByLabelText('Razpoložljivi čas v minutah').props;
  await fireEvent.press(sheet.getByRole('button', {name:'Zapri'}));
  return value as string;
}

test('Phase 1 P1-B: endpoint buttons expose selection, wrap without truncation and have accessible touch targets', async () => {
  await renderPlanner();
  const start = screen.getByRole('button', {name: 'Izbiranje izhodišča'});
  expect(start.props.accessibilityState.selected).toBe(true);
  expect(start).toHaveStyle({minHeight: 48, minWidth: 48});
  expect(screen.getByRole('button', {name: 'Izberi cilj'}).props.accessibilityState.selected).toBe(false);
  expect(screen.getByRole('button', {name: 'Načrtuj pot'})).toBeDisabled();
  const title = screen.getByRole('header', {name: 'Načrtuj svoj naslednji pohod'});
  expect(title.props.numberOfLines).toBeUndefined();
  expect(title.props.allowFontScaling).not.toBe(false);
  await fireEvent.press(screen.getByRole('button', {name: 'Izberi cilj'}));
  expect(screen.getByRole('button', {name: 'Izbiranje cilja'}).props.accessibilityState.selected).toBe(true);
  expect(screen.getByRole('button', {name: 'Izberi izhodišče'}).props.accessibilityState.selected).toBe(false);
  expect(screen.getByText('Dotakni se zemljevida in izberi cilj.')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});

test('Phase 1 P1-A: unexpected screen failures cannot expose technical messages', async () => {
  request.mockRejectedValueOnce(new Error('private server detail EXPO_PUBLIC_API_URL'));
  await mountReady();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  expect(screen.getByRole('alert')).toHaveTextContent('Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.');
  expect(screen.queryByText(/private server detail/)).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Koordinate izbire'}));
  expect(screen.getByText('Izhodišče: 46,00000; 14,00000')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Načrtuj pot'})).toBeEnabled();
});

test('Phase 1 P1-D: all spatial daily forecasts, source names and safety notices remain visible', async () => {
  const enriched: HikePlanResponse = {...plan,
    weather: {status: 'available', samples: [
      {latitude: 46, longitude: 14, date: '2026-11-10', temperatureC: -2.5, precipitationProbability: 0, windSpeedKmh: 0},
      {latitude: 46.4, longitude: 14.2, date: '2026-11-10', temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12},
      {latitude: 47, longitude: 15, date: '2026-11-10', temperatureC: 3.2, precipitationProbability: 70, windSpeedKmh: 25},
    ]}, pointsOfInterest: {status: 'available', items: [
      {id: 'hut', name: 'Koča pri Triglavskih jezerih', type: 'mountain_hut', latitude: 46.4, longitude: 14.2},
    ]},
  };
  request.mockResolvedValueOnce(enriched);
  await mountReady();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti napovedi'}));
  expect(screen.getByText('2026-11-10 · 46,0000; 14,0000')).toBeTruthy();
  expect(screen.getByText('2026-11-10 · 46,4000; 14,2000')).toBeTruthy();
  expect(screen.getByText('2026-11-10 · 47,0000; 15,0000')).toBeTruthy();
  for(const [index,values] of [['−2,5 °C','Padavine 0 %','Veter 0 km/h'],['8,0 °C','Padavine 30 %','Veter 12 km/h'],['3,2 °C','Padavine 70 %','Veter 25 km/h']].entries()) {
    for(const value of values) expect(within(screen.getByTestId(`route-weather-${index}`)).getByText(value)).toBeTruthy();
  }
  expect(screen.queryByText('Temperatura 8,0 °C · verjetnost padavin 30 % · veter 12 km/h')).toBeNull();
  expect(screen.getByText('Koča pri Triglavskih jezerih')).toBeTruthy();
  expect(screen.getByText('Planinska koča')).toBeTruthy();
  expect(screen.getByText(/Oznake vode ne potrjujejo njene varnosti za pitje/)).toBeTruthy();
  expect(screen.getByText('Načrt je informativen. Pred odhodom preveri stanje poti in lokalne razmere.')).toBeTruthy();
  expect(screen.getByRole('link')).toHaveTextContent('Izračun poti: © openrouteservice.org by HeiGIT | Podatki zemljevida © OpenStreetMap contributors');
});

test('Phase 2A: three compact daily cards preserve values, disclosures toggle and reset without AI requests', async () => {
  request.mockResolvedValueOnce({...plan, route: {...plan.route, elevationGainMeters: 0}, weather: {status: 'available', samples: [
    {latitude:46,longitude:14,date:'2026-11-10',temperatureC:-2.5,precipitationProbability:0,windSpeedKmh:0},
    {latitude:46.4,longitude:14.2,date:'2026-11-10',temperatureC:8,precipitationProbability:30,windSpeedKmh:12},
    {latitude:47,longitude:15,date:'2026-11-10',temperatureC:3.2,precipitationProbability:70,windSpeedKmh:25},
  ]}});
  await mountReady(); await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Vzpon: 0 m')).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti na lokacijah ob poti. Ne opisujejo vremena ob uri prihoda.')).toBeTruthy();
  for (const [index, title, temperature, rain, wind] of [
    [0,'Začetek poti','−2,5 °C','Padavine 0 %','Veter 0 km/h'],
    [1,'Sredina poti','8,0 °C','Padavine 30 %','Veter 12 km/h'],
    [2,'Konec poti','3,2 °C','Padavine 70 %','Veter 25 km/h'],
  ] as const) {
    const card = within(screen.getByTestId(`route-weather-${index}`));
    for (const value of [title, temperature, rain, wind, '2026-11-10']) expect(card.getByText(value)).toBeTruthy();
    expect(card.getByText(temperature).props.allowFontScaling).not.toBe(false);
    expect(card.getByText(temperature).props.numberOfLines).toBeUndefined();
  }
  expect(screen.queryByText('2026-11-10 · 46,4000; 14,2000')).toBeNull();
  const toggle = screen.getByRole('button', {name:'Podrobnosti napovedi'});
  expect(toggle.props.accessibilityState.expanded).toBe(false);
  expect(toggle).toHaveStyle({minHeight:48,minWidth:48});
  await fireEvent.press(toggle);
  expect(screen.getByRole('button', {name:'Skrij podrobnosti napovedi'}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('2026-11-10 · 46,4000; 14,2000')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name:'Skrij podrobnosti napovedi'}));
  expect(screen.queryByText('2026-11-10 · 46,4000; 14,2000')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti napovedi'}));
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2026-11-11');
  expect(screen.queryByTestId('route-weather-0')).toBeNull();
  expect(screen.queryByText('2026-11-10 · 46,4000; 14,2000')).toBeNull();
});

test('Phase 2A: deduplicated endpoint forecasts do not invent midpoint data and POIs stay independently available', async () => {
  request.mockResolvedValueOnce({...plan,weather:{status:'available',samples:[
    {latitude:46,longitude:14,date:'2026-11-10',temperatureC:8,precipitationProbability:30,windSpeedKmh:12},
    {latitude:47,longitude:15,date:'2026-11-10',temperatureC:5,precipitationProbability:70,windSpeedKmh:25},
  ]},pointsOfInterest:{status:'available',items:[]}});
  await mountReady(); await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(within(screen.getByTestId('route-weather-1')).getByText('Za to lokacijo ni ločenega vzorca napovedi.')).toBeTruthy();
  expect(within(screen.getByTestId('route-weather-2')).getByText('5,0 °C')).toBeTruthy();
  expect(screen.getByText('V bližini poti ni bilo najdenih točk.')).toBeTruthy();
  expect(screen.queryByText('Podatki o točkah ob poti niso na voljo. Načrt poti ostaja prikazan.')).toBeNull();
  expect(screen.getByTestId('route-line')).toBeTruthy();
});

for (const [width, fontScale, basis] of [[390, 1, 96], [320, 1, '100%'], [430, 2, '100%']] as const) {
  test(`Phase 2A: result cards adapt to width ${width} and font scale ${fontScale}`, async () => {
    const original = {window: ReactNative.Dimensions.get('window'), screen: ReactNative.Dimensions.get('screen')};
    const dimensions = {width, height:844, scale:3, fontScale};
    await act(async () => ReactNative.Dimensions.set({window: dimensions, screen: dimensions}));
    try {
      await render(<HikingResults plan={{...plan, weather:{status:'available',samples:[]}, pointsOfInterest:{status:'available',items:[
        {id:'long',name:'Koča z zelo dolgim imenom ob planinski poti',type:'mountain_hut',latitude:46,longitude:14},
      ]}}} />);
      expect(screen.getByTestId('route-weather-0')).toHaveStyle({flexBasis:basis});
      const name = screen.getByText('Koča z zelo dolgim imenom ob planinski poti');
      expect(name.props.numberOfLines).toBeUndefined();
      expect(name.props.allowFontScaling).not.toBe(false);
      expect(screen.getByLabelText('Razdalja: 4,3 km')).toHaveStyle({flexBasis:basis === 96 ? 80 : '100%'});
      expect(name.parent).toHaveStyle({flexBasis:basis === 96 ? 140 : '100%'});
    } finally { await act(async () => ReactNative.Dimensions.set(original)); }
  });
}

// F5R: the Planner plan (6789 s, no ascent, no departure) gets the seven base checklist items (UI2 adds "Zemljevid"), with no AI request.
const WATER = 'Voda: okoli 1 L';
const WATER_REASON = 'Groba ocena: ≈ 1 h 53 min hoje × 0,5 L na uro, najmanj 1 L.';
const FIRST_AID = 'Prva pomoč', FIRST_AID_DETAIL = 'Osnovna prva pomoč (obliži, povoj, osebna zdravila)';
async function interactiveScreen() {
  await plannedScreen();
}

test('Phase 2B checklist toggles accessible checked state, progress and exact expandable reasons without requests', async()=>{
  await interactiveScreen();
  const water=()=>screen.getByRole('checkbox',{name:WATER});
  expect(water().props.accessibilityState.checked).toBe(false);
  expect(water()).toHaveStyle({minHeight:48,minWidth:48});
  expect(screen.getByTestId('packed-count')).toHaveTextContent('0/7');
  expect(screen.getByTestId('packed-count').props.accessibilityLabel).toBe('Pripravljeno: 0 od 7');
  await fireEvent.press(water());expect(water().props.accessibilityState.checked).toBe(true);
  expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');
  await fireEvent.press(screen.getByRole('checkbox',{name:FIRST_AID}));
  expect(screen.getByTestId('packed-count')).toHaveTextContent('2/7');
  expect(screen.queryByText(/AI ni strokovno|ustvarjen z UI|Mistral/)).toBeNull(); // F5R: no AI wording remains
  expect(screen.queryByText('Pripravljen sem')).toBeNull();
  await fireEvent.press(water());expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');
  const reason=()=>screen.getByRole('button',{name:`Zakaj: ${WATER}`});
  expect(reason().props.accessibilityState.expanded).toBe(false);
  expect(screen.queryByText(WATER_REASON)).toBeNull();
  await fireEvent.press(reason());expect(screen.getByText(WATER_REASON)).toBeTruthy();
  expect(reason().props.accessibilityState.expanded).toBe(true);
  await fireEvent.press(reason());expect(screen.queryByText(WATER_REASON)).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

test('Phase 2B small-screen large-text controls wrap and expose usable targets without truncation props',async()=>{
  const original={window:ReactNative.Dimensions.get('window'),screen:ReactNative.Dimensions.get('screen')};
  const dimensions={width:320,height:568,scale:2,fontScale:2};
  await act(async()=>ReactNative.Dimensions.set({window:dimensions,screen:dimensions}));
  try {
    await interactiveScreen();
    for(const checkbox of screen.getAllByRole('checkbox')) {
      expect(checkbox).toHaveStyle({minHeight:48,minWidth:48});
      expect(checkbox.props.style.height).toBeUndefined();
    }
    for(const text of [WATER,FIRST_AID,'Oprema']) {
      const label=screen.getByText(text);
      expect(label.props.allowFontScaling).not.toBe(false);
      expect(label.props.maxFontSizeMultiplier).toBeUndefined();expect(label.props.numberOfLines).toBeUndefined();
    }
    expect(screen.getByRole('button',{name:`Zakaj: ${WATER}`})).toHaveStyle({minHeight:48,minWidth:48});
    expect(screen.getByRole('button',{name:`Zakaj: ${FIRST_AID}`})).toHaveStyle({minHeight:48,minWidth:48});
    expect(screen.getByRole('button',{name:'Izberi dan in uro'})).toHaveStyle({minHeight:52});
  } finally {await act(async()=>ReactNative.Dimensions.set(original));}
});

test('Recovery navigation starts on planner, opens focused preparation without a provider call and returns to the same map',async()=>{
  request.mockResolvedValueOnce(plan);
  await mountReady();
  expect(screen.queryByRole('button',{name:'Pripravi se na pohod'})).toBeNull();
  expect(screen.queryByTestId('preparation-screen')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  const original=screen.getByTestId('route-line').props.coordinates;
  expect(screen.getAllByLabelText('Razdalja: 4,3 km')).toHaveLength(1);
  expect(screen.queryByRole('button',{name:'Pripravi AI priporočila'})).toBeNull();
  await enterPreparation();
  expect(screen.getByText('Priprava na pohod')).toBeTruthy(); expect(screen.getByRole('button',{name:'Začni pohod'})).toBeEnabled();
  expect(screen.queryByRole('button',{name:'Dodaj odmor'})).toBeNull();   // UI2 §3.3: a Planner route has no intermediate points
  expect(screen.queryByTestId('native-map')).toBeNull();
  expect(screen.queryByLabelText('Datum pohoda (LLLL-MM-DD)')).toBeNull();
  expect(await availableTime()).toBe('');
  expect(screen.getAllByLabelText('Razdalja: 4,3 km')).toHaveLength(1);
  await backToPlanner();
  expect(screen.getByTestId('route-line').props.coordinates).toEqual(original);
  expect(screen.queryByRole('button',{name:'Izberi dan in uro'})).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

test('Recovery back/forward preserves seven-item checklist, reasons, preferences and disclosures with no regeneration',async()=>{
  await plannedScreen();
  await setAvailableTime('180');
  expect(screen.getAllByRole('checkbox')).toHaveLength(7);
  for(const name of ['Pohodni čevlji',WATER,FIRST_AID]) await fireEvent.press(screen.getByRole('checkbox',{name}));
  await fireEvent.press(screen.getByRole('button',{name:`Zakaj: ${FIRST_AID}`}));
  await fireEvent.press(screen.getByRole('button',{name:'Viri in omejitve'}));
  expect(screen.getByTestId('packed-count')).toHaveTextContent('3/7');
  await backToPlanner();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getAllByTestId('marker')).toHaveLength(2);
  expect(screen.queryByRole('checkbox')).toBeNull();
  await enterPreparation();
  expect(screen.getByTestId('packed-count')).toHaveTextContent('3/7');
  expect(screen.getByText('Osnovna oprema za vsak pohod.')).toBeTruthy(); expect(screen.getByText(FIRST_AID_DETAIL)).toBeTruthy();
  expect(screen.getByRole('button',{name:'Viri in omejitve'}).props.accessibilityState.expanded).toBe(true);
  expect(await availableTime()).toBe('180');
  expect(request).toHaveBeenCalledTimes(1);
});

test('Recovery Android Back returns to planner without resetting preparation',async()=>{
  const handlers: Array<Parameters<typeof ReactNative.BackHandler.addEventListener>[1]> = [];
  const remove=jest.fn();
  const subscription=jest.spyOn(ReactNative.BackHandler,'addEventListener').mockImplementation((_event,callback)=>{
    handlers.push(callback);return {remove};
  });
  try {
    await interactiveScreen();await fireEvent.press(screen.getByRole('checkbox',{name:WATER}));
    await act(async()=>{expect(handlers.at(-1)!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(true);});
    expect(screen.getByTestId('native-map')).toBeTruthy();
    expect(handlers).toHaveLength(1); // Container listener survives screen changes.
    await enterPreparation();expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');

  } finally {subscription.mockRestore();}
});

// F5R persistent progress: ticks belong to the hike (planning session), so recalculating the same hike for another
// date keeps them; a different route or plan starts empty (PackingProgress.ui).
test('Recovery editing the route after back removes preparation until replanned; the same hike keeps its packing progress',async()=>{
  await plannedScreen();await enterPreparation();
  await fireEvent.press(screen.getByRole('checkbox',{name:WATER}));expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');
  await backToPlanner();await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-11-14');
  expect(screen.queryByTestId('preparation-screen',{includeHiddenElements:true})).toBeNull();
  expect(screen.queryByRole('button',{name:'Pripravi se na pohod'})).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));await enterPreparation();
  expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');expect(screen.getByRole('checkbox',{name:WATER})).toBeChecked();
  expect(await availableTime()).toBe('');
  expect(request).toHaveBeenCalledTimes(2);
});

test('M2A A2/A5: repeated tabs keep one map instance and hidden sessions exclude touches/accessibility', async () => {
  await renderPlanner(); await choosePoints();
  const mapInstance = screen.getByTestId('native-map');
  for (let i = 0; i < 3; i++) await openPlanner();
  expect(screen.getByTestId('native-map')).toBe(mapInstance);
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  const hidden = screen.getByTestId('planner-screen', {includeHiddenElements:true});
  expect(hidden).toHaveStyle({display:'none'});
  expect(hidden.props.pointerEvents).toBe('none');
  expect(hidden.props.accessibilityElementsHidden).toBe(true);
  expect(hidden.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(screen.queryByLabelText('Datum pohoda (LLLL-MM-DD)')).toBeNull();
  await openPlanner();
  expect(screen.getByTestId('native-map')).toBe(mapInstance);
  const active = screen.getByTestId('planner-screen');
  expect(active.props.pointerEvents).toBe('auto');
  expect(active.props.accessibilityElementsHidden).toBe(false);
  expect(active.props.importantForAccessibility).toBe('auto');
  expect(request).not.toHaveBeenCalled();
});

test('M2A A3: same-turn duplicate submissions make one request and stale finally cannot unlock the next request', async () => {
  let resolveOld!: (response: HikePlanResponse) => void;
  let resolveNew!: (response: HikePlanResponse) => void;
  request.mockReturnValueOnce(new Promise(resolve => {resolveOld = resolve;}))
    .mockReturnValueOnce(new Promise(resolve => {resolveNew = resolve;}));
  const {result} = await renderHook(() => usePlanningSession());
  await act(async () => {
    result.current.setStart({latitude:46,longitude:14});
    result.current.setEnd({latitude:47,longitude:15});
  });
  await act(async () => {void result.current.loadPlan(); void result.current.loadPlan();});
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => {result.current.invalidate(false); result.current.setDate('2028-02-29');});
  await act(async () => {void result.current.loadPlan();});
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => resolveOld(plan));
  expect(result.current.plan).toBeNull(); expect(result.current.loading).toBe(true);
  await act(async () => {void result.current.loadPlan();});
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => resolveNew(plan));
  expect(result.current.loading).toBe(false);
  expect(result.current.plan).toEqual(plan);
  expect(result.current.plannedHike?.date).toBe('2028-02-29');
});

test('M2B B3/B5: browsing Details and saving a shared favorite preserve the search and the complete preparation session', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox',{name:WATER}));
  const mapInstance = retainedPlanner().getByTestId('native-map',{includeHiddenElements:true});
  const previousDate = retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)',{includeHiddenElements:true}).props.value;
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Vse poti'}));
  await fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'),'storzic');
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  expect(screen.getByTestId('route-details-screen')).toBeTruthy();
  expect(screen.queryByRole('tab')).toBeNull(); // UI5 §3.1: "Načrtuj pohod" is the bottom bar here.
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('button',{name:'Odpri pripravo'})).toBeNull();
  // F6: Storžič Details shows its bundled verified trail; the suspended Planner map is not rendered alongside it.
  expect(screen.getAllByTestId('native-map').map(map => map.props.accessibilityLabel)).toEqual(['Zemljevid poti']);
  await fireEvent.press(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}));
  expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'}));
  expect(screen.getByLabelText('Išči pot, vrh ali kraj')).toHaveDisplayValue('storzic');
  expect(screen.getAllByRole('button',{name:/^Podrobnosti:/})).toHaveLength(1);
  expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  await openPlanner();
  expect(screen.getByTestId('native-map')).not.toBe(mapInstance); // Native map remounts; session and markers are checked below.
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue(previousDate);
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  await enterPreparation();
  expect(screen.getByRole('checkbox',{name:WATER}).props.accessibilityState.checked).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});

test('M2B B3: pending planning completes while browsing Details without replacement or another request', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await mountReady(); await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(plan));
  expect(screen.getByTestId('route-details-screen')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Odpri pripravo'})).toBeNull();
  await openPlanner();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([{latitude:46,longitude:14},{latitude:47,longitude:15}]);
  expect(request).toHaveBeenCalledTimes(1);
});

test('M2B B4: replacement requires confirmation, Cancel retains plan and Confirm preserves date while invalidating old preparation', async () => {
  await interactiveScreen();
  const previousDate = retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)',{includeHiddenElements:true}).props.value;
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Piramida (Maribor)'}));
  const alert = jest.spyOn(ReactNative.Alert,'alert');
  try {
    await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
    expect(alert).toHaveBeenCalledTimes(1);
    const cancel = alert.mock.calls[0]![2]!.find(button => button.text === 'Prekliči')!;
    expect(cancel.style).toBe('cancel');
    // Native Cancel dismisses the dialog without a mutation callback.
    expect(screen.getByTestId('route-details-screen')).toBeTruthy();
    expect(retainedPlanner().getByLabelText('Razdalja: 4,3 km',{includeHiddenElements:true})).toBeTruthy();
    expect(screen.getByTestId('preparation-screen',{includeHiddenElements:true})).toBeTruthy();
    await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
    const replace = alert.mock.calls[1]![2]!.find(button => button.text === 'Zamenjaj izbiro')!;
    await act(async () => {replace.onPress!(); replace.onPress!();});
    expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([
      {latitude:46.564,longitude:15.6481},{latitude:46.5680831,longitude:15.6523331},
    ]);
    expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue(previousDate);
    expect(screen.queryByTestId('route-line')).toBeNull();
    expect(screen.queryByTestId('preparation-screen',{includeHiddenElements:true})).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  } finally {alert.mockRestore();}
});

test('M2B B4: unsupported presets explain manual planning while retaining existing plan, inputs and preparation', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox',{name:WATER}));
  const mapInstance = retainedPlanner().getByTestId('native-map',{includeHiddenElements:true});
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Ojstrica'}));
  await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
  expect(screen.getByText('Ročno načrtovanje: Ojstrica')).toBeTruthy();
  expect(screen.getByText(/Za ta predlog ni preverjenih koordinat/)).toBeTruthy();
  expect(screen.getByTestId('native-map')).not.toBe(mapInstance); // Native map remounts; session and markers are checked below.
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([{latitude:46,longitude:14},{latitude:47,longitude:15}]);
  await enterPreparation(); expect(screen.getByRole('checkbox',{name:WATER}).props.accessibilityState.checked).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});

test('M2B B4/B5/B6: a route with sourced points resumes its plan and preparation from Details without a question or a new request', async () => {
  request.mockResolvedValueOnce(plan);
  await render(<App />);
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Piramida (Maribor)'}));
  await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
  await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await enterPreparation();
  await fireEvent.press(screen.getByRole('checkbox',{name:WATER}));
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Piramida (Maribor)'}));
  const alert = jest.spyOn(ReactNative.Alert,'alert');
  try {
    await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
    expect(alert).not.toHaveBeenCalled(); expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
    await enterPreparation();
    expect(screen.getByRole('checkbox',{name:WATER}).props.accessibilityState.checked).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {alert.mockRestore();}
});

test('UI5 AC4: "Načrtuj pohod" on a verified trail opens "Priprava" on that line with no route request, keeps the Planner, and Back returns to Details', async () => {
  await interactiveScreen();   // an unrelated Planner plan exists
  const alert = jest.spyOn(ReactNative.Alert,'alert');
  try {
    for (const [name, figures] of [['Storžič',['3,5 km','2 h 45 min']],['Lovrenška jezera',['10,2 km','4 h 10 min']]] as const) {
      await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
      await fireEvent.press(screen.getByRole('button',{name:`Podrobnosti: ${name}`}));
      for (const figure of figures) expect(within(screen.getByTestId('details-figures')).getByText(new RegExp(figure))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
      const prepared = within(screen.getByTestId('trail-preparation-screen'));
      expect(await prepared.findByText('Preverjena trasa')).toBeTruthy();
      expect(prepared.queryByText('Nepregledano')).toBeNull();
      expect(prepared.getByTestId('walking-time')).toHaveTextContent(new RegExp(figures[1]));
      await fireEvent.press(prepared.getByRole('button',{name:'Nazaj'}));
      expect(screen.getByTestId('route-details-screen')).toBeTruthy();
      await leaveDetails();
    }
    expect(alert).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);   // only the Planner's own calculation
    await openPlanner(); expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  } finally {alert.mockRestore();}
});

test('M2B B6: hardware Back reverses Home -> Details -> Planner and delegates at Home', async () => {
  const handlers: Array<Parameters<typeof ReactNative.BackHandler.addEventListener>[1]> = [];
  const subscription = jest.spyOn(ReactNative.BackHandler,'addEventListener').mockImplementation((_event,callback) => {handlers.push(callback); return {remove:jest.fn()};});
  const back = async () => act(async () => handlers[0]!({type:'hardwareBackPress',timeStamp:Date.now()}));
  try {
    await render(<App />);
    await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Piramida (Maribor)'}));
    await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
    await back(); expect(screen.getByTestId('route-details-screen')).toBeTruthy();
    await back(); expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(handlers[0]!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(false);
    expect(request).not.toHaveBeenCalled();
  } finally {subscription.mockRestore();}
});

test('M2B B4: a delayed replacement callback cannot overwrite inputs after leaving Details', async () => {
  await renderPlanner(); await choosePoints();
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Piramida (Maribor)'}));
  const alert = jest.spyOn(ReactNative.Alert,'alert');
  try {
    await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
    const replace = alert.mock.calls[0]![2]!.find(button => button.text === 'Zamenjaj izbiro')!;
    await openPlanner();
    await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
    await act(async () => replace.onPress!());
    expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([{latitude:46,longitude:14},{latitude:47,longitude:15}]);
    expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue('2028-02-29');
    expect(request).not.toHaveBeenCalled();
  } finally {alert.mockRestore();}
});

test('M2B B5: Details favorite write failure/retry is shared with Home without a false saved heart', async () => {
  // F2 moved account persistence to AsyncStorage; keep the same failure/retry assertions.
  const write = jest.spyOn(AsyncStorage,'setItem');
  try {
    await render(<App />);
    await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
    write.mockClear(); write.mockRejectedValueOnce(new Error('disk unavailable'));
    await fireEvent.press(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}));
    expect(screen.getByText(/Sprememba ni bila shranjena/)).toBeTruthy();
    expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).not.toBeSelected();
    await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'}));
    expect(screen.getByText(/Sprememba ni bila shranjena/)).toBeTruthy();
    expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).not.toBeSelected();
    await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
    await fireEvent.press(screen.getByRole('button',{name:'Poskusi znova s priljubljenimi'}));
    expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
    await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'}));
    expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
    // Failed local write, successful retry, cloud acknowledgement, then remote merge.
    expect(write.mock.calls.filter(([key]) => key.endsWith(':favorites'))).toHaveLength(4);
    expect(request).not.toHaveBeenCalled();
  } finally {write.mockRestore();}
});

test('M2C C1: map readiness alone must not consume fit before positive visible layout', async () => {
  request.mockResolvedValueOnce(plan);
  await renderPlanner(); await choosePoints();
  await fireEvent(screen.getByTestId('native-map'),'mapReady');
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(fit).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:0,height:0}}});
  expect(fit).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
  expect(fit).toHaveBeenCalledWith([{latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15}],expect.anything());
});

test('M2C C1: hidden new result defers fitting to return layout, then ordinary tab return preserves camera', async () => {
  const pending=deferred(); request.mockReturnValueOnce(pending.promise);
  await mountReady(); await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  fit.mockClear(); await act(async () => pending.resolve(plan));
  expect(fit).not.toHaveBeenCalled();
  await openPlanner();
  expect(fit).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('native-map'),'mapReady'); // Remounted native boundary becomes ready before layout.
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
  expect(fit).toHaveBeenCalledTimes(1);
  const coordinates=screen.getByTestId('route-line').props.coordinates;
  expect(fit).toHaveBeenLastCalledWith(coordinates,expect.anything());
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await openPlanner();
  await fireEvent(screen.getByTestId('native-map'),'mapReady'); // Remounted native boundary becomes ready before layout.
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
  expect(fit).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(1);
});

test('M2C C1: different short/long provider results remain tied to explicit selections across Cancel and Replace', async () => {
  // Synthetic replay of reported rounded metrics, not evidence of either real itinerary.
  const short={...plan,route:{...plan.route,distanceMeters:10400,durationSeconds:7440,elevationGainMeters:1162}};
  const long={...plan,route:{...plan.route,distanceMeters:58600,durationSeconds:42180,elevationGainMeters:3384,
    geometry:{type:'LineString' as const,coordinates:[[15.6481,46.564],[15.2,46.8],[15.6523331,46.5680831]] as [number,number][]}}};
  request.mockResolvedValueOnce(short).mockResolvedValueOnce(long);
  await mountReady(); await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 10,4 km')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Piramida (Maribor)'}));
  const alert=jest.spyOn(ReactNative.Alert,'alert');
  try {
    await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pohod'}));
    expect(alert.mock.calls[0]![2]![0].style).toBe('cancel');
    expect(retainedPlanner().getByLabelText('Razdalja: 10,4 km',{includeHiddenElements:true})).toBeTruthy();
    const replace=alert.mock.calls[0]![2]!.find(button=>button.text==='Zamenjaj izbiro')!;
    await act(async()=>replace.onPress!());
    expect(screen.queryByTestId('route-line')).toBeNull();
    expect(screen.queryByLabelText('Razdalja: 10,4 km')).toBeNull();
    await fireEvent(screen.getByTestId('native-map'),'mapReady'); // Remounted native boundary becomes ready before layout.
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
    await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
    expect(request.mock.calls[1]![1]).toEqual(expect.objectContaining({start:{latitude:46.564,longitude:15.6481},end:{latitude:46.5680831,longitude:15.6523331}}));
    expect(screen.getByLabelText('Razdalja: 58,6 km')).toBeTruthy();
    expect(screen.getByLabelText('Predviden čas hoje: 11 h 43 min')).toBeTruthy();
    expect(screen.getByLabelText('Vzpon: 3.384 m')).toBeTruthy();
    expect(fit).toHaveBeenLastCalledWith([{latitude:46.564,longitude:15.6481},{latitude:46.8,longitude:15.2},{latitude:46.5680831,longitude:15.6523331}],expect.anything());
  } finally {alert.mockRestore();}
});


test('M3C online list/details navigation preserves a completed plan, map, preparation checklist and favorites', async () => {
  const spy = jest.spyOn(catalogueRemote, 'remoteCatalogue').mockReturnValue({
    list: async () => [...homeRoutes], search: async () => [...homeRoutes],
    details: async id => resolveRouteDetails(id)!, stream: async function* () {yield* homeRoutes;},
  });
  try {
    await interactiveScreen();
    await fireEvent.press(screen.getByRole('checkbox',{name:WATER}));
    const mapInstance=retainedPlanner().getByTestId('native-map',{includeHiddenElements:true});
    await openRemoteCatalogue();
    await fireEvent.press(screen.getByRole('button',{name:'Naloži poti'}));
    await waitFor(() => expect(screen.getByRole('button',{name:'Podrobnosti: Storžič'})).toBeTruthy());
    await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
    await waitFor(() => expect(screen.getByTestId('route-details-scroll')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}));
    await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'}));
    expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
    await openPlanner();
    expect(screen.getByTestId('native-map')).not.toBe(mapInstance); // Native map remounts; session and markers are checked below.
    expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
    await enterPreparation();
    expect(screen.getByRole('checkbox',{name:WATER}).props.accessibilityState.checked).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {spy.mockRestore();}
});
