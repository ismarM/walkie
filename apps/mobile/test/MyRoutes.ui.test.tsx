jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid: 'my-routes-user', providerData: []}, initializing: false}),
}));
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { Alert } from 'react-native';
import { editPlan } from './my-routes-harness';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { CatalogueIndexSchema, RouteDetailSchema, SavedPlanSchema, SavedTrailPlanSchema, parseStoredPlan, preparePlan, storedPlanRoute, trailCopyOf, type FinishedHike } from '@walkie/shared';
import App from '../App';
import { createHikeStore } from '../src/hike/hike-store';
import { HikeProvider } from '../src/hike/HikeProvider';
import { CompletedTab } from '../src/my-routes/CompletedTab';
import { packingStorageKey } from '../src/packing-progress';
import { openPlanner } from './planner-entry';
import { choosePace } from './preparation-actions';
import { weatherFor } from './preparation-fixtures';

// UI1 "Moje poti" (docs/product/UI1_MOJE_POTI.md) through the real App; only native and network boundaries are mocked (setup.cjs).
jest.mock('react-native-maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {__esModule: true,
    default: React.forwardRef((props: object, ref: unknown) => { React.useImperativeHandle(ref, () => ({fitToCoordinates: jest.fn(), animateToRegion: jest.fn()})); return React.createElement(View, {...props, testID: 'native-map'}); }),
    Marker: (props: object) => React.createElement(View, props), Polyline: (props: object) => React.createElement(View, props)};
});
const cloud = jest.requireMock<{fetchRecords: jest.Mock<(uid: string, kind: string) => Promise<unknown[]>>; pushRecord: jest.Mock<(uid: string, kind: string, record: {id: string}) => Promise<void>>}>('../src/saved/cloud');
const files = (jest.requireMock('../src/hike/hike-files') as {nativeHikeFiles: Parameters<typeof createHikeStore>[0]}).nativeHikeFiles;
const UID = 'my-routes-user';
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};

const from = {latitude: 46, longitude: 14}, to = {latitude: 46.1, longitude: 14.1};
const ors = (id: string, name: string, date: string, extra: object = {}) => SavedPlanSchema.parse({id, name, routeId: null, geometrySource: 'openrouteservice', orderedWaypoints: [from, to],
  departureDateTime: null, plannedStops: [], revision: 1, lastModified: '2026-12-01T10:00:00.000Z', request: {start: from, end: to, date}, waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana'],
  results: {route: {distanceMeters: 5000, durationSeconds: 3600, elevationGainMeters: 300, geometry: {type: 'LineString', coordinates: [[14, 46], [14.1, 46.1]]}},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []}, ...extra});
const root = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion as string;
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8')));
const catalogueId = index.routes.find(route => !route.loop && route.holds.length === 0 && route.ascentMeters !== null)!.id;
const detail = RouteDetailSchema.parse(JSON.parse(readFileSync(join(root, version, 'routes', `${catalogueId}.json`), 'utf8')));
const trail = SavedTrailPlanSchema.parse({id: 'trail', name: 'Pot iz kataloga', geometrySource: 'catalogue-trail', routeId: detail.id, trail: trailCopyOf(detail, version, '2026-12-01T10:00:00.000Z'),
  direction: 'one-way', stops: [], includeHighest: false, turnAroundBreakMinutes: 0, departureDateTime: null, durationModel: null, revision: 1, lastModified: '2026-12-01T10:00:00.000Z'});

/** The account's cloud records; like the real one it keeps what was pushed, tombstones included. */
const remote: Record<string, Record<string, {id: string}>> = {plans: {}, favorites: {}};
beforeEach(() => {
  remote.plans = {}; remote.favorites = {};
  cloud.fetchRecords.mockImplementation(async (_uid, kind) => Object.values(remote[kind]!));
  cloud.pushRecord.mockImplementation(async (_uid, kind, record) => { remote[kind]![record.id] = record; });
});
/** Writes the on-device copy exactly as F2 stores it (AC9: read without migration). */
async function seed(kind: 'plans' | 'favorites', payloads: Record<string, string>) {
  const records = Object.fromEntries(Object.entries(payloads).map(([id, payload]) => [id, {id, payload, deleted: false, version: `v-${id}`}]));
  await AsyncStorage.setItem(`walkie-f2:${UID}:${kind}`, JSON.stringify({records, pending: {}}));
  remote[kind] = {...records};
}
const seedPlans = (...plans: {id: string}[]) => seed('plans', Object.fromEntries(plans.map(plan => [plan.id, JSON.stringify(plan)])));
const my = () => within(screen.getByTestId('saved-plans-screen'));
const tab = (name: string) => fireEvent.press(my().getByRole('tab', {name}));
async function openMyRoutes() { await render(<App />); await fireEvent.press(screen.getByRole('tab', {name: 'Poti'})); }
type Button = {text: string; onPress?: () => void};
let alert: jest.SpiedFunction<typeof Alert.alert>;
const choose = (text: string) => act(async () => { (alert.mock.calls.at(-1)![2] as Button[]).find(button => button.text === text)!.onPress?.(); });
beforeEach(async () => { alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); for (const name of await files.list()) await files.remove(name); });
afterEach(() => { alert.mockRestore(); });

test('AC1: "Poti" opens Moje poti with three tabs; "Nova pot" opens Create first and the Planner after it was used; the tab is kept', async () => {
  await openMyRoutes();
  expect(screen.getByRole('tab', {name: 'Poti'})).toBeSelected();
  expect(my().getByRole('header', {name: 'Moje poti'})).toBeTruthy();
  expect(my().getByRole('tab', {name: 'Načrti'})).toBeSelected();
  await fireEvent.press(my().getByRole('button', {name: 'Nova pot'}));
  expect(screen.getByTestId('create-route-screen')).toBeTruthy();
  expect(screen.getByRole('tab', {name: 'Poti'})).toBeSelected();
  await fireEvent.press(screen.getByRole('tab', {name: 'Domov'}));
  await openPlanner();
  expect(screen.getByRole('tab', {name: 'Poti'})).toBeSelected();
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await fireEvent.press(my().getByRole('button', {name: 'Nova pot'}));
  expect(screen.getByTestId('planner-screen')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await tab('Opravljeni');
  expect(my().getByRole('tab', {name: 'Opravljeni'})).toBeSelected();
  expect(my().queryByRole('button', {name: 'Nova pot'})).toBeNull();
  await fireEvent.press(screen.getByRole('tab', {name: 'Profil'}));
  expect(screen.queryByRole('button', {name: 'Moje poti'})).toBeNull();
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  expect(my().getByRole('tab', {name: 'Opravljeni'})).toBeSelected();
});

test('AC2/AC3/AC9: stored plans show the next hike as a card and the rest in order, with figures, dates and labels', async () => {
  await seedPlans(ors('past', 'Pretekli', '2026-01-10'), ors('later', 'Poznejši', '2099-06-06'), trail,
    ors('next', 'Naslednji', '2099-05-15', {departureDateTime: '2099-05-15T08:00:00+02:00', pace: 'standard'}));
  await openMyRoutes();
  const card = within(await screen.findByTestId('saved-plan-next'));
  expect(card.getByTestId('next-hike')).toBeTruthy();
  expect(card.getByText('Petek, 15. 5. 2099 · odhod 8.00')).toBeTruthy();
  expect(card.getByText('5,0 km · ↑ 300 m · ≈ 1 h 0 min')).toBeTruthy();
  expect(my().getAllByRole('button', {name: /^Priprava: /}).map(button => button.props.accessibilityLabel)).toEqual(['Priprava: Naslednji. Pripravljeno: 0 od 7', 'Priprava: Poznejši', 'Priprava: Pot iz kataloga', 'Priprava: Pretekli']);
  expect(card.getByText('Priprava 0/7')).toBeTruthy();
  const row = within(screen.getByTestId('saved-trail-trail'));
  expect(row.getByText('Brez datuma')).toBeTruthy(); expect(row.getByText('Nepregledano')).toBeTruthy();
  expect(screen.queryByTestId('my-routes-problem')).toBeNull();
  expect(my().queryByText('Sinhronizirano')).toBeNull();          // sync status only when it needs attention
});

test('AC3: "Uredi pot" opens a Planner plan in the Planner, asks before replacing unfinished work, and can be saved there', async () => {
  await seedPlans(ors('a', 'Prvi', '2099-05-15'), ors('b', 'Drugi', '2099-05-16'));
  await openMyRoutes();
  await screen.findByTestId('saved-plan-a');
  await editPlan('Prvi', alert, act);
  const planner = within(screen.getByTestId('planner-screen'));
  expect(alert).toHaveBeenCalledTimes(1);   // the menu only; there was nothing to replace
  expect(planner.getByText('Urejaš shranjeni načrt: Prvi (različica 1)')).toBeTruthy();
  expect(planner.getByLabelText('Ime načrta')).toHaveDisplayValue('Prvi');
  await waitFor(() => expect(planner.getByRole('button', {name: 'Shrani spremembe'})).toBeEnabled());
  await fireEvent.press(planner.getByRole('button', {name: 'Shrani spremembe'}));
  await waitFor(() => expect(planner.getByText('Shranjeno v Moje poti (različica 2).')).toBeTruthy());
  await fireEvent.changeText(planner.getByLabelText('Ime načrta'), 'Prvi, popravljen');
  expect(planner.queryByText(/^Shranjeno v Moje poti/)).toBeNull();   // the shown name is no longer the saved one
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await editPlan('Drugi', alert, act);
  expect(alert).toHaveBeenLastCalledWith('Odpri shranjeni načrt?', 'Trenutna izbira v planerju bo zamenjana.', expect.any(Array));
  expect(screen.getByTestId('saved-plans-screen')).toBeTruthy();
  await choose('Odpri');
  expect(planner.getByLabelText('Ime načrta')).toHaveDisplayValue('Drugi');
});

test('AC3: "Uredi pot" opens a Create plan in Create and asks before replacing an unfinished draft', async () => {
  await seedPlans(ors('own', 'Moja krožna', '2099-05-15', {editor: 'create'}));
  await openMyRoutes();
  await screen.findByTestId('saved-plan-own');
  await fireEvent.press(my().getByRole('button', {name: 'Nova pot'}));
  const create = within(screen.getByTestId('create-route-screen'));
  await fireEvent(create.getByTestId('native-map'), 'press', {nativeEvent: {coordinate: from}});
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await editPlan('Moja krožna', alert, act);
  expect(alert).toHaveBeenLastCalledWith('Odpri shranjeni načrt?', 'Trenutni osnutek v »Ustvari svojo pot« bo zamenjan.', expect.any(Array));
  expect(screen.getByTestId('saved-plans-screen')).toBeTruthy();
  await choose('Odpri');
  expect(create.getByText('Urejaš shranjeni načrt: Moja krožna (različica 1)')).toBeTruthy();
});

test('AC3: both plan kinds start a hike from the card or the menu; deleting asks and removes the packing progress', async () => {
  await AsyncStorage.setItem(packingStorageKey(UID), JSON.stringify({trail: {items: ['water'], updatedAt: '2026-12-01T10:00:00.000Z'}}));
  await seedPlans(ors('next', 'Naslednji', '2099-05-15'), trail);
  await openMyRoutes();
  await fireEvent.press(await screen.findByRole('button', {name: 'Začni pohod: Naslednji'}));
  expect(screen.getByTestId('hike-screen')).toBeTruthy();
  expect(within(screen.getByTestId('hike-screen')).getByText('Naslednji')).toBeTruthy();
  await fireEvent.press(within(screen.getByTestId('hike-screen')).getByRole('button', {name: 'Prekliči'}));
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await fireEvent.press(my().getByRole('button', {name: 'Možnosti: Pot iz kataloga'}));
  expect((alert.mock.calls.at(-1)![2] as Button[]).map(button => button.text)).toEqual(['Začni pohod', 'Izbriši', 'Prekliči']);
  await choose('Izbriši');
  expect(alert).toHaveBeenLastCalledWith('Izbrišem načrt?', 'Pot iz kataloga', expect.any(Array));
  expect(my().getByText('Pot iz kataloga')).toBeTruthy();            // nothing happens before the confirmation
  await choose('Izbriši');
  await waitFor(() => expect(my().queryByText('Pot iz kataloga')).toBeNull());
  await waitFor(async () => expect(JSON.parse((await AsyncStorage.getItem(packingStorageKey(UID)))!)).not.toHaveProperty('trail'));
  await fireEvent.press(my().getByRole('button', {name: 'Možnosti: Naslednji'}));
  await choose('Začni pohod');
  expect(screen.getByTestId('hike-screen')).toBeTruthy();
});

test('AC8/AC9: unreadable and newer plans stay visible as rows that say so', async () => {
  await seed('plans', {broken: '{oops', future: '{"geometrySource":"next-year"}'});
  await openMyRoutes();
  await waitFor(() => expect(my().getByText('Načrta ni mogoče prebrati.')).toBeTruthy());
  expect(my().getByText('Nepodprta različica načrta.')).toBeTruthy();
  expect(screen.queryByTestId('my-routes-empty')).toBeNull();
});

test('AC8: loading is not an empty state; after the first read the empty state leads to "Vse poti" and Back returns', async () => {
  let release: (records: unknown[]) => void = () => {};
  cloud.fetchRecords.mockImplementation((_uid, kind) => kind === 'plans' ? new Promise(resolve => { release = resolve; }) : Promise.resolve([]));
  await openMyRoutes();
  await waitFor(() => expect(my().getByText('Nalagam načrte …')).toBeTruthy());
  expect(screen.queryByTestId('my-routes-empty')).toBeNull();
  await act(async () => release([]));
  await waitFor(() => expect(my().getByText('Kam greš naslednjič?')).toBeTruthy());
  expect(my().queryByText('Nalagam načrte …')).toBeNull();
  await fireEvent.press(my().getByRole('button', {name: 'Najdi pot'}));
  expect(screen.getByTestId('discover-screen')).toBeTruthy();
  await fireEvent.press(within(screen.getByTestId('discover-screen')).getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(my().getByText('Kam greš naslednjič?')).toBeTruthy();
});

test('AC8: offline shows the problem and a retry, never the empty state; the retry recovers', async () => {
  cloud.fetchRecords.mockRejectedValue(new Error('offline'));
  await openMyRoutes();
  await waitFor(() => expect(within(screen.getByTestId('my-routes-problem')).getByText(/Brez povezave/)).toBeTruthy());
  expect(screen.queryByTestId('my-routes-empty')).toBeNull();
  await tab('Shranjene');
  expect(screen.getByTestId('my-routes-problem')).toBeTruthy(); expect(screen.queryByTestId('my-routes-empty')).toBeNull();
  await tab('Načrti');
  cloud.fetchRecords.mockResolvedValue([]);
  await fireEvent.press(my().getByRole('button', {name: 'Poskusi znova'}));
  await waitFor(() => expect(my().getByText('Kam greš naslednjič?')).toBeTruthy());
  expect(screen.queryByTestId('my-routes-problem')).toBeNull();
});

test('AC8: a conflict with another device is shown while the plans stay listed', async () => {
  await seedPlans(ors('a', 'Prvi', '2099-05-15'));
  await openMyRoutes();
  await fireEvent.press(await screen.findByRole('button', {name: 'Možnosti: Prvi'}));
  cloud.pushRecord.mockRejectedValue(new Error('sync/conflict'));
  await editPlan('Prvi', alert, act);
  await fireEvent.press(await screen.findByRole('button', {name: 'Shrani spremembe'}));
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await waitFor(() => expect(within(screen.getByTestId('my-routes-problem')).getByText(/Konflikt z drugo napravo/)).toBeTruthy());
  expect(my().getByText('Prvi')).toBeTruthy();
});

test('AC8: an unreadable local copy is an error; the retry reads it again', async () => {
  await AsyncStorage.setItem(`walkie-f2:${UID}:plans`, '{not json');
  await openMyRoutes();
  await waitFor(() => expect(my().getByText(/Lokalnih podatkov ni mogoče prebrati/)).toBeTruthy());
  expect(screen.queryByTestId('my-routes-empty')).toBeNull(); expect(my().queryByText('Nalagam načrte …')).toBeNull();
  await seedPlans(ors('a', 'Prvi', '2099-05-15'));
  await fireEvent.press(my().getByRole('button', {name: 'Poskusi znova'}));
  await waitFor(() => expect(my().getByText('Prvi')).toBeTruthy());
});

test('UI4 AC12: Home shows the same next plan as "Moje poti", opens it, and shows nothing without one', async () => {
  await render(<App />);
  await waitFor(() => expect(screen.getByTestId('home-suggestions')).toBeTruthy());
  expect(screen.queryByTestId('home-next-plan')).toBeNull();
  await screen.unmount();
  await seedPlans(ors('later', 'Kasnejši', '2099-06-01'), ors('next', 'Naslednji', '2099-05-15'));
  await render(<App />);
  const card = await screen.findByTestId('home-next-plan');
  expect(within(card).getByText('Naslednji')).toBeTruthy();
  const date = String(card.props.accessibilityValue.text);
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  expect(within(await screen.findByTestId('saved-plan-next')).getByText(date)).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', {name: 'Domov'}));
  await fireEvent.press(screen.getByTestId('home-next-plan'));
  await waitFor(() => expect(screen.getByTestId('preparation-screen')).toBeTruthy());
  expect(within(screen.getByTestId('preparation-screen')).getAllByText('Naslednji').length).toBeGreaterThan(0);
});

test('AC6: favourites open, are removed with the heart, and an unavailable catalogue route stays removable', async () => {
  await seed('favorites', {storzic: 'true', 'osm-r999999': 'true'});
  await openMyRoutes(); await tab('Shranjene');
  await waitFor(() => expect(my().getByText('Storžič')).toBeTruthy());
  expect(my().getByText('3,5 km · ↑ 1.010 m · ≈ 2 h 45 min')).toBeTruthy();
  const missing = within(screen.getByTestId('saved-route-osm-r999999'));
  expect(missing.getByText('Shranjena pot iz kataloga')).toBeTruthy();
  await fireEvent.press(my().getByRole('button', {name: 'Podrobnosti: Storžič'}));
  expect(screen.getByTestId('route-details-screen')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(my().getByRole('tab', {name: 'Shranjene'})).toBeSelected();
  await waitFor(() => expect(missing.getByRole('button', {name: /^Odstrani iz priljubljenih: /})).toBeEnabled());
  await fireEvent.press(missing.getByRole('button', {name: /^Odstrani iz priljubljenih: /}));
  await waitFor(() => expect(screen.queryByTestId('saved-route-osm-r999999')).toBeNull());
  await waitFor(() => expect(my().getByRole('button', {name: 'Odstrani iz priljubljenih: Storžič'})).toBeEnabled());
  await fireEvent.press(my().getByRole('button', {name: 'Odstrani iz priljubljenih: Storžič'}));
  await waitFor(() => expect(my().getByText('Shrani pot s srcem.')).toBeTruthy());
  expect(my().getByRole('button', {name: 'Najdi pot'})).toBeTruthy();
});

const hike = (id: string, startedAt: string, ascent: number | null): FinishedHike => ({v: 1, id, uid: UID, plan: {kind: 'ors', planId: null, name: `Pohod ${id}`}, track: [[0, 46, 14, 5], [1000, 46.1, 14.1, 5]],
  summary: {startedAt: Date.parse(startedAt), finishedAt: Date.parse(startedAt) + 3_600_000, elapsedSeconds: 3600, movingSeconds: 3000, plannedElapsedSeconds: null, routeWalkedMeters: 2900, routeLengthMeters: 3000,
    trackMeters: 3100, profileAscentMeters: ascent, plannedAscentMeters: 120, gaps: [], offRouteWarnings: 0}});
test('AC4/AC5/AC9: finished hikes show year totals with honest ascent, the year can be changed, and all can be deleted', async () => {
  const store = createHikeStore(files);
  await store.finish(hike('a', '2027-05-15T06:00:00Z', 400)); await store.finish(hike('b', '2027-06-15T06:00:00Z', null)); await store.finish(hike('c', '2026-06-15T06:00:00Z', 50));
  await openMyRoutes(); await tab('Opravljeni');
  const totals = within(await screen.findByTestId('year-totals'));
  expect(totals.getByLabelText('pohoda: 2')).toBeTruthy(); expect(totals.getByLabelText('razdalja: 5,8 km')).toBeTruthy();
  expect(totals.getByLabelText('vzpon (1 od 2 pohodov): 400 m')).toBeTruthy();
  expect(my().getByText('15. 6. 2027')).toBeTruthy(); expect(my().getAllByText('2,9 km · 50 min')).toHaveLength(2); expect(my().queryByText('Pohod c')).toBeNull();
  await fireEvent.press(totals.getByRole('button', {name: 'Leto 2027. Izberi drugo leto'}));
  await fireEvent.press(totals.getByRole('button', {name: 'Leto 2026'}));
  expect(totals.getByLabelText('pohod: 1')).toBeTruthy(); expect(totals.getByLabelText('vzpon: 50 m')).toBeTruthy();
  expect(my().getByText('Pohod c')).toBeTruthy(); expect(my().queryByText('Pohod a')).toBeNull();
  await fireEvent.press(my().getByRole('button', {name: 'Izbriši vse sledi'}));
  expect(await store.listFinished(UID)).toHaveLength(3);
  await choose('Izbriši');
  await waitFor(() => expect(my().getByText('Tu bodo tvoji pohodi.')).toBeTruthy());
  expect(await store.listFinished(UID)).toHaveLength(0);
});

test('AC8: a failed read of finished hikes is an error with a retry, not an empty list', async () => {
  const store = createHikeStore(files);
  const list = jest.spyOn(files, 'list').mockRejectedValue(new Error('disk'));
  await render(<SafeAreaProvider initialMetrics={metrics}><HikeProvider uid={UID}><CompletedTab active /></HikeProvider></SafeAreaProvider>);
  await waitFor(() => expect(screen.getByText('Seznama pohodov ni mogoče prebrati.')).toBeTruthy());
  expect(screen.queryByTestId('my-routes-empty')).toBeNull();
  list.mockRestore(); await store.finish(hike('a', '2027-05-15T06:00:00Z', null));
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  await waitFor(() => expect(screen.getByText('Pohod a')).toBeTruthy());
  expect(screen.getByLabelText('vzpon (0 od 1 pohoda): —')).toBeTruthy();
});

test('Accessibility: tabs, menu, heart and "Nova pot" are at least 48 pt; rows wrap instead of cutting text', async () => {
  await seedPlans(ors('next', 'Naslednji', '2099-05-15'), trail);
  await openMyRoutes(); await screen.findByTestId('saved-plan-next');
  for (const name of ['Načrti', 'Opravljeni', 'Shranjene']) expect(my().getByRole('tab', {name})).toHaveStyle({minHeight: 48});
  expect(my().getByRole('button', {name: 'Možnosti: Pot iz kataloga'})).toHaveStyle({width: 48, height: 48});
  expect(my().getByRole('button', {name: 'Nova pot'})).toHaveStyle({minHeight: 48});
  expect(my().getByRole('button', {name: 'Priprava: Pot iz kataloga'}).props.accessibilityValue.text).toMatch(/^Dolžina: .*Brez datuma\. Nepregledano$/);
  for (const text of ['Naslednji', 'Pot iz kataloga', 'Brez datuma']) { expect(my().getByText(text).props.numberOfLines).toBeUndefined(); expect(my().getByText(text).props.allowFontScaling).not.toBe(false); }
});

// --- UI2 "Priprava" (docs/product/UI2_PRIPRAVA.md) -------------------------------------------------------------------------
const departure = '2099-05-15T08:00:00+02:00';
/** The same stored plan with a forecast that belongs to its schedule, as "Shrani" writes it. */
function withForecast<T extends {id: string}>(plan: T): T {
  const read = parseStoredPlan(JSON.stringify(plan)); if (!read.ok) throw new Error('unreadable fixture');
  const route = storedPlanRoute(read.stored)!, {inputs, scheduleFingerprint} = preparePlan(route, {departureDateTime: read.stored.plan.departureDateTime, pace: read.stored.plan.pace ?? null, forecast: null});
  return {...plan, scheduleForecast: {routeFingerprint: route.fingerprint, scheduleFingerprint, weather: weatherFor({route, schedule: inputs})}};
}
const trailTimed = {...trail, departureDateTime: departure};
const kinds = [
  ['Planner', 'preparation-screen', ors('p', 'Pot', '2099-05-15', {departureDateTime: departure})],
  ['Create', 'create-preparation-screen', ors('p', 'Pot', '2099-05-15', {departureDateTime: departure, editor: 'create'})],
  ['catalogue', 'trail-preparation-screen', {...trailTimed, id: 'p', name: 'Pot'}],
] as const;
for (const [kind, host, plan] of kinds) for (const forecast of [false, true]) {
  test(`UI2 AC1/AC8: a stored ${kind} plan ${forecast ? 'with' : 'without'} a forecast opens "Priprava" with the number of its card, without a request, and Back returns`, async () => {
    const calls = jest.spyOn(globalThis, 'fetch');
    await AsyncStorage.setItem(packingStorageKey(UID), JSON.stringify({p: {items: ['water', 'map', 'warm-layer'], updatedAt: '2026-12-01T10:00:00.000Z'}}));
    await seedPlans(forecast ? withForecast(plan) : plan);
    await openMyRoutes();
    const button = await screen.findByRole('button', {name: /^Priprava: Pot\. Pripravljeno: \d+ od \d+$/});
    const count = /(\d+) od (\d+)$/.exec(button.props.accessibilityLabel as string)!.slice(1).join('/');
    expect(count).toMatch(forecast ? /^3\// : /^2\//);                       // "warm-layer" is on the list only with the forecast
    expect(within(button).getByText(`Priprava ${count}`)).toBeTruthy();
    calls.mockClear();
    await fireEvent.press(button);
    const prep = within(screen.getByTestId(host));
    expect(prep.getByRole('header', {name: 'Pot'})).toBeTruthy();
    expect(prep.getByTestId('packed-count')).toHaveTextContent(count);
    expect(prep.getByTestId('schedule-headline').props.accessibilityLabel).toMatch(/^Odhod ob 8\.00/);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 700)); });   // longer than the forecast debounce
    expect(calls.mock.calls.filter(([url]) => /\/api\//.test(String(url)))).toEqual([]);
    expect(prep.queryByRole('button', {name: 'Shrani'})).toBeNull();
    await fireEvent.press(prep.getByRole('checkbox', {name: 'Napolnjen telefon'}));
    await fireEvent.press(prep.getByRole('button', {name: 'Nazaj'}));
    expect(screen.getByTestId('saved-plans-screen')).toBeTruthy();
    const [done, total] = count.split('/').map(Number);
    expect(my().getByText(`Priprava ${done! + 1}/${total}`)).toBeTruthy();   // the tick is on the card at once
    calls.mockRestore();
  });
}
for (const [kind, host, plan] of kinds) {
  test(`UI2 AC10: a changed ${kind} plan shows "Shrani", saves the same plan and can start a hike`, async () => {
    await seedPlans(withForecast(plan));
    await openMyRoutes();
    await fireEvent.press(await screen.findByRole('button', {name: /^Priprava: Pot/}));
    const prep = within(screen.getByTestId(host));
    await choosePace(/^Počasen/, prep);
    await fireEvent.press(prep.getByRole('button', {name: 'Shrani'}));
    const sheet = within(screen.getByTestId('save-sheet'));
    await waitFor(() => expect(sheet.getByRole('button', {name: 'Shrani spremembe'})).toBeEnabled());
    await fireEvent.press(sheet.getByRole('button', {name: 'Shrani spremembe'}));
    await waitFor(() => expect(prep.getByText('Načrt je shranjen.')).toBeTruthy());
    expect(prep.queryByRole('button', {name: 'Shrani'})).toBeNull();
    const saved = JSON.parse((remote.plans!.p as unknown as {payload: string}).payload) as {revision: number; pace: string};
    expect(saved).toMatchObject({id: 'p', revision: 2, pace: 'relaxed', departureDateTime: departure});
    await fireEvent.press(prep.getByRole('button', {name: 'Začni pohod'}));
    expect(screen.getByTestId('hike-screen')).toBeTruthy();
  });
}
test('UI2 §3.1: opening "Priprava" from "Moje poti" still asks before it replaces unfinished work; "Uredi pot" is offered for ORS plans only', async () => {
  await seedPlans(ors('own', 'Moja krožna', '2099-05-15', {editor: 'create'}), trail);
  await openMyRoutes(); await screen.findByTestId('saved-plan-own');
  await fireEvent.press(my().getByRole('button', {name: 'Možnosti: Pot iz kataloga'}));
  expect((alert.mock.calls.at(-1)![2] as Button[]).map(button => button.text)).not.toContain('Uredi pot');
  await fireEvent.press(my().getByRole('button', {name: 'Nova pot'}));
  await fireEvent(within(screen.getByTestId('create-route-screen')).getByTestId('native-map'), 'press', {nativeEvent: {coordinate: from}});
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await fireEvent.press(my().getByRole('button', {name: /^Priprava: Moja krožna/}));
  expect(alert).toHaveBeenLastCalledWith('Odpri shranjeni načrt?', 'Trenutni osnutek v »Ustvari svojo pot« bo zamenjan.', expect.any(Array));
  expect(screen.getByTestId('saved-plans-screen')).toBeTruthy();
  await choose('Odpri');
  expect(within(screen.getByTestId('create-preparation-screen')).getByRole('header', {name: 'Moja krožna'})).toBeTruthy();
});
