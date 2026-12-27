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
import { figures, newRoute, openHome, openNewRoute, openPoint, panel, pointNames, settle, showRegion, tapMap, useFakeClock } from './new-route-actions';
import App from '../App';
import { editPlan, savePlan } from './my-routes-harness';

// F4 UI flows (docs/product/F4_POI_STOPS.md AC8/AC9/AC11). Only the native map, the
// planning HTTP client and the POI HTTP client are mocked; sessions and storage are real.
jest.mock('react-native-maps', () => jest.requireActual<typeof import('./native-map-mock')>('./native-map-mock').nativeMapModule);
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

useFakeClock();
beforeEach(() => { resetRoutePreviews(); plan.mockReset(); pois.mockReset(); process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com'; });
/** "Ob poti" is a sheet (UI6 §3.3); the proposal replaces the list of points in the panel, so the map stays visible. */
const stops = () => within(screen.getByTestId('stops-sheet'));
const openStops = () => fireEvent.press(newRoute().getByRole('button', {name: 'Ob poti'}));
const closeStops = () => fireEvent.press(stops().getByRole('button', {name: 'Zapri'}));
const undo = () => fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
const NEAR = {latitude: 46.3, longitude: 14.02, latitudeDelta: 0.06, longitudeDelta: 0.09};
async function calculatedRoute() {
  await render(<App />);
  await openNewRoute(); await showRegion(NEAR);
  plan.mockResolvedValueOnce(planFor([A, B], 3000));
  await tapMap(A); await tapMap(B); await settle();
  expect(figures()).toMatch(/^3,0 km/);
}
async function findPois(value: RoutePoisResponse | Error = response()) {
  if (value instanceof Error) pois.mockRejectedValueOnce(value); else pois.mockResolvedValueOnce(value);
  await openStops();
  await fireEvent.press(stops().getByRole('button', {name: stopStrings.find}));
}

test('F4 AC11: discovery is on demand and shows real candidates with source, kind, distance and caveats', async () => {
  await calculatedRoute();
  expect(pois).not.toHaveBeenCalled();
  await findPois();
  expect(pois).toHaveBeenCalledTimes(1);
  expect(pois.mock.calls[0]![2]).toBe(false);
  expect(stops().getByText('Najdeni 2 točki ob poti')).toBeTruthy();
  expect(stops().getByText(/© OpenStreetMap contributors · pridobljeno ob/)).toBeTruthy();
  expect(stops().getByText('Koča pod Vrhom')).toBeTruthy();
  expect(stops().getByText(stopStrings.unnamed)).toBeTruthy();
  expect(stops().getByText('~55 m od trase · točka OSM')).toBeTruthy();
  expect(stops().getByText('~120 m od trase · približno središče območja')).toBeTruthy();
  expect(stops().getByText(stopStrings.hutNote)).toBeTruthy();
  expect(stops().getByText(stopStrings.waterNote)).toBeTruthy();
  expect(stops().getByText(stopStrings.disclaimer)).toBeTruthy();
  expect(newRoute().getAllByTestId('poi-marker', {includeHiddenElements: true})).toHaveLength(2);
  expect(plan).toHaveBeenCalledTimes(1);
});

test('F4 AC11: empty, partial, unavailable, too long and offline states are distinct', async () => {
  await calculatedRoute();
  await findPois(response({items: []}));
  expect(stops().getByText(stopStrings.empty)).toBeTruthy();
  expect(stopStrings.empty.startsWith('Iskanje je uspelo')).toBe(true);
  for (const failure of [stopStrings.overloaded, stopStrings.unavailable, stopStrings.invalidProvider]) expect(failure).toMatch(/^Iskanje ni uspelo.*To ni prazen rezultat/);
  const refresh = async (value: RoutePoisResponse | Error) => {
    if (value instanceof Error) pois.mockRejectedValueOnce(value); else pois.mockResolvedValueOnce(value);
    await fireEvent.press(stops().getByRole('button', {name: stopStrings.refresh}));
  };
  await refresh(response({status: 'partial', reason: 'timeout', items: [hut], coverage: {coveredMeters: 1500, totalMeters: 3000, chunks: 2, coveredChunks: 1}}));
  expect(stops().getByText('Pregledanih 1,5 km od 3,0 km trase. Seznam je nepopoln. Del trase ni bil pregledan, ker storitev Overpass ni odgovorila pravočasno.')).toBeTruthy();
  expect(stops().getByText('Najdena 1 točka ob poti')).toBeTruthy();
  await refresh(response({status: 'unavailable', reason: 'provider_error', items: [], coverage: {coveredMeters: 0, totalMeters: 3000, chunks: 1, coveredChunks: 0}}));
  expect(stops().getByText(stopStrings.unavailable)).toBeTruthy();
  expect(stops().queryByText(stopStrings.empty)).toBeNull();
  // iPhone regression: a slow/overloaded Overpass must never read as "no results".
  await refresh(response({status: 'unavailable', reason: 'timeout', items: [], coverage: {coveredMeters: 0, totalMeters: 3000, chunks: 1, coveredChunks: 0}}));
  expect(stops().getByText(stopStrings.overloaded)).toBeTruthy();
  expect(stops().queryByText(stopStrings.empty)).toBeNull();
  expect(stops().queryByText(/Najden/)).toBeNull();
  await refresh(response({status: 'unavailable', reason: 'invalid_response', items: []}));
  expect(stops().getByText(stopStrings.invalidProvider)).toBeTruthy();
  await refresh(response({status: 'unavailable', reason: 'too_long', items: []}));
  expect(stops().getByText(stopStrings.tooLong)).toBeTruthy();
  await refresh(new PlanClientError(stopStrings.errors.network));
  expect(stops().getByText(stopStrings.errors.network)).toBeTruthy();
  // The plan is never affected by discovery failures.
  await closeStops(); expect(figures()).toMatch(/^3,0 km/);
  expect(plan).toHaveBeenCalledTimes(1);
});

test('F4 AC8, UI6 AC7: add as stop → proposal with delta → discard keeps the plan; accept adds the stop; undo restores without a request', async () => {
  await calculatedRoute();
  await findPois();
  let resolve!: (value: HikePlanResponse) => void;
  plan.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  await fireEvent.press(stops().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  expect(plan.mock.calls[1]![1]).toMatchObject({start: A, via: [HUT], end: B});
  expect(screen.queryByTestId('stops-sheet')).toBeNull();   // the map shows the detour
  expect(panel().getByText(stopStrings.proposing)).toBeTruthy();
  expect(newRoute().getAllByTestId('route-line')).toHaveLength(1);
  await act(async () => resolve(planFor([A, HUT, B], 4200, 420)));
  expect(panel().getByText(stopStrings.proposalHeading)).toBeTruthy();
  expect(panel().getByText('+1,2 km')).toBeTruthy();
  expect(panel().getByText('+2 min')).toBeTruthy();
  expect(panel().getByText('↑ +120 m')).toBeTruthy();
  expect(panel().getByText(/Trasa se točki približa na ~0 m/)).toBeTruthy();
  expect(newRoute().getByTestId('proposal-line')).toBeTruthy();
  await settle(); expect(plan).toHaveBeenCalledTimes(2);   // nothing is calculated for a proposal by itself

  await fireEvent.press(panel().getByRole('button', {name: stopStrings.discard}));
  expect(panel().queryByText(stopStrings.proposalHeading)).toBeNull();
  expect(pointNames()).toEqual(['1. Izhodišče', '2. Cilj']);
  expect(figures()).toMatch(/^3,0 km/);

  plan.mockResolvedValueOnce(planFor([A, HUT, B], 4200, 420));
  await openStops();
  await fireEvent.press(stops().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  await fireEvent.press(panel().getByRole('button', {name: stopStrings.accept}));
  expect(figures()).toMatch(/^4,2 km/);
  expect(pointNames()).toEqual(['1. Izhodišče', '2. Koča pod Vrhom, Planinska koča · Odmor: 15 min', '3. Cilj']);
  await settle(); expect(plan).toHaveBeenCalledTimes(3);   // the accepted detour is the calculation
  // Revised D5: keep the original candidates, with current local distances.
  await openStops();
  expect(stops().getByText(stopStrings.previouslyFound(2))).toBeTruthy();
  expect(stops().getByText(stopStrings.retainedCandidates)).toBeTruthy();
  expect(stops().getByText(stopStrings.inPlan)).toBeTruthy();
  expect(stops().getByRole('button', {name: `Dodaj kot postanek: ${stopStrings.unnamed}`})).toBeEnabled();
  expect(newRoute().queryAllByTestId('poi-marker')).toHaveLength(2);
  expect(stops().queryByText('~120 m od trase · približno središče območja')).toBeNull();
  expect(pois).toHaveBeenCalledTimes(1);

  await fireEvent.press(stops().getByRole('button', {name: stopStrings.undo}));
  expect(figures()).toMatch(/^3,0 km/);
  expect(pointNames()).toHaveLength(2);
  await settle();
  expect(plan).toHaveBeenCalledTimes(3);
  expect(pois).toHaveBeenCalledTimes(1);
  if (!screen.queryByTestId('stops-sheet')) await openStops();
  expect(stops().getByText('Najdeni 2 točki ob poti')).toBeTruthy();
  expect(stops().getByText('~120 m od trase · približno središče območja')).toBeTruthy();
  expect(stops().queryByText(stopStrings.retainedCandidates)).toBeNull();
});

test('revised F4 D5: add successive candidates without re-search; failure, undo and manual edits preserve the right boundaries', async () => {
  await calculatedRoute();
  const spring = {...water, name: 'Izvir', locationKind: 'node' as const};
  await findPois(response({status: 'partial', reason: 'timeout', items: [hut, spring],
    coverage: {coveredMeters: 1500, totalMeters: 3000, chunks: 2, coveredChunks: 1}}));
  plan.mockResolvedValueOnce(planFor([A, HUT, B], 4200));
  await fireEvent.press(stops().getByRole('button', {name: stopStrings.addLabel(hut.name!)}));
  await fireEvent.press(panel().getByRole('button', {name: stopStrings.accept}));
  await openStops();
  expect(stops().getByText(stopStrings.retainedCandidates)).toBeTruthy();
  expect(stops().getByText(/Pregledanih 1,5 km od 3,0 km/)).toBeTruthy();
  expect(stops().getByText(/© OpenStreetMap contributors · pridobljeno ob/)).toBeTruthy();

  plan.mockRejectedValueOnce(new PlanClientError(strings.errors.network));
  await fireEvent.press(stops().getByRole('button', {name: stopStrings.addLabel('Izvir')}));
  expect(panel().getByText(strings.errors.network)).toBeTruthy();
  expect(newRoute().getAllByTestId('poi-marker')).toHaveLength(2);
  await fireEvent.press(panel().getByRole('button', {name: stopStrings.discard}));
  expect(figures()).toMatch(/^4,2 km/);

  plan.mockImplementationOnce(async (_url, input) => planFor([input.start, ...input.via!, input.end], 4800));
  await openStops();
  await fireEvent.press(stops().getByRole('button', {name: stopStrings.addLabel('Izvir')}));
  expect(plan.mock.calls.at(-1)![1]).toMatchObject({start: A, via: [HUT, {latitude: spring.latitude, longitude: spring.longitude}], end: B});
  await fireEvent.press(panel().getByRole('button', {name: stopStrings.accept}));
  expect(figures()).toMatch(/^4,8 km/);
  await openStops(); expect(stops().getAllByText(stopStrings.inPlan)).toHaveLength(2); await closeStops();
  expect(pois).toHaveBeenCalledTimes(1);

  await undo();
  expect(figures()).toMatch(/^4,2 km/);
  await openStops();
  expect(stops().getByRole('button', {name: stopStrings.addLabel('Izvir')})).toBeEnabled();
  expect(stops().getByText(stopStrings.retainedCandidates)).toBeTruthy();
  await closeStops(); await settle();
  expect(plan).toHaveBeenCalledTimes(4);
  expect(pois).toHaveBeenCalledTimes(1);

  await tapMap({latitude: 46.0, longitude: 14.6});
  expect(newRoute().queryAllByTestId('poi-marker')).toHaveLength(0);
  expect(newRoute().queryByRole('button', {name: 'Ob poti'})).toBeNull();
  expect(pois).toHaveBeenCalledTimes(1);
});

test('F4 AC8: a failed or offline detour keeps the previous plan; a far snap is flagged; area centres need confirmation', async () => {
  await calculatedRoute();
  await findPois();
  plan.mockRejectedValueOnce(new PlanClientError(strings.errors.network));
  await fireEvent.press(stops().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  expect(panel().getByText(strings.errors.network)).toBeTruthy();
  plan.mockRejectedValueOnce(new PlanClientError(strings.errors.noRoute));
  await fireEvent.press(panel().getByRole('button', {name: 'Poskusi znova'}));
  expect(panel().getByText(stopStrings.proposalFailed)).toBeTruthy();
  await fireEvent.press(panel().getByRole('button', {name: stopStrings.discard}));
  expect(figures()).toMatch(/^3,0 km/); expect(pointNames()).toHaveLength(2);

  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await openStops();
  await fireEvent.press(stops().getByRole('button', {name: `Dodaj kot postanek: ${stopStrings.unnamed}`}));
  expect(alert).toHaveBeenCalledWith(stopStrings.areaTitle, stopStrings.areaBody, expect.any(Array));
  expect(plan).toHaveBeenCalledTimes(3);
  // The router attached the point ~110 m away from the requested centre.
  const snapped = {latitude: 46.3011, longitude: 14.03};
  plan.mockResolvedValueOnce(planFor([A, snapped, B], 3600));
  await act(async () => alert.mock.calls.at(-1)![2]![1]!.onPress?.());
  expect(panel().getByText(/Pozor: izračunana trasa se točki približa šele na ~1\d\d m/)).toBeTruthy();
  await fireEvent.press(panel().getByRole('button', {name: stopStrings.accept}));
  expect(pointNames()[1]).toContain(stopStrings.stopFar);
  alert.mockRestore();
});

const prep = () => within(screen.getByTestId('create-preparation-screen'));
/** Breaks are edited on "Priprava" (UI2 §3.3). */
async function editBreak(...steps: string[]) {
  await fireEvent.press(prep().getByRole('button', {name: /^Odmori: |^Dodaj odmor$/}));
  const sheet = within(screen.getByTestId('breaks-sheet'));
  for (const name of steps) await fireEvent.press(sheet.getByRole('button', {name}));
  await fireEvent.press(sheet.getByRole('button', {name: 'Shrani'}));
}
const toRoute = () => fireEvent.press(prep().getByRole('button', {name: 'Nazaj'}));
const toPreparation = () => fireEvent.press(newRoute().getByRole('button', {name: 'Naprej'}));
test('F4 AC9/AC10, UI6 AC6: break edits never route; a break moves with its stop; stops are saved and reopened from Moje poti', async () => {
  await calculatedRoute();
  await findPois();
  plan.mockResolvedValueOnce(planFor([A, HUT, B], 4200));
  await fireEvent.press(stops().getByRole('button', {name: 'Dodaj kot postanek: Koča pod Vrhom'}));
  await fireEvent.press(panel().getByRole('button', {name: stopStrings.accept}));
  await toPreparation(); await editBreak('Daljši odmor: Koča pod Vrhom', 'Daljši odmor: Koča pod Vrhom'); await toRoute();
  const withBreak = '2. Koča pod Vrhom, Planinska koča · Odmor: 25 min';
  expect(pointNames()[1]).toBe(withBreak);
  await settle(); expect(plan).toHaveBeenCalledTimes(2);

  // Moved to another place between the points and back again, the stop keeps its break; so does undo after it was removed.
  await tapMap({latitude: 46.0, longitude: 14.6});
  await fireEvent.press((await openPoint(2)).getByRole('button', {name: 'Premakni dol'}));
  expect(pointNames()[2]).toBe(withBreak.replace('2.', '3.'));
  await fireEvent.press((await openPoint(3)).getByRole('button', {name: 'Odstrani'}));
  expect(pointNames().join()).not.toContain('Koča');
  await undo(); await undo(); await undo();
  expect(pointNames()).toEqual(['1. Izhodišče', withBreak, '3. Cilj']);
  await settle(); expect(plan).toHaveBeenCalledTimes(2);

  await toPreparation(); await savePlan('Shrani v Moje poti', 'S kočo');
  await waitFor(() => expect(prep().getByText('Načrt je shranjen.')).toBeTruthy());
  await toRoute(); await openHome(); await openNewRoute(); expect(pointNames()).toEqual([]);
  await openHome();
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  const saved = within(screen.getByTestId('saved-plans-screen'));
  await waitFor(() => expect(saved.getByText('S kočo')).toBeTruthy());
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await editPlan('S kočo', alert, act);
  expect(panel().getByText('Urejaš načrt »S kočo«.')).toBeTruthy();
  expect(pointNames()[1]).toBe(withBreak);
  expect(plan).toHaveBeenCalledTimes(2);
  expect(pois).toHaveBeenCalledTimes(1);

  await toPreparation(); await editBreak('Krajši odmor: Koča pod Vrhom');
  await savePlan('Shrani spremembe');
  await waitFor(() => expect(prep().getByText('Načrt je shranjen.')).toBeTruthy());
  alert.mockRestore();
});

// iPhone regression (2026-12-06): an unfinished draft looked lost because the planning tab always opened another screen.
test('F4 regression, UI6 AC10: "Nova pot" returns to the unfinished route', async () => {
  await render(<App />);
  await openNewRoute(); await showRegion(NEAR); await tapMap(A); await tapMap(B);
  await openHome();
  expect(screen.queryByTestId('new-route-screen')).toBeNull();
  await openNewRoute();
  expect(pointNames()).toEqual(['1. Izhodišče', '2. Cilj']);
  expect(plan).not.toHaveBeenCalled();
});
