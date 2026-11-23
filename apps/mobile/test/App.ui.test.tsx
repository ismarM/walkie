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
import { PlanClientError, requestPlan, requestPreparation } from '../src/api';
import { PreparationDto } from '@walkie/shared';
import { PreparationClientError, type PreparationResult } from '../src/preparation-api';
import { preparationResult, representativePreparationResult } from './preparation-fixtures';
import type { HikePlanResponse } from '@walkie/shared';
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
  requestPlan: jest.fn(), requestPreparation: jest.fn(),
}));
const prepare = jest.mocked(requestPreparation);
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
  await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
}

test('Home H1: starts with routes, no hidden map mount and no automatic network requests', async () => {
  await render(<App />);
  expect(screen.getByTestId('home-screen')).toBeTruthy();
  expect(screen.getByRole('tab', {name:'Domov'})).toBeSelected();
  expect(screen.queryByTestId('native-map', {includeHiddenElements:true})).toBeNull();
  expect(screen.queryByTestId('preparation-screen', {includeHiddenElements:true})).toBeNull();
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(4);
  expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
});

test('Home H4: selecting a verified route populates the real planner without requesting or replacing the date', async () => {
  await renderPlanner();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2028-02-29');
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Lovrenška jezera'}));
  await fireEvent.press(screen.getByRole('button', {name:'Uredi pot'}));
  expect(screen.getByRole('tab', {name:'Načrtuj pot'})).toBeSelected();
  expect(screen.queryByLabelText('Išči pohodniške poti')).toBeNull();
  expect(screen.getAllByTestId('marker').map(marker => marker.props.coordinate)).toEqual([
    {latitude:46.53480,longitude:15.37920}, {latitude:46.48336,longitude:15.31557},
  ]);
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue('2028-02-29');
  expect(screen.getByText(/Izračun lahko sledi drugi poti/)).toBeTruthy();
  expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(plan);
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(request).toHaveBeenCalledWith('https://test.trycloudflare.com', {
    start:{latitude:46.53480,longitude:15.37920},end:{latitude:46.48336,longitude:15.31557},date:'2028-02-29',
  });
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(prepare).not.toHaveBeenCalled();
});

test('Home H4: selecting a route without coordinates opens manual planning and never fabricates a preset', async () => {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Ojstrica'}));
  await fireEvent.press(screen.getByRole('button', {name:'Uredi pot'}));
  expect(screen.getByText(/Za ta predlog ni preverjenih koordinat/)).toBeTruthy();
  expect(screen.queryAllByTestId('marker')).toHaveLength(0);
  expect(screen.getByRole('button', {name:'Načrtuj pot'})).toBeDisabled();
  await choosePoints();
  expect(screen.getByRole('button', {name:'Načrtuj pot'})).toBeEnabled();
  expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
});

test('Phase 1C preset provenance, context-aware instructions and provider results never claim the published approach is loaded', async () => {
  // Synthetic response: preserves the reported distinction without claiming a live route replay.
  request.mockResolvedValueOnce({...plan,route:{...plan.route,distanceMeters:2400,durationSeconds:4020,elevationGainMeters:1016}});
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Storžič'}));
  await fireEvent.press(screen.getByRole('button', {name:'Uredi pot'}));
  expect(screen.getByText('Objavljen opis iz kataloga')).toBeTruthy();
  expect(screen.getByText('3,6 km · ≈ 3 h 5 min · ↑ 1.015 m')).toBeTruthy();
  expect(screen.getByText(/objavljena trasa ni naložena/)).toBeTruthy();
  expect(screen.getByText(/Objavljena zahtevnost ne velja samodejno za izračun ORS/)).toBeTruthy();
  expect(screen.getByText('Obe točki sta izbrani. Dotakni se zemljevida za zamenjavo izhodišča.')).toBeTruthy();
  expect(screen.queryByText('Dotakni se zemljevida in izberi izhodišče.')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name:'Izberi cilj'}));
  expect(screen.getByText('Obe točki sta izbrani. Dotakni se zemljevida za zamenjavo cilja.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(screen.getByRole('header', {name:'Izračun ORS med izbranima točkama'})).toBeTruthy();
  expect(screen.getByLabelText('Razdalja: 2,4 km')).toBeTruthy();
  expect(screen.getByLabelText('Ocena časa ORS: 1 h 7 min')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon: 1.016 m')).toBeTruthy();
  expect(screen.getByText(/Čas ORS je ocena usmerjevalnika in je lahko/)).toBeTruthy();
  expect(screen.getByText(/Vzpon je višinska ocena ORS za izračunano traso/)).toBeTruthy();
  // Published figures remain separate, while the actual response stays untouched.
  expect(screen.getByText('3,6 km · ≈ 3 h 5 min · ↑ 1.015 m')).toBeTruthy();
  expect(screen.getByTestId('route-line').props.coordinates).toEqual([
    {latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15},
  ]);
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  expect(screen.getByText('Objavljen opis iz kataloga')).toBeTruthy();
  expect(screen.queryByTestId('route-line')).toBeNull();
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:46.4,longitude:14.5}}});
  expect(screen.queryByText('Objavljen opis iz kataloga')).toBeNull();
  expect(prepare).not.toHaveBeenCalled(); expect(request).toHaveBeenCalledTimes(1);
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
  expect(screen.getByRole('button',{name:'Viri in fotografije'})).toBeTruthy();
  expect(screen.queryByRole('button',{name:/Tools|Settings|Nastavitve/})).toBeNull();
  expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
});

test('Home H5: returning Home preserves plan, date, map, preparation preferences/checklist/disclosure and catalogue search', async () => {
  prepare.mockImplementationOnce(async (_url,input)=>interactiveResult(input));
  await plannedScreen();
  await fireEvent.press(screen.getByRole('radio', {name:'Redni pohodnik'}));
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '180');
  await generate();
  await fireEvent.press(screen.getByRole('checkbox', {name:'Voda (1,5 l)'}));
  await fireEvent.press(screen.getByRole('button', {name:'Razlog za opremo 1: Voda (1,5 l)'}));
  const previousDate = retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)', {includeHiddenElements:true}).props.value;
  const fits = fit.mock.calls.length;
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByTestId('native-map')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), 'maribor');
  await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue(previousDate);
  expect(fit).toHaveBeenCalledTimes(fits);
  expect(screen.getByTestId('route-line').props.coordinates).toEqual([
    {latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15},
  ]);
  await enterPreparation();
  expect(screen.getByRole('checkbox', {name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', {name:'Razlog za opremo 1: Voda (1,5 l)'}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('Količino prilagodite razmeram.')).toBeTruthy();
  expect(screen.getByText('1/2 pripravljeno')).toBeTruthy();
  expect(screen.getByText('Redni pohodnik · 180 min na voljo')).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(1); expect(request).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  expect(screen.getByLabelText('Išči pohodniške poti')).toHaveDisplayValue('maribor');
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(1);
});

test('Home H5: pending preparation completes on Home without abort, regeneration or changing the plan', async () => {
  const pending=pendingPreparation(); prepare.mockReturnValueOnce(pending.promise);
  await plannedScreen(); await generate();
  const input=prepare.mock.calls[0]![1]; const signal=prepare.mock.calls[0]![2];
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  expect(signal?.aborted).toBe(false);
  await act(async () => pending.resolve(preparationResult(input)));
  expect(screen.getByTestId('home-screen')).toBeTruthy();
  expect(screen.queryByRole('checkbox')).toBeNull();
  await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  await enterPreparation();
  expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
  expect(signal?.aborted).toBe(false);
  expect(prepare).toHaveBeenCalledTimes(1); expect(request).toHaveBeenCalledTimes(1);
});

test('Phase 1B saving a favorite and filtering Home preserve the existing plan and preparation state without generation', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox', {name:'Voda (1,5 l)'}));
  await fireEvent.press(screen.getByRole('button', {name:'Razlog za opremo 1: Voda (1,5 l)'}));
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  const heart=()=>screen.getByRole('button', {name:'Dodaj med priljubljene: Lovrenška jezera'});
  await waitFor(()=>expect(heart()).toBeEnabled());
  await fireEvent.press(heart());
  expect(screen.getByRole('tab', {name:'Domov'})).toBeSelected();
  expect(screen.getByRole('button', {name:'Odstrani iz priljubljenih: Lovrenška jezera'})).toBeSelected();
  await fireEvent.press(screen.getByRole('button', {name:'Prikaži priljubljene poti'}));
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(1);
  await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  await enterPreparation();
  expect(screen.getByRole('checkbox', {name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', {name:'Razlog za opremo 1: Voda (1,5 l)'}).props.accessibilityState.expanded).toBe(true);
  expect(request).toHaveBeenCalledTimes(1); expect(prepare).toHaveBeenCalledTimes(1);
});

test('Home H5: a pending planning result can complete on Home; a new preset rejects obsolete completion', async () => {
  const first=deferred(); request.mockReturnValueOnce(first.promise);
  await mountReady();
  await userEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  await act(async () => first.resolve(plan));
  expect(screen.getByTestId('home-screen')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  const obsolete=deferred(); request.mockReturnValueOnce(obsolete.promise);
  await userEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Piramida (Maribor)'}));
  const confirmation = jest.spyOn(ReactNative.Alert, 'alert');
  await fireEvent.press(screen.getByRole('button', {name:'Uredi pot'}));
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
    await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
    await choosePoints();
    await act(async () => {expect(handlers.at(-1)!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(true);});
    expect(screen.getByRole('tab', {name:'Domov'})).toBeSelected();
    expect(handlers[0]!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(false);
    await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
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
  expect(screen.getByLabelText('Ocena časa ORS: 1 h 53 min')).toBeTruthy();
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

test('002 AC7: editing endpoints or date clears an already displayed plan', async () => {
  request.mockResolvedValue(plan);
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
  expect(screen.queryByTestId('route-line')).toBeNull();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByTestId('route-line')).toBeTruthy();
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
  await enterPreparation();await openPreparationPreferences();
}
function pendingPreparation() {
  let resolve!: (value: PreparationResult) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<PreparationResult>((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}
const aiButton = () => screen.getByRole('button', {name: /^(Pripravi AI priporočila|Osveži AI priporočila)$/});
const retainedPlanner = () => within(screen.getByTestId('planner-screen', {includeHiddenElements:true}));
const retainedRoute = () => retainedPlanner().getByTestId('route-line', {includeHiddenElements:true});
const retainedMetric = (label: string) => retainedPlanner().getByLabelText(label, {includeHiddenElements:true});
async function backToPlanner() {
  const back=screen.queryByRole('button',{name:'Nazaj na načrt poti'});if(back) {await fireEvent.press(back);
    await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});}
}
async function enterPreparation() {
  const action=screen.queryByRole('button',{name:'Pripravi se na pohod'});if(action) await fireEvent.press(action);
}
async function generate() {await enterPreparation();await fireEvent.press(aiButton());}

async function openPreparationPreferences() {
  const disclosure = screen.getByRole('button', {name:'Uredi nastavitve'});
  if (!disclosure.props.accessibilityState.expanded) await fireEvent.press(disclosure);
}

test('007 T9 optional preferences gate AI only; no automatic generation, valid captured request and loading', async () => {
  const pending = pendingPreparation(); prepare.mockReturnValueOnce(pending.promise);
  await renderPlanner();
  expect(screen.queryByRole('button',{name:'Pripravi se na pohod'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Pripravi AI priporočila'})).toBeNull();
  request.mockResolvedValueOnce(plan); await choosePoints();
  await backToPlanner();await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  expect(prepare).not.toHaveBeenCalled();await enterPreparation();await openPreparationPreferences();expect(aiButton()).toBeEnabled();
  expect(screen.getByRole('radio', {name: 'Brez izbire'})).toBeSelected();
  for (const value of ['0', '1441', '1.5', '-1', 'abc']) {
    await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), value);
    expect(aiButton()).toBeDisabled();expect(retainedPlanner().getByRole('button',{name:'Načrtuj pot',includeHiddenElements:true})).toBeEnabled();
    expect(retainedRoute()).toBeTruthy();
  }
  await userEvent.press(screen.getByRole('radio', {name: 'Začetnik'}));
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '180');
  await generate();
  const sent = prepare.mock.calls[0]!;
  expect(sent[0]).toBe('https://test.trycloudflare.com');
  expect(sent[1]).toEqual({schemaVersion: 1, requestId: expect.stringMatching(/^preparation_\d+$/),
    hike: {start: {latitude: 46, longitude: 14}, end: {latitude: 47, longitude: 15}, date: retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)',{includeHiddenElements:true}).props.value},
    preferences: {experience: 'beginner', availableMinutes: 180}});
  expect(sent[2]).toBeInstanceOf(AbortSignal);
  expect(screen.getByLabelText('Priprava priporočil poteka')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Pripravljam predloge…'})).toBeDisabled();
  await userEvent.press(screen.getByRole('button', {name: 'Pripravljam predloge…'}));
  expect(prepare).toHaveBeenCalledTimes(1); expect(retainedMetric('Razdalja: 4,3 km')).toBeTruthy();
  await act(async () => pending.resolve(preparationResult(sent[1])));
});

for (const source of ['mock', 'mistral'] as const) {
  test(`007 T9 structured ${source} fixture has truthful provenance, fresh facts, source POIs and preserved plan`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => preparationResult(input, source));
    await plannedScreen(); await generate();
    expect(screen.getByText(source === 'mock' ? 'Demonstracijska priprava' : 'Priprava, ustvarjena z UI')).toBeTruthy();
    expect(screen.getByText(source === 'mock' ? 'Demonstracijski podatki — odgovor ni bil ustvarjen z resničnim modelom UI.' : 'MISTRAL · predlogi UI')).toBeTruthy();
    expect(screen.queryByText(source === 'mistral' ? 'Demonstracijska priprava' : 'Priprava, ustvarjena z UI')).toBeNull();
    expect(prepare).toHaveBeenCalledTimes(1);
    for (const title of ['Nasveti za pripravo', 'Vreme — predlogi UI', 'Postanki ob poti — predlogi UI']) {
      expect(screen.getByRole('button', {name:title}).props.accessibilityState.expanded).toBe(false);
      await fireEvent.press(screen.getByRole('button', {name:title}));
    }
    await fireEvent.press(screen.getByRole('button', {name:'Razlog za opremo 1: Pohodni čevlji'}));
    for (const text of ['Pripravite se na pohod in odmore.', 'Pohodni čevlji', 'Izberite obutev za načrtovano hojo.',
      '• Pred odhodom preverite načrt.', '• Preverite uradno vremensko napoved.', 'Testna koča (planinska koča)',
      'Pred obiskom preverite dostop.', 'Opozorila UI', '• Predlogi ne potrjujejo varnosti poti.', '5,2 km', '2 h 0 min', '140 m']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('Napoved 1 · 46,0000; 14,0000')).toBeNull();
    expect(screen.getByRole('button', {name:'Viri in omejitve'}).props.accessibilityState.expanded).toBe(false);
    await fireEvent.press(screen.getByRole('button', {name:'Viri in omejitve'}));
    expect(screen.getByText('• Trenutno stanje poti ni preverjeno.')).toBeTruthy();
    expect(screen.getByText('Podatki za pripravo z UI so bili pridobljeni znova in se lahko razlikujejo od prikazanega načrta.')).toBeTruthy();
    expect(screen.getByText('Napoved 1 · 46,0000; 14,0000')).toBeTruthy();
    expect(screen.getByText('Dnevne najvišje vrednosti: temperatura 8,0 °C; verjetnost padavin 30 %; veter 12 km/h')).toBeTruthy();
    expect(screen.getByText(/Priprava, ustvarjena z UI, je lahko napačna ali nepopolna/)).toBeTruthy();
    await backToPlanner();
    expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();expect(screen.getByText(/Vremenska napoved ni na voljo/)).toBeTruthy();
    expect(retainedPlanner().getAllByTestId('marker',{includeHiddenElements:true})).toHaveLength(2);
    expect(retainedRoute().props.coordinates).toHaveLength(3);
  });
}

test('Step 5 Mistral provenance clears on preference and route edits without automatic regeneration', async () => {
  prepare.mockImplementationOnce(async (_url, input) => preparationResult(input, 'mistral'));
  await plannedScreen();
  expect(prepare).not.toHaveBeenCalled();
  await generate();
  expect(screen.getByText('Priprava, ustvarjena z UI')).toBeTruthy();
  expect(screen.queryByText('Demonstracijska priprava')).toBeNull();
  await openPreparationPreferences();
  await userEvent.press(screen.getByRole('radio', {name: 'Začetnik'}));
  expect(screen.queryByText('Priprava, ustvarjena z UI')).toBeNull();
  expect(retainedRoute()).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '180');
  await backToPlanner();await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2026-11-13');
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Vir predlogov: Mistral/)).toBeNull();
});

test('Phone grounding: mocked Mistral response keeps daily maxima spatially labelled with its time limitation', async () => {
  prepare.mockImplementationOnce(async (_url, input) => {
    const result = preparationResult(input, 'mistral');
    result.context.weather = {status: 'available', samples: [
      {...input.hike.start, date: input.hike.date, temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12},
      {...input.hike.end, date: input.hike.date, temperatureC: 3, precipitationProbability: 70, windSpeedKmh: 5},
    ]};
    result.dto = PreparationDto.fromUnknown({...result.suggestions,
      weatherConsiderations: ['Preverite uradno napoved za izbrani datum.'],
      limitations: ['Vrednosti so dnevne najvišje napovedi; ne opisujejo vremena ob določeni uri pohoda.']});
    return result;
  });
  await plannedScreen(); await generate();
  expect(screen.queryByText('Vremenska napoved — dnevne najvišje vrednosti')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name:'Viri in omejitve'}));
  expect(screen.getByText('Vremenska napoved — dnevne najvišje vrednosti')).toBeTruthy();
  expect(screen.getAllByText(/Vrednosti so dnevne najvišje napovedi; ne opisujejo vremena ob določeni uri pohoda\./)).toHaveLength(1);
  expect(screen.getByText('Napoved 1 · 46,0000; 14,0000')).toBeTruthy();
  expect(screen.getByText('Napoved 2 · 47,0000; 15,0000')).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti: temperatura 3,0 °C; verjetnost padavin 70 %; veter 5 km/h')).toBeTruthy();
  expect(retainedMetric('Razdalja: 4,3 km')).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(1);
});

for (const state of ['unavailable', 'empty', 'truncated'] as const) {
  test(`Phone grounding: mocked Mistral ${state} POIs retain the distinct factual notice`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => {
      const result = preparationResult(input, 'mistral');
      result.context.pointsOfInterest = state === 'truncated'
        ? {status: 'available', items: Array.from({length: 10}, (_, index) => ({id: `osm-node-${index + 1}`, name: `Točka ${index + 1}`, type: 'viewpoint'})), omittedCount: 2}
        : {status: state === 'unavailable' ? 'unavailable' : 'available', items: [], omittedCount: 0};
      result.noticeCodes = [state === 'unavailable' ? 'POIS_UNAVAILABLE' : state === 'empty' ? 'NO_POIS_FOUND' : 'POIS_TRUNCATED'];
      result.dto = PreparationDto.fromUnknown({...result.suggestions, poiSuggestions: [],
        limitations: [state === 'unavailable' ? 'Podatki o točkah ob poti niso na voljo.'
          : state === 'empty' ? 'Poizvedba ni našla ustreznih točk.' : 'Kontekst vključuje le del pridobljenih točk.']});
      return result;
    });
    await plannedScreen(); await generate();
    await fireEvent.press(screen.getByRole('button',{name:'Viri in omejitve'}));
    const notices = ['Podatki o točkah ob poti niso na voljo.', 'V bližini poti ni bilo najdenih točk za pripravo.',
      'Priprava z UI upošteva 10 od 12 razpoložljivih točk.'];
    for (const [index, notice] of notices.entries()) {
      if (index === ['unavailable', 'empty', 'truncated'].indexOf(state)) expect(screen.getByText(notice)).toBeTruthy();
      else expect(screen.queryByText(notice)).toBeNull();
    }
    expect(screen.queryByText('Postanki ob poti — predlogi UI')).toBeNull();
    expect(retainedMetric('Razdalja: 4,3 km')).toBeTruthy();
    expect(prepare).toHaveBeenCalledTimes(1);
  });
}

for (const status of ['unavailable', 'available'] as const) {
  test(`007 T5/T9 empty optional lists omitted and ${status} notices remain separate from AI prose`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => {
      const result = preparationResult(input);
      result.context.weather = {status: 'unavailable', samples: []};
      result.context.pointsOfInterest = {status, items: [], omittedCount: 0};
      result.context.route.elevationGainMeters = null;
      result.noticeCodes = ['WEATHER_UNAVAILABLE', status === 'available' ? 'NO_POIS_FOUND' : 'POIS_UNAVAILABLE', 'ELEVATION_UNAVAILABLE'];
      result.dto = PreparationDto.fromUnknown({...result.suggestions, weatherConsiderations: [], poiSuggestions: [], warnings: []});
      return result;
    });
    await plannedScreen(); await generate();
    expect(screen.queryByText('Vreme — predlogi UI')).toBeNull();
    expect(screen.queryByText('Postanki ob poti — predlogi UI')).toBeNull(); expect(screen.queryByText('Opozorila UI')).toBeNull();
    await fireEvent.press(screen.getByRole('button',{name:'Viri in omejitve'}));
    expect(screen.getByText('Vremenska napoved ni na voljo; vremensko prilagojenih predlogov ni.')).toBeTruthy();
    expect(screen.getByText(status === 'available' ? 'V bližini poti ni bilo najdenih točk za pripravo.' : 'Podatki o točkah ob poti niso na voljo.')).toBeTruthy();
    expect(screen.getByText('Podatek o višinskem vzponu ni na voljo.')).toBeTruthy();
  });
}

test('007 T9 truncated context lists all ten names and the actual omitted count', async () => {
  prepare.mockImplementationOnce(async (_url, input) => {
    const result = preparationResult(input);
    result.context.pointsOfInterest = {status: 'available', items: Array.from({length: 10}, (_, index) => ({id: `osm-node-${index + 1}`, name: `Testna točka ${index + 1}`, type: 'viewpoint'})), omittedCount: 2};
    result.noticeCodes = ['POIS_TRUNCATED'];
    result.dto = PreparationDto.fromUnknown({...result.suggestions, poiSuggestions: []});
    return result;
  });
  await plannedScreen(); await generate();
  await userEvent.press(screen.getByRole('button', {name: 'Viri in omejitve'}));
  expect(screen.getByText('Priprava z UI upošteva 10 od 12 razpoložljivih točk.')).toBeTruthy();
  expect(screen.getByText('Testna točka 10 · razgledna točka')).toBeTruthy();
});

test('007 T9 failure and explicit retry preserve preferences, original forecast, POIs and map interactions', async () => {
  const enriched = {...plan, weather: {status: 'available' as const, samples: [{latitude: 46, longitude: 14, date: '2026-11-12', temperatureC: 10, precipitationProbability: 20, windSpeedKmh: 5}]},
    pointsOfInterest: {status: 'available' as const, items: [{id: 'osm-node-456', name: 'Prvotna koča', type: 'mountain_hut' as const, latitude: 46.1, longitude: 14.1}]}};
  request.mockResolvedValueOnce(enriched);
  prepare.mockRejectedValueOnce(new PreparationClientError('Priprava trenutno ni na voljo. Načrt ostaja prikazan; poskusite pozneje.'))
    .mockImplementationOnce(async (_url, input) => preparationResult(input));
  await mountReady(); await backToPlanner();await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  await enterPreparation();await openPreparationPreferences();
  await userEvent.press(screen.getByRole('radio', {name: 'Izkušen pohodnik'}));
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '90');
  await generate();
  expect(screen.getByRole('alert')).toHaveTextContent(/Priprava trenutno ni na voljo/);
  expect(screen.getByLabelText('Razpoložljivi čas v minutah')).toHaveDisplayValue('90');
  expect(screen.getByRole('radio', {name: 'Izkušen pohodnik'})).toBeSelected();
  expect(retainedMetric('Razdalja: 4,3 km')).toBeTruthy();
  await backToPlanner();await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti napovedi'}));
  for(const value of ['10,0 °C','Padavine 20 %','Veter 5 km/h']) expect(within(screen.getByTestId('route-weather-0')).getByText(value)).toBeTruthy();
  expect(screen.getByText('Prvotna koča')).toBeTruthy();
  expect(screen.getByText('Planinska koča')).toBeTruthy();
  expect(retainedPlanner().getAllByTestId('marker',{includeHiddenElements:true})).toHaveLength(3);
  fit.mockClear(); await userEvent.press(screen.getByRole('button', {name: 'Prikaži celotno pot'})); expect(fit).toHaveBeenCalledTimes(1);
  expect(prepare).toHaveBeenCalledTimes(1);
  await enterPreparation();await userEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  expect(screen.queryByRole('alert')).toBeNull(); expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(prepare.mock.calls[1]![1].requestId).not.toBe(prepare.mock.calls[0]![1].requestId);
});

for (const edit of ['experience', 'time', 'date', 'start', 'end', 'replan'] as const) {
  for (const completion of ['resolve', 'reject'] as const) {
    test(`007 T10 ${edit} invalidates late ${completion}, aborts A and leaves newer B loading untouched`, async () => {
      const first = pendingPreparation(); const second = pendingPreparation();
      prepare.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      await plannedScreen(); await generate();
      const original = prepare.mock.calls[0]!;
      if (edit === 'experience') {
        await userEvent.press(screen.getByRole('radio', {name: 'Redni pohodnik'}));
        await userEvent.press(screen.getByRole('radio', {name: 'Brez izbire'}));
      } else if (edit === 'time') {
        await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '60');
        await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '');
      } else if (edit === 'date') {
        const date = retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)',{includeHiddenElements:true}).props.value;
        await backToPlanner();await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2028-02-29');
        await backToPlanner();await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), date);
      } else if (edit === 'start' || edit === 'end') {
        await backToPlanner();await userEvent.press(screen.getByRole('button', {name: edit === 'start' ? 'Izberi izhodišče' : 'Izbiranje cilja'}));
        await fireEvent(screen.getByTestId('native-map'), 'press', {nativeEvent: {coordinate: {latitude: 48, longitude: 16}}});
      }
      if (['date', 'start', 'end', 'replan'].includes(edit)) {
        if (edit !== 'replan') expect(screen.queryByRole('button',{name:'Pripravi se na pohod'})).toBeNull();
        request.mockResolvedValueOnce({...plan, route: {...plan.route, distanceMeters: 9000}});
        await backToPlanner();await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
        expect(retainedMetric('Razdalja: 9,0 km')).toBeTruthy();
      } else expect(retainedMetric('Razdalja: 4,3 km')).toBeTruthy();
      expect(original[2]?.aborted).toBe(true);
      await generate();
      await act(async () => completion === 'resolve' ? first.resolve(preparationResult(original[1])) : first.reject(new Error('Obsolete failure')));
      expect(screen.queryByText('Demonstracijska priprava')).toBeNull(); expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByLabelText('Priprava priporočil poteka')).toBeTruthy();
      expect(screen.getByRole('button', {name: 'Pripravljam predloge…'})).toBeDisabled();
      await act(async () => second.resolve(preparationResult(prepare.mock.calls[1]![1])));
      expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
    });
  }
}

test('007 T10 late A after B success and unmount cannot replace current suggestions', async () => {
  const first = pendingPreparation(); const third = pendingPreparation();
  prepare.mockReturnValueOnce(first.promise).mockImplementationOnce(async (_url, input) => {
    const result = preparationResult(input); result.dto = PreparationDto.fromUnknown({...result.suggestions, summary: 'Novejši predlog.'}); return result;
  }).mockReturnValueOnce(third.promise);
  await plannedScreen(); await generate();
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '60');
  await generate(); expect(screen.getByText('Novejši predlog.')).toBeTruthy();
  await act(async () => first.resolve(preparationResult(prepare.mock.calls[0]![1])));
  expect(screen.queryByText('Pripravite se na pohod in odmore.')).toBeNull();
  await generate(); expect(screen.queryByText('Novejši predlog.')).toBeNull();
  const signal = prepare.mock.calls[2]![2];
  await screen.unmount(); expect(signal?.aborted).toBe(true);
  await act(async () => third.reject(new Error('Late unmount failure')));
});

test('007 T9 cooldown disables manual retry then enables it without automatic generation', async () => {
  jest.useFakeTimers();
  try {
    prepare.mockRejectedValueOnce(new PreparationClientError('Dosežena je omejitev zahtev.', 2));
    request.mockResolvedValueOnce(plan); await mountReady();
    await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
    await generate();
    expect(screen.getByRole('button', {name: 'Poskusi znova'})).toBeDisabled();
    expect(screen.getByText('Ponovni poskus čez 2 s.')).toBeTruthy();
    await act(async () => {jest.advanceTimersByTime(2000);});
    expect(screen.getByRole('button', {name: 'Poskusi znova'})).toBeEnabled(); expect(prepare).toHaveBeenCalledTimes(1);
  } finally {jest.useRealTimers();}
});

for (const edit of ['experience', 'time', 'replan failure'] as const) {
  test(`007 T10 completed preparation clears immediately on ${edit}`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => preparationResult(input));
    await plannedScreen(); await generate();
    expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
    await openPreparationPreferences();
    if (edit === 'experience') await userEvent.press(screen.getByRole('radio', {name: 'Začetnik'}));
    else if (edit === 'time') await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '1440');
    else {
      request.mockRejectedValueOnce(new Error('Planning failed'));
      await backToPlanner();await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
      expect(screen.queryByRole('button',{name:'Pripravi se na pohod'})).toBeNull(); expect(screen.getByRole('alert')).toHaveTextContent('Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.');
    }
    expect(screen.queryByText('Demonstracijska priprava')).toBeNull(); expect(prepare).toHaveBeenCalledTimes(1);
    if (edit !== 'replan failure') expect(retainedRoute()).toBeTruthy();
  });
}

test('007 T9 timeout message permits explicit retry and keeps the plan', async () => {
  prepare.mockRejectedValueOnce(new PreparationClientError('Priprava je trajala predolgo. Poskusite znova.'))
    .mockImplementationOnce(async (_url, input) => preparationResult(input));
  await plannedScreen(); await generate();
  expect(screen.getByRole('alert')).toHaveTextContent('Priprava je trajala predolgo. Poskusite znova.');
  expect(retainedRoute()).toBeTruthy(); expect(prepare).toHaveBeenCalledTimes(1);
  await enterPreparation();await userEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
});

test('007 T10 late rejection after newer success cannot replace that result or offer retry', async () => {
  const first = pendingPreparation();
  prepare.mockReturnValueOnce(first.promise).mockImplementationOnce(async (_url, input) => preparationResult(input));
  await plannedScreen(); await generate();
  await userEvent.press(screen.getByRole('radio', {name: 'Redni pohodnik'}));
  await generate();
  await act(async () => first.reject(new Error('Old failure')));
  expect(screen.getByText('Demonstracijska priprava')).toBeTruthy(); expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Poskusi znova'})).toBeNull();
});

test('007 device feedback: compact localized facts, result sections and reversible details preserve notices and source data', async () => {
  let result!: PreparationResult;
  prepare.mockImplementationOnce(async (_url, input) => {
    result = preparationResult(input);
    result.context.route = {distanceMeters: 9876.543210987, durationSeconds: 6789.123456789, elevationGainMeters: 1234.56789};
    result.context.weather = {status: 'available', samples: [
      {...input.hike.start, latitude: 46.123456789, longitude: 14.987654321, date: input.hike.date, temperatureC: -2.567891, precipitationProbability: 30.123456789, windSpeedKmh: 12.987654321},
      {...input.hike.end, date: input.hike.date, temperatureC: 8.123456789, precipitationProbability: 48.987654321, windSpeedKmh: 20.123456789},
    ]};
    return result;
  });
  await plannedScreen(); await generate();
  for (const title of ['Priporočena oprema','Opozorila UI']) expect(screen.getByRole('header',{name:title})).toBeTruthy();
  for (const title of ['Nasveti za pripravo','Vreme — predlogi UI','Viri in omejitve']) expect(screen.getByRole('button',{name:title})).toBeTruthy();
  for (const value of ['Razdalja: 9,9 km','Predvidena hoja: 1 h 53 min','Vzpon: 1.235 m']) expect(screen.getByLabelText(value)).toBeTruthy();
  expect(screen.queryByText(/Napoved 1 ·/)).toBeNull();
  await userEvent.press(screen.getByRole('button', {name:'Viri in omejitve'}));
  expect(screen.getByRole('button', {name:'Viri in omejitve'}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.')).toBeTruthy();
  expect(screen.getByText(/Podatki o točkah ne potrjujejo dostopa/)).toBeTruthy();
  expect(screen.getByText(/Priprava, ustvarjena z UI, je lahko napačna ali nepopolna/)).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti: temperatura 8,1 °C; verjetnost padavin 49 %; veter 20 km/h')).toBeTruthy();
  expect(screen.getByText('Napoved 1 · 46,1235; 14,9877')).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti: temperatura −2,6 °C; verjetnost padavin 30 %; veter 13 km/h')).toBeTruthy();
  expect(screen.getByText('Napoved 2 · 47,0000; 15,0000')).toBeTruthy();
  expect(screen.queryByText(/123456789/)).toBeNull();
  expect(result.context.route.durationSeconds).toBe(6789.123456789);
  expect(result.context.weather.samples[0]!.temperatureC).toBe(-2.567891);
  await userEvent.press(screen.getByRole('button', {name: 'Viri in omejitve'}));
  expect(screen.queryByText(/Napoved 1 ·/)).toBeNull();
  expect(screen.queryByText('Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.')).toBeNull();
  expect(screen.getByText(/AI ni strokovno varnostno navodilo/)).toBeTruthy();
  expect(retainedMetric('Razdalja: 4,3 km')).toBeTruthy(); expect(prepare).toHaveBeenCalledTimes(1);
});

for (const source of ['mock', 'mistral'] as const) {
  for (const [available, expected] of [
    [70, 'Manjka 1 h 0 min. Izberite krajšo pot ali si zagotovite več časa.'],
    [130, 'Za odmore in morebitne zamude ni časovne rezerve. Izberite krajšo pot ali si zagotovite več časa.'],
    [160, 'Časovna rezerva: 30 min. Upoštevajte še odmore in morebitne zamude.'],
    [null, 'Razpoložljivi čas ni določen. Dodajte čas za odmore.'],
  ] as const) {
    test(`007 final feedback: independent factual comparison for ${source} fixture and ${available ?? 'unspecified'} minutes`, async () => {
      prepare.mockImplementationOnce(async (_url, input) => {
        const result = preparationResult(input, source);
        result.context.route.durationSeconds = 7800;
        return result;
      });
      await plannedScreen();
      if (available !== null) await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), String(available));
      await generate();
      if (available === null) {
        expect(screen.queryByText('Čas za pohod — primerjava podatkov')).toBeNull();
        expect(screen.getByText('Brez izbire · Čas ni določen')).toBeTruthy();
      } else {
        expect(screen.getByText('Čas za pohod — primerjava podatkov')).toBeTruthy();
        expect(screen.getByText(expected)).toBeTruthy();
      }
      expect(retainedMetric('Razdalja: 4,3 km')).toBeTruthy();
      expect(retainedMetric('Ocena časa ORS: 1 h 53 min')).toBeTruthy();
      expect(retainedRoute()).toBeTruthy();
      expect(prepare).toHaveBeenCalledTimes(1);
    });
  }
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
  expect(prepare).not.toHaveBeenCalled();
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
  expect(prepare).not.toHaveBeenCalled();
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
  expect(prepare).not.toHaveBeenCalled();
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

function interactiveResult(input: Parameters<typeof preparationResult>[0], source: 'mock' | 'mistral' = 'mock') {
  const result = preparationResult(input, source);
  result.dto = PreparationDto.fromUnknown({...result.suggestions,
    equipment:[{item:'Voda (1,5 l)',reason:'Količino prilagodite razmeram.'},{item:'Komplet prve pomoči',reason:'Preverite vsebino.'}],
    tips:['Vzemite prigrizek.','Preverite komplet prve pomoči.','Pred odhodom preverite načrt.']});
  return result;
}
async function interactiveScreen() {
  prepare.mockImplementationOnce(async (_url,input)=>interactiveResult(input));
  await plannedScreen();await generate();
}

test('Phase 2B checklist toggles accessible checked state, progress and exact expandable reasons without requests', async()=>{
  await interactiveScreen();
  const water=()=>screen.getByRole('checkbox',{name:'Voda (1,5 l)'});
  expect(water().props.accessibilityState.checked).toBe(false);
  expect(water()).toHaveStyle({minHeight:48,minWidth:48});
  expect(screen.getByText('0/2 pripravljeno')).toBeTruthy();
  expect(screen.getByRole('progressbar',{name:'Pripravljena oprema'}).props.accessibilityValue).toEqual({min:0,max:2,now:0});
  await fireEvent.press(water());expect(water().props.accessibilityState.checked).toBe(true);
  expect(screen.getByText('1/2 pripravljeno')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox',{name:'Komplet prve pomoči'}));
  expect(screen.getByText('2/2 pripravljeno')).toBeTruthy();
  expect(screen.getByText('AI ni strokovno varnostno navodilo. Označena oprema ne potrjuje varnosti pohoda. Preverite uradno napoved in stanje poti.')).toBeTruthy();
  expect(screen.queryByText('Pripravljen sem')).toBeNull();
  await fireEvent.press(water());expect(screen.getByText('1/2 pripravljeno')).toBeTruthy();
  const reason=()=>screen.getByRole('button',{name:'Razlog za opremo 1: Voda (1,5 l)'});
  expect(reason().props.accessibilityState.expanded).toBe(false);
  expect(screen.queryByText('Količino prilagodite razmeram.')).toBeNull();
  await fireEvent.press(reason());expect(screen.getByText('Količino prilagodite razmeram.')).toBeTruthy();
  expect(reason().props.accessibilityState.expanded).toBe(true);
  await fireEvent.press(reason());expect(screen.queryByText('Količino prilagodite razmeram.')).toBeNull();
  expect(prepare).toHaveBeenCalledTimes(1);expect(request).toHaveBeenCalledTimes(1);
});

test('Phase 2B topic disclosures preserve actual content and remain independent of checklist and generation',async()=>{
  await interactiveScreen();
  for(const title of ['Hrana in hidracija','Prva pomoč','Nasveti za pripravo','Postanki ob poti — predlogi UI','Vreme — predlogi UI']) {
    const button=()=>screen.getByRole('button',{name:title});
    expect(button().props.accessibilityState.expanded).toBe(false);
    expect(button()).toHaveStyle({minHeight:48,minWidth:48});
    await fireEvent.press(button());expect(button().props.accessibilityState.expanded).toBe(true);
  }
  for(const text of ['• Vzemite prigrizek.','• Preverite komplet prve pomoči.','• Pred odhodom preverite načrt.',
    'Testna koča (planinska koča)','Pred obiskom preverite dostop.','• Preverite uradno vremensko napoved.']) expect(screen.getByText(text)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button',{name:'Hrana in hidracija'}));
  expect(screen.queryByText('• Vzemite prigrizek.')).toBeNull();
  expect(screen.getByText('0/2 pripravljeno')).toBeTruthy();expect(prepare).toHaveBeenCalledTimes(1);
});

test('Recovery sparse recommendations omit empty topics without inventing quantities or first-aid advice',async()=>{
  prepare.mockImplementationOnce(async (_url,input)=>preparationResult(input));
  await plannedScreen();await generate();
  expect(screen.queryByRole('button',{name:'Hrana in hidracija'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Prva pomoč'})).toBeNull();
  expect(screen.queryByText(/V odgovoru ni ločenega priporočila/)).toBeNull();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(screen.getByRole('button',{name:'Nasveti za pripravo'})).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(1);
});

for (const edit of ['experience','time','date','start','end','replan','regenerate'] as const) {
  test(`Phase 2B checklist and disclosures reset after ${edit} without stale success`, async()=>{
    await interactiveScreen();
    await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
    await fireEvent.press(screen.getByRole('button',{name:'Hrana in hidracija'}));
    expect(screen.getByText('1/2 pripravljeno')).toBeTruthy();
    await openPreparationPreferences();
    if(edit === 'experience') await fireEvent.press(screen.getByRole('radio',{name:'Začetnik'}));
    else if(edit === 'time') await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'),'90');
    else if(edit === 'date') {await backToPlanner();await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-11-13');}
    else if(edit === 'start' || edit === 'end') {
      await backToPlanner();await fireEvent.press(screen.getByRole('button',{name:edit === 'start' ? 'Izberi izhodišče' : 'Izbiranje cilja'}));
      await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
    }
    if(['date','start','end','replan'].includes(edit)) {
      request.mockResolvedValueOnce(plan);await backToPlanner();await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
    }
    if(edit !== 'regenerate') {
      expect(screen.queryByRole('checkbox',{name:'Voda (1,5 l)'})).toBeNull();
      expect(prepare).toHaveBeenCalledTimes(1);
    }
    const pending=pendingPreparation();prepare.mockReturnValueOnce(pending.promise);
    await generate();
    expect(screen.queryByText('1/2 pripravljeno')).toBeNull();
    expect(screen.queryByText('• Vzemite prigrizek.')).toBeNull();
    await fireEvent.press(screen.getByRole('button',{name:'Pripravljam predloge…'}));
    expect(prepare).toHaveBeenCalledTimes(2);
    await act(async()=>pending.resolve(interactiveResult(prepare.mock.calls[1]![1],'mistral')));
    expect(screen.getByText('0/2 pripravljeno')).toBeTruthy();
    expect(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(false);
    expect(screen.getByRole('button',{name:'Hrana in hidracija'}).props.accessibilityState.expanded).toBe(false);
    expect(screen.getByText('MISTRAL · predlogi UI')).toBeTruthy();
    expect(screen.queryByText('DEMO · brez modela UI')).toBeNull();
    expect(retainedRoute()).toBeTruthy();
  });
}

test('Phase 2B initial, loading, safe unavailable/disabled error and explicit retry announce state and preserve route',async()=>{
  const announce=jest.spyOn(ReactNative.AccessibilityInfo,'announceForAccessibility');
  const pending=pendingPreparation();prepare.mockReturnValueOnce(pending.promise);
  try {
    await plannedScreen();expect(prepare).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button',{name:'Viri in omejitve'}));
    expect(screen.getByText(/Pri pripravi uporabimo izhodišče/)).toBeTruthy();
    expect(prepare).not.toHaveBeenCalled();
    await generate();
    expect(announce).toHaveBeenCalledWith('Priprava priporočil poteka.');
    expect(screen.getByRole('button',{name:'Pripravljam predloge…'}).props.accessibilityState.busy).toBe(true);
    expect(screen.getByText('Pripravljamo predloge za izbrano pot…')).toBeTruthy();
    await act(async()=>pending.reject(new PreparationClientError('Priprava trenutno ni na voljo. Načrt ostaja prikazan; poskusite pozneje.')));
    expect(announce).toHaveBeenCalledWith('Priprava trenutno ni na voljo. Načrt ostaja prikazan; poskusite pozneje.');
    expect(screen.getByRole('alert')).toHaveTextContent('Priprava trenutno ni na voljo. Načrt ostaja prikazan; poskusite pozneje.');
    expect(screen.getByRole('button',{name:'Poskusi znova'})).toBeEnabled();
    expect(screen.queryByRole('checkbox')).toBeNull();expect(retainedRoute()).toBeTruthy();
    expect(prepare).toHaveBeenCalledTimes(1);
    prepare.mockImplementationOnce(async (_url,input)=>interactiveResult(input));
    await fireEvent.press(screen.getByRole('button',{name:'Poskusi znova'}));
    expect(announce).toHaveBeenCalledWith('Predlogi priprave so prikazani.');
    expect(screen.getByText('0/2 pripravljeno')).toBeTruthy();expect(prepare).toHaveBeenCalledTimes(2);
  } finally {announce.mockRestore();}
});

test('Recovery time deficit and all warnings remain immediate; limitations and attribution are consolidated',async()=>{
  prepare.mockImplementationOnce(async (_url,input)=>{
    const result=interactiveResult(input);
    result.context.route.durationSeconds=7800;
    result.dto=PreparationDto.fromUnknown({...result.dto.suggestions,
      warnings:['Opozorilo ena.','Opozorilo dve.','Opozorilo tri.'],limitations:['Omejitev ena.','Omejitev dve.']});
    return result;
  });
  await plannedScreen();await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'),'70');
  await generate();
  expect(screen.getByText('Manjka 1 h 0 min. Izberite krajšo pot ali si zagotovite več časa.')).toBeTruthy();
  expect(screen.getByTestId('preparation-time')).toHaveStyle({backgroundColor:'#fff6df'});
  for(const text of ['• Opozorilo ena.','• Opozorilo dve.','• Opozorilo tri.']) expect(screen.getByText(text)).toBeTruthy();
  for(const title of ['Hrana in hidracija','Prva pomoč','Vreme — predlogi UI','Viri in omejitve']) {
    expect(screen.getByRole('button',{name:title}).props.accessibilityState.expanded).toBe(false);
  }
  expect(screen.getByText('AI ni strokovno varnostno navodilo. Označena oprema ne potrjuje varnosti pohoda. Preverite uradno napoved in stanje poti.')).toBeTruthy();
  expect(screen.queryByText('• Omejitev ena.')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Viri in omejitve'}));
  for(const text of ['• Omejitev ena.','• Omejitev dve.',
    'Vrednosti so dnevne najvišje napovedi; ne opisujejo vremena ob določeni uri pohoda.',
    'Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.']) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByText(/Priprava, ustvarjena z UI, je lahko napačna ali nepopolna/)).toBeTruthy();
});

for(const completion of ['resolve','reject'] as const) {
  test(`Phase 2B late ${completion} cannot reset the current response checklist`,async()=>{
    const first=pendingPreparation();prepare.mockReturnValueOnce(first.promise)
      .mockImplementationOnce(async(_url,input)=>interactiveResult(input,'mistral'));
    await plannedScreen();await generate();
    await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'),'180');
    await generate();
    await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
    await fireEvent.press(screen.getByRole('button',{name:'Prva pomoč'}));
    await act(async()=>completion === 'resolve'
      ? first.resolve(preparationResult(prepare.mock.calls[0]![1])) : first.reject(new Error('obsolete error')));
    expect(screen.getByText('1/2 pripravljeno')).toBeTruthy();
    expect(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(true);
    expect(screen.getByRole('button',{name:'Prva pomoč'}).props.accessibilityState.expanded).toBe(true);
    expect(screen.getByText('MISTRAL · predlogi UI')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();expect(prepare).toHaveBeenCalledTimes(2);
    expect(retainedRoute()).toBeTruthy();
  });
}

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
    for(const text of ['Voda (1,5 l)','Komplet prve pomoči','Prva pomoč','Hrana in hidracija']) {
      const label=screen.getByText(text);
      expect(label.props.allowFontScaling).not.toBe(false);
      expect(label.props.maxFontSizeMultiplier).toBeUndefined();expect(label.props.numberOfLines).toBeUndefined();
    }
    expect(screen.getByRole('button',{name:'Hrana in hidracija'})).toHaveStyle({minHeight:48,minWidth:48});
    expect(screen.getByRole('button',{name:'Razlog za opremo 2: Komplet prve pomoči'})).toHaveStyle({minHeight:48,minWidth:48});
    expect(ReactNative.StyleSheet.flatten(aiButton().props.style).minHeight).toBeGreaterThanOrEqual(48);
  } finally {await act(async()=>ReactNative.Dimensions.set(original));}
});

test('Phase 2B successful overview collapses preferences with a truthful summary; opening alone preserves checklist',async()=>{
  prepare.mockImplementationOnce(async (_url,input)=>interactiveResult(input));
  await plannedScreen();
  await fireEvent.press(screen.getByRole('radio',{name:'Redni pohodnik'}));
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'),'180');
  await generate();
  const preferences=()=>screen.getByRole('button',{name:'Uredi nastavitve'});
  expect(preferences().props.accessibilityState.expanded).toBe(false);
  expect(screen.getByText('Redni pohodnik · 180 min na voljo')).toBeTruthy();
  expect(screen.queryByLabelText('Razpoložljivi čas v minutah')).toBeNull();
  await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
  await fireEvent.press(preferences());
  expect(screen.getByRole('radio',{name:'Redni pohodnik'})).toBeSelected();
  expect(screen.getByLabelText('Razpoložljivi čas v minutah')).toHaveDisplayValue('180');
  expect(screen.getByText('1/2 pripravljeno')).toBeTruthy();expect(prepare).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'),'90');
  expect(screen.getByText('Nastavitve so spremenjene. Za aktualne predloge znova zahtevajte pripravo.')).toBeTruthy();
  expect(screen.queryByRole('checkbox')).toBeNull();expect(retainedRoute()).toBeTruthy();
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
  expect(screen.getByRole('header',{name:'Priprava na pohod'})).toBeTruthy();
  expect(screen.queryByTestId('native-map')).toBeNull();
  expect(screen.queryByLabelText('Datum pohoda (LLLL-MM-DD)')).toBeNull();
  expect(screen.getByRole('button',{name:'Uredi nastavitve'}).props.accessibilityState.expanded).toBe(false);
  expect(screen.getByText('Brez izbire · Čas ni določen')).toBeTruthy();
  expect(screen.getAllByLabelText('Razdalja: 4,3 km')).toHaveLength(1);
  expect(prepare).not.toHaveBeenCalled();
  await backToPlanner();
  expect(screen.getByTestId('route-line').props.coordinates).toEqual(original);
  expect(screen.queryByRole('button',{name:'Uredi nastavitve'})).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);expect(prepare).not.toHaveBeenCalled();
});

test('Recovery back/forward preserves six-item checklist, reasons, preferences and disclosures with no regeneration',async()=>{
  prepare.mockImplementationOnce(async(_url,input)=>representativePreparationResult(input));
  await plannedScreen();
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'),'180');await generate();
  expect(screen.getAllByRole('checkbox')).toHaveLength(6);
  for(const name of ['Pohodni čevlji','Voda','Komplet prve pomoči']) await fireEvent.press(screen.getByRole('checkbox',{name}));
  await fireEvent.press(screen.getByRole('button',{name:'Razlog za opremo 4: Komplet prve pomoči'}));
  await fireEvent.press(screen.getByRole('button',{name:'Nasveti za pripravo'}));
  expect(screen.getByText('3/6 pripravljeno')).toBeTruthy();
  await backToPlanner();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getAllByTestId('marker')).toHaveLength(2);
  expect(screen.queryByRole('checkbox')).toBeNull();
  await enterPreparation();
  expect(screen.getByText('3/6 pripravljeno')).toBeTruthy();
  expect(screen.getByText('Preverite vsebino kompleta.')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Nasveti za pripravo'}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('Brez izbire · 180 min na voljo')).toBeTruthy();
  expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
  expect(screen.queryByText('MISTRAL · predlogi UI')).toBeNull();
  expect(prepare).toHaveBeenCalledTimes(1);expect(request).toHaveBeenCalledTimes(1);
});

test('Recovery navigation while generating preserves the request and hides its completion until preparation is opened',async()=>{
  const pending=pendingPreparation();prepare.mockReturnValueOnce(pending.promise);
  const announce=jest.spyOn(ReactNative.AccessibilityInfo,'announceForAccessibility');
  try {
    await plannedScreen();await generate();const signal=prepare.mock.calls[0]![2];
    await backToPlanner();expect(signal?.aborted).toBe(false);
    expect(screen.queryByLabelText('Priprava priporočil poteka')).toBeNull();
    announce.mockClear();
    await act(async()=>pending.resolve(representativePreparationResult(prepare.mock.calls[0]![1])));
    expect(announce).not.toHaveBeenCalledWith('Predlogi priprave so prikazani.');
    expect(screen.queryByText('Demonstracijska priprava')).toBeNull();
    expect(screen.getByTestId('route-line')).toBeTruthy();
    await enterPreparation();
    expect(screen.getByText('0/6 pripravljeno')).toBeTruthy();
    expect(prepare).toHaveBeenCalledTimes(1);expect(signal?.aborted).toBe(false);
  } finally {announce.mockRestore();}
});

test('Recovery Android Back returns to planner without resetting preparation',async()=>{
  const handlers: Array<Parameters<typeof ReactNative.BackHandler.addEventListener>[1]> = [];
  const remove=jest.fn();
  const subscription=jest.spyOn(ReactNative.BackHandler,'addEventListener').mockImplementation((_event,callback)=>{
    handlers.push(callback);return {remove};
  });
  try {
    await interactiveScreen();await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
    await act(async()=>{expect(handlers.at(-1)!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(true);});
    expect(screen.getByTestId('native-map')).toBeTruthy();
    expect(handlers).toHaveLength(1); // Container listener survives screen changes.
    await enterPreparation();expect(screen.getByText('1/2 pripravljeno')).toBeTruthy();
    expect(prepare).toHaveBeenCalledTimes(1);
  } finally {subscription.mockRestore();}
});

test('Recovery factual values appear once on B, with original values preserved on A and technical context disclosed',async()=>{
  prepare.mockImplementationOnce(async(_url,input)=>representativePreparationResult(input));
  await plannedScreen();await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'),'70');await generate();
  expect(screen.getByText('Osveženo za pripravo')).toBeTruthy();
  for(const label of ['Razdalja: 5,2 km','Predvidena hoja: 2 h 0 min','Vzpon: 140 m']) expect(screen.getAllByLabelText(label)).toHaveLength(1);
  expect(screen.queryByLabelText('Razdalja: 4,3 km')).toBeNull();
  expect(screen.getAllByText('Manjka 50 min. Izberite krajšo pot ali si zagotovite več časa.')).toHaveLength(1);
  expect(screen.queryByText('Temperatura 8,0 °C · verjetnost padavin 30 % · veter 12 km/h')).toBeNull();
  expect(screen.queryByText(/Napoved 1 ·/)).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Viri in omejitve'}));
  expect(screen.getByText('Podatki za pripravo z UI so bili pridobljeni znova in se lahko razlikujejo od prikazanega načrta.')).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti: temperatura 8,0 °C; verjetnost padavin 30 %; veter 12 km/h')).toBeTruthy();
  for(const label of ['Razdalja: 5,2 km','Predvidena hoja: 2 h 0 min','Vzpon: 140 m']) expect(screen.getAllByLabelText(label)).toHaveLength(1);
  await backToPlanner();expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
});

test('Recovery exact repeated advice is shown once; mixed-category advice stays general and equipment is never copied',async()=>{
  prepare.mockImplementationOnce(async(_url,input)=>{
    const result=interactiveResult(input);
    result.dto=PreparationDto.fromUnknown({...result.dto.suggestions,
      warnings:['Isto opozorilo.','Isto opozorilo.'],weatherConsiderations:['Isto opozorilo.'],
      tips:['Isto opozorilo.','Preverite vodo in prvo pomoč.','Preverite vodo in prvo pomoč.','Količino prilagodite razmeram.'],
      limitations:['Isto opozorilo.']});return result;
  });
  await plannedScreen();await generate();
  expect(screen.getAllByText('• Isto opozorilo.')).toHaveLength(1);
  expect(screen.queryByRole('button',{name:'Vreme — predlogi UI'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Hrana in hidracija'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Prva pomoč'})).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Nasveti za pripravo'}));
  expect(screen.getAllByText('• Preverite vodo in prvo pomoč.')).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button',{name:'Razlog za opremo 1: Voda (1,5 l)'}));
  expect(screen.getAllByText('Količino prilagodite razmeram.')).toHaveLength(1);
  expect(screen.queryByText('• Količino prilagodite razmeram.')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Viri in omejitve'}));
  expect(screen.getAllByText('• Isto opozorilo.')).toHaveLength(1);
  expect(prepare).toHaveBeenCalledTimes(1);
});

test('Recovery editing the route after back removes preparation and aborts pending work before the next plan',async()=>{
  const pending=pendingPreparation();prepare.mockReturnValueOnce(pending.promise);
  await plannedScreen();await generate();const input=prepare.mock.calls[0]![1],signal=prepare.mock.calls[0]![2];
  await backToPlanner();await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-11-14');
  expect(signal?.aborted).toBe(true);
  expect(screen.queryByTestId('preparation-screen',{includeHiddenElements:true})).toBeNull();
  expect(screen.queryByRole('button',{name:'Pripravi se na pohod'})).toBeNull();
  await act(async()=>pending.resolve(representativePreparationResult(input)));
  expect(screen.queryByText('Demonstracijska priprava')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));await enterPreparation();
  expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getByText('Brez izbire · Čas ni določen')).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(1);
});

test('Recovery sparse generation omits empty warnings/topics/weather/POI cards and retains general tips',async()=>{
  prepare.mockImplementationOnce(async(_url,input)=>{
    const result=preparationResult(input);
    result.dto=PreparationDto.fromUnknown({...result.suggestions,warnings:[],weatherConsiderations:[],poiSuggestions:[]});return result;
  });
  await plannedScreen();await generate();
  expect(screen.getByText('0/1 pripravljeno')).toBeTruthy();
  for(const title of ['Hrana in hidracija','Prva pomoč','Vreme — predlogi UI','Postanki ob poti — predlogi UI']) expect(screen.queryByRole('button',{name:title})).toBeNull();
  expect(screen.queryByRole('header',{name:'Opozorila UI'})).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Nasveti za pripravo'}));
  expect(screen.getByText('• Pred odhodom preverite načrt.')).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(1);
});


test('M2A A2/A5: repeated tabs keep one map instance and hidden sessions exclude touches/accessibility', async () => {
  await renderPlanner(); await choosePoints();
  const mapInstance = screen.getByTestId('native-map');
  for (let i = 0; i < 3; i++) await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
  expect(screen.getByTestId('native-map')).toBe(mapInstance);
  await fireEvent.press(screen.getByRole('tab', {name:'Domov'}));
  const hidden = screen.getByTestId('planner-screen', {includeHiddenElements:true});
  expect(hidden).toHaveStyle({display:'none'});
  expect(hidden.props.pointerEvents).toBe('none');
  expect(hidden.props.accessibilityElementsHidden).toBe(true);
  expect(hidden.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(screen.queryByLabelText('Datum pohoda (LLLL-MM-DD)')).toBeNull();
  await fireEvent.press(screen.getByRole('tab', {name:'Načrtuj pot'}));
  expect(screen.getByTestId('native-map')).toBe(mapInstance);
  const active = screen.getByTestId('planner-screen');
  expect(active.props.pointerEvents).toBe('auto');
  expect(active.props.accessibilityElementsHidden).toBe(false);
  expect(active.props.importantForAccessibility).toBe('auto');
  expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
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
  expect(prepare).not.toHaveBeenCalled();
});

test('M2B B3/B5: browsing Details and saving a shared favorite preserve Home search and the complete preparation session', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
  const mapInstance = retainedPlanner().getByTestId('native-map',{includeHiddenElements:true});
  const previousDate = retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)',{includeHiddenElements:true}).props.value;
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'),'storzic');
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  expect(screen.getByTestId('route-details-screen')).toBeTruthy();
  expect(screen.getByRole('tab',{name:'Domov'})).toBeSelected();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('button',{name:'Odpri AI pripravo'})).toBeNull();
  expect(screen.queryByTestId('native-map')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}));
  expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'}));
  expect(screen.getByLabelText('Išči pohodniške poti')).toHaveDisplayValue('storzic');
  expect(screen.getAllByRole('button',{name:/^Podrobnosti:/})).toHaveLength(1);
  expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
  expect(screen.getByTestId('native-map')).not.toBe(mapInstance); // Native map remounts; session and markers are checked below.
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue(previousDate);
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  await enterPreparation();
  expect(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(true);
  expect(request).toHaveBeenCalledTimes(1); expect(prepare).toHaveBeenCalledTimes(1);
});

test('M2B B3: pending planning completes while browsing Details without replacement or another request', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await mountReady(); await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(plan));
  expect(screen.getByTestId('route-details-screen')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Odpri AI pripravo'})).toBeNull();
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([{latitude:46,longitude:14},{latitude:47,longitude:15}]);
  expect(request).toHaveBeenCalledTimes(1); expect(prepare).not.toHaveBeenCalled();
});

test('M2B B4: replacement requires confirmation, Cancel retains plan and Confirm preserves date while invalidating old preparation', async () => {
  await interactiveScreen();
  const previousDate = retainedPlanner().getByLabelText('Datum pohoda (LLLL-MM-DD)',{includeHiddenElements:true}).props.value;
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Piramida (Maribor)'}));
  const alert = jest.spyOn(ReactNative.Alert,'alert');
  try {
    await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
    expect(alert).toHaveBeenCalledTimes(1);
    const cancel = alert.mock.calls[0]![2]!.find(button => button.text === 'Prekliči')!;
    expect(cancel.style).toBe('cancel');
    // Native Cancel dismisses the dialog without a mutation callback.
    expect(screen.getByTestId('route-details-screen')).toBeTruthy();
    expect(retainedPlanner().getByLabelText('Razdalja: 4,3 km',{includeHiddenElements:true})).toBeTruthy();
    expect(screen.getByTestId('preparation-screen',{includeHiddenElements:true})).toBeTruthy();
    await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
    const replace = alert.mock.calls[1]![2]!.find(button => button.text === 'Zamenjaj izbiro')!;
    await act(async () => {replace.onPress!(); replace.onPress!();});
    expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([
      {latitude:46.564,longitude:15.6481},{latitude:46.5680831,longitude:15.6523331},
    ]);
    expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue(previousDate);
    expect(screen.queryByTestId('route-line')).toBeNull();
    expect(screen.queryByTestId('preparation-screen',{includeHiddenElements:true})).toBeNull();
    expect(request).toHaveBeenCalledTimes(1); expect(prepare).toHaveBeenCalledTimes(1);
  } finally {alert.mockRestore();}
});

test('M2B B4: unsupported presets explain manual planning while retaining existing plan, inputs and preparation', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
  const mapInstance = retainedPlanner().getByTestId('native-map',{includeHiddenElements:true});
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Ojstrica'}));
  await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
  expect(screen.getByText('Ročno načrtovanje: Ojstrica')).toBeTruthy();
  expect(screen.getByText(/Za ta predlog ni preverjenih koordinat/)).toBeTruthy();
  expect(screen.getByTestId('native-map')).not.toBe(mapInstance); // Native map remounts; session and markers are checked below.
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([{latitude:46,longitude:14},{latitude:47,longitude:15}]);
  await enterPreparation(); expect(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(true);
  expect(request).toHaveBeenCalledTimes(1); expect(prepare).toHaveBeenCalledTimes(1);
});

test('M2B B4/B5/B6: matching preset resumes plan/preparation and direct Details AI Back returns to Planner', async () => {
  prepare.mockImplementationOnce(async (_url,input) => interactiveResult(input));
  request.mockResolvedValueOnce(plan);
  await render(<App />);
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
  await fireEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await enterPreparation(); await generate();
  await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  await fireEvent.press(screen.getByRole('button',{name:'Vreme in priprava'}));
  expect(screen.getByRole('button',{name:'Odpri AI pripravo'})).toBeEnabled();
  const alert = jest.spyOn(ReactNative.Alert,'alert');
  try {
    await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
    expect(alert).not.toHaveBeenCalled(); expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
    await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
    expect(screen.getByRole('button',{name:'Vreme in priprava'}).props.accessibilityState.expanded).toBe(true);
    await fireEvent.press(screen.getByRole('button',{name:'Odpri AI pripravo'}));
    expect(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByRole('button',{name:'Nazaj na načrt poti'}));
    expect(screen.getByTestId('planner-screen')).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(1); expect(prepare).toHaveBeenCalledTimes(1);
  } finally {alert.mockRestore();}
});

test('M2B B6: hardware Back reverses Home -> Details -> Planner and delegates at Home', async () => {
  const handlers: Array<Parameters<typeof ReactNative.BackHandler.addEventListener>[1]> = [];
  const subscription = jest.spyOn(ReactNative.BackHandler,'addEventListener').mockImplementation((_event,callback) => {handlers.push(callback); return {remove:jest.fn()};});
  const back = async () => act(async () => handlers[0]!({type:'hardwareBackPress',timeStamp:Date.now()}));
  try {
    await render(<App />);
    await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
    await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
    await back(); expect(screen.getByTestId('route-details-screen')).toBeTruthy();
    await back(); expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(handlers[0]!({type:'hardwareBackPress',timeStamp:Date.now()})).toBe(false);
    expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
  } finally {subscription.mockRestore();}
});

test('M2B B4: a delayed replacement callback cannot overwrite inputs after leaving Details', async () => {
  await renderPlanner(); await choosePoints();
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
  const alert = jest.spyOn(ReactNative.Alert,'alert');
  try {
    await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
    const replace = alert.mock.calls[0]![2]!.find(button => button.text === 'Zamenjaj izbiro')!;
    await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
    await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
    await act(async () => replace.onPress!());
    expect(screen.getAllByTestId('marker').map(item => item.props.coordinate)).toEqual([{latitude:46,longitude:14},{latitude:47,longitude:15}]);
    expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue('2028-02-29');
    expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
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
    expect(request).not.toHaveBeenCalled(); expect(prepare).not.toHaveBeenCalled();
  } finally {write.mockRestore();}
});

test('M2B B3: preparation can finish while viewing another published Details without abort or automatic regeneration', async () => {
  const pending = pendingPreparation(); prepare.mockReturnValueOnce(pending.promise);
  await plannedScreen(); await generate();
  const input = prepare.mock.calls[0]![1]; const signal = prepare.mock.calls[0]![2];
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Ojstrica'}));
  expect(signal?.aborted).toBe(false);
  await act(async () => pending.resolve(preparationResult(input)));
  expect(screen.getByRole('header',{name:'Ojstrica'})).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Odpri AI pripravo'})).toBeNull();
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'})); await enterPreparation();
  expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
  expect(signal?.aborted).toBe(false); expect(request).toHaveBeenCalledTimes(1); expect(prepare).toHaveBeenCalledTimes(1);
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
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
  expect(fit).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('native-map'),'mapReady'); // Remounted native boundary becomes ready before layout.
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
  expect(fit).toHaveBeenCalledTimes(1);
  const coordinates=screen.getByTestId('route-line').props.coordinates;
  expect(fit).toHaveBeenLastCalledWith(coordinates,expect.anything());
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
  await fireEvent(screen.getByTestId('native-map'),'mapReady'); // Remounted native boundary becomes ready before layout.
  await fireEvent(screen.getByTestId('native-map'),'layout',{nativeEvent:{layout:{width:390,height:300}}});
  expect(fit).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(1); expect(prepare).not.toHaveBeenCalled();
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
    await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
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
    expect(screen.getByLabelText('Ocena časa ORS: 11 h 43 min')).toBeTruthy();
    expect(screen.getByLabelText('Vzpon: 3.384 m')).toBeTruthy();
    expect(fit).toHaveBeenLastCalledWith([{latitude:46.564,longitude:15.6481},{latitude:46.8,longitude:15.2},{latitude:46.5680831,longitude:15.6523331}],expect.anything());
    expect(prepare).not.toHaveBeenCalled();
  } finally {alert.mockRestore();}
});


test('M3C online list/details navigation preserves a completed plan, map, preparation checklist and favorites', async () => {
  const spy = jest.spyOn(catalogueRemote, 'remoteCatalogue').mockReturnValue({
    list: async () => [...homeRoutes], search: async () => [...homeRoutes],
    details: async id => resolveRouteDetails(id)!, stream: async function* () {yield* homeRoutes;},
  });
  try {
    await interactiveScreen();
    await fireEvent.press(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}));
    const mapInstance=retainedPlanner().getByTestId('native-map',{includeHiddenElements:true});
    await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
    await fireEvent.press(screen.getAllByRole('button',{name:/^Prikaži vse:/})[0]!);
    await fireEvent.press(screen.getByRole('button',{name:'Poti s spleta'}));
    await fireEvent.press(screen.getByRole('button',{name:'Naloži poti'}));
    await waitFor(() => expect(screen.getByRole('button',{name:'Podrobnosti: Storžič'})).toBeTruthy());
    await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti: Storžič'}));
    await waitFor(() => expect(screen.getByTestId('route-details-scroll')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}));
    await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'}));
    expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
    await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
    expect(screen.getByTestId('native-map')).not.toBe(mapInstance); // Native map remounts; session and markers are checked below.
    expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
    await enterPreparation();
    expect(screen.getByRole('checkbox',{name:'Voda (1,5 l)'}).props.accessibilityState.checked).toBe(true);
    expect(request).toHaveBeenCalledTimes(1); expect(prepare).toHaveBeenCalledTimes(1);
  } finally {spy.mockRestore();}
});
