jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid: 'poi-user', providerData: []}, initializing: false}),
}));
jest.mock('../src/favorite-storage', () => {
  const actual = jest.requireActual<typeof import('../src/favorite-storage')>('../src/favorite-storage');
  return {...actual, accountFavoriteStorage: () => actual.favoriteStorage};
});
import React from 'react';
import { beforeEach, expect, jest, test } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { HikePlanResponse, RoutePoi, RoutePoisResponse } from '@walkie/shared';
import { PlanClientError, requestPlan } from '../src/api';
import { requestRoutePois } from '../src/poi-api';
import { resetRoutePreviews } from '../src/use-route-preview';
import { stopStrings, strings } from '../src/strings';
import { openPlanner } from './planner-entry';
import App from '../App';
import { editPlan } from './my-routes-harness';

// F4 UI flows (docs/product/F4_POI_STOPS.md AC8/AC9/AC11). Only the native map, the
// planning HTTP client and the POI HTTP client are mocked; sessions and storage are real.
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
    Marker: (props: {testID?: string}) => React.createElement(View, {...props, testID: props.testID ?? 'marker'}),
    Polyline: (props: {testID?: string}) => React.createElement(View, {...props, testID: props.testID ?? 'route-line'}),
  };
});
jest.mock('../src/api', () => {
  const actual = jest.requireActual<typeof import('../src/api')>('../src/api');
  return {PlanClientError: actual.PlanClientError, PlanCancelledError: actual.PlanCancelledError,
    requestRoutePreview: jest.fn(async () => { throw new Error('preview offline'); }),
    requestPlan: jest.fn()};
});
jest.mock('../src/poi-api', () => ({requestRoutePois: jest.fn()}));
const plan = jest.mocked(requestPlan);
const pois = jest.mocked(requestRoutePois);

const A = {latitude: 46.30, longitude: 14.00}, B = {latitude: 46.30, longitude: 14.04};
const HUT = {latitude: 46.3005, longitude: 14.02};
function planFor(points: {latitude: number; longitude: number}[], distanceMeters: number, elevationGainMeters: number | null = 300): HikePlanResponse {
  return {route: {distanceMeters, durationSeconds: 3000 + distanceMeters / 10, elevationGainMeters,
    geometry: {type: 'LineString', coordinates: points.map(p => [p.longitude, p.latitude] as [number, number])},
    // Like real ORS answers, the legs add up to the totals; otherwise there is no selected route to prepare for.
    legs: points.slice(1).map((_, i) => ({distanceMeters: distanceMeters / (points.length - 1), durationSeconds: (3000 + distanceMeters / 10) / (points.length - 1), startIndex: i, endIndex: i + 1}))},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
}
const hut: RoutePoi = {id: 'osm-node-11', osmType: 'node', osmId: 11, category: 'mountain_hut', name: 'Koča pod Vrhom',
  ...HUT, locationKind: 'node', distanceFromRouteMeters: 55, alongRouteMeters: 1500};
const water: RoutePoi = {id: 'osm-way-12', osmType: 'way', osmId: 12, category: 'drinking_water', name: null,
  latitude: 46.3001, longitude: 14.03, locationKind: 'area_centre', distanceFromRouteMeters: 120, alongRouteMeters: 2300};
const response = (extra: Partial<RoutePoisResponse> = {}): RoutePoisResponse => ({status: 'complete', reason: null,
  coverage: {coveredMeters: 3000, totalMeters: 3000, chunks: 1, coveredChunks: 1}, corridorMeters: 300,
  retrievedAt: '2026-12-06T10:15:00.000Z', source: 'openstreetmap', attribution: '© OpenStreetMap contributors',
  queryVersion: 'f4-1', items: [hut, water], ...extra});

beforeEach(() => { resetRoutePreviews(); plan.mockReset(); pois.mockReset(); process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com'; });
const create = () => within(screen.getByTestId('create-route-screen'));
async function calculatedRoute() {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name: 'Ustvari svojo pot'}));
  for (const point of [A, B]) await fireEvent(create().getByTestId('native-map'), 'press', {nativeEvent: {coordinate: point}});
  plan.mockResolvedValueOnce(planFor([A, B], 3000));
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj pot'}));
  expect(create().getByText('3,0 km')).toBeTruthy();
}
async function findPois(value: RoutePoisResponse | Error = response()) {
  if (value instanceof Error) pois.mockRejectedValueOnce(value); else pois.mockResolvedValueOnce(value);
  await fireEvent.press(create().getByRole('button', {name: stopStrings.find}));
}

test('F4 AC11: discovery is on demand and shows real candidates with source, kind, distance and caveats', async () => {
  await calculatedRoute();
  expect(pois).not.toHaveBeenCalled();
  await findPois();
  expect(pois).toHaveBeenCalledTimes(1);
  expect(pois.mock.calls[0]![2]).toBe(false);
  expect(create().getByText('Najdeni 2 točki ob poti')).toBeTruthy();
  expect(create().getByText(/© OpenStreetMap contributors · pridobljeno ob/)).toBeTruthy();
  expect(create().getByText('Koča pod Vrhom')).toBeTruthy();
  expect(create().getByText(stopStrings.unnamed)).toBeTruthy();
  expect(create().getByText('~55 m od trase · točka OSM')).toBeTruthy();
  expect(create().getByText('~120 m od trase · približno središče območja')).toBeTruthy();
  expect(create().getByText(stopStrings.hutNote)).toBeTruthy();
  expect(create().getByText(stopStrings.waterNote)).toBeTruthy();
  expect(create().getByText(stopStrings.disclaimer)).toBeTruthy();
  expect(create().getAllByTestId('poi-marker')).toHaveLength(2);
  expect(plan).toHaveBeenCalledTimes(1);
});

test('F4 AC11: empty, partial, unavailable, too long and offline states are distinct', async () => {
  await calculatedRoute();
  await findPois(response({items: []}));
  expect(create().getByText(stopStrings.empty)).toBeTruthy();
  expect(stopStrings.empty.startsWith('Iskanje je uspelo')).toBe(true);
  for (const failure of [stopStrings.overloaded, stopStrings.unavailable, stopStrings.invalidProvider]) expect(failure).toMatch(/^Iskanje ni uspelo.*To ni prazen rezultat/);
  const refresh = async (value: RoutePoisResponse | Error) => {
    if (value instanceof Error) pois.mockRejectedValueOnce(value); else pois.mockResolvedValueOnce(value);
    await fireEvent.press(create().getByRole('button', {name: stopStrings.refresh}));
  };
  await refresh(response({status: 'partial', reason: 'timeout', items: [hut], coverage: {coveredMeters: 1500, totalMeters: 3000, chunks: 2, coveredChunks: 1}}));
  expect(create().getByText('Pregledanih 1,5 km od 3,0 km trase. Seznam je nepopoln. Del trase ni bil pregledan, ker storitev Overpass ni odgovorila pravočasno.')).toBeTruthy();
  expect(create().getByText('Najdena 1 točka ob poti')).toBeTruthy();
  await refresh(response({status: 'unavailable', reason: 'provider_error', items: [], coverage: {coveredMeters: 0, totalMeters: 3000, chunks: 1, coveredChunks: 0}}));
  expect(create().getByText(stopStrings.unavailable)).toBeTruthy();
  expect(create().queryByText(stopStrings.empty)).toBeNull();
  // iPhone regression: a slow/overloaded Overpass must never read as "no results".
  await refresh(response({status: 'unavailable', reason: 'timeout', items: [], coverage: {coveredMeters: 0, totalMeters: 3000, chunks: 1, coveredChunks: 0}}));
  expect(create().getByText(stopStrings.overloaded)).toBeTruthy();
  expect(create().queryByText(stopStrings.empty)).toBeNull();
  expect(create().queryByText(/Najden/)).toBeNull();
  await refresh(response({status: 'unavailable', reason: 'invalid_response', items: []}));
  expect(create().getByText(stopStrings.invalidProvider)).toBeTruthy();
  await refresh(response({status: 'unavailable', reason: 'too_long', items: []}));
  expect(create().getByText(stopStrings.tooLong)).toBeTruthy();
  await refresh(new PlanClientError(stopStrings.errors.network));
  expect(create().getByText(stopStrings.errors.network)).toBeTruthy();
  // The plan is never affected by discovery failures.
  expect(create().getByText('3,0 km')).toBeTruthy();
  expect(plan).toHaveBeenCalledTimes(1);
});

test('F4 AC8: add as stop → proposal with delta → discard keeps the plan; accept adds the stop; undo restores without a request', async () => {
  await calculatedRoute();
  await findPois();
  let resolve!: (value: HikePlanResponse) => void;
  plan.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  await fireEvent.press(create().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  expect(plan.mock.calls[1]![1]).toMatchObject({start: A, via: [HUT], end: B});
  expect(create().getByText(stopStrings.proposing)).toBeTruthy();
  expect(create().getByText('3,0 km')).toBeTruthy();
  await act(async () => resolve(planFor([A, HUT, B], 4200, 420)));
  expect(create().getByText(stopStrings.proposalHeading)).toBeTruthy();
  expect(create().getByText('+1,2 km')).toBeTruthy();
  expect(create().getByText('+2 min')).toBeTruthy();
  expect(create().getByText('↑ +120 m')).toBeTruthy();
  expect(create().getByText(/Trasa se točki približa na ~0 m/)).toBeTruthy();
  expect(create().getByTestId('proposal-line')).toBeTruthy();
  // Nothing replaced yet.
  expect(create().queryByText('Vmesna točka 1')).toBeNull();

  await fireEvent.press(create().getByRole('button', {name: stopStrings.discard}));
  expect(create().queryByText(stopStrings.proposalHeading)).toBeNull();
  expect(create().queryByText('Vmesna točka 1')).toBeNull();
  expect(create().getByText('3,0 km')).toBeTruthy();

  plan.mockResolvedValueOnce(planFor([A, HUT, B], 4200, 420));
  await fireEvent.press(create().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  await fireEvent.press(create().getByRole('button', {name: stopStrings.accept}));
  expect(create().getByText('4,2 km')).toBeTruthy();
  expect(create().getByText('Vmesna točka 1')).toBeTruthy();
  expect(create().getByText('Postanek: Koča pod Vrhom')).toBeTruthy();
  expect(create().getByText('Skupaj načrtovanih odmorov: 15 min')).toBeTruthy();
  // Revised D5: keep the original candidates, with current local distances.
  expect(create().getByText(stopStrings.previouslyFound(2))).toBeTruthy();
  expect(create().getByText(stopStrings.retainedCandidates)).toBeTruthy();
  expect(create().getByText(stopStrings.inPlan)).toBeTruthy();
  expect(create().getByRole('button', {name: `Dodaj kot postanek: ${stopStrings.unnamed}`})).toBeEnabled();
  expect(create().queryAllByTestId('poi-marker')).toHaveLength(2);
  expect(create().queryByText('~120 m od trase · približno središče območja')).toBeNull();
  expect(pois).toHaveBeenCalledTimes(1);

  await fireEvent.press(create().getByRole('button', {name: stopStrings.undo}));
  expect(create().getByText('3,0 km')).toBeTruthy();
  expect(create().queryByText('Vmesna točka 1')).toBeNull();
  expect(plan).toHaveBeenCalledTimes(3);
  expect(pois).toHaveBeenCalledTimes(1);
  expect(create().getByText('Najdeni 2 točki ob poti')).toBeTruthy();
  expect(create().getByText('~120 m od trase · približno središče območja')).toBeTruthy();
  expect(create().queryByText(stopStrings.retainedCandidates)).toBeNull();
});

test('revised F4 D5: add successive candidates without re-search; failure, undo and manual edits preserve the right boundaries', async () => {
  await calculatedRoute();
  const spring = {...water, name: 'Izvir', locationKind: 'node' as const};
  await findPois(response({status: 'partial', reason: 'timeout', items: [hut, spring],
    coverage: {coveredMeters: 1500, totalMeters: 3000, chunks: 2, coveredChunks: 1}}));
  plan.mockResolvedValueOnce(planFor([A, HUT, B], 4200));
  await fireEvent.press(create().getByRole('button', {name: stopStrings.addLabel(hut.name!)}));
  await fireEvent.press(create().getByRole('button', {name: stopStrings.accept}));
  expect(create().getByText(stopStrings.retainedCandidates)).toBeTruthy();
  expect(create().getByText(/Pregledanih 1,5 km od 3,0 km/)).toBeTruthy();
  expect(create().getByText(/© OpenStreetMap contributors · pridobljeno ob/)).toBeTruthy();

  plan.mockRejectedValueOnce(new PlanClientError(strings.errors.network));
  await fireEvent.press(create().getByRole('button', {name: stopStrings.addLabel('Izvir')}));
  expect(create().getByText('4,2 km')).toBeTruthy();
  expect(create().getByText(stopStrings.previouslyFound(2))).toBeTruthy();
  expect(create().getAllByTestId('poi-marker')).toHaveLength(2);
  await fireEvent.press(create().getByRole('button', {name: stopStrings.discard}));

  plan.mockImplementationOnce(async (_url, input) => planFor([input.start, ...input.via!, input.end], 4800));
  await fireEvent.press(create().getByRole('button', {name: stopStrings.addLabel('Izvir')}));
  expect(plan.mock.calls.at(-1)![1]).toMatchObject({start: A, via: [HUT, {latitude: spring.latitude, longitude: spring.longitude}], end: B});
  await fireEvent.press(create().getByRole('button', {name: stopStrings.accept}));
  expect(create().getByText('4,8 km')).toBeTruthy();
  expect(create().getAllByText(stopStrings.inPlan)).toHaveLength(2);
  expect(pois).toHaveBeenCalledTimes(1);

  await fireEvent.press(create().getByRole('button', {name: stopStrings.undo}));
  expect(create().getByText('4,2 km')).toBeTruthy();
  expect(create().getByRole('button', {name: stopStrings.addLabel('Izvir')})).toBeEnabled();
  expect(create().getByText(stopStrings.retainedCandidates)).toBeTruthy();
  expect(plan).toHaveBeenCalledTimes(4);
  expect(pois).toHaveBeenCalledTimes(1);

  await fireEvent(create().getByTestId('native-map'), 'press', {nativeEvent: {coordinate: {latitude: 46.31, longitude: 14.035}}});
  expect(create().queryAllByTestId('poi-marker')).toHaveLength(0);
  expect(create().queryByRole('button', {name: stopStrings.addLabel('Izvir')})).toBeNull();
  expect(pois).toHaveBeenCalledTimes(1);
});

test('F4 AC8: a failed or offline detour keeps the previous plan; a far snap is flagged; area centres need confirmation', async () => {
  await calculatedRoute();
  await findPois();
  plan.mockRejectedValueOnce(new PlanClientError(strings.errors.network));
  await fireEvent.press(create().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  expect(create().getByText(strings.errors.network)).toBeTruthy();
  expect(create().getByText('3,0 km')).toBeTruthy();
  expect(create().queryByText('Vmesna točka 1')).toBeNull();
  plan.mockRejectedValueOnce(new PlanClientError(strings.errors.noRoute));
  await fireEvent.press(create().getByRole('button', {name: createRetry}));
  expect(create().getByText(stopStrings.proposalFailed)).toBeTruthy();
  await fireEvent.press(create().getByRole('button', {name: stopStrings.discard}));

  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(create().getByRole('button', {name: `Dodaj kot postanek: ${stopStrings.unnamed}`}));
  expect(alert).toHaveBeenCalledWith(stopStrings.areaTitle, stopStrings.areaBody, expect.any(Array));
  expect(plan).toHaveBeenCalledTimes(3);
  // The router attached the point ~110 m away from the requested centre.
  const snapped = {latitude: 46.3011, longitude: 14.03};
  plan.mockResolvedValueOnce(planFor([A, snapped, B], 3600));
  await act(async () => alert.mock.calls.at(-1)![2]![1]!.onPress?.());
  expect(create().getByText(/Pozor: izračunana trasa se točki približa šele na ~1\d\d m/)).toBeTruthy();
  await fireEvent.press(create().getByRole('button', {name: stopStrings.accept}));
  expect(create().getByText(`Postanek: Vodni vir (oznaka OSM) (${stopStrings.stopFar})`)).toBeTruthy();
  alert.mockRestore();
});
const createRetry = 'Poskusi znova';

/** Breaks are edited on "Priprava" (UI2 §3.3); Back returns to the editor. */
async function editBreak(...steps: string[]) {
  await fireEvent.press(create().getByRole('button', {name: 'Priprava'}));
  const prep = within(screen.getByTestId('create-preparation-screen'));
  await fireEvent.press(prep.getByRole('button', {name: /^Odmori: |^Dodaj odmor$/}));
  const sheet = within(screen.getByTestId('breaks-sheet'));
  for (const name of steps) await fireEvent.press(sheet.getByRole('button', {name}));
  await fireEvent.press(sheet.getByRole('button', {name: 'Shrani'}));
  await fireEvent.press(prep.getByRole('button', {name: 'Nazaj'}));
}
test('F4 AC9/AC10: break edits never route; stops are saved and reopened from Moje poti', async () => {
  await calculatedRoute();
  await findPois();
  plan.mockResolvedValueOnce(planFor([A, HUT, B], 4200));
  await fireEvent.press(create().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  await fireEvent.press(create().getByRole('button', {name: stopStrings.accept}));
  await editBreak('Daljši odmor: Koča pod Vrhom', 'Daljši odmor: Koča pod Vrhom');
  expect(create().getByText('Odmor: 25 min')).toBeTruthy();
  expect(create().getByText('Skupaj načrtovanih odmorov: 25 min')).toBeTruthy();
  expect(create().queryByText(/Prejšnji izračun/)).toBeNull();
  expect(plan).toHaveBeenCalledTimes(2);

  await fireEvent.changeText(create().getByLabelText('Ime načrta'), 'S kočo');
  await fireEvent.press(create().getByRole('button', {name: 'Shrani'}));
  await waitFor(() => expect(create().getByText('Shranjeno v Moje poti (različica 1).')).toBeTruthy());
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(create().getByRole('button', {name: 'Nov osnutek'}));
  await act(async () => alert.mock.calls.at(-1)![2]![1]!.onPress?.());
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  const saved = within(screen.getByTestId('saved-plans-screen'));
  await waitFor(() => expect(saved.getByText('S kočo')).toBeTruthy());
  await editPlan('S kočo', alert, act);
  expect(create().getByText('Urejaš shranjeni načrt: S kočo (različica 1)')).toBeTruthy();
  expect(create().getByText('Postanek: Koča pod Vrhom')).toBeTruthy();
  expect(create().getByText('Odmor: 25 min')).toBeTruthy();
  expect(plan).toHaveBeenCalledTimes(2);
  expect(pois).toHaveBeenCalledTimes(1);

  await editBreak('Krajši odmor: Koča pod Vrhom');
  await fireEvent.press(create().getByRole('button', {name: 'Shrani spremembe'}));
  await waitFor(() => expect(create().getByText('Shranjeno v Moje poti (različica 2).')).toBeTruthy());
  alert.mockRestore();
});

// iPhone regression (2026-12-06): an unfinished Create draft looked lost because the
// planning tab always opened the two-point Planner. UI1 keeps the rule for "+ Nova pot".
test('F4 regression: "Nova pot" returns to the unfinished Create draft; Planner offers a way back to it', async () => {
  await render(<App />);
  // The Planner was used last and has no draft entry yet.
  await openPlanner();
  expect(screen.getByTestId('planner-screen')).toBeTruthy();
  expect(screen.queryByRole('button', {name: /Nadaljuj osnutek/})).toBeNull();

  await fireEvent.press(screen.getByRole('tab', {name: 'Domov'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Ustvari svojo pot'}));
  for (const point of [A, B]) await fireEvent(create().getByTestId('native-map'), 'press', {nativeEvent: {coordinate: point}});
  expect(screen.getByRole('tab', {name: 'Poti'})).toBeSelected();
  await fireEvent.press(screen.getByRole('tab', {name: 'Domov'}));
  expect(screen.queryByTestId('create-route-screen')).toBeNull();
  await openPlanner();
  expect(create().getByText('Izhodišče')).toBeTruthy();
  expect(create().getByText('Cilj')).toBeTruthy();
  expect(plan).not.toHaveBeenCalled();
});

test('F4 regression: the Planner shows "Nadaljuj osnutek" only for a non-empty draft', async () => {
  const { renderHook } = require('@testing-library/react-native');
  const { usePlanningSession } = require('../src/use-planning-session');
  const { PlannerScreen } = require('../src/screens/PlannerScreen');
  const { SafeAreaProvider } = require('react-native-safe-area-context');
  const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 0, left: 0, right: 0, bottom: 0}};
  const planner = (points: number) => <SafeAreaProvider initialMetrics={metrics}>
    <PlannerScreen session={hook.result.current} active={false} onPrepare={() => {}} onView3D={() => {}} draftPoints={points} onResumeDraft={resume} /></SafeAreaProvider>;
  const hook = await renderHook(() => usePlanningSession());
  const resume = jest.fn();
  const view = await render(planner(3));
  await fireEvent.press(screen.getByRole('button', {name: 'Nadaljuj osnutek »Ustvari svojo pot« (3 točke)'}));
  expect(resume).toHaveBeenCalledTimes(1);
  await view.rerender(planner(0));
  expect(screen.queryByRole('button', {name: /Nadaljuj osnutek/})).toBeNull();
});
