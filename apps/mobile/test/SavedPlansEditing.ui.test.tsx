import React from 'react';
import {beforeEach, expect, jest, test} from '@jest/globals';
import {Alert} from 'react-native';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react-native';
import {SavedPlanSchema, type HikePlanResponse} from '@walkie/shared';
import {requestPlan} from '../src/api';
import {homeRoutes} from '../src/home-routes';
import {supportedPreset} from '../src/route-details';
import { draft, editPlan, SavedPlansHarness, plansStore, savePlan, storedPlans } from './my-routes-harness';
import {PlansStoreProvider} from '../src/saved/PlansStoreProvider';

jest.mock('../src/api', () => ({
  ...jest.requireActual<typeof import('../src/api')>('../src/api'),
  requestPlan: jest.fn(),
}));
const request = jest.mocked(requestPlan);
const cloud = jest.requireMock<{fetchRecords: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>; pushRecord: jest.Mock}>('../src/saved/cloud');

// Regression for the F2 bug: the opened plan X survived selecting another route, so "Shrani spremembe" overwrote
// plan X with an unrelated route. UI6 has one session for all plans; the rules are the same.
const start = {latitude: 46, longitude: 14}, end = {latitude: 47, longitude: 15};
const results = (distanceMeters: number): HikePlanResponse => ({route: {distanceMeters, durationSeconds: 600,
  geometry: {type: 'LineString', coordinates: [[14, 46], [15, 47]]}}, weather: {status: 'unavailable', samples: []},
  pointsOfInterest: {status: 'unavailable', items: []}, warnings: []});
const original = SavedPlanSchema.parse({id: 'seed', name: 'Seed', routeId: null, geometrySource: 'openrouteservice',
  orderedWaypoints: [start, end], departureDateTime: null, plannedStops: [], revision: 1,
  lastModified: '2026-11-23T10:00:00.000Z', request: {start, end, date: '2026-11-24'}, results: results(1000)});
const preset = homeRoutes.find(route => supportedPreset(route))!;
const manualRoute = homeRoutes.find(route => !supportedPreset(route));

beforeEach(() => { request.mockReset(); process.env.EXPO_PUBLIC_API_URL = 'https://test.example'; });

/** Saves "Načrt X" (v1) on the real "Priprava" and opens it for editing via "Moje poti". */
async function setup(uid: string) {
  const view = await render(<PlansStoreProvider uid={uid}><SavedPlansHarness /></PlansStoreProvider>);
  await waitFor(() => expect(screen.getByText('Sinhronizirano')).toBeTruthy());
  await act(async () => { draft.start({points: [start, end], plan: original.results}); });
  await savePlan('Shrani v Moje poti', 'Načrt X');
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v1']));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await editPlan('Načrt X', alert, act);
  alert.mockRestore();
  expect(draft.draft.origin).toMatchObject({name: 'Načrt X', revision: 1});
  return view;
}
async function offersNoChange() {
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani'}));
  expect(screen.queryByRole('button', {name: 'Shrani spremembe'})).toBeNull();
  await fireEvent.press(screen.getAllByRole('button', {name: 'Zapri'}).at(-1)!);
}

test('another route detaches the opened plan, and saving never overwrites it', async () => {
  const view = await setup('editing-user');
  await act(async () => draft.start({routeId: preset.id, points: [preset.preset!.start, preset.preset!.end]}));
  request.mockResolvedValueOnce(results(9999));
  await act(async () => { await draft.calculate(); });
  expect(draft.result?.plan.route.distanceMeters).toBe(9999);
  await offersNoChange();
  await savePlan('Shrani v Moje poti');
  // X is untouched (still v1); the new route became a separate v1 plan.
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v1', `${preset.name} v1`].sort()));
  await view.unmount();
});

test('editing points of the opened plan saves a new revision of the same plan', async () => {
  const view = await setup('same-plan-user');
  const {id} = draft.draft.origin!;
  await act(async () => { draft.replacePoint(1, {latitude: 47.1, longitude: 15}); });
  request.mockResolvedValueOnce(results(1200));
  await act(async () => { await draft.calculate(); });
  await savePlan('Shrani spremembe');
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v2']));
  expect(draft.draft.origin?.id).toBe(id); expect(draft.unfinished).toBe(false);
  await view.unmount();
});

test('an old "Načrtovalnik" plan gets a third point and is saved under its own ID (UI6 AC8)', async () => {
  const view = await setup('old-plan-user');
  await act(async () => { draft.restore(original); await plansStore.write('seed', JSON.stringify(original)); });
  const between = {latitude: 46.5, longitude: 14.5};
  await act(async () => { draft.insertPoint(1, between); });
  request.mockResolvedValueOnce({...results(3000), route: {...results(3000).route, legs: [{distanceMeters: 1000, durationSeconds: 200, startIndex: 0, endIndex: 1}, {distanceMeters: 2000, durationSeconds: 400, startIndex: 1, endIndex: 2}],
    geometry: {type: 'LineString', coordinates: [[14, 46], [14.5, 46.5], [15, 47]]}}});
  await act(async () => { await draft.calculate(); });
  await savePlan('Shrani spremembe');
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v1', 'Seed v2']));
  const stored = SavedPlanSchema.parse(JSON.parse(plansStore.records.find(record => record.id === 'seed')!.payload));
  expect(stored).toMatchObject({id: 'seed', editor: 'create', orderedWaypoints: [start, between, end]});
  await view.unmount();
});

test('a route without known points (Ojstrica) detaches the opened plan as well', async () => {
  const view = await setup('manual-user');
  expect(manualRoute).toBeDefined();
  await act(async () => draft.start({unmapped: manualRoute!}));
  expect(draft.draft.origin).toBeNull(); expect(draft.unmappedRoute).toBe(manualRoute);
  expect(storedPlans()).toEqual(['Načrt X v1']);
  await view.unmount();
});

test('a plan changed on another device is not overwritten; the user may save a new plan instead', async () => {
  const view = await setup('conflict-user');
  const id = (cloud.pushRecord.mock.calls.at(-1)![2] as {id: string}).id;
  const newer = SavedPlanSchema.parse({...original, id, name: 'Načrt X', revision: 2, lastModified: new Date().toISOString()});
  cloud.fetchRecords.mockResolvedValueOnce([{id, payload: JSON.stringify(newer), deleted: false, version: `remote-${Date.now()}`}]);
  await act(async () => { await plansStore.sync(); });
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v2']));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await act(async () => { draft.schedule.patch({pace: 'brisk'}); });
  await savePlan('Shrani spremembe');
  expect(alert).toHaveBeenCalledWith('Načrt je bil medtem spremenjen', expect.any(String), expect.any(Array));
  expect(storedPlans()).toEqual(['Načrt X v2']);
  await act(async () => alert.mock.calls[0]![2]![1]!.onPress?.());
  await waitFor(() => expect(storedPlans()).toEqual(['Načrt X v1', 'Načrt X v2']));
  alert.mockRestore(); await view.unmount();
});

test('a plan deleted on another device is not silently recreated', async () => {
  const view = await setup('deleted-user');
  const id = (cloud.pushRecord.mock.calls.at(-1)![2] as {id: string}).id;
  cloud.fetchRecords.mockResolvedValueOnce([{id, payload: '', deleted: true, version: `tombstone-${Date.now()}`}]);
  await act(async () => { await plansStore.sync(); });
  await waitFor(() => expect(storedPlans()).toEqual([]));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await act(async () => { draft.schedule.patch({pace: 'brisk'}); });
  await savePlan('Shrani spremembe');
  expect(alert).toHaveBeenCalledWith('Načrt ne obstaja več', expect.any(String), expect.any(Array));
  expect(storedPlans()).toEqual([]);
  alert.mockRestore(); await view.unmount();
});
