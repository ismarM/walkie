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
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react-native';
import type { HikePlanResponse } from '@walkie/shared';
import { PlanCancelledError, PlanClientError, requestPlan } from '../src/api';
import { resetRoutePreviews } from '../src/use-route-preview';
import { useRouteDraft } from '../src/use-route-draft';
import { strings } from '../src/strings';
import App from '../App';
import { editPlan } from './my-routes-harness';
import { choosePace, openSchedule, setDeparture } from './preparation-actions';

// F3 "Ustvari svojo pot" flows (spec docs/product/F3_PLANNER.md, AC5–AC8b).
// Only the native map and the HTTP client are mocked; sessions, navigation and storage are real.
jest.mock('react-native-maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: React.forwardRef((props: {onMapReady?: () => void}, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({fitToCoordinates: jest.fn(), animateCamera: jest.fn()}));
      React.useEffect(() => { props.onMapReady?.(); }, []);
      return React.createElement(View, {...props, testID: 'native-map'});
    }),
    Marker: (props: object) => React.createElement(View, {...props, testID: 'marker'}),
    Polyline: (props: object) => React.createElement(View, {...props, testID: 'route-line'}),
  };
});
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
    legs: points.slice(1).map((_, index) => ({distanceMeters: 1000 + index, durationSeconds: 600, startIndex: index, endIndex: index + 1}))},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
}
beforeEach(() => { resetRoutePreviews(); request.mockReset(); process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com'; });

const create = () => within(screen.getByTestId('create-route-screen'));
const preview = () => within(screen.getByTestId('navigation-preview-screen'));
async function tap(point: typeof A) {
  await fireEvent(create().getByTestId('native-map'), 'press', {nativeEvent: {coordinate: point}});
}
async function openCreateWithThreePoints() {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name: 'Ustvari svojo pot'}));
  expect(create().getByText('Kam želiš hoditi? Dotakni se zemljevida in izberi izhodišče.')).toBeTruthy();
  await tap(A); await tap(C); await tap(B);
}

test('F3 AC5/AC8b: create A→B→C → calculate → 3D with via marker → Back → no recalculation; Planner untouched', async () => {
  await openCreateWithThreePoints();
  expect(create().getByText('Vmesna točka 1')).toBeTruthy();
  request.mockResolvedValueOnce(planFor(4000));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj pot'}));
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]![1]).toEqual({start: A, via: [B], end: C, date: expect.any(String)});
  expect(create().getByText('4,0 km')).toBeTruthy();
  expect(create().getByText(/Izhodišče → Vmesna točka 1: /)).toBeTruthy();
  expect(create().getByText(/Vmesna točka 1 → Cilj: /)).toBeTruthy();

  await fireEvent.press(create().getByRole('button', {name: 'Ogled v 3D'}));
  expect(preview().getByText('4,0 km')).toBeTruthy();
  const via = preview().getAllByTestId('marker').filter(marker => /^Vmesna točka/.test(marker.props.title ?? ''));
  expect(via.map(marker => [marker.props.title, marker.props.coordinate])).toEqual([['Vmesna točka 1', B]]);
  // Only the 3D native map is mounted while 3D is active.
  expect(screen.getAllByTestId('native-map')).toHaveLength(1);

  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'}));
  expect(create().getByText('4,0 km')).toBeTruthy();
  expect(create().getAllByTestId('marker').map(marker => marker.props.coordinate)).toEqual([A, B, C]);
  expect(request).toHaveBeenCalledTimes(1);
});

test('F3 AC5: reorder marks the result stale, revert restores it without a request, recalculation uses the new order', async () => {
  await openCreateWithThreePoints();
  request.mockResolvedValueOnce(planFor(4000));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj pot'}));
  await fireEvent.press(create().getByRole('button', {name: 'Premakni dol: Vmesna točka 1'}));
  expect(create().getByText(/Prejšnji izračun — ne ustreza več točkam/)).toBeTruthy();
  expect(create().queryByRole('button', {name: 'Ogled v 3D'})).toBeNull();
  expect(create().getByRole('button', {name: 'Shrani'})).toBeDisabled();
  expect(create().getByTestId('route-line').props.lineDashPattern).toEqual([8, 8]);
  await fireEvent.press(create().getByRole('button', {name: 'Razveljavi spremembe'}));
  expect(create().getByText('4,0 km')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);

  await fireEvent.press(create().getByRole('button', {name: 'Premakni dol: Vmesna točka 1'}));
  request.mockResolvedValueOnce(planFor(5000, [A, C, B]));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj znova'}));
  expect(request.mock.calls[1]![1]).toMatchObject({start: A, via: [C], end: B});
  expect(create().getByText('5,0 km')).toBeTruthy();
});

test('F3 AC5/AC8: failure keeps the previous result; offline message in Slovenian; retry works', async () => {
  await openCreateWithThreePoints();
  request.mockResolvedValueOnce(planFor(4000));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj pot'}));
  await fireEvent.press(create().getByRole('button', {name: 'Odstrani: Vmesna točka 1'}));
  request.mockRejectedValueOnce(new PlanClientError(strings.errors.network));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj znova'}));
  expect(create().getByText(strings.errors.network)).toBeTruthy();
  // The earlier line is still shown (as stale) and can be restored.
  expect(create().getByTestId('route-line')).toBeTruthy();
  expect(create().getByRole('button', {name: 'Razveljavi spremembe'})).toBeTruthy();
  request.mockRejectedValueOnce(new PlanClientError(strings.errors.noRoute));
  await fireEvent.press(create().getByRole('button', {name: 'Poskusi znova'}));
  expect(create().getByText('Poti skozi izbrane točke ni bilo mogoče najti. Premakni točke bližje poti ali jih odstrani.')).toBeTruthy();
  request.mockResolvedValueOnce(planFor(3000, [A, C]));
  await fireEvent.press(create().getByRole('button', {name: 'Poskusi znova'}));
  expect(create().getByText('3,0 km')).toBeTruthy();
});

test('F3 AC6/AC7: save → Moje poti → reopen without routing → edit → save bumps revision; copy gets a new plan', async () => {
  await openCreateWithThreePoints();
  request.mockResolvedValueOnce(planFor(4000));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj pot'}));
  await fireEvent.changeText(create().getByLabelText('Ime načrta'), 'Krožna');
  await fireEvent.press(create().getByRole('button', {name: 'Shrani'}));
  await waitFor(() => expect(create().getByText('Shranjeno v Moje poti (različica 1).')).toBeTruthy());

  await fireEvent.press(screen.getByRole('button', {name: 'Nov osnutek'}));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByRole('button', {name: 'Nov osnutek'}));
  await act(async () => alert.mock.calls.at(-1)![2]![1]!.onPress?.());
  expect(create().getByText('Kam želiš hoditi? Dotakni se zemljevida in izberi izhodišče.')).toBeTruthy();

  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  const saved = within(screen.getByTestId('saved-plans-screen'));
  await waitFor(() => expect(saved.getByText('Krožna')).toBeTruthy());
  await editPlan('Krožna', alert, act);
  expect(create().getByText('Urejaš shranjeni načrt: Krožna (različica 1)')).toBeTruthy();
  expect(create().getByText('4,0 km')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);

  await fireEvent.press(create().getByRole('button', {name: 'Premakni gor: Cilj'}));
  request.mockResolvedValueOnce(planFor(4500, [A, C, B]));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj znova'}));
  await fireEvent.press(create().getByRole('button', {name: 'Shrani spremembe'}));
  await waitFor(() => expect(create().getByText('Shranjeno v Moje poti (različica 2).')).toBeTruthy());
  await fireEvent.press(create().getByRole('button', {name: 'Shrani kot kopijo'}));
  await waitFor(() => expect(create().getByText('Shranjeno v Moje poti (različica 1).')).toBeTruthy());
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await waitFor(() => expect(saved.getAllByRole('button', {name: /^Priprava: Krožna/})).toHaveLength(2));   // the edited plan (v2 above) and its copy (v1)
  alert.mockRestore();
});

const prep = () => within(screen.getByTestId('create-preparation-screen'));
const headline = () => prep().getByTestId('schedule-headline').props.accessibilityLabel as string;

test('F3 AC5: double tap starts one request, a cancelled request is ignored, and a superseded late response never wins', async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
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
  await act(async () => hook.result.current.cancel());
  expect(firstSignal?.aborted).toBe(true);
  expect(hook.result.current.status).toEqual({kind: 'cancelled'});
  await act(async () => resolveFirst(planFor(9999, [A, C])));
  expect(hook.result.current.result).toBeNull();

  // A response for superseded points is stored only as stale, never as current.
  let resolveSecond: (plan: HikePlanResponse) => void = () => {};
  request.mockImplementationOnce(() => new Promise(resolve => { resolveSecond = resolve; }));
  await act(async () => { void hook.result.current.calculate(); });
  await act(async () => hook.result.current.addPoint(B));
  await act(async () => resolveSecond(planFor(2000, [A, C])));
  expect(hook.result.current.result).toBeNull();
  expect(hook.result.current.stale).toBe(true);
  await hook.unmount();
});

// F5 (docs/product/F5_SMART_PREPARATION.md): schedule, forecast and advice are bound to the exact calculated route.
test('F5 AC-S2/AC-W4/AC-A3: departure → timeline; a longer break shifts later arrivals without routing; save → reopen restores the schedule with no routing call', async () => {
  const {requestForecast} = jest.requireMock('../src/api') as {requestForecast: jest.Mock};
  await openCreateWithThreePoints();
  // Consistent ORS-like totals: the snapshot is only built when leg sums match the route totals (never guessed).
  const base = planFor(4000);
  request.mockResolvedValueOnce({...base, route: {...base.route, durationSeconds: 1200, legs: base.route.legs!.map(leg => ({...leg, distanceMeters: 2000}))},
    waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana', 'Europe/Ljubljana']});
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj pot'}));
  expect(request).toHaveBeenCalledTimes(1);
  expect(create().queryByTestId('preparation-checklist')).toBeNull();      // UI2: the editor has only the button
  expect(create().queryByText(/bo na voljo v naslednji fazi/)).toBeNull();
  await fireEvent.press(create().getByRole('button', {name: 'Priprava'}));
  expect(screen.queryByTestId('create-route-screen')).toBeNull();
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
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 900)); });
  expect(requestForecast).toHaveBeenCalled();
  const sent = requestForecast.mock.calls.at(-1)![1] as {schedule: unknown; route: {stops: unknown}};
  expect(sent.schedule).toEqual({departureDateTime: '2027-07-10T08:00:00+02:00', pace: 'relaxed'});
  expect(sent.route.stops).toEqual([expect.objectContaining({waypointIndex: 1, breakMinutes: 10})]);

  // F5R: ticks made before saving belong to the saved plan; a new draft starts empty; reopening restores them.
  await fireEvent.press(prep().getByRole('checkbox', {name: 'Napolnjen telefon'}));
  await fireEvent.press(prep().getByRole('button', {name: 'Shrani'}));
  const sheet = within(screen.getByTestId('save-sheet'));
  await fireEvent.changeText(sheet.getByLabelText('Ime načrta'), 'Urnik');
  await waitFor(() => expect(sheet.getByRole('button', {name: 'Shrani v Moje poti'})).toBeEnabled());
  await fireEvent.press(sheet.getByRole('button', {name: 'Shrani v Moje poti'}));
  await waitFor(() => expect(prep().getByText('Načrt je shranjen.')).toBeTruthy());
  expect(prep().queryByRole('button', {name: 'Shrani'})).toBeNull();        // nothing left to save
  await fireEvent.press(prep().getByRole('button', {name: 'Nazaj'}));       // back to the editor
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByRole('button', {name: 'Nov osnutek'}));
  await act(async () => alert.mock.calls.at(-1)![2]![1]!.onPress?.());
  expect(screen.queryByTestId('create-preparation-screen', {includeHiddenElements: true})).toBeNull();
  expect(create().queryByRole('button', {name: 'Priprava'})).toBeNull();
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
  alert.mockRestore();
});
