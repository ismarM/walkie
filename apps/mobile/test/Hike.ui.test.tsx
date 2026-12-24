import React, { useEffect } from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildNavLine, pointOnLine, type Fix, type HikeSource } from '@walkie/shared';
import { HikeProvider, useHike } from '../src/hike/HikeProvider';
import { HikeHomeCard, HikeScreen } from '../src/hike/HikeScreen';
import { CompletedTab } from '../src/my-routes/CompletedTab';
import { createHikeStore, memoryHikeFiles } from '../src/hike/hike-store';
import type { AccessResult, LocationSource } from '../src/hike/location-source';

jest.mock('react-native-maps', () => {
  const React = require('react'); const {View} = require('react-native');
  const MapView = React.forwardRef((props: object, ref: React.Ref<unknown>) => { React.useImperativeHandle(ref, () => ({animateCamera: jest.fn(), fitToCoordinates: jest.fn()})); return React.createElement(View, props); });
  return {__esModule: true, default: MapView, Marker: View, Polyline: View, Circle: View};
});
jest.mock('../src/daylight-api', () => ({requestDaylight: jest.fn(() => new Promise(() => {}))}));

const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const LAT0 = 46.05, LON0 = 14.5, MLAT = 111194.9, MLON = MLAT * Math.cos(LAT0 * Math.PI / 180);
const coords = Array.from({length: 151}, (_, i) => [LON0 + (i * 20) / MLON, LAT0] as [number, number]);
const line = buildNavLine({kind: 'ors', coordinates: coords, lengthMeters: 3000, waypoints: [{alongMeters: 0, label: null, role: 'start', breakMinutes: 0}, {alongMeters: 3000, label: null, role: 'end', breakMinutes: 0}]})!;
const source = (): HikeSource => ({plan: {kind: 'ors', planId: 'p1', name: 'Pohod na Šmarno goro'}, line, alongs: [0, 3000],
  points: [{walkingSecondsFromPrevious: 0, breakMinutes: 0, label: null}, {walkingSecondsFromPrevious: 2400, breakMinutes: 0, label: null}], plannedElapsedSeconds: 2400, plannedWalkingSeconds: 2400, ascentMeters: null});

let now = Date.UTC(2026, 6, 15, 7, 0, 0);
function setup(access: AccessResult = {ok: true}, files = memoryHikeFiles()) {
  let emit: ((fix: Fix) => void) | null = null; let watching = 0;
  const location: LocationSource = {ensureAccess: async () => access, checkAccess: async () => access, watch: async onFix => { watching++; emit = onFix; return {remove() { watching--; emit = null; }}; }};
  const store = createHikeStore(files);
  const deps = {store, location, now: () => now, newId: () => 'hike-ui-1', keepAwake: {activate() {}, deactivate() {}}, haptics: {warn() {}}};
  const fix = (along: number, lateral = 0): Fix => { const p = pointOnLine(line, along); now += 5000; return {t: now, latitude: p.latitude + lateral / MLAT, longitude: p.longitude, accuracyM: 8, speedMps: 1.2}; };
  return {deps, files, store, fix, emit: async (f: Fix) => { await act(async () => { emit?.(f); }); }, watching: () => watching};
}
function Host({prepare = true, active = true}: {prepare?: boolean; active?: boolean}) {
  const hike = useHike();
  useEffect(() => { if (prepare) hike.prepare(source()); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return <><HikeHomeCard onOpen={() => undefined} /><HikeScreen active={active} onBack={() => undefined} /></>;
}
const mount = async (h: ReturnType<typeof setup>, props: {prepare?: boolean} = {}) => render(<SafeAreaProvider initialMetrics={metrics}><HikeProvider uid="u1" deps={h.deps}><Host {...props} /></HikeProvider></SafeAreaProvider>);

beforeEach(() => { now = Date.UTC(2026, 6, 15, 7, 0, 0); jest.useFakeTimers({doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask']}); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

test('start sheet: safety card with all four statements, the foreground limitation, and no tracking before the explicit start', async () => {
  const h = setup(); await mount(h); await flush();
  expect(screen.getByTestId('hike-start')).toBeTruthy();
  expect(screen.getByText('Pred odhodom')).toBeTruthy();
  for (const text of ['GPS je lahko netočen', 'se lahko razlikuje od poti na terenu', 'Walkie ne zagotavlja varnosti na poti.', 'V sili pokličite 112.']) expect(screen.getByText(new RegExp(text.replace(/[.]/g, '\\.')))).toBeTruthy();
  expect(screen.getByText(/Ko se zaslon izklopi ali odprete drugo aplikacijo, se sledenje ustavi/)).toBeTruthy();
  expect(h.watching()).toBe(0); expect(h.files.data.size).toBe(0);
});

test('Razumem, začni: permission, tracking, live figures from deterministic fixes, one banner at a time', async () => {
  const h = setup(); await mount(h); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  expect(screen.getByTestId('hike-active')).toBeTruthy(); expect(h.watching()).toBe(1);
  expect(screen.getByTestId('hike-gps-chip')).toHaveProp('accessibilityLabel', 'Iščem GPS …');
  for (let a = 0; a <= 600; a += 6) await h.emit(h.fix(a));
  await flush();
  expect(screen.getByTestId('hike-walked').props.children).toMatch(/0,6 km/);
  expect(screen.getByTestId('hike-remaining').props.children).toMatch(/2,4 km/);
  expect(screen.getByTestId('hike-eta').props.children).toMatch(/^približno ob \d\d:\d\d$/);
  expect(screen.getByTestId('hike-drift').props.children.join('')).toMatch(/Ocena temelji na načrtu/);
  expect(screen.getByTestId('hike-gps-chip')).toHaveProp('accessibilityLabel', 'GPS: dober (±8 m)');
  expect(screen.queryByTestId(/hike-banner/)).toBeNull();
});

test('walking 100 m away shows exactly one off-route banner with hedged wording; Razumem hides the button only', async () => {
  const h = setup(); await mount(h); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  for (let a = 0; a <= 300; a += 6) await h.emit(h.fix(a));
  for (let i = 0; i < 8; i++) await h.emit(h.fix(320 + i * 6, 100));
  await flush();
  expect(screen.getAllByTestId(/hike-banner-/)).toHaveLength(1);
  expect(screen.getByTestId('hike-banner-off-route')).toBeTruthy();
  expect(screen.getByText(/Morda ste zunaj načrtovane poti \(približno \d+ m\)\./)).toBeTruthy();
  expect(screen.getByText('Zemljevid poti je lahko nepopoln.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Razumem')); await flush();
  expect(screen.queryByLabelText('Razumem')).toBeNull(); expect(screen.getByTestId('hike-banner-off-route')).toBeTruthy();
});

test('pause stops the GPS completely, resume restarts it', async () => {
  const h = setup(); await mount(h); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  await fireEvent.press(screen.getByLabelText('Pavza')); await flush();
  expect(h.watching()).toBe(0); expect(screen.getByLabelText('Nadaljuj')).toBeTruthy(); expect(screen.getByTestId('hike-gps-chip')).toHaveProp('accessibilityLabel', 'Sledenje je v pavzi');
  await fireEvent.press(screen.getByLabelText('Nadaljuj')); await flush();
  expect(h.watching()).toBe(1); expect(screen.getByLabelText('Pavza')).toBeTruthy();
});

test('finish asks first, then shows the summary with separate route and track figures; delete removes the stored hike', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find(b => b.style !== 'cancel')?.onPress?.(); });
  const h = setup(); await mount(h); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  for (let a = 0; a <= 3000; a += 6) await h.emit(h.fix(a));
  await fireEvent.press(screen.getByLabelText('Zaključi pohod')); await flush(); await flush();
  expect(alert).toHaveBeenCalled();
  expect(screen.getByTestId('hike-summary')).toBeTruthy();
  expect(screen.getByText('Pot po načrtu')).toBeTruthy(); expect(screen.getByText('Zabeležena sled (približno)')).toBeTruthy();
  expect(screen.getByText('Vrednosti so približne.')).toBeTruthy();
  expect(h.watching()).toBe(0);
  expect((await h.store.listFinished('u1'))).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText('Izbriši sled')); await flush(); await flush();
  expect(await h.store.listFinished('u1')).toHaveLength(0);
  expect(screen.getByTestId('hike-empty')).toBeTruthy();
});

test('a permission refusal at the start explains it, offers settings, and never starts tracking', async () => {
  const h = setup({ok: false, reason: 'blocked'}); await mount(h); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  expect(screen.getByTestId('hike-start-problem')).toBeTruthy();
  expect(screen.getByText('Dostop do lokacije je izklopljen v nastavitvah.')).toBeTruthy();
  expect(screen.getByLabelText('Odpri nastavitve')).toBeTruthy();
  expect(h.watching()).toBe(0); expect(screen.queryByTestId('hike-active')).toBeNull();
});

test('after the app is closed the hike is only offered: Nadaljuj is required, Zavrži asks first, nothing tracks meanwhile', async () => {
  const first = setup(); const view = await mount(first); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  for (let a = 0; a <= 900; a += 6) await first.emit(first.fix(a));
  await act(async () => { view.unmount(); }); await flush();
  now += 20 * 60_000;
  const second = setup({ok: true}, first.files);
  await mount(second, {prepare: false}); await flush(); await flush();
  expect(screen.getAllByTestId('hike-restore').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Pohod v teku').length).toBeGreaterThan(0);
  expect(screen.getAllByText(/ne nadaljuje sam/).length).toBeGreaterThan(0);
  expect(second.watching()).toBe(0);
  await fireEvent.press(screen.getAllByLabelText('Nadaljuj')[0]!); await flush(); await flush();
  expect(second.watching()).toBe(1); expect(screen.getByTestId('hike-active')).toBeTruthy();
});

test('Opravljeni (UI1 AC5) lists finished hikes from this phone and deletes one or all', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find(b => b.style === 'destructive')?.onPress?.(); });
  const h = setup();
  const make = (id: string, started: number) => ({v: 1 as const, id, uid: 'u1', plan: {kind: 'ors' as const, planId: null, name: `Pohod ${id}`}, track: [] as [number, number, number, number][],
    summary: {startedAt: started, finishedAt: started + 3_600_000, elapsedSeconds: 3600, movingSeconds: 3000, plannedElapsedSeconds: 3500, routeWalkedMeters: 2900, routeLengthMeters: 3000, trackMeters: 3100,
      profileAscentMeters: null, plannedAscentMeters: 120, gaps: [], offRouteWarnings: 0}});
  await h.store.finish(make('a', now)); await h.store.finish(make('b', now + 86_400_000)); await h.store.finish(make('c', now + 2 * 86_400_000));
  await render(<SafeAreaProvider initialMetrics={metrics}><HikeProvider uid="u1" deps={h.deps}><CompletedTab active /></HikeProvider></SafeAreaProvider>);
  await flush(); await flush();
  expect(screen.getByText(/Sledi so shranjene samo na tem telefonu/)).toBeTruthy();
  expect(screen.getByText('Pohod a')).toBeTruthy(); expect(screen.getByText('Pohod b')).toBeTruthy();
  expect(screen.queryByText('Povzetek pohoda')).toBeNull(); expect(screen.queryByText('Zabeležena sled (približno)')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Povzetek pohoda: Pohod a'));
  expect(screen.getByText('Zabeležena sled (približno)')).toBeTruthy();   // the existing summary
  await fireEvent.press(screen.getByLabelText('Izbriši sled: Pohod a')); await flush(); await flush();
  expect(screen.queryByText('Pohod a')).toBeNull(); expect(screen.getByText('Pohod b')).toBeTruthy(); expect(screen.getByText('Pohod c')).toBeTruthy();
  expect(await h.store.listFinished('u1')).toHaveLength(2);
  await fireEvent.press(screen.getByLabelText('Izbriši vse sledi')); await flush(); await flush();
  expect(await h.store.listFinished('u1')).toHaveLength(0);
  expect(screen.getByText('Tu bodo tvoji pohodi.')).toBeTruthy();
  expect(alert).toHaveBeenCalledTimes(2);
});
