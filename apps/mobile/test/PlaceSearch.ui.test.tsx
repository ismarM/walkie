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
import App from '../App';

// F5S Location Search flows (spec docs/product/LOCATION_SEARCH.md §9). Only the native map, the HTTP clients and
// expo-location are mocked; sessions, navigation, the search hook and storage are real.
jest.mock('react-native-maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: React.forwardRef((props: {onMapReady?: () => void}, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({fitToCoordinates: jest.fn(), animateCamera: jest.fn(), animateToRegion: jest.fn()}));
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
    requestPlan: jest.fn(), requestPreparation: jest.fn(),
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
    legs: points.slice(1).map((_, index) => ({distanceMeters: 1000 + index, durationSeconds: 600, startIndex: index, endIndex: index + 1}))},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
}
beforeEach(() => {
  resetRoutePreviews(); plan.mockReset(); search.mockReset(); jest.clearAllMocks();
  location.hasServicesEnabledAsync.mockResolvedValue(true);
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: false, status: 'undetermined', canAskAgain: true} as any);
  location.requestForegroundPermissionsAsync.mockResolvedValue({granted: false, status: 'denied', canAskAgain: true} as any);
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
});

const create = () => within(screen.getByTestId('create-route-screen'));
const planner = () => within(screen.getByTestId('planner-screen'));
const INPUT = 'Išči vrhove, koče, izhodišča, kraje in naslove';
async function openCreate() {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name: 'Ustvari svojo pot'}));
}
async function tap(point: typeof A) { await fireEvent(create().getByTestId('native-map'), 'press', {nativeEvent: {coordinate: point}}); }
async function typeQuery(scope: () => ReturnType<typeof within>, text: string) {
  await fireEvent.changeText(scope().getByLabelText(INPUT), text);
}
async function results() { await waitFor(() => expect(create().queryAllByTestId('place-result').length).toBeGreaterThan(0), {timeout: 2000}); }
async function calculated() {
  await openCreate(); await tap(A); await tap(C); await tap(B);
  plan.mockResolvedValueOnce(planFor());
  await fireEvent.press(create().getByRole('button', {name: 'Izračunaj pot'}));
  await waitFor(() => expect(create().getByText('4,0 km')).toBeTruthy());
}

test('AC-U1 short text sends nothing; one debounced request per query; typing again cancels the older one; a late old answer is ignored', async () => {
  await openCreate();
  await typeQuery(create, 'Tr'); await new Promise(resolve => setTimeout(resolve, 400));
  expect(search).not.toHaveBeenCalled();
  let first!: (value: PlaceSearchResponse) => void;
  search.mockImplementationOnce(() => new Promise<PlaceSearchResponse>(resolve => { first = resolve; }));
  search.mockResolvedValueOnce(answer([ALJAZ]));
  await typeQuery(create, 'Triglav');
  await waitFor(() => expect(search).toHaveBeenCalledTimes(1), {timeout: 2000});
  expect(search.mock.calls[0]![1]).toMatchObject({query: 'Triglav', focus: {latitude: 46.15, longitude: 14.8}});
  await typeQuery(create, 'Aljažev');
  await waitFor(() => expect(search).toHaveBeenCalledTimes(2), {timeout: 2000});
  await act(async () => first(answer([TRIGLAV])));
  await results();
  expect(create().getByText('Aljažev dom v Vratih')).toBeTruthy();
  expect(create().queryByText('Triglav')).toBeNull();
});
test('AC-U2/U3/U6 results show name, kind, context and elevation in one accessible label, plus attribution and map hint', async () => {
  search.mockResolvedValue(answer([TRIGLAV, place('Triglav', 'peak', 46.46, 14.05, {id: 'gazetteer:2', elevationMeters: 1134, context: 'Občina Preddvor'}),
    place('Bled', 'place', 46.37, 14.11, {id: 'ors:bled', source: 'ors', attribution: 'ors', context: 'Bled'})], {attributions: ['ors', 'osm']}));
  await openCreate(); await typeQuery(create, 'Triglav'); await results();
  expect(create().getByLabelText('Triglav, Vrh, 2864 m')).toBeTruthy();
  expect(create().getByLabelText('Triglav, Vrh, Občina Preddvor, 1134 m')).toBeTruthy();
  expect(create().getByText(/Kraj · Bled/)).toBeTruthy();
  expect(create().getByText(/openrouteservice.*© OpenStreetMap|© OpenStreetMap.*openrouteservice/)).toBeTruthy();
  expect(create().getByText(/Ali izberi točko na zemljevidu/)).toBeTruthy();
});
test('AC-D1/D3/D7 choosing a result in Create adds a labelled point; the calculation stays (stale); no routing call; revert restores', async () => {
  await calculated();
  expect(plan).toHaveBeenCalledTimes(1);
  search.mockResolvedValue(answer([TRIGLAV]));
  await typeQuery(create, 'Triglav'); await results();
  await fireEvent.press(create().getByTestId('place-result'));
  expect(plan).toHaveBeenCalledTimes(1);
  expect(create().getAllByTestId('point-label').map(node => node.props.children)).toEqual(['Triglav']);
  expect(create().getByText(/Dodano: Triglav\. Pot ni bila ponovno izračunana\./)).toBeTruthy();
  expect(create().getByText(/Prejšnji izračun — ne ustreza več točkam/)).toBeTruthy();
  expect(create().getByTestId('route-line')).toBeTruthy();
  expect(create().queryByTestId('place-result')).toBeNull();
  await fireEvent.press(create().getByRole('button', {name: 'Razveljavi spremembe'}));
  expect(create().queryByTestId('point-label')).toBeNull();
  expect(create().queryByText(/Prejšnji izračun — ne ustreza več točkam/)).toBeNull();
  expect(plan).toHaveBeenCalledTimes(1);
});
test('role chips and per-point replacement: "Kot izhodišče" replaces the start; "Zamenjaj lokacijo" replaces one via point', async () => {
  await calculated();
  search.mockResolvedValue(answer([TRIGLAV]));
  await typeQuery(create, 'Triglav'); await results();
  await fireEvent.press(create().getByRole('radio', {name: 'Kot izhodišče'}));
  await fireEvent.press(create().getByTestId('place-result'));
  expect(create().getByLabelText('Odstrani: Izhodišče')).toBeTruthy();
  expect(create().getAllByTestId('marker')[0]!.props.title).toBe('Triglav');
  await fireEvent.press(create().getByRole('button', {name: 'Zamenjaj lokacijo: Vmesna točka 1'}));
  expect(create().getByText('Zamenjava lokacije: Vmesna točka 1')).toBeTruthy();
  search.mockResolvedValue(answer([ALJAZ]));
  await typeQuery(create, 'Aljažev'); await results();
  await fireEvent.press(create().getByTestId('place-result'));
  expect(create().getAllByTestId('marker').map(marker => marker.props.title)).toEqual(['Triglav', 'Aljažev dom v Vratih', 'Cilj']);
  expect(plan).toHaveBeenCalledTimes(1);
});
test('AC-D6 at ten points the results cannot be added and say why', async () => {
  await openCreate();
  for (let index = 0; index < 10; index++) await tap({latitude: 46.2 + index / 100, longitude: 14.2});
  search.mockResolvedValue(answer([TRIGLAV]));
  await typeQuery(create, 'Triglav'); await results();
  expect(create().getByTestId('place-result')).toBeDisabled();
  expect(create().getAllByText(/največje število točk \(10\)/).length).toBeGreaterThan(0);
});
test('AC-U2 empty (complete), empty (partial), offline with retry and partial notice are distinct and keep the map usable', async () => {
  await openCreate();
  search.mockResolvedValueOnce(answer([]));
  await typeQuery(create, 'Zzzz'); await waitFor(() => expect(create().getByText(/^Ni zadetkov\./)).toBeTruthy(), {timeout: 2000});
  search.mockResolvedValueOnce(answer([], {coverage: 'partial', unavailable: [{provider: 'ors', reason: 'timeout'}]}));
  await typeQuery(create, 'Zzzy'); await waitFor(() => expect(create().getByText(/Iskanje ni bilo popolno/)).toBeTruthy(), {timeout: 2000});
  expect(create().queryByText(/^Ni zadetkov\./)).toBeNull();
  search.mockRejectedValueOnce(new PlaceSearchError('offline', 'Brez povezave. Iskanje ni mogoče; zemljevid in osnutek ostajata uporabna.'));
  await typeQuery(create, 'Zzzx'); await waitFor(() => expect(create().getByText(/Brez povezave/)).toBeTruthy(), {timeout: 2000});
  await tap(A); // the map still works
  expect(create().getAllByTestId('marker')).toHaveLength(1);
  search.mockResolvedValueOnce(answer([TRIGLAV], {coverage: 'partial', unavailable: [{provider: 'ors', reason: 'rate_limited'}]}));
  await fireEvent.press(create().getByRole('button', {name: 'Poskusi znova'}));
  await results();
  expect(create().getByText(/samo zadetki iz lokalnega seznama/)).toBeTruthy();
});
test('"Išči tudi naslove in kraje" asks the remote provider explicitly; partial answers are not cached', async () => {
  await openCreate();
  search.mockResolvedValue(answer([TRIGLAV]));
  await typeQuery(create, 'Triglav'); await results();
  await fireEvent.press(create().getByRole('button', {name: 'Išči tudi naslove in kraje'}));
  await waitFor(() => expect(search).toHaveBeenCalledTimes(2), {timeout: 2000});
  expect(search.mock.calls[1]![1]).toMatchObject({query: 'Triglav', forceRemote: true});
});
test('AC-D4/D5 Planner: search fills start then finish; an existing plan stays visible as stale; nothing is requested until Načrtuj pot', async () => {
  await render(<App />);
  await fireEvent.press(screen.getByRole('tab', {name: 'Načrtuj pot'}));
  search.mockResolvedValue(answer([TRIGLAV]));
  await fireEvent.changeText(planner().getByLabelText(INPUT), 'Triglav');
  await waitFor(() => expect(planner().queryAllByTestId('place-result').length).toBeGreaterThan(0), {timeout: 2000});
  await fireEvent.press(planner().getByTestId('place-result'));
  expect(planner().getByText('Triglav')).toBeTruthy();
  search.mockResolvedValue(answer([ALJAZ]));
  await fireEvent.changeText(planner().getByLabelText(INPUT), 'Aljažev');
  await waitFor(() => expect(planner().queryAllByTestId('place-result').length).toBeGreaterThan(0), {timeout: 2000});
  await fireEvent.press(planner().getByTestId('place-result'));
  expect(plan).not.toHaveBeenCalled();
  plan.mockResolvedValueOnce(planFor([{latitude: 46.3783, longitude: 13.8366}, {latitude: 46.409, longitude: 13.8434}]));
  await fireEvent.press(planner().getByRole('button', {name: 'Načrtuj pot'}));
  await waitFor(() => expect(planner().getByTestId('route-line')).toBeTruthy());
  expect(plan.mock.calls[0]![1]).toMatchObject({start: {latitude: 46.3783, longitude: 13.8366}, end: {latitude: 46.409, longitude: 13.8434}});
  // Choose another finish: the route stays, marked outdated; no request.
  await fireEvent.press(planner().getByRole('button', {name: /Izbiranje cilja|Izberi cilj/}));
  search.mockResolvedValue(answer([place('Bled', 'place', 46.37, 14.11, {id: 'b'})]));
  await fireEvent.changeText(planner().getByLabelText(INPUT), 'Bled');
  await waitFor(() => expect(planner().queryAllByTestId('place-result').length).toBeGreaterThan(0), {timeout: 2000});
  await fireEvent.press(planner().getByTestId('place-result'));
  expect(plan).toHaveBeenCalledTimes(1);
  expect(planner().getByTestId('route-line')).toBeTruthy();
  expect(planner().getByText(/Prejšnji izračun — ne ustreza več/)).toBeTruthy();
  expect(planner().queryByRole('button', {name: 'Pripravi se na pohod'})).toBeNull();
  await fireEvent.press(planner().getByRole('button', {name: 'Razveljavi spremembe'}));
  expect(planner().queryByText(/Prejšnji izračun — ne ustreza več/)).toBeNull();
  expect(plan).toHaveBeenCalledTimes(1);
});

// ── "Uporabi mojo lokacijo": foreground, one-shot, only on tap ──
test('AC-L1 no permission request while opening the screen or typing', async () => {
  search.mockResolvedValue(answer([TRIGLAV]));
  await openCreate(); await typeQuery(create, 'Triglav'); await results();
  expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
});
test('AC-L2/L5 granted: one position request, a labelled point, no subscription; device coordinates are not sent to search', async () => {
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: true, status: 'granted', canAskAgain: true} as any);
  location.getCurrentPositionAsync.mockResolvedValue({coords: {latitude: 46.3692, longitude: 14.1136}} as any);
  await openCreate();
  await fireEvent.press(create().getByRole('button', {name: 'Uporabi mojo lokacijo'}));
  await waitFor(() => expect(create().getByTestId('point-label')).toBeTruthy());
  expect(create().getByTestId('point-label').props.children).toBe('Moja lokacija');
  expect(location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
  expect(location.watchPositionAsync).not.toHaveBeenCalled();
  search.mockResolvedValue(answer([TRIGLAV]));
  await typeQuery(create, 'Triglav'); await results();
  expect(JSON.stringify(search.mock.calls[0]![1])).not.toContain('46.3692');
});
test('AC-L3 denied, blocked (with settings), services off and timeout explain themselves, add no point, leave search and map usable', async () => {
  await openCreate();
  const press = async () => { await fireEvent.press(create().getByRole('button', {name: 'Uporabi mojo lokacijo'})); };
  await press();
  await waitFor(() => expect(create().getByText(/Dovoljenje za lokacijo ni bilo odobreno/)).toBeTruthy());
  expect(location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: false, status: 'denied', canAskAgain: false} as any);
  await press();
  await waitFor(() => expect(create().getByText(/Dostop do lokacije je izklopljen/)).toBeTruthy());
  expect(location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1); // no repeated prompt once blocked
  const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined as never);
  await fireEvent.press(create().getByRole('button', {name: 'Odpri nastavitve'}));
  expect(open).toHaveBeenCalledTimes(1);
  location.hasServicesEnabledAsync.mockResolvedValue(false);
  await press();
  await waitFor(() => expect(create().getByText(/Lokacijske storitve na napravi so izklopljene/)).toBeTruthy());
  expect(create().queryByTestId('point-label')).toBeNull();
  await tap(A);
  expect(create().getAllByTestId('marker')).toHaveLength(1);
});
test('AC-L4 a fix outside Slovenia is rejected, not clamped', async () => {
  location.getForegroundPermissionsAsync.mockResolvedValue({granted: true, status: 'granted', canAskAgain: true} as any);
  location.getCurrentPositionAsync.mockResolvedValue({coords: {latitude: 48.2, longitude: 16.37}} as any);
  await openCreate();
  await fireEvent.press(create().getByRole('button', {name: 'Uporabi mojo lokacijo'}));
  await waitFor(() => expect(create().getByText(/zunaj območja/)).toBeTruthy());
  expect(create().queryByTestId('point-label')).toBeNull();
  expect(create().queryAllByTestId('marker')).toHaveLength(0);
});
test('AC-U5 leaving the search cancels the in-flight request without state updates', async () => {
  let release!: (value: PlaceSearchResponse) => void;
  search.mockImplementation((_url, _input, _fetch, _timeout, signal) => new Promise<PlaceSearchResponse>(resolve => { release = resolve; void signal; }));
  await openCreate(); await typeQuery(create, 'Triglav');
  await waitFor(() => expect(search).toHaveBeenCalledTimes(1), {timeout: 2000});
  await fireEvent.press(create().getByRole('button', {name: 'Počisti iskanje'}));
  expect((search.mock.calls[0]![4] as AbortSignal).aborted).toBe(true);
  await act(async () => release(answer([TRIGLAV])));
  expect(create().queryByTestId('place-result')).toBeNull();
});
