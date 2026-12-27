jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid: 'create-user', providerData: []}, initializing: false}),
}));
jest.mock('../src/favorite-storage', () => {
  const actual = jest.requireActual<typeof import('../src/favorite-storage')>('../src/favorite-storage');
  return {...actual, accountFavoriteStorage: () => actual.favoriteStorage};
});
import React from 'react';
import { beforeEach, expect, jest, test } from '@jest/globals';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react-native';
import type { HikePlanResponse } from '@walkie/shared';
import { PlanCancelledError, PlanClientError, requestPlan } from '../src/api';
import { resetRoutePreviews } from '../src/use-route-preview';
import { useRouteDraft } from '../src/use-route-draft';
import { strings } from '../src/strings';
import { answer, figures, map, markers, newRoute, openHome, openNewRoute, openPoint, panel, pointNames, settle, showRegion, tapMap, useFakeClock, wait } from './new-route-actions';
import { nativeMap } from './native-map-mock';
import App from '../App';
import { editPlan } from './my-routes-harness';
import { useAutoCalculate } from '../src/use-auto-calculate';
import { choosePace, openSchedule, setDeparture } from './preparation-actions';

// "Nova pot": flows of F3 (docs/product/F3_PLANNER.md, AC5–AC8b) and UI6 (docs/product/UI6_NOVA_POT.md).
// Only the native map and the HTTP client are mocked; sessions, navigation and storage are real.
jest.mock('react-native-maps', () => jest.requireActual<typeof import('./native-map-mock')>('./native-map-mock').nativeMapModule);
jest.mock('../src/api', () => {
  const actual = jest.requireActual<typeof import('../src/api')>('../src/api');
  return {PlanClientError: actual.PlanClientError, PlanCancelledError: actual.PlanCancelledError,
    requestRoutePreview: jest.fn(async () => { throw new Error('preview offline'); }),
    requestPlan: jest.fn(),
    requestForecast: jest.fn(async (_url: string, input: any) => jest.requireActual<typeof import('./preparation-fixtures')>('./preparation-fixtures').forecastFixture(input))};
});
const request = jest.mocked(requestPlan);

const A = {latitude: 46.30, longitude: 14.00}, B = {latitude: 46.31, longitude: 14.02}, C = {latitude: 46.33, longitude: 14.05};
function planFor(distanceMeters: number, points = [A, B, C]): HikePlanResponse {
  return {route: {distanceMeters, durationSeconds: 3200, elevationGainMeters: 300,
    geometry: {type: 'LineString', coordinates: points.map(p => [p.longitude, p.latitude] as [number, number])},
    legs: points.slice(1).map((_, index) => ({distanceMeters: distanceMeters / (points.length - 1), durationSeconds: 3200 / (points.length - 1), startIndex: index, endIndex: index + 1}))},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
}
useFakeClock();
beforeEach(() => { resetRoutePreviews(); request.mockReset(); process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com'; });

const preview = () => within(screen.getByTestId('navigation-preview-screen'));
const prep = () => within(screen.getByTestId('create-preparation-screen'));
const headline = () => prep().getByTestId('schedule-headline').props.accessibilityLabel as string;
const NEAR = {latitude: 46.315, longitude: 14.025, latitudeDelta: 0.08, longitudeDelta: 0.12};
const nextButton = () => newRoute().getByRole('button', {name: 'Naprej'});
/** Every answer is a line straight through the asked points, 1 km a leg, so the figures tell which points were asked. */
const answerFor = async (_url: string, {start, via = [], end}: {start: typeof A; via?: (typeof A)[] | undefined; end: typeof A}) => planFor((via.length + 1) * 1000, [start, ...via, end]);
const asked = () => request.mock.calls.map(([, {start, via = [], end}]) => [start, ...via, end]);
async function openEmpty() { await render(<App />); await openNewRoute(); await showRegion(NEAR); }
async function openWithThreePoints() {
  await openEmpty();
  expect(panel().getByText('Kam želiš? Tapni začetek na zemljevidu ali poišči kraj.')).toBeTruthy();
  await tapMap(A); await tapMap(B); await tapMap(C);
}
async function calculated() { request.mockImplementation(answerFor); await openWithThreePoints(); await settle(); expect(figures()).toMatch(/^2,0 km/); }
/** Saving is only in "Priprava" (§2). */
async function saveInPreparation(button: string, name?: string) {
  await fireEvent.press(prep().getByRole('button', {name: 'Shrani'}));
  const sheet = within(screen.getByTestId('save-sheet'));
  if (name) await fireEvent.changeText(sheet.getByLabelText('Ime načrta'), name);
  await waitFor(() => expect(sheet.getByRole('button', {name: button})).toBeEnabled());
  await fireEvent.press(sheet.getByRole('button', {name: button}));
  await waitFor(() => expect(prep().getByText('Načrt je shranjen.')).toBeTruthy());
}

test('F3 AC5/AC8b, UI6 AC2: A→B→C → one calculation → parts and 3D with via marker → Back → no recalculation', async () => {
  await openWithThreePoints();
  expect(pointNames()).toEqual(['1. Izhodišče', '2. Vmesna točka', '3. Cilj']);
  request.mockResolvedValueOnce(planFor(4000));
  await wait(999); expect(request).not.toHaveBeenCalled();
  await wait(1); expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]![1]).toEqual({start: A, via: [B], end: C, date: expect.any(String)});
  expect(figures()).toMatch(/^4,0 km/);
  await fireEvent.press(newRoute().getByTestId('route-figures'));
  const about = within(screen.getByTestId('about-sheet'));
  expect(about.getByText(/1\. Izhodišče → 2\. Vmesna točka: 2,0 km/)).toBeTruthy();
  expect(about.getByText(/2\. Vmesna točka → 3\. Cilj: /)).toBeTruthy();
  await fireEvent.press(about.getByRole('button', {name: 'Zapri'}));

  await fireEvent.press(newRoute().getByRole('button', {name: 'Ogled v 3D'}));
  expect(preview().getByText('4,0 km')).toBeTruthy();
  const via = preview().getAllByTestId('via-marker');
  expect(via.map(marker => [marker.props.title, marker.props.coordinate])).toEqual([['Vmesna točka 1', B]]);
  // Only the 3D native map is mounted while 3D is active.
  expect(screen.getAllByTestId('native-map')).toHaveLength(1);

  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'}));
  expect(figures()).toMatch(/^4,0 km/);
  expect(markers()).toEqual([A, B, C]);
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
});

test('F3 AC5, UI6 AC4/AC5: a move makes the result stale, undo restores it without a request, and the new order is calculated', async () => {
  await calculated();
  await fireEvent.press((await openPoint(2)).getByRole('button', {name: 'Premakni dol'}));
  expect(markers()).toEqual([A, C, B]);
  expect(newRoute().queryByRole('button', {name: 'Ogled v 3D'})).toBeNull();
  expect(nextButton()).toBeDisabled();
  expect(newRoute().getByTestId('route-line').props.lineDashPattern).toEqual([8, 8]);
  await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
  expect(markers()).toEqual([A, B, C]);
  expect(nextButton()).toBeEnabled();
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  await fireEvent.press((await openPoint(3)).getByRole('button', {name: 'Premakni gor'}));
  await settle();
  expect(asked()[1]).toEqual([A, C, B]);
  expect(nextButton()).toBeEnabled();
});

test('F3 AC5/AC8, UI6 AC12: a failure keeps the earlier line dashed; offline message; the retry works', async () => {
  await calculated();
  request.mockRejectedValueOnce(new PlanClientError(strings.errors.network));
  await fireEvent.press((await openPoint(2)).getByRole('button', {name: 'Odstrani'}));
  await settle();
  expect(panel().getByText('Ni povezave. Točke lahko še vedno spreminjaš.')).toBeTruthy();
  expect(newRoute().getByTestId('route-line').props.lineDashPattern).toEqual([8, 8]);
  expect(newRoute().getByRole('button', {name: 'Razveljavi'})).toBeTruthy();
  await wait(60_000); expect(request).toHaveBeenCalledTimes(2);   // never repeated by itself
  request.mockRejectedValueOnce(new PlanClientError(strings.errors.rateLimited));
  await fireEvent.press(panel().getByRole('button', {name: 'Poskusi znova'}));
  expect(panel().getByText('Preveč izračunov naenkrat. Poskusi znova čez minuto.')).toBeTruthy();
  await fireEvent.press(panel().getByRole('button', {name: 'Poskusi znova'}));
  expect(figures()).toMatch(/^1,0 km/);
  expect(asked().at(-1)).toEqual([A, C]);
});

test('UI6 AC3: quick changes make one request, two starts are three seconds apart, and earlier points need no request', async () => {
  request.mockImplementation(answerFor);
  await openEmpty();
  await tapMap(A); await tapMap(B); await wait(900); await tapMap(C); await wait(999);
  expect(request).not.toHaveBeenCalled();
  await wait(1); expect(asked()).toEqual([[A, B, C]]);
  const D = {latitude: 46.34, longitude: 14.07};
  await tapMap(D); await wait(2900); expect(request).toHaveBeenCalledTimes(1);
  await wait(100); expect(request).toHaveBeenCalledTimes(2);
  await fireEvent.press((await openPoint(4)).getByRole('button', {name: 'Odstrani'}));   // back to A, B, C without "Razveljavi"
  expect(figures()).toMatch(/^2,0 km/); expect(nextButton()).toBeEnabled();
  await settle(); expect(request).toHaveBeenCalledTimes(2);
});

test('UI6 AC5: a tap on the line puts a point in between or makes a new end; a tap on a pin opens that point', async () => {
  await calculated();
  const between = {latitude: 46.32, longitude: 14.035};
  await tapMap(between);
  let sheet = within(screen.getByTestId('line-sheet'));
  await fireEvent.press(sheet.getByRole('button', {name: 'Zapri'}));
  expect(markers()).toEqual([A, B, C]);
  await tapMap(between);
  sheet = within(screen.getByTestId('line-sheet'));
  await fireEvent.press(sheet.getByRole('button', {name: 'Vmesna točka'}));
  expect(markers()).toEqual([A, B, between, C]);
  await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
  await tapMap(between);
  await fireEvent.press(within(screen.getByTestId('line-sheet')).getByRole('button', {name: 'Nov cilj'}));
  expect(markers()).toEqual([A, B, C, between]);
  await tapMap({latitude: B.latitude + 0.0005, longitude: B.longitude});
  expect(within(screen.getByTestId('point-sheet')).getByText('2. Vmesna točka')).toBeTruthy();
  expect(markers()).toHaveLength(4);
});

test('UI6 AC5: a round route ends at its start; where the line passes twice, both places in between are offered', async () => {
  request.mockImplementation(answerFor);
  await openEmpty(); await tapMap(A); await tapMap(C);
  await fireEvent.press((await openPoint(1)).getByRole('button', {name: 'Dodaj kot nov cilj'}));
  expect(markers()).toEqual([A, C, A]);
  await settle();
  expect(asked()).toEqual([[A, C, A]]);
  expect(nextButton()).toBeEnabled();
  const half = {latitude: 46.315, longitude: 14.025};
  await tapMap(half);
  await fireEvent.press(within(screen.getByTestId('line-sheet')).getByRole('button', {name: 'Vmesna točka, za: 2. Vmesna točka'}));
  expect(markers()).toEqual([A, C, half, A]);
});

test('UI6 AC6: points move and go away with VoiceOver actions and by dragging the handle; the first and last have no useless action', async () => {
  await calculated();
  const row = (index: number) => newRoute().getAllByTestId('route-point')[index]!;
  const actions = (index: number) => (row(index).props.accessibilityActions as {label: string}[]).map(action => action.label);
  expect([actions(0), actions(1), actions(2)]).toEqual([['Premakni dol', 'Odstrani'], ['Premakni gor', 'Premakni dol', 'Odstrani'], ['Premakni gor', 'Odstrani']]);
  await fireEvent(row(2), 'accessibilityAction', {nativeEvent: {actionName: 'up'}});
  expect(markers()).toEqual([A, C, B]);
  await fireEvent(row(0), 'accessibilityAction', {nativeEvent: {actionName: 'remove'}});
  expect(markers()).toEqual([C, B]);
  await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
  await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
  expect(markers()).toEqual([A, B, C]);
  // The first row is dropped under the last one.
  for (let index = 0; index < 3; index++) await fireEvent(row(index).parent!, 'layout', {nativeEvent: {layout: {x: 0, y: index * 52, width: 350, height: 52}}});
  const handle = newRoute().getByTestId('drag-0', {includeHiddenElements: true});
  const touch = (y: number, time: number) => ({nativeEvent: {touches: [{pageX: 0, pageY: y, identifier: 1}], changedTouches: [], pageX: 0, pageY: y, timestamp: time},
    touchHistory: {numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: time, touchBank: [{touchActive: true, startPageX: 0, startPageY: 0, startTimeStamp: 0,
      currentPageX: 0, currentPageY: y, currentTimeStamp: time, previousPageX: 0, previousPageY: 0, previousTimeStamp: 0}]}});
  await fireEvent(handle, 'responderGrant', touch(0, 1));
  await fireEvent(handle, 'responderMove', touch(120, 2));
  expect(markers()).toEqual([A, B, C]);   // nothing changes before the finger is lifted
  await fireEvent(handle, 'responderRelease', touch(120, 3));
  expect(markers()).toEqual([B, C, A]);
});

test('UI6 AC5/AC10: "Začni znova" asks first, and "Razveljavi" brings everything back', async () => {
  await calculated();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(panel().getByRole('button', {name: 'Začni znova'}));
  expect(alert.mock.calls[0]![0]).toBe('Začnem znova?'); expect(markers()).toHaveLength(3);
  await answer(alert, 'Začni znova'); alert.mockRestore();
  expect(markers()).toEqual([]);
  await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
  expect(markers()).toEqual([A, B, C]); expect(figures()).toMatch(/^2,0 km/);
  await settle(); expect(request).toHaveBeenCalledTimes(1);
});

test('UI6 AC12: the tenth point is the last; a tap says so and points can still be replaced', async () => {
  request.mockImplementation(answerFor);
  await openEmpty();
  const at = (index: number) => ({latitude: 46.285 + index * 0.006, longitude: 14});
  for (let index = 0; index < 10; index++) await tapMap(at(index));
  expect(panel().queryByText(/Pot ima že 10 točk/)).toBeNull();
  await tapMap({latitude: 46.3, longitude: 14.07});
  expect(markers()).toHaveLength(10);
  expect(panel().getByText('Pot ima že 10 točk, kar je največ. Točko lahko zamenjaš ali odstraniš.')).toBeTruthy();
  await fireEvent.press((await openPoint(1)).getByRole('button', {name: 'Dodaj kot nov cilj'}));
  expect(panel().getByText(/Pot ima že 10 točk/)).toBeTruthy();
  await fireEvent.press((await openPoint(1)).getByRole('button', {name: 'Zamenjaj'}));
  await fireEvent.press(within(screen.getByTestId('place-search')).getByRole('button', {name: 'Izberi na zemljevidu'}));
  await tapMap({latitude: 46.3, longitude: 14.07});
  expect(markers()[0]).toEqual({latitude: 46.3, longitude: 14.07}); expect(markers()).toHaveLength(10);
});

test('F3 AC6/AC7, UI6 AC8/AC10: save → Moje poti → reopen without routing → edit → save changes and a copy; saved work is replaced without a question', async () => {
  await openWithThreePoints();
  request.mockImplementation(answerFor); await settle();
  await fireEvent.press(nextButton());
  await saveInPreparation('Shrani v Moje poti', 'Krožna');
  await openHomeFromPreparation();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await openNewRoute();
  expect(alert).not.toHaveBeenCalled(); expect(markers()).toEqual([]);

  await openHome(); await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  const saved = within(screen.getByTestId('saved-plans-screen'));
  await waitFor(() => expect(saved.getByText('Krožna')).toBeTruthy());
  await editPlan('Krožna', alert, act);
  expect(panel().getByText('Urejaš načrt »Krožna«.')).toBeTruthy();
  expect(figures()).toMatch(/^2,0 km/);
  await settle(); expect(request).toHaveBeenCalledTimes(1);

  await fireEvent.press((await openPoint(3)).getByRole('button', {name: 'Premakni gor'})); await settle();
  await fireEvent.press(nextButton());
  await saveInPreparation('Shrani spremembe');
  await setDeparture('2027-07-10', '08:00', prep());
  await saveInPreparation('Shrani kot kopijo');
  await openHomeFromPreparation();
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await waitFor(() => expect(saved.getAllByRole('button', {name: /^Priprava: Krožna/})).toHaveLength(2));   // the edited plan and its copy
  alert.mockRestore();
});
async function openHomeFromPreparation() {
  await fireEvent.press(prep().getByRole('button', {name: 'Nazaj'})); await openHome();
}

test('F3 AC5, UI6 AC3: a double call starts one request, a change of points stops it, and a late answer never wins', async () => {
  const hook = await renderHook(() => useRouteDraft());
  await act(async () => { hook.result.current.addPoint(A); hook.result.current.addPoint(C); });
  let resolveFirst: (plan: HikePlanResponse) => void = () => {};
  let firstSignal: AbortSignal | undefined;
  request.mockImplementationOnce((_url, _input, _fetch, _timeout, signal) => {
    firstSignal = signal;
    return new Promise((resolve, reject) => { resolveFirst = resolve; signal?.addEventListener('abort', () => reject(new PlanCancelledError())); });
  });
  await act(async () => { void hook.result.current.calculate(); void hook.result.current.calculate(); });
  expect(request).toHaveBeenCalledTimes(1);
  expect(hook.result.current.loading).toBe(true);
  await act(async () => { hook.result.current.addPoint(B); });
  expect(firstSignal?.aborted).toBe(true);
  expect(hook.result.current.status).toEqual({kind: 'idle'});
  await act(async () => resolveFirst(planFor(9999, [A, C])));
  expect(hook.result.current.result).toBeNull();

  // Even a client that ignores the abort cannot bring back the answer for earlier points.
  let resolveSecond: (plan: HikePlanResponse) => void = () => {};
  request.mockImplementationOnce(() => new Promise(resolve => { resolveSecond = resolve; }));
  await act(async () => { void hook.result.current.calculate(); });
  await act(async () => { hook.result.current.removePoint(2); });
  await act(async () => resolveSecond(planFor(2000, [A, C, B])));
  expect(hook.result.current.result).toBeNull();
  expect(hook.result.current.pending).toBe(true);
  await hook.unmount();
});

test('UI6 AC4: a line whose parts do not add up says so instead of only blocking "Naprej"', async () => {
  const wrong = planFor(4000); wrong.route.legs![0]!.distanceMeters = 9000;
  request.mockResolvedValueOnce(wrong);
  await openWithThreePoints(); await settle();
  expect(nextButton()).toBeDisabled();
  expect(panel().getByRole('alert')).toHaveTextContent(strings.errors.invalidResponse);
});

test('UI6 AC3: only the last ten results are kept', async () => {
  request.mockImplementation(answerFor);
  const hook = await renderHook(() => { const session = useRouteDraft(); useAutoCalculate(session, true); return session; });
  const end = (index: number) => ({latitude: 46.4 + index / 100, longitude: 14});
  await act(async () => { hook.result.current.start({points: [A, end(0)]}); }); await settle();
  for (let index = 1; index <= 10; index++) { await act(async () => { hook.result.current.replacePoint(1, end(index)); }); await settle(); }
  expect(request).toHaveBeenCalledTimes(11);
  await act(async () => { hook.result.current.replacePoint(1, end(1)); }); await settle();
  expect(request).toHaveBeenCalledTimes(11);
  await act(async () => { hook.result.current.replacePoint(1, end(0)); }); await settle();
  expect(request).toHaveBeenCalledTimes(12);
  await hook.unmount();
});

// F5 (docs/product/F5_SMART_PREPARATION.md): schedule, forecast and advice are bound to the exact calculated route.
test('F5 AC-S2/AC-W4/AC-A3: departure → timeline; a longer break shifts later arrivals without routing; save → reopen restores the schedule with no routing call', async () => {
  const {requestForecast} = jest.requireMock('../src/api') as {requestForecast: jest.Mock};
  await openWithThreePoints();
  // Consistent ORS-like totals: the snapshot is only built when leg sums match the route totals (never guessed).
  const base = planFor(4000);
  request.mockResolvedValueOnce({...base, route: {...base.route, durationSeconds: 1200, legs: base.route.legs!.map(leg => ({...leg, distanceMeters: 2000, durationSeconds: 600}))},
    waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana', 'Europe/Ljubljana']});
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  expect(newRoute().queryByTestId('preparation-checklist')).toBeNull();      // UI2: the editor has only the button
  await fireEvent.press(newRoute().getByRole('button', {name: 'Naprej'}));
  expect(screen.queryByTestId('new-route-screen')).toBeNull();
  await setDeparture('2027-07-10', '08:00', prep());
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 8\.20,/);   // two 10-minute legs
  await fireEvent.press(prep().getByRole('button', {name: 'Dodaj odmor'}));
  let breaks = within(screen.getByTestId('breaks-sheet'));
  expect(breaks.getByText('2,0 km')).toBeTruthy();                          // where the point is on the route
  await fireEvent.press(breaks.getByRole('button', {name: 'Daljši odmor: Vmesna točka 1'}));
  await fireEvent.press(breaks.getByRole('button', {name: 'Zapri'}));
  expect(headline()).toMatch(/ob 8\.20,/);                                  // closing changes nothing
  await fireEvent.press(prep().getByRole('button', {name: 'Dodaj odmor'}));
  breaks = within(screen.getByTestId('breaks-sheet'));
  expect(breaks.getByRole('button', {name: 'Krajši odmor: Vmesna točka 1'})).toBeDisabled();
  await fireEvent.press(breaks.getByRole('button', {name: 'Daljši odmor: Vmesna točka 1'}));
  await fireEvent.press(breaks.getByRole('button', {name: 'Daljši odmor: Vmesna točka 1'}));
  await fireEvent.press(breaks.getByRole('button', {name: 'Shrani'}));
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 8\.30,/);   // +10 min break, no new route
  expect(prep().getByRole('button', {name: 'Odmori: 10 min'})).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  await choosePace(/^Počasen/, prep());
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 8\.35,/);   // 20 min × 1.25 + 10 min
  expect(request).toHaveBeenCalledTimes(1);
  await wait(900);
  expect(requestForecast).toHaveBeenCalled();
  const sent = requestForecast.mock.calls.at(-1)![1] as {schedule: unknown; route: {stops: unknown}};
  expect(sent.schedule).toEqual({departureDateTime: '2027-07-10T08:00:00+02:00', pace: 'relaxed'});
  expect(sent.route.stops).toEqual([expect.objectContaining({waypointIndex: 1, breakMinutes: 10})]);

  // F5R: ticks made before saving belong to the saved plan; a new draft starts empty; reopening restores them.
  await fireEvent.press(prep().getByRole('checkbox', {name: 'Napolnjen telefon'}));
  await saveInPreparation('Shrani v Moje poti', 'Urnik');
  expect(prep().queryByRole('button', {name: 'Shrani'})).toBeNull();        // nothing left to save
  await fireEvent.press(prep().getByRole('button', {name: 'Nazaj'}));       // back to the editor
  await fireEvent.press(newRoute().getByRole('button', {name: 'Nazaj'}));
  await openNewRoute();                                                     // a saved plan is done, so this is a new, empty route
  expect(markers()).toEqual([]);
  expect(screen.queryByTestId('create-preparation-screen', {includeHiddenElements: true})).toBeNull();
  await openHome();
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  const saved = within(screen.getByTestId('saved-plans-screen'));
  await waitFor(() => expect(saved.getByText('Urnik')).toBeTruthy());
  const calls = requestForecast.mock.calls.length;
  await fireEvent.press(saved.getByRole('button', {name: /^Priprava: Urnik/}));
  expect(request).toHaveBeenCalledTimes(1);                                 // reopening never routes
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 8\.35,/);
  expect(prep().getByRole('checkbox', {name: 'Napolnjen telefon'})).toBeChecked();
  const reopened = await openSchedule(prep());
  expect(reopened.getByRole('radio', {name: 'Počasen — približno +25 % časa'})).toBeSelected();
  await fireEvent.press(reopened.getByRole('button', {name: 'Zapri'}));
  expect(requestForecast.mock.calls.length).toBe(calls);                    // and never silently refreshes the forecast
});

test('UI7 AC8: a new map starts at the one chosen area, otherwise with all of Slovenia', async () => {
  const cloud = jest.requireMock<{fetchProfile: jest.Mock<(...args: unknown[]) => Promise<unknown>>}>('../src/profile/cloud');
  const startsAt = async (preferredAreas: string[]) => {
    await AsyncStorage.clear();
    cloud.fetchProfile.mockResolvedValue({kind: 'found', data: {schemaVersion: 1, onboarding: {status: 'completed', version: 1, at: '2026-12-01T00:00:00.000Z'}, homeRegion: 'pomurska', preferredAreas,
      experience: null, pace: null, hikeLength: null, updatedAt: '2026-12-01T00:00:00.000Z'}});
    const view = await render(<App />); await openNewRoute();
    const {latitude, longitude, latitudeDelta} = map().props.initialRegion;
    await view.unmount();
    return {latitude, longitude, latitudeDelta};
  };
  const slovenia = {latitude: 46.15, longitude: 14.8, latitudeDelta: 1.6};
  expect(await startsAt(['pohorje-kozjak'])).toEqual({latitude: 46.47, longitude: 15.33, latitudeDelta: 0.34});
  // Also for a home region from an earlier version: it is not used any more.
  for (const areas of [[], ['pohorje-kozjak', 'julijske-alpe'], ['severovzhod']]) expect(await startsAt(areas)).toEqual(slovenia);
});
