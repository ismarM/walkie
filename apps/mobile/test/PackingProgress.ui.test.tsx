import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SavedPlanSchema, type HikePlanResponse } from '@walkie/shared';
import { requestForecast } from '../src/api';
import { PreparationPanel } from '../src/PreparationPanel';
import { PackingProgressProvider, packingStorageKey } from '../src/packing-progress';
import { emptyScheduleState, usePlanSchedule } from '../src/plan-schedule';
import { SavedPlansScreen } from '../src/saved/SavedPlansScreen';
import { PlansStoreProvider } from '../src/saved/PlansStoreProvider';
import { usePlanningSession } from '../src/use-planning-session';
import { homeRoutes } from '../src/home-routes';
import { supportedPreset } from '../src/route-details';
import { forecastFixture, routeSnapshot } from './preparation-fixtures';

// F5R: packing checklist progress survives app restarts and reopening saved plans, and never mixes plans.
jest.mock('../src/api', () => ({...jest.requireActual<typeof import('../src/api')>('../src/api'), requestForecast: jest.fn()}));
const forecast = jest.mocked(requestForecast);
const UID = 'packing-user';
const PHONE = 'Napolnjen telefon', BOOTS = 'Pohodni čevlji z oprijemljivim podplatom';

let session: ReturnType<typeof usePlanSchedule>;
function Panel() {
  const schedule = usePlanSchedule(); session = schedule;
  return <PreparationPanel route={routeSnapshot()} schedule={schedule} />;
}
/** One "app launch": a fresh provider that reads the device store, like after a restart. */
async function launch(uid = UID) {
  const view = await render(<PackingProgressProvider uid={uid}><Panel /></PackingProgressProvider>);
  await act(async () => { await Promise.resolve(); });
  return view;
}
const open = async (planId: string | null) => act(async () => { session.restore({...emptyScheduleState(), planId}); });
const checked = (name: string) => within(screen.getByTestId('preparation-checklist')).getByRole('checkbox', {name}).props.accessibilityState.checked;
const stored = async (uid = UID) => JSON.parse((await AsyncStorage.getItem(packingStorageKey(uid))) ?? '{}');

beforeEach(() => { process.env.EXPO_PUBLIC_API_URL = 'https://test.example'; forecast.mockImplementation(async (_url, input) => forecastFixture(input)); });
afterEach(() => { jest.restoreAllMocks(); });

test('ticks of a saved plan survive a restart; another plan starts empty; reopening restores each plan separately', async () => {
  let view = await launch();
  await open('plan-a');
  await fireEvent.press(screen.getByRole('checkbox', {name: PHONE}));
  await fireEvent.press(screen.getByRole('checkbox', {name: BOOTS}));
  expect(screen.getByText('2/6 pripravljeno')).toBeTruthy();
  await waitFor(async () => expect((await stored())['plan-a'].items).toEqual(['phone', 'footwear']));
  await view.unmount();                                   // app closed

  view = await launch();                                  // app restarted
  await open('plan-a');
  expect(checked(PHONE)).toBe(true); expect(checked(BOOTS)).toBe(true);
  expect(screen.getByText('2/6 pripravljeno')).toBeTruthy();
  await open('plan-b');
  expect(checked(PHONE)).toBe(false); expect(screen.getByText('0/6 pripravljeno')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox', {name: BOOTS}));
  await open('plan-a');
  expect(checked(PHONE)).toBe(true); expect(checked(BOOTS)).toBe(true);
  await open('plan-b');
  expect(checked(PHONE)).toBe(false); expect(checked(BOOTS)).toBe(true);
  await waitFor(async () => expect((await stored())['plan-b'].items).toEqual(['footwear']));
  expect((await stored())['plan-a'].items).toEqual(['phone', 'footwear']);
  await view.unmount();
});

test('unsaved ticks stay in the session only; saving binds them to the new plan, and a copy does not change the original', async () => {
  let view = await launch();
  await open(null);
  await fireEvent.press(screen.getByRole('checkbox', {name: PHONE}));
  expect(await stored()).toEqual({});                     // nothing persisted for an unsaved plan
  await act(async () => { session.bindPlan('plan-new'); });
  await fireEvent.press(screen.getByRole('checkbox', {name: BOOTS}));
  await act(async () => { session.bindPlan('plan-copy'); });   // "Shrani kot novo kopijo"
  await fireEvent.press(screen.getByRole('checkbox', {name: PHONE})); // untick on the copy only
  await waitFor(async () => expect((await stored())['plan-copy'].items).toEqual(['footwear']));
  expect((await stored())['plan-new'].items).toEqual(['phone', 'footwear']);
  await view.unmount();
  view = await launch();
  await open('plan-new');
  expect(checked(PHONE)).toBe(true); expect(checked(BOOTS)).toBe(true);
  await open(null);                                       // a new, unsaved plan starts empty
  expect(checked(PHONE)).toBe(false);
  await view.unmount();
});

test('a plan opened before the stored progress has loaded (cold start) adopts it when it arrives', async () => {
  const raw = JSON.stringify({'plan-a': {items: ['phone'], updatedAt: '2027-07-01T08:00:00.000Z'}});
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  // Slow device storage: the read resolves only after the plan was opened.
  jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(async () => { await gate; return raw; });
  const view = await render(<PackingProgressProvider uid={UID}><Panel /></PackingProgressProvider>);
  await open('plan-a');
  expect(checked(PHONE)).toBe(false);
  await act(async () => { release(); await Promise.resolve(); });
  await waitFor(() => expect(checked(PHONE)).toBe(true));
  await view.unmount();
});

test('damaged stored progress never blocks the checklist; accounts do not share progress', async () => {
  await AsyncStorage.setItem(packingStorageKey(UID), '{not json');
  let view = await launch();
  await open('plan-a');
  expect(screen.getByText('0/6 pripravljeno')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox', {name: PHONE}));
  await waitFor(async () => expect((await stored())['plan-a'].items).toEqual(['phone']));
  await view.unmount();
  view = await launch('other-user');
  await open('plan-a');
  expect(checked(PHONE)).toBe(false);
  await view.unmount();
});

test('the card explains that recommendations are conservative guidance', async () => {
  const view = await launch();
  await open(null);
  expect(screen.getByTestId('checklist-guidance')).toHaveTextContent(/smernice, ne zagotovilo varnosti/);
  await view.unmount();
});

// Planner wiring: "Shrani trenutni načrt" binds the ticks to the saved plan; deleting the plan removes its progress.
const start = {latitude: 46, longitude: 14}, end = {latitude: 47, longitude: 15};
const results: HikePlanResponse = {route: {distanceMeters: 1000, durationSeconds: 600, geometry: {type: 'LineString', coordinates: [[14, 46], [15, 47]]}},
  weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
const seed = SavedPlanSchema.parse({id: 'seed', name: 'Seed', routeId: null, geometrySource: 'openrouteservice', orderedWaypoints: [start, end],
  departureDateTime: null, plannedStops: [], revision: 1, lastModified: '2026-11-23T10:00:00.000Z', request: {start, end, date: '2026-11-24'}, results});

let planner: ReturnType<typeof usePlanningSession>;
function Planner() {
  planner = usePlanningSession();
  return <PlansStoreProvider uid={UID}><SavedPlansScreen session={planner} onOpen={() => {}} /></PlansStoreProvider>;
}
test('Moje poti: saving binds the ticks shown to the new plan (the opened plan keeps its own); deleting removes the progress', async () => {
  const view = await render(<PackingProgressProvider uid={UID}><Planner /></PackingProgressProvider>);
  await waitFor(() => expect(screen.getByText('Sinhronizirano')).toBeTruthy());
  await act(async () => { planner.restore(seed); });
  expect(planner.schedule.state.planId).toBe('seed');
  await act(async () => { planner.schedule.setPacked(['water', 'phone']); });
  await fireEvent.press(screen.getByText('Shrani trenutni načrt'));
  await waitFor(() => expect(planner.schedule.state.planId).toMatch(/^plan-/));
  const id = planner.schedule.state.planId!;
  expect(planner.schedule.state.packed).toEqual(['water', 'phone']);
  await act(async () => { planner.schedule.setPacked(['water']); });
  await waitFor(async () => expect((await stored())[id].items).toEqual(['water']));
  expect((await stored())['seed'].items).toEqual(['water', 'phone']);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByText(/^Izbriši: Moj pohod/));
  await act(async () => alert.mock.calls[0]![2]![1]!.onPress?.());
  await waitFor(async () => expect(id in await stored()).toBe(false));
  expect('seed' in await stored()).toBe(true);
  await view.unmount();
});

test('choosing a different catalogue route in the Planner starts with an empty checklist (no mixing between hikes)', async () => {
  const view = await render(<PackingProgressProvider uid={UID}><Planner /></PackingProgressProvider>);
  await waitFor(() => expect(screen.getByText('Sinhronizirano')).toBeTruthy());
  await act(async () => { planner.restore(seed); });
  await act(async () => { planner.schedule.setPacked(['water']); });
  await act(async () => { planner.selectRoute(homeRoutes.find(route => supportedPreset(route))!); });
  expect(planner.schedule.state.planId).toBeNull();
  expect(planner.schedule.state.packed).toEqual([]);
  await act(async () => { planner.restore(seed); });
  expect(planner.schedule.state.packed).toEqual(['water']);   // the saved plan still has its own progress
  await view.unmount();
});

