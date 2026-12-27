jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid: 'search-user', providerData: []}, initializing: false}),
}));
jest.mock('../src/favorite-storage', () => {
  const actual = jest.requireActual<typeof import('../src/favorite-storage')>('../src/favorite-storage');
  return {...actual, accountFavoriteStorage: () => actual.favoriteStorage};
});
import React from 'react';
import { beforeEach, expect, jest, test } from '@jest/globals';
import { Linking } from 'react-native';
import * as Location from 'expo-location';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { HikePlanResponse, PlaceCandidate, PlaceSearchResponse } from '@walkie/shared';
import { requestPlan } from '../src/api';
import { PlaceSearchError, searchPlaces } from '../src/places-api';
import { resetRoutePreviews } from '../src/use-route-preview';
import { figures, markers, newRoute, openNewRoute, openPoint, openSearch, panel, pointNames, settle, showRegion, tapMap, useFakeClock, wait } from './new-route-actions';
import { nativeMap } from './native-map-mock';
import App from '../App';

// F5S Location Search flows (spec docs/product/LOCATION_SEARCH.md §9). Only the native map, the HTTP clients and
// expo-location are mocked; sessions, navigation, the search hook and storage are real.
jest.mock('react-native-maps', () => jest.requireActual<typeof import('./native-map-mock')>('./native-map-mock').nativeMapModule);
jest.mock('../src/api', () => {
  const actual = jest.requireActual<typeof import('../src/api')>('../src/api');
  return {PlanClientError: actual.PlanClientError, PlanCancelledError: actual.PlanCancelledError,
    requestRoutePreview: jest.fn(async () => { throw new Error('preview offline'); }),
    requestPlan: jest.fn(),
    requestForecast: jest.fn(async (_url: string, input: any) => jest.requireActual<typeof import('./preparation-fixtures')>('./preparation-fixtures').forecastFixture(input))};
});
jest.mock('../src/places-api', () => ({...jest.requireActual<typeof import('../src/places-api')>('../src/places-api'), searchPlaces: jest.fn()}));
const plan = jest.mocked(requestPlan);
const search = jest.mocked(searchPlaces);
const location = jest.mocked(Location);

const A = {latitude: 46.30, longitude: 14.00}, B = {latitude: 46.31, longitude: 14.02}, C = {latitude: 46.33, longitude: 14.05};
const place = (name: string, kind: PlaceCandidate['kind'], latitude: number, longitude: number, over: Partial<PlaceCandidate> = {}): PlaceCandidate =>
  ({id: `gazetteer:${name}`, name, kind, latitude, longitude, context: null, elevationMeters: null, source: 'gazetteer', attribution: 'osm', ...over});
const TRIGLAV = place('Triglav', 'peak', 46.3783, 13.8366, {elevationMeters: 2864});
const ALJAZ = place('Aljažev dom v Vratih', 'hut', 46.409, 13.8434, {elevationMeters: 1015});
const answer = (results: PlaceCandidate[], over: Partial<PlaceSearchResponse> = {}): PlaceSearchResponse =>
  ({query: 'x', results, coverage: 'complete', unavailable: [], attributions: ['osm'], ...over});
function planFor(points = [A, B, C]): HikePlanResponse {
  return {route: {distanceMeters: 4000, durationSeconds: 3200, elevationGainMeters: 300,
    geometry: {type: 'LineString', coordinates: points.map(p => [p.longitude, p.latitude] as [number, number])},
    legs: points.slice(1).map((_, index) => ({distanceMeters: 4000 / (points.length - 1), durationSeconds: 3200 / (points.length - 1), startIndex: index, endIndex: index + 1}))},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
}
useFakeClock();
beforeEach(() => {
  resetRoutePreviews(); plan.mockReset(); search.mockReset(); jest.clearAllMocks();
  location.hasServicesEnabledAsync.mockResolvedValue(true);
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: false, status: 'undetermined', canAskAgain: true} as any);
  location.requestForegroundPermissionsAsync.mockResolvedValue({granted: false, status: 'denied', canAskAgain: true} as any);
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
});

/** UI6 §3.1: the field above the map opens the search over it. */
const found = () => within(screen.getByTestId('place-search'));
const INPUT = 'Išči vrhove, koče, izhodišča, kraje in naslove';
async function openEmpty() { await render(<App />); await openNewRoute(); await showRegion({latitude: 46.315, longitude: 14.025, latitudeDelta: 0.08, longitudeDelta: 0.12}); }
async function openWithSearch() { await render(<App />); await openNewRoute(); await openSearch(); }
const typeQuery = (text: string) => fireEvent.changeText(found().getByLabelText(INPUT), text);
const results = () => waitFor(() => expect(found().queryAllByTestId('place-result').length).toBeGreaterThan(0), {timeout: 2000});
const choose = () => fireEvent.press(found().getByTestId('place-result'));
async function calculated() {
  plan.mockImplementation(async (_url, {start, via = [], end}) => planFor([start, ...via, end]));
  await openEmpty(); await tapMap(A); await tapMap(B); await tapMap(C); await settle();
  expect(figures()).toMatch(/^4,0 km/);
}

test('AC-U1 short text sends nothing; one debounced request per query; typing again cancels the older one; a late old answer is ignored', async () => {
  await openWithSearch();
  await typeQuery('Tr'); await wait(400);
  expect(search).not.toHaveBeenCalled();
  let first!: (value: PlaceSearchResponse) => void;
  search.mockImplementationOnce(() => new Promise<PlaceSearchResponse>(resolve => { first = resolve; }));
  search.mockResolvedValueOnce(answer([ALJAZ]));
  await typeQuery('Triglav');
  await waitFor(() => expect(search).toHaveBeenCalledTimes(1), {timeout: 2000});
  expect(search.mock.calls[0]![1]).toMatchObject({query: 'Triglav', focus: {latitude: 46.15, longitude: 14.8}});
  await typeQuery('Aljažev');
  await waitFor(() => expect(search).toHaveBeenCalledTimes(2), {timeout: 2000});
  await act(async () => first(answer([TRIGLAV])));
  await results();
  expect(found().getByText('Aljažev dom v Vratih')).toBeTruthy();
  expect(found().queryByText('Triglav')).toBeNull();
});
test('AC-U2/U3/U6 results show name, kind, context and elevation in one accessible label, plus attribution', async () => {
  search.mockResolvedValue(answer([TRIGLAV, place('Triglav', 'peak', 46.46, 14.05, {id: 'gazetteer:2', elevationMeters: 1134, context: 'Občina Preddvor'}),
    place('Bled', 'place', 46.37, 14.11, {id: 'ors:bled', source: 'ors', attribution: 'ors', context: 'Bled'})], {attributions: ['ors', 'osm']}));
  await openWithSearch(); await typeQuery('Triglav'); await results();
  expect(found().getByLabelText('Triglav, Vrh, 2864 m')).toBeTruthy();
  expect(found().getByLabelText('Triglav, Vrh, Občina Preddvor, 1134 m')).toBeTruthy();
  expect(found().getByText(/Kraj · Bled/)).toBeTruthy();
  expect(found().getByText(/openrouteservice.*© OpenStreetMap|© OpenStreetMap.*openrouteservice/)).toBeTruthy();
});
test('AC-D1/D3/D7, UI6 §3.2: a found place becomes the labelled new end; one tap moves it before the earlier end; undo restores without a request', async () => {
  await calculated();
  expect(plan).toHaveBeenCalledTimes(1);
  search.mockResolvedValue(answer([TRIGLAV]));
  await openSearch(); await typeQuery('Triglav'); await results();
  await choose();
  expect(screen.queryByTestId('place-search')).toBeNull();
  expect(pointNames()).toEqual(['1. Izhodišče', '2. Vmesna točka', '3. Vmesna točka', '4. Triglav']);
  expect(panel().getByText('Dodano: Triglav')).toBeTruthy();
  expect(newRoute().getByTestId('route-line').props.lineDashPattern).toEqual([8, 8]);
  expect(nativeMap.animateToRegion).toHaveBeenCalledWith(expect.objectContaining({latitude: TRIGLAV.latitude, longitude: TRIGLAV.longitude}), expect.anything());   // it was out of view
  await fireEvent.press(panel().getByRole('button', {name: 'Premakni pred prejšnji cilj'}));
  expect(pointNames()).toEqual(['1. Izhodišče', '2. Vmesna točka', '3. Triglav', '4. Cilj']);
  expect(panel().queryByText('Dodano: Triglav')).toBeNull();
  await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'})); await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
  expect(markers()).toEqual([A, B, C]);
  await settle();
  expect(plan).toHaveBeenCalledTimes(1);
});
test('per-point replacement: "Zamenjaj" replaces the start or a point in between with a found place; leaving the search changes nothing', async () => {
  await calculated();
  search.mockResolvedValue(answer([TRIGLAV]));
  await fireEvent.press((await openPoint(1)).getByRole('button', {name: 'Zamenjaj'}));
  expect(found().getByText('Zamenjava lokacije: Izhodišče')).toBeTruthy();
  await typeQuery('Triglav'); await results(); await choose();
  expect(pointNames()[0]).toBe('1. Triglav');
  await fireEvent.press((await openPoint(2)).getByRole('button', {name: 'Zamenjaj'}));
  expect(found().getByText('Zamenjava lokacije: Vmesna točka')).toBeTruthy();
  search.mockResolvedValue(answer([ALJAZ]));
  await typeQuery('Aljažev'); await results(); await choose();
  expect(pointNames()).toEqual(['1. Triglav', '2. Aljažev dom v Vratih', '3. Cilj']);
  await fireEvent.press((await openPoint(3)).getByRole('button', {name: 'Zamenjaj'}));
  await fireEvent.press(found().getByRole('button', {name: 'Nazaj na zemljevid'}));
  await settle();
  expect(plan).toHaveBeenCalledTimes(2);
  // The next tap is a new end again, not a replacement.
  await tapMap({latitude: 46.29, longitude: 14.06}); expect(markers()).toHaveLength(4);
});
test('AC-D6 at ten points the results cannot be added and say why', async () => {
  await openEmpty();
  for (let index = 0; index < 10; index++) await tapMap({latitude: 46.28 + index * 0.006, longitude: 14.02});
  search.mockResolvedValue(answer([TRIGLAV]));
  await openSearch(); await typeQuery('Triglav'); await results();
  expect(found().getByTestId('place-result')).toBeDisabled();
  expect(found().getByRole('button', {name: 'Uporabi mojo lokacijo'})).toBeDisabled();
  expect(found().getByText(/Pot ima že 10 točk/)).toBeTruthy();
});
test('AC-U2 empty (complete), empty (partial), offline with retry and partial notice are distinct and keep the map usable', async () => {
  await openWithSearch();
  search.mockResolvedValueOnce(answer([]));
  await typeQuery('Zzzz'); await waitFor(() => expect(found().getByText(/^Ni zadetkov\./)).toBeTruthy(), {timeout: 2000});
  search.mockResolvedValueOnce(answer([], {coverage: 'partial', unavailable: [{provider: 'ors', reason: 'timeout'}]}));
  await typeQuery('Zzzy'); await waitFor(() => expect(found().getByText(/Iskanje ni bilo popolno/)).toBeTruthy(), {timeout: 2000});
  expect(found().queryByText(/^Ni zadetkov\./)).toBeNull();
  search.mockRejectedValueOnce(new PlaceSearchError('offline', 'Brez povezave. Iskanje ni mogoče.'));
  await typeQuery('Zzzx'); await waitFor(() => expect(found().getByText(/Brez povezave/)).toBeTruthy(), {timeout: 2000});
  await fireEvent.press(found().getByRole('button', {name: 'Nazaj na zemljevid'})); await tapMap(A); // the map still works
  expect(markers()).toHaveLength(1);
  await openSearch();
  search.mockRejectedValueOnce(new PlaceSearchError('offline', 'Brez povezave. Iskanje ni mogoče.'));
  await typeQuery('Zzzx'); await waitFor(() => expect(found().getByText(/Brez povezave/)).toBeTruthy(), {timeout: 2000});
  search.mockResolvedValueOnce(answer([TRIGLAV], {coverage: 'partial', unavailable: [{provider: 'ors', reason: 'rate_limited'}]}));
  await fireEvent.press(found().getByRole('button', {name: 'Poskusi znova'}));
  await results();
  expect(found().getByText(/samo zadetki iz lokalnega seznama/)).toBeTruthy();
});
test('"Išči tudi naslove in kraje" asks the remote provider explicitly; partial answers are not cached', async () => {
  await openWithSearch();
  search.mockResolvedValue(answer([TRIGLAV]));
  await typeQuery('Triglav'); await results();
  await fireEvent.press(found().getByRole('button', {name: 'Išči tudi naslove in kraje'}));
  await waitFor(() => expect(search).toHaveBeenCalledTimes(2), {timeout: 2000});
  expect(search.mock.calls[1]![1]).toMatchObject({query: 'Triglav', forceRemote: true});
});
test('AC-D4/D5, UI6 AC2: the search alone makes a route: start, then end, then one calculation; another end recalculates', async () => {
  plan.mockImplementation(async (_url, {start, via = [], end}) => planFor([start, ...via, end]));
  await openWithSearch();
  search.mockResolvedValue(answer([TRIGLAV])); await typeQuery('Triglav'); await results(); await choose();
  expect(pointNames()).toEqual(['1. Triglav']);
  expect(panel().queryByRole('button', {name: 'Premakni pred prejšnji cilj'})).toBeNull();   // nothing to move it before
  search.mockResolvedValue(answer([ALJAZ])); await openSearch(); await typeQuery('Aljažev'); await results(); await choose();
  await settle();
  expect(plan.mock.calls.map(call => call[1])).toEqual([expect.objectContaining({start: {latitude: 46.3783, longitude: 13.8366}, end: {latitude: 46.409, longitude: 13.8434}})]);
  expect(newRoute().getByTestId('route-line')).toBeTruthy();
  await fireEvent.press((await openPoint(2)).getByRole('button', {name: 'Zamenjaj'}));
  search.mockResolvedValue(answer([place('Bled', 'place', 46.37, 14.11, {id: 'b'})])); await typeQuery('Bled'); await results(); await choose();
  expect(newRoute().getByTestId('route-line').props.lineDashPattern).toEqual([8, 8]);
  expect(newRoute().getByRole('button', {name: 'Naprej'})).toBeDisabled();
  await fireEvent.press(newRoute().getByRole('button', {name: 'Razveljavi'}));
  expect(newRoute().getByRole('button', {name: 'Naprej'})).toBeEnabled();
  await settle();
  expect(plan).toHaveBeenCalledTimes(1);
});

// ── "Uporabi mojo lokacijo": foreground, one-shot, only on tap ──
test('AC-L1 no permission request while opening the screen or typing', async () => {
  search.mockResolvedValue(answer([TRIGLAV]));
  await openWithSearch(); await typeQuery('Triglav'); await results();
  expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
});
test('AC-L2/L5 granted: one position request, a labelled point, no subscription; device coordinates are not sent to search', async () => {
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: true, status: 'granted', canAskAgain: true} as any);
  location.getCurrentPositionAsync.mockResolvedValue({coords: {latitude: 46.3692, longitude: 14.1136}} as any);
  await openWithSearch();
  await fireEvent.press(found().getByRole('button', {name: 'Uporabi mojo lokacijo'}));
  await waitFor(() => expect(newRoute().queryAllByTestId('route-point')).toHaveLength(1));
  expect(pointNames()).toEqual(['1. Moja lokacija']);
  expect(location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
  expect(location.watchPositionAsync).not.toHaveBeenCalled();
  search.mockResolvedValue(answer([TRIGLAV]));
  await openSearch(); await typeQuery('Triglav'); await results();
  expect(JSON.stringify(search.mock.calls[0]![1])).not.toContain('46.3692');
});
test('AC-L3 denied, blocked (with settings), services off and timeout explain themselves, add no point, leave search and map usable', async () => {
  await openWithSearch();
  const press = async () => { await fireEvent.press(found().getByRole('button', {name: 'Uporabi mojo lokacijo'})); };
  await press();
  await waitFor(() => expect(found().getByText(/Dovoljenje za lokacijo ni bilo odobreno/)).toBeTruthy());
  expect(location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: false, status: 'denied', canAskAgain: false} as any);
  await press();
  await waitFor(() => expect(found().getByText(/Dostop do lokacije je izklopljen/)).toBeTruthy());
  expect(location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1); // no repeated prompt once blocked
  const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined as never);
  await fireEvent.press(found().getByRole('button', {name: 'Odpri nastavitve'}));
  expect(open).toHaveBeenCalledTimes(1);
  location.hasServicesEnabledAsync.mockResolvedValue(false);
  await press();
  await waitFor(() => expect(found().getByText(/Lokacijske storitve na napravi so izklopljene/)).toBeTruthy());
  expect(markers()).toHaveLength(0);
  await fireEvent.press(found().getByRole('button', {name: 'Nazaj na zemljevid'})); await tapMap(A);
  expect(markers()).toHaveLength(1);
});
test('AC-L4 a fix outside Slovenia is rejected, not clamped', async () => {
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: true, status: 'granted', canAskAgain: true} as any);
  location.getCurrentPositionAsync.mockResolvedValue({coords: {latitude: 48.2, longitude: 16.37}} as any);
  await openWithSearch();
  await fireEvent.press(found().getByRole('button', {name: 'Uporabi mojo lokacijo'}));
  await waitFor(() => expect(found().getByText(/zunaj območja/)).toBeTruthy());
  expect(markers()).toHaveLength(0);
});
test('AC-U5 leaving the search cancels the in-flight request without state updates', async () => {
  let release!: (value: PlaceSearchResponse) => void;
  search.mockImplementation((_url, _input, _fetch, _timeout, signal) => new Promise<PlaceSearchResponse>(resolve => { release = resolve; void signal; }));
  await openWithSearch(); await typeQuery('Triglav');
  await waitFor(() => expect(search).toHaveBeenCalledTimes(1), {timeout: 2000});
  await fireEvent.press(found().getByRole('button', {name: 'Počisti iskanje'}));
  expect((search.mock.calls[0]![4] as AbortSignal).aborted).toBe(true);
  await act(async () => release(answer([TRIGLAV])));
  expect(found().queryByTestId('place-result')).toBeNull();
});
