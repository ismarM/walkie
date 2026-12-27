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
import { homeRoutes, verifiedTrail } from '@walkie/shared';
import { resolveRouteDetails } from '../src/route-details';
import React from 'react';
import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { File, Paths } from 'expo-file-system';
import { PlanClientError, requestPlan } from '../src/api';
import type { HikePlanResponse } from '@walkie/shared';
import { answer, figures, leaveDetails, map, markers, newRoute, openHome, openNewRoute, openPoint, openRemoteCatalogue, panel, pointNames, settle, tapMap, useFakeClock, wait } from './new-route-actions';
import { nativeMap } from './native-map-mock';
import { confirmSchedule, openSchedule } from './preparation-actions';
import App from '../App';
import { favoriteStorage } from '../src/favorite-storage';
import * as ReactNative from 'react-native';

// Mock only the native map boundary. Screen state, controls and effects are real.
jest.mock('react-native-maps', () => jest.requireActual<typeof import('./native-map-mock')>('./native-map-mock').nativeMapModule);
jest.mock('../src/api', () => ({
  PlanClientError: jest.requireActual<typeof import('../src/api')>('../src/api').PlanClientError,
  PlanCancelledError: jest.requireActual<typeof import('../src/api')>('../src/api').PlanCancelledError,
  requestRoutePreview: jest.fn(async () => {throw new Error('preview offline');}),
  requestPlan: jest.fn(),
  // F5: the forecast endpoint answers like the server (zones resolved from coordinates, schedule/weather from the request).
  requestForecast: jest.fn(async (_url: string, input: any) => jest.requireActual<typeof import('./preparation-fixtures')>('./preparation-fixtures').forecastFixture(input)),
}));
const request = jest.mocked(requestPlan);
const {fit} = nativeMap;
const plan: HikePlanResponse = {
  route:{distanceMeters:4321,durationSeconds:6789,elevationGainMeters:null,geometry:{type:'LineString',coordinates:[[14,46],[14.2,46.4],[15,47]]}},
  weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[],
};
const oldUrl = process.env.EXPO_PUBLIC_API_URL;
useFakeClock();
beforeEach(() => {
  request.mockReset(); nativeMap.automatic = true;
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
  const favorites = new File(Paths.document, 'walkie-favorites-v1.json');
  if (favorites.exists) favorites.delete();
});
afterEach(() => { if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl; });

// UI6: "Nova pot" is the one planning screen and calculates by itself. Each scenario of the old Planner that still applies is kept under its old name.
const START = {latitude: 46, longitude: 14}, END = {latitude: 47, longitude: 15}, LINE = [START, {latitude: 46.4, longitude: 14.2}, END];
const PIRAMIDA = [{latitude: 46.564, longitude: 15.6481}, {latitude: 46.5680831, longitude: 15.6523331}];
const FIGURES = '4,3 km, ≈ 1 h 53 min. O izračunu';
const nextButton = () => newRoute().getByRole('button', {name: 'Naprej'});
const line = () => newRoute().getByTestId('route-line').props;
async function choosePoints() { await tapMap(START); await tapMap(END); }
/** Like the server: one leg per pair of points as soon as there is a point in between. */
const answerFor = async (_url: string, {via = []}: {via?: unknown[]}): Promise<HikePlanResponse> => via.length === 0 ? plan : {...plan, route: {...plan.route,
  legs: [{distanceMeters: 2000, durationSeconds: 3000, startIndex: 0, endIndex: 1}, {distanceMeters: 2321, durationSeconds: 3789, startIndex: 1, endIndex: 2}]}};
async function calculatedRoute() {
  request.mockImplementation(answerFor);
  await render(<App />);
  await openNewRoute(); await choosePoints(); await settle();
  expect(figures()).toBe(FIGURES);
}
async function enterPreparation() { await fireEvent.press(nextButton()); }
async function interactiveScreen() { await calculatedRoute(); await enterPreparation(); }
const backToRoute = () => fireEvent.press(within(screen.getByTestId('create-preparation-screen')).getByRole('button', {name: 'Nazaj'}));
async function planFromDetails(name: string) {
  await openHome();
  await fireEvent.press(screen.getByRole('button', {name: `Podrobnosti: ${name}`}));
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'}));
}
function deferred() {
  let resolve!: (value: HikePlanResponse) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<HikePlanResponse>((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}
function hardwareBack() {
  const handlers: Array<Parameters<typeof ReactNative.BackHandler.addEventListener>[1]> = [], remove = jest.fn();
  const subscription = jest.spyOn(ReactNative.BackHandler, 'addEventListener').mockImplementation((_event, callback) => { handlers.push(callback); return {remove}; });
  return {handlers, remove, restore: () => subscription.mockRestore(),
    press: async (handler = handlers[0]!) => { let handled: unknown; await act(async () => { handled = handler({type: 'hardwareBackPress', timeStamp: Date.now()}); }); return handled; }};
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


// F5R: a route of 6789 s with no ascent and no departure gets the seven base checklist items (UI2 adds "Zemljevid"), with no AI request.
const WATER = 'Voda: okoli 1 L';
const WATER_REASON = 'Groba ocena: ≈ 1 h 53 min hoje × 0,5 L na uro, najmanj 1 L.';
const FIRST_AID = 'Prva pomoč', FIRST_AID_DETAIL = 'Osnovna prva pomoč (obliži, povoj, osebna zdravila)';

test('Home H1: starts with routes, no hidden map mount and no automatic network requests', async () => {
  await render(<App />);
  expect(screen.getByTestId('home-screen')).toBeTruthy();
  expect(screen.getByRole('tab', {name:'Domov'})).toBeSelected();
  expect(screen.queryByTestId('native-map', {includeHiddenElements:true})).toBeNull();
  expect(screen.queryByTestId('preparation-screen', {includeHiddenElements:true})).toBeNull();
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(4);
  expect(request).not.toHaveBeenCalled();
});

test('Home H4, UI6 AC1/AC2: a route with sourced points opens "Nova pot" with them and calculates once by itself', async () => {
  request.mockResolvedValueOnce(plan);
  await render(<App />);
  await planFromDetails('Piramida (Maribor)');
  expect(markers()).toEqual(PIRAMIDA);
  expect(pointNames()).toEqual(['1. Izhodišče', '2. Cilj']);
  expect(newRoute().getByText(/Lahko se razlikuje od objavljenega opisa/)).toBeTruthy();
  expect(nextButton()).toBeDisabled();
  expect(request).not.toHaveBeenCalled();
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]!.slice(0, 2)).toEqual(['https://test.trycloudflare.com', {start: PIRAMIDA[0], end: PIRAMIDA[1], date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)}]);
  expect(figures()).toBe(FIGURES);
  expect(nextButton()).toBeEnabled();
});

test('Home H4, UI6 AC12: a route without coordinates opens an empty map that says why and never fabricates points', async () => {
  await render(<App />);
  await planFromDetails('Ojstrica');
  expect(newRoute().getByText('Ojstrica: točnega izhodišča ne poznamo. Začetek in cilj izberi na zemljevidu.')).toBeTruthy();
  expect(markers()).toHaveLength(0);
  expect(newRoute().queryByRole('button', {name: 'Naprej'})).toBeNull();
  await settle();
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(plan);
  await choosePoints(); await settle();
  expect(request).toHaveBeenCalledTimes(1);
  expect(nextButton()).toBeEnabled();
});

test('Phase 1C, UI6 AC12: the calculation never claims the published approach is loaded; its limits and sources are one tap away', async () => {
  // Synthetic response: preserves the reported distinction without claiming a live route replay.
  request.mockResolvedValueOnce({...plan, route: {...plan.route, distanceMeters: 2400, durationSeconds: 4020, elevationGainMeters: 1016}});
  await render(<App />);
  await planFromDetails('Piramida (Maribor)'); await settle();
  expect(figures()).toBe('2,4 km, ↑ 1.016 m, ≈ 1 h 7 min. O izračunu');
  expect(newRoute().getByText('Ocena')).toBeTruthy();
  expect(newRoute().queryByText('≈ 15–30 min')).toBeNull();   // the published time stays in Details
  expect(newRoute().getByText('Pot: openrouteservice, © OpenStreetMap')).toBeTruthy();
  expect(line().coordinates).toEqual(LINE);
  await fireEvent.press(newRoute().getByTestId('route-figures'));
  const about = within(screen.getByTestId('about-sheet'));
  expect(about.getByText(/Čas ORS je ocena usmerjevalnika in je lahko/)).toBeTruthy();
  expect(about.getByText(/Vzpon je višinska ocena ORS za izračunano traso/)).toBeTruthy();
  expect(about.getByText('Načrt je informativen. Pred odhodom preveri stanje poti in lokalne razmere.')).toBeTruthy();
  expect(about.getByRole('link')).toHaveTextContent('Izračun poti: © openrouteservice.org by HeiGIT | Podatki zemljevida © OpenStreetMap contributors');
  await fireEvent.press(about.getByRole('button', {name: 'Zapri'}));
  // Any other point ends the link to the published route.
  await tapMap({latitude: 46.4, longitude: 14.5});
  expect(newRoute().queryByText(/Lahko se razlikuje od objavljenega opisa/)).toBeNull();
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

test('Home H5: returning Home preserves the route, camera, preparation preferences/checklist and disclosure', async () => {
  await interactiveScreen();
  await setAvailableTime('180');
  await fireEvent.press(screen.getByRole('checkbox', {name: WATER}));
  await fireEvent.press(screen.getByRole('button', {name: `Zakaj: ${WATER}`}));
  const fits = fit.mock.calls.length;
  await openHome();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByTestId('native-map')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Vse poti'}));
  await fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'), 'maribor');
  await openNewRoute();
  expect(figures()).toBe(FIGURES);
  expect(fit.mock.calls.length - fits).toBeLessThanOrEqual(1);   // only if the line is not in view on the remounted map
  expect(line().coordinates).toEqual(LINE);
  await enterPreparation();
  expect(screen.getByRole('checkbox', {name: WATER}).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', {name: `Zakaj: ${WATER}`}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText(WATER_REASON)).toBeTruthy();
  expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');
  expect(await availableTime()).toBe('180');
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
});

test('Phase 1B saving a favorite and searching all routes preserve the existing route and preparation state without generation', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox', {name: WATER}));
  await fireEvent.press(screen.getByRole('button', {name: `Zakaj: ${WATER}`}));
  await openHome();
  const heart = () => screen.getByRole('button', {name: 'Dodaj med priljubljene: Lovrenška jezera'});
  await waitFor(() => expect(heart()).toBeEnabled());
  await fireEvent.press(heart());
  expect(screen.getByRole('tab', {name: 'Domov'})).toBeSelected();
  expect(screen.getByRole('button', {name: 'Odstrani iz priljubljenih: Lovrenška jezera'})).toBeSelected();
  await fireEvent.press(screen.getByRole('button', {name: 'Vse poti'}));
  await fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'), 'lovrenska');
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(1);
  await openNewRoute();
  expect(figures()).toBe(FIGURES);
  await enterPreparation();
  expect(screen.getByRole('checkbox', {name: WATER}).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', {name: `Zakaj: ${WATER}`}).props.accessibilityState.expanded).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});

test('Home H5, UI6 AC3/AC10: a running calculation can end on Home; a replaced route rejects its late answer', async () => {
  const first = deferred(); request.mockReturnValueOnce(first.promise);
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  await openHome();
  await act(async () => first.resolve(plan));
  expect(screen.getByTestId('home-screen')).toBeTruthy();
  await openNewRoute();
  expect(figures()).toBe(FIGURES);
  const obsolete = deferred(); request.mockReturnValueOnce(obsolete.promise);
  await tapMap({latitude: 45.8, longitude: 15.5}); await settle();
  expect(request).toHaveBeenCalledTimes(2);
  const alert = jest.spyOn(ReactNative.Alert, 'alert').mockImplementation(() => {});
  await planFromDetails('Piramida (Maribor)');
  await answer(alert, 'Zamenjaj'); alert.mockRestore();
  await act(async () => obsolete.resolve(plan));
  expect(newRoute().queryByTestId('route-line')).toBeNull();
  expect(newRoute().queryByTestId('route-figures')).toBeNull();
  expect(markers()).toEqual(PIRAMIDA);
});

test('UI6 AC2: a calculation waits while "Nova pot" is not on screen, and starts when the user is back', async () => {
  request.mockResolvedValue(plan);
  await render(<App />); await openNewRoute(); await choosePoints();
  await openHome(); await settle();
  expect(request).not.toHaveBeenCalled();
  await openNewRoute(); await settle();
  expect(request).toHaveBeenCalledTimes(1);
});

test('Home H5: Android Back returns from "Nova pot" without losing it, and Home leaves the OS handler alone', async () => {
  const hardware = hardwareBack();
  try {
    const app = await render(<App />);
    expect(hardware.handlers).toHaveLength(1);
    expect(await hardware.press()).toBe(false);
    await openNewRoute();
    await choosePoints();
    expect(await hardware.press()).toBe(true);
    expect(screen.getByTestId('saved-plans-screen')).toBeTruthy(); // UI1: "Nova pot" was opened from "Moje poti".
    expect(await hardware.press()).toBe(true);
    expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(screen.getByRole('tab', {name: 'Domov'})).toBeSelected();
    expect(await hardware.press()).toBe(false);
    await openNewRoute();
    expect(markers()).toEqual([START, END]);
    await app.unmount(); expect(hardware.remove).toHaveBeenCalledTimes(1);
  } finally { hardware.restore(); }
});

test('002 AC1/2, UI6 AC5/AC12: starts empty, names equal points, and permits replacement', async () => {
  request.mockResolvedValue(plan);
  await render(<App />); await openNewRoute();
  expect(panel().getByText('Kam želiš? Tapni začetek na zemljevidu ali poišči kraj.')).toBeTruthy();
  for (const name of ['Razveljavi', 'Ogled v 3D', 'Ob poti', 'Pokaži celo pot', 'Začni znova', 'Naprej']) expect(newRoute().queryByRole('button', {name})).toBeNull();
  await tapMap(START);
  expect(panel().getByText('Dodaj še cilj.')).toBeTruthy();
  await tapMap(END);
  expect(newRoute().getAllByTestId('marker').map(marker => marker.props.accessibilityLabel)).toEqual(['1. Izhodišče', '2. Cilj']);
  // The end is replaced by the place of the start: not routable, and the message says why.
  await fireEvent.press((await openPoint(2)).getByRole('button', {name: 'Zamenjaj'}));
  await fireEvent.press(within(screen.getByTestId('place-search')).getByRole('button', {name: 'Izberi na zemljevidu'}));
  expect(newRoute().getByText('Tapni novo mesto za: Cilj')).toBeTruthy();
  await tapMap(START);
  expect(markers()).toEqual([START, START]);
  expect(panel().getByText('Točki 1 in 2 sta na istem mestu. Zamenjaj ali odstrani eno od njiju.')).toBeTruthy();
  await settle();
  expect(request).not.toHaveBeenCalled(); expect(nextButton()).toBeDisabled();
  await fireEvent.press((await openPoint(2)).getByRole('button', {name: 'Zamenjaj'}));
  await fireEvent.press(within(screen.getByTestId('place-search')).getByRole('button', {name: 'Izberi na zemljevidu'}));
  await tapMap({latitude: 48, longitude: 16});
  expect((await openPoint(2)).getByText('48,00000; 16,00000')).toBeTruthy();
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
});

test('002 AC3/4/5: shows the calculation running, then displays accurate units and the full route', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await render(<App />); await openNewRoute(); await choosePoints();
  expect(panel().getByText('Računam pot …')).toBeTruthy();
  await settle(); await settle();
  expect(request).toHaveBeenCalledTimes(1);
  expect(nextButton()).toBeDisabled();
  await act(async () => pending.resolve(plan));
  expect(panel().queryByText('Računam pot …')).toBeNull();
  expect(figures()).toBe(FIGURES);   // no ascent in the answer, so none is shown
  expect(line().coordinates).toEqual(LINE);
  expect(fit).toHaveBeenCalledWith(LINE, expect.objectContaining({edgePadding: expect.objectContaining({top: expect.any(Number), bottom: expect.any(Number)})}));
  // "Pokaži celo pot" appears only when part of the route is out of view (§3.1).
  await fireEvent(map(), 'regionChangeComplete', {latitude: 46.5, longitude: 14.5, latitudeDelta: 2, longitudeDelta: 2});
  expect(newRoute().queryByRole('button', {name: 'Pokaži celo pot'})).toBeNull();
  await fireEvent(map(), 'regionChangeComplete', {latitude: 46, longitude: 14, latitudeDelta: 0.2, longitudeDelta: 0.2});
  fit.mockClear();
  await fireEvent.press(newRoute().getByRole('button', {name: 'Pokaži celo pot'}));
  expect(fit).toHaveBeenCalledTimes(1);
});

test('002 AC6, UI6 AC3: an error keeps the points, is not repeated by itself, and a retry works', async () => {
  request.mockRejectedValueOnce(new PlanClientError('Poti med izbranima točkama ni bilo mogoče najti. Poskusi z drugima točkama.')).mockResolvedValueOnce({...plan, route: {...plan.route, elevationGainMeters: 123}});
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  expect(panel().getByRole('alert')).toHaveTextContent('Poti skozi te točke ni bilo mogoče najti. Premakni točko bližje poti.');
  expect(newRoute().queryByTestId('route-line')).toBeNull();
  await wait(60_000);
  expect(request).toHaveBeenCalledTimes(1);
  expect(markers()).toEqual([START, END]);
  await fireEvent.press(panel().getByRole('button', {name: 'Poskusi znova'}));
  expect(panel().queryByRole('alert')).toBeNull();
  expect(figures()).toBe('4,3 km, ↑ 123 m, ≈ 1 h 53 min. O izračunu');
  expect(request.mock.calls[1]![1]).toEqual(expect.objectContaining({start: START, end: END}));
});

for (const result of ['resolve', 'reject'] as const) {
  test('002 AC7: ignores stale ' + result + ' after a change of points while the newer request is pending', async () => {
    const first = deferred(), second = deferred();
    request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await render(<App />); await openNewRoute(); await choosePoints(); await settle();
    await tapMap({latitude: 45.8, longitude: 15.5});
    expect((request.mock.calls[0]![4] as AbortSignal).aborted).toBe(true);
    await settle();
    await act(async () => { if (result === 'resolve') first.resolve(plan); else first.reject(new Error('Obsolete failure')); });
    expect(panel().getByText('Računam pot …')).toBeTruthy();
    expect(newRoute().queryByTestId('route-line')).toBeNull();
    expect(panel().queryByRole('alert')).toBeNull();
    await act(async () => second.resolve({...plan, route: {...plan.route, distanceMeters: 9000}}));
    expect(figures()).toMatch(/^9,0 km/);
  });
}

test('002 AC7 (F5S D4), UI6 AC4: a change keeps the earlier line dashed and nothing can use it; the new calculation replaces it', async () => {
  await calculatedRoute();
  expect(line().lineDashPattern).toBeUndefined();
  await tapMap({latitude: 45.8, longitude: 15.5});
  expect(line().lineDashPattern).toEqual([8, 8]);
  expect(nextButton()).toBeDisabled(); expect(newRoute().getByTestId('route-figures')).toBeDisabled();
  for (const name of ['Ogled v 3D', 'Ob poti']) expect(newRoute().queryByRole('button', {name})).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
  expect(line().lineDashPattern).toBeUndefined();
  expect(nextButton()).toBeEnabled();
});

test('002: missing backend configuration gives an actionable error and makes no request', async () => {
  delete process.env.EXPO_PUBLIC_API_URL;
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  expect(panel().getByRole('alert')).toHaveTextContent(/Povezava ni nastavljena pravilno/);
  expect(request).not.toHaveBeenCalled();
});

test('Phase 1 P1-B, UI6 AC13: the controls of "Nova pot" have accessible touch targets and scale with the text', async () => {
  const original = {window: ReactNative.Dimensions.get('window'), screen: ReactNative.Dimensions.get('screen')};
  const dimensions = {width: 320, height: 568, scale: 2, fontScale: 2};
  await act(async () => ReactNative.Dimensions.set({window: dimensions, screen: dimensions}));
  try {
    await calculatedRoute();
    for (const name of ['Nazaj', 'Razveljavi', 'Ogled v 3D', 'Ob poti']) expect(newRoute().getByRole('button', {name})).toHaveStyle(name === 'Nazaj' ? {width: 48, height: 48} : {minHeight: 48, minWidth: 48});
    expect(newRoute().getByRole('search')).toHaveStyle({minHeight: 48});
    for (const row of newRoute().getAllByTestId('route-point')) expect(row).toHaveStyle({minHeight: 52});
    expect(newRoute().getByTestId('drag-0', {includeHiddenElements: true})).toHaveStyle({width: 48, minHeight: 52});
    expect(panel().getByText('Izhodišče').props.allowFontScaling).not.toBe(false);
    // Points scroll in their own area; the figures and "Naprej" stay outside it.
    const list = panel().getAllByTestId('route-point')[0]!;
    let node: typeof list.parent = nextButton();
    while (node && node.type !== 'RCTScrollView') node = node.parent;
    expect(node).toBeNull();
  } finally { await act(async () => ReactNative.Dimensions.set(original)); }
});

test('Phase 1 P1-A: unexpected screen failures cannot expose technical messages', async () => {
  request.mockRejectedValueOnce(new Error('private server detail EXPO_PUBLIC_API_URL'));
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  expect(panel().getByRole('alert')).toHaveTextContent('Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.');
  expect(screen.queryByText(/private server detail/)).toBeNull();
  expect(markers()).toEqual([START, END]);
  expect(panel().getByRole('button', {name: 'Poskusi znova'})).toBeEnabled();
});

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

test('Recovery navigation opens focused preparation without a provider call and returns to the same map', async () => {
  await render(<App />); await openNewRoute(); await choosePoints();
  expect(nextButton()).toBeDisabled();
  expect(screen.queryByTestId('create-preparation-screen', {includeHiddenElements: true})).toBeNull();
  request.mockResolvedValueOnce(plan); await settle();
  const original = line().coordinates;
  await enterPreparation();
  expect(screen.getByText('Priprava na pohod')).toBeTruthy(); expect(screen.getByRole('button', {name: 'Začni pohod'})).toBeEnabled();
  expect(screen.queryByTestId('native-map')).toBeNull();
  expect(await availableTime()).toBe('');
  expect(screen.getAllByLabelText('Razdalja: 4,3 km')).toHaveLength(1);
  // A route without points in between can get them, so the sheet says how (UI2 §3.3).
  await fireEvent.press(screen.getByRole('button', {name: 'Dodaj odmor'}));
  expect(within(screen.getByTestId('breaks-sheet')).getByText(/Pot nima vmesnih točk/)).toBeTruthy();
  await fireEvent.press(within(screen.getByTestId('breaks-sheet')).getByRole('button', {name: 'Zapri'}));
  await backToRoute();
  expect(line().coordinates).toEqual(original);
  expect(screen.queryByRole('button', {name: 'Izberi dan in uro'})).toBeNull();
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
});

test('Recovery back/forward preserves seven-item checklist, reasons, preferences and disclosures with no regeneration', async () => {
  await interactiveScreen();
  await setAvailableTime('180');
  expect(screen.getAllByRole('checkbox')).toHaveLength(7);
  for (const name of ['Pohodni čevlji', WATER, FIRST_AID]) await fireEvent.press(screen.getByRole('checkbox', {name}));
  await fireEvent.press(screen.getByRole('button', {name: `Zakaj: ${FIRST_AID}`}));
  await fireEvent.press(screen.getByRole('button', {name: 'Viri in omejitve'}));
  expect(screen.getByTestId('packed-count')).toHaveTextContent('3/7');
  await backToRoute();
  expect(figures()).toBe(FIGURES);
  expect(markers()).toHaveLength(2);
  expect(screen.queryByRole('checkbox')).toBeNull();
  await enterPreparation();
  expect(screen.getByTestId('packed-count')).toHaveTextContent('3/7');
  expect(screen.getByText('Osnovna oprema za vsak pohod.')).toBeTruthy(); expect(screen.getByText(FIRST_AID_DETAIL)).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Viri in omejitve'}).props.accessibilityState.expanded).toBe(true);
  expect(await availableTime()).toBe('180');
  expect(request).toHaveBeenCalledTimes(1);
});

test('Recovery Android Back returns to "Nova pot" without resetting preparation', async () => {
  const hardware = hardwareBack();
  try {
    await interactiveScreen(); await fireEvent.press(screen.getByRole('checkbox', {name: WATER}));
    expect(await hardware.press(hardware.handlers.at(-1))).toBe(true);
    expect(map()).toBeTruthy();
    expect(hardware.handlers).toHaveLength(1); // Container listener survives screen changes.
    await enterPreparation(); expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');
  } finally { hardware.restore(); }
});

// F5R persistent progress: ticks belong to the hike, so changing its points keeps them; a different route or plan starts empty (PackingProgress.ui).
test('Recovery editing the route after back removes preparation until it is calculated again; the same hike keeps its packing progress', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox', {name: WATER})); expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7');
  await backToRoute(); await tapMap({latitude: 45.8, longitude: 15.5});
  expect(screen.queryByTestId('create-preparation-screen', {includeHiddenElements: true})).toBeNull();
  expect(nextButton()).toBeDisabled();
  await settle(); await enterPreparation();
  expect(screen.getByTestId('packed-count')).toHaveTextContent('1/7'); expect(screen.getByRole('checkbox', {name: WATER})).toBeChecked();
  expect(await availableTime()).toBe('');
  expect(request).toHaveBeenCalledTimes(2);
});

test('M2A A2/A5, UI6 AC13: the map is released while "Nova pot" is hidden, and the hidden screen excludes touches/accessibility', async () => {
  await render(<App />); await openNewRoute(); await choosePoints();
  expect(screen.getAllByTestId('native-map')).toHaveLength(1);
  expect(screen.queryByRole('tab')).toBeNull();   // UI6 §3.1: no tab bar here
  await openHome();
  expect(screen.queryByTestId('native-map', {includeHiddenElements: true})).toBeNull();
  const hidden = screen.getByTestId('new-route-screen', {includeHiddenElements: true});
  expect(hidden).toHaveStyle({display: 'none'});
  expect(hidden.props.pointerEvents).toBe('none');
  expect(hidden.props.accessibilityElementsHidden).toBe(true);
  expect(hidden.props.importantForAccessibility).toBe('no-hide-descendants');
  await openNewRoute();
  const active = screen.getByTestId('new-route-screen');
  expect(active.props.pointerEvents).toBe('auto');
  expect(active.props.accessibilityElementsHidden).toBe(false);
  expect(active.props.importantForAccessibility).toBe('auto');
  expect(markers()).toEqual([START, END]);
  expect(request).not.toHaveBeenCalled();
});

test('M2B B3/B5: browsing Details and saving a shared favorite preserve the search and the complete preparation session', async () => {
  await interactiveScreen();
  await fireEvent.press(screen.getByRole('checkbox', {name: WATER}));
  await openHome();
  await fireEvent.press(screen.getByRole('button', {name: 'Vse poti'}));
  await fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'), 'storzic');
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Storžič'}));
  expect(screen.getByTestId('route-details-screen')).toBeTruthy();
  expect(screen.queryByRole('tab')).toBeNull(); // UI5 §3.1: "Načrtuj pohod" is the bottom bar here.
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Odpri pripravo'})).toBeNull();
  // F6: Storžič Details shows its bundled verified trail; the map of "Nova pot" is not rendered alongside it.
  expect(screen.getAllByTestId('native-map').map(node => node.props.accessibilityLabel)).toEqual(['Zemljevid poti']);
  await fireEvent.press(screen.getByRole('button', {name: 'Dodaj med priljubljene: Storžič'}));
  expect(screen.getByRole('button', {name: 'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  await leaveDetails();
  expect(screen.getByLabelText('Išči pot, vrh ali kraj')).toHaveDisplayValue('storzic');
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(1);
  expect(screen.getByRole('button', {name: 'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  await openNewRoute();
  expect(figures()).toBe(FIGURES);
  await enterPreparation();
  expect(screen.getByRole('checkbox', {name: WATER}).props.accessibilityState.checked).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});

test('M2B B3: a running calculation completes while browsing Details without replacement or another request', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  await openHome();
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Storžič'}));
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(plan));
  expect(screen.getByTestId('route-details-screen')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Odpri pripravo'})).toBeNull();
  await openNewRoute(); await settle();
  expect(figures()).toBe(FIGURES);
  expect(markers()).toEqual([START, END]);
  expect(request).toHaveBeenCalledTimes(1);
});

for (const [name, after] of [['Piramida (Maribor)', PIRAMIDA], ['Ojstrica', []]] as const) {
  test(`M2B B4, UI6 AC10: "Načrtuj pohod" on ${name} asks before it replaces unfinished work; "Prekliči" keeps the route and preparation`, async () => {
    await interactiveScreen();
    await fireEvent.press(screen.getByRole('checkbox', {name: WATER}));
    const alert = jest.spyOn(ReactNative.Alert, 'alert').mockImplementation(() => {});
    try {
      await planFromDetails(name);
      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert.mock.calls[0]![0]).toBe('Zamenjam nedokončano pot?');
      const cancel = alert.mock.calls[0]![2]!.find(button => button.text === 'Prekliči')!;
      expect(cancel.style).toBe('cancel'); expect(cancel.onPress).toBeUndefined();
      expect(screen.getByTestId('route-details-screen')).toBeTruthy();
      await openNewRoute();
      expect(markers()).toEqual([START, END]); expect(figures()).toBe(FIGURES);
      await enterPreparation(); expect(screen.getByRole('checkbox', {name: WATER})).toBeChecked();
      await planFromDetails(name);
      const replace = alert.mock.calls[1]![2]!.find(button => button.text === 'Zamenjaj')!;
      await act(async () => { replace.onPress!(); replace.onPress!(); });
      expect(markers()).toEqual(after);
      expect(newRoute().queryByTestId('route-line')).toBeNull();
      expect(newRoute().queryByRole('button', {name: 'Razveljavi'})).toBeNull();
      expect(screen.queryByTestId('create-preparation-screen', {includeHiddenElements: true})).toBeNull();
      expect(request).toHaveBeenCalledTimes(1);
    } finally { alert.mockRestore(); }
  });
}

test('M2B B4/B5/B6: a route with sourced points resumes its calculation and preparation from Details without a question or a new request', async () => {
  request.mockResolvedValueOnce(plan);
  await render(<App />);
  await planFromDetails('Piramida (Maribor)'); await settle();
  await enterPreparation();
  await fireEvent.press(screen.getByRole('checkbox', {name: WATER}));
  const alert = jest.spyOn(ReactNative.Alert, 'alert').mockImplementation(() => {});
  try {
    await planFromDetails('Piramida (Maribor)');
    expect(alert).not.toHaveBeenCalled(); expect(figures()).toBe(FIGURES);
    await enterPreparation();
    expect(screen.getByRole('checkbox', {name: WATER}).props.accessibilityState.checked).toBe(true);
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
  } finally { alert.mockRestore(); }
});

test('UI5 AC4: "Načrtuj pohod" on a verified trail opens "Priprava" on that line with no route request, keeps "Nova pot", and Back returns to Details', async () => {
  await interactiveScreen();   // an unrelated unfinished route exists
  const alert = jest.spyOn(ReactNative.Alert, 'alert').mockImplementation(() => {});
  try {
    for (const [name, values] of [['Storžič', ['3,5 km', '2 h 45 min']], ['Lovrenška jezera', ['10,2 km', '4 h 10 min']]] as const) {
      await openHome();
      await fireEvent.press(screen.getByRole('button', {name: `Podrobnosti: ${name}`}));
      for (const value of values) expect(within(screen.getByTestId('details-figures')).getByText(new RegExp(value))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'}));
      const prepared = within(screen.getByTestId('trail-preparation-screen'));
      expect(await prepared.findByText('Preverjena trasa')).toBeTruthy();
      expect(prepared.queryByText('Nepregledano')).toBeNull();
      expect(prepared.getByTestId('walking-time')).toHaveTextContent(new RegExp(values[1]));
      await fireEvent.press(prepared.getByRole('button', {name: 'Nazaj'}));
      expect(screen.getByTestId('route-details-screen')).toBeTruthy();
      await leaveDetails();
    }
    expect(alert).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);   // only the calculation of "Nova pot"
    await openNewRoute(); expect(figures()).toBe(FIGURES);
  } finally { alert.mockRestore(); }
});

test('UI6 §5/AC10: "Spremeni potek" on a verified trail opens its points in "Nova pot", and asks before it replaces unfinished work', async () => {
  await interactiveScreen();   // unfinished work of the user
  const alert = jest.spyOn(ReactNative.Alert, 'alert').mockImplementation(() => {});
  try {
    await openHome();
    await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Storžič'}));
    await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'}));
    const prepared = within(screen.getByTestId('trail-preparation-screen'));
    await fireEvent.press(await prepared.findByRole('button', {name: 'Spremeni potek'}));
    expect(alert.mock.calls.at(-1)![0]).toBe('Spremenim potek?');
    await answer(alert, 'Nadaljuj');
    expect(alert.mock.calls.at(-1)![0]).toBe('Zamenjam nedokončano pot?');
    expect(screen.queryByTestId('new-route-screen')).toBeNull();
    await answer(alert, 'Zamenjaj');
    const line = verifiedTrail('storzic')!.geometry.coordinates;
    const six = (value: number) => Math.round(value * 1e6) / 1e6;   // a trail plan keeps six decimals (about 10 cm)
    const ends = [line[0]!, line.at(-1)!].map(([longitude, latitude]) => ({longitude: six(longitude), latitude: six(latitude)}));
    expect(markers()).toEqual(ends);
    // It is an ordinary route now: calculated once, with no link to the trail.
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]![1]).toMatchObject({start: ends[0], end: ends[1]});
  } finally { alert.mockRestore(); }
});

test('M2B B6: hardware Back reverses Home -> Details -> "Nova pot" and delegates at Home', async () => {
  const hardware = hardwareBack();
  try {
    await render(<App />);
    await planFromDetails('Piramida (Maribor)');
    await hardware.press(); expect(screen.getByTestId('route-details-screen')).toBeTruthy();
    await hardware.press(); expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(await hardware.press()).toBe(false);
    expect(request).not.toHaveBeenCalled();
  } finally { hardware.restore(); }
});

test('M2B B4: a delayed replacement callback cannot overwrite work changed since the question', async () => {
  await render(<App />); await openNewRoute(); await choosePoints();
  const alert = jest.spyOn(ReactNative.Alert, 'alert').mockImplementation(() => {});
  try {
    await planFromDetails('Piramida (Maribor)');
    const replace = alert.mock.calls[0]![2]!.find(button => button.text === 'Zamenjaj')!;
    await openNewRoute();
    await tapMap({latitude: 45.8, longitude: 15.5});
    await act(async () => replace.onPress!());
    expect(markers()).toEqual([START, END, {latitude: 45.8, longitude: 15.5}]);
    expect(request).not.toHaveBeenCalled();
  } finally { alert.mockRestore(); }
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

test('002 AC4, M2C C1: the camera waits for a ready map with a visible size', async () => {
  nativeMap.automatic = false;
  request.mockResolvedValueOnce(plan);
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  const layout = (width: number, height: number) => fireEvent(map(), 'layout', {nativeEvent: {layout: {width, height}}});
  expect(newRoute().getByTestId('route-line')).toBeTruthy();
  await fireEvent(map(), 'mapReady');
  expect(fit).not.toHaveBeenCalled();
  await layout(0, 0);
  expect(fit).not.toHaveBeenCalled();
  await layout(390, 300);
  expect(fit).toHaveBeenCalledTimes(1);
  expect(fit).toHaveBeenCalledWith(LINE, expect.anything());
});

test('M2C C1: a result that arrives while hidden is shown on return; another return keeps the camera', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  await openHome();
  fit.mockClear(); await act(async () => pending.resolve(plan));
  expect(fit).not.toHaveBeenCalled();
  await openNewRoute();
  expect(fit).toHaveBeenCalledTimes(1);
  expect(fit).toHaveBeenLastCalledWith(LINE, expect.anything());
  // What the native map reports after that movement: the whole line is in view.
  await fireEvent(map(), 'regionChangeComplete', {latitude: 46.5, longitude: 14.5, latitudeDelta: 1.4, longitudeDelta: 1.4});
  await openHome(); await openNewRoute();
  expect(fit).toHaveBeenCalledTimes(1);
  expect(map().props.initialRegion).toMatchObject({latitude: 46.5, longitude: 14.5});
  expect(request).toHaveBeenCalledTimes(1);
});

test('M2C C1: different short/long provider results remain tied to explicit selections across Cancel and Replace', async () => {
  // Synthetic replay of reported rounded metrics, not evidence of either real itinerary.
  const short = {...plan, route: {...plan.route, distanceMeters: 10400, durationSeconds: 7440, elevationGainMeters: 1162}};
  const long = {...plan, route: {...plan.route, distanceMeters: 58600, durationSeconds: 42180, elevationGainMeters: 3384,
    geometry: {type: 'LineString' as const, coordinates: [[15.6481, 46.564], [15.2, 46.8], [15.6523331, 46.5680831]] as [number, number][]}}};
  request.mockResolvedValueOnce(short).mockResolvedValueOnce(long);
  await render(<App />); await openNewRoute(); await choosePoints(); await settle();
  expect(figures()).toMatch(/^10,4 km/);
  const alert = jest.spyOn(ReactNative.Alert, 'alert').mockImplementation(() => {});
  try {
    await planFromDetails('Piramida (Maribor)');
    await openNewRoute(); expect(figures()).toMatch(/^10,4 km/);
    await planFromDetails('Piramida (Maribor)');
    await answer(alert, 'Zamenjaj');
    expect(newRoute().queryByTestId('route-line')).toBeNull();
    expect(newRoute().queryByTestId('route-figures')).toBeNull();
    await settle();
    expect(request.mock.calls[1]![1]).toEqual(expect.objectContaining({start: PIRAMIDA[0], end: PIRAMIDA[1]}));
    expect(figures()).toBe('58,6 km, ↑ 3.384 m, ≈ 11 h 43 min. O izračunu');
    expect(fit).toHaveBeenLastCalledWith([PIRAMIDA[0], {latitude: 46.8, longitude: 15.2}, PIRAMIDA[1]], expect.anything());
  } finally { alert.mockRestore(); }
});

test('M3C online list/details navigation preserves a completed route, preparation checklist and favorites', async () => {
  const spy = jest.spyOn(catalogueRemote, 'remoteCatalogue').mockReturnValue({
    list: async () => [...homeRoutes], search: async () => [...homeRoutes],
    details: async id => resolveRouteDetails(id)!, stream: async function* () {yield* homeRoutes;},
  });
  try {
    await interactiveScreen();
    await fireEvent.press(screen.getByRole('checkbox', {name: WATER}));
    await openRemoteCatalogue();
    await fireEvent.press(screen.getByRole('button', {name: 'Naloži poti'}));
    await waitFor(() => expect(screen.getByRole('button', {name: 'Podrobnosti: Storžič'})).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Storžič'}));
    await waitFor(() => expect(screen.getByTestId('route-details-scroll')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', {name: 'Dodaj med priljubljene: Storžič'}));
    await leaveDetails();
    expect(screen.getByRole('button', {name: 'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
    await openNewRoute();
    expect(figures()).toBe(FIGURES);
    await enterPreparation();
    expect(screen.getByRole('checkbox', {name: WATER}).props.accessibilityState.checked).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  } finally { spy.mockRestore(); }
});
