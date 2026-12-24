import React from 'react';
import {beforeEach, expect, jest, test} from '@jest/globals';
import {Alert} from 'react-native';
import {act, fireEvent, render, renderHook, screen, waitFor} from '@testing-library/react-native';
import {SavedPlanSchema, type HikePlanResponse} from '@walkie/shared';
import {requestPlan} from '../src/api';
import {homeRoutes} from '../src/home-routes';
import {supportedPreset} from '../src/route-details';
import {usePlanningSession} from '../src/use-planning-session';
import {SavedPlansHarness, plansStore, storedPlans} from './my-routes-harness';
import {PlansStoreProvider} from '../src/saved/PlansStoreProvider';

jest.mock('../src/api', () => ({
  ...jest.requireActual<typeof import('../src/api')>('../src/api'),
  requestPlan: jest.fn(),
}));
const request = jest.mocked(requestPlan);
const cloud = jest.requireMock<{fetchRecords: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>; pushRecord: jest.Mock}>('../src/saved/cloud');

// Regression for the F2 bug: the opened plan X survived selecting another route in the
// Planner, so "Shrani spremembe" overwrote plan X with an unrelated route. UI1 moved the form into the Planner; the rules are the same.
const start = {latitude: 46, longitude: 14}, end = {latitude: 47, longitude: 15};
const results = (distanceMeters: number): HikePlanResponse => ({route: {distanceMeters, durationSeconds: 600,
  geometry: {type: 'LineString', coordinates: [[14, 46], [15, 47]]}}, weather: {status: 'unavailable', samples: []},
  pointsOfInterest: {status: 'unavailable', items: []}, warnings: []});
const original = SavedPlanSchema.parse({id: 'seed', name: 'Seed', routeId: null, geometrySource: 'openrouteservice',
  orderedWaypoints: [start, end], departureDateTime: null, plannedStops: [], revision: 1,
  lastModified: '2026-11-23T10:00:00.000Z', request: {start, end, date: '2026-11-24'}, results: results(1000)});
const preset = homeRoutes.find(route => supportedPreset(route))!;
const manualRoute = homeRoutes.find(route => !supportedPreset(route));
const editing = 'Urejaš shranjeni načrt: Načrt X (različica 1)';

beforeEach(() => { request.mockReset(); process.env.EXPO_PUBLIC_API_URL = 'https://test.example'; });

/** Saves "Načrt X" (v1) through the real screen and opens it for editing via "Moje poti". */
async function setup(uid: string) {
  const hook = await renderHook(() => usePlanningSession());
  const screenFor = () => <PlansStoreProvider uid={uid}>
    <SavedPlansHarness session={hook.result.current} /></PlansStoreProvider>;
  const view = await render(screenFor());
  const rerender = () => view.rerender(screenFor());
  await waitFor(() => expect(screen.getByText('Sinhronizirano')).toBeTruthy());
  await act(async () => { hook.result.current.restore(original); });
  await rerender();
  await fireEvent.changeText(screen.getByLabelText('Ime načrta'), 'Načrt X');
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani v Moje poti'}));
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v1']));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri: Načrt X'}));
  await act(async () => alert.mock.calls[0]![2]![1]!.onPress?.());
  alert.mockRestore();
  await rerender();
  expect(screen.getByText(editing)).toBeTruthy();
  return {hook, view, rerender};
}

test('selecting another route in the Planner detaches "Urejanje" and saving never overwrites the edited plan', async () => {
  const {hook, view, rerender} = await setup('editing-user');
  // Planner: the user picks an unrelated catalogue route and calculates it.
  await act(async () => hook.result.current.selectRoute(preset));
  request.mockResolvedValueOnce(results(9999));
  await act(async () => { await hook.result.current.loadPlan(); });
  await rerender();
  expect(hook.result.current.plan?.route.distanceMeters).toBe(9999);
  expect(screen.queryByText(/Urejaš shranjeni načrt/)).toBeNull();
  expect(screen.queryByRole('button', {name: 'Shrani spremembe'})).toBeNull();

  await fireEvent.press(screen.getByRole('button', {name: 'Shrani v Moje poti'}));
  // X is untouched (still v1); the new route became a separate v1 plan.
  await waitFor(() => expect(storedPlans()).toEqual(['Moj pohod v1', 'Načrt X v1']));
  await view.unmount(); await hook.unmount();
});

test('editing points of the opened plan keeps "Urejanje" and saves a new revision of the same plan', async () => {
  const {hook, view, rerender} = await setup('same-plan-user');
  await act(async () => hook.result.current.setEnd({latitude: 47.1, longitude: 15}));
  request.mockResolvedValueOnce(results(1200));
  await act(async () => { await hook.result.current.loadPlan(); });
  await rerender();
  expect(screen.getByText(editing)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani spremembe'}));
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v2']));
  await view.unmount(); await hook.unmount();
});

test('a manual (non-preset) route detaches editing; resuming the same selection keeps it', async () => {
  const {hook, view, rerender} = await setup('manual-user');
  await act(async () => hook.result.current.openManualPlanning(null));
  await rerender();
  expect(screen.getByText(editing)).toBeTruthy();
  expect(manualRoute).toBeDefined();
  await act(async () => hook.result.current.openManualPlanning(manualRoute!));
  await rerender();
  expect(screen.queryByText(/Urejaš shranjeni načrt/)).toBeNull();
  await view.unmount(); await hook.unmount();
});

test('a plan changed on another device is not overwritten; the user may save a new plan instead', async () => {
  const {hook, view, rerender} = await setup('conflict-user');
  const id = (cloud.pushRecord.mock.calls.at(-1)![2] as {id: string}).id;
  const newer = SavedPlanSchema.parse({...original, id, name: 'Načrt X', revision: 2, lastModified: new Date().toISOString()});
  cloud.fetchRecords.mockResolvedValueOnce([{id, payload: JSON.stringify(newer), deleted: false, version: `remote-${Date.now()}`}]);
  await act(async () => { await plansStore.sync(); });
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v2']));
  await rerender();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani spremembe'}));
  expect(alert).toHaveBeenCalledWith('Načrt je bil medtem spremenjen', expect.any(String), expect.any(Array));
  expect(storedPlans()).toEqual(['Načrt X v2']);
  await act(async () => alert.mock.calls[0]![2]![1]!.onPress?.());
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v1', 'Načrt X v2']));
  alert.mockRestore(); await view.unmount(); await hook.unmount();
});

test('a plan deleted on another device is not silently recreated', async () => {
  const {hook, view, rerender} = await setup('deleted-user');
  const id = (cloud.pushRecord.mock.calls.at(-1)![2] as {id: string}).id;
  cloud.fetchRecords.mockResolvedValueOnce([{id, payload: '', deleted: true, version: `tombstone-${Date.now()}`}]);
  await act(async () => { await plansStore.sync(); });
  await waitFor(() => expect(storedPlans()).toEqual([]));
  await rerender();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani spremembe'}));
  expect(alert).toHaveBeenCalledWith('Načrt ne obstaja več', expect.any(String), expect.any(Array));
  expect(storedPlans()).toEqual([]);
  alert.mockRestore(); await view.unmount(); await hook.unmount();
});
