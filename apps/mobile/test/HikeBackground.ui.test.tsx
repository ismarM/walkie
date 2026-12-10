import React, { useEffect } from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildNavLine, type HikeSource } from '@walkie/shared';
import { HikeProvider, useHike } from '../src/hike/HikeProvider';
import { HikeScreen } from '../src/hike/HikeScreen';
import { allHikeStrings, hikeStrings } from '../src/hike/hike-strings';
import { createHikeStore, memoryHikeFiles } from '../src/hike/hike-store';
import type { BackgroundTracking, LocationSource } from '../src/hike/location-source';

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
const source = (): HikeSource => ({plan: {kind: 'ors', planId: 'p1', name: 'Pohod'}, line, alongs: [0, 3000],
  points: [{walkingSecondsFromPrevious: 0, breakMinutes: 0, label: null}, {walkingSecondsFromPrevious: 2400, breakMinutes: 0, label: null}], plannedElapsedSeconds: 2400, plannedWalkingSeconds: 2400, ascentMeters: null});

let now = Date.UTC(2026, 6, 15, 7, 0, 0);
function setup(mode: 'none' | 'offered' | 'refuses', files = memoryHikeFiles()) {
  const calls = {fg: 0, bg: 0, removed: 0};
  const background: BackgroundTracking | undefined = mode === 'none' ? undefined : {
    isAvailable: async () => true, isRunning: async () => calls.bg > calls.removed,
    start: async () => { if (mode === 'refuses') throw new Error('no'); calls.bg++; return {remove: () => { calls.removed++; }}; },
    recovered: async () => [], clear: async () => undefined, reconcile: async () => undefined,
  };
  const location: LocationSource = {ensureAccess: async () => ({ok: true}), checkAccess: async () => ({ok: true}), watch: async () => { calls.fg++; return {remove() {}}; }, ...(background ? {background} : {})};
  const store = createHikeStore(files);
  return {calls, files, store, deps: {store, location, now: () => now, newId: () => 'hike-ui-bg', keepAwake: {activate() {}, deactivate() {}}, haptics: {warn() {}}}};
}
function Host({prepare = true}: {prepare?: boolean}) {
  const hike = useHike();
  useEffect(() => { if (prepare) hike.prepare(source()); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return <HikeScreen active onBack={() => undefined} />;
}
const mount = async (h: ReturnType<typeof setup>, prepare = true) => render(<SafeAreaProvider initialMetrics={metrics}><HikeProvider uid="u1" deps={h.deps}><Host prepare={prepare} /></HikeProvider></SafeAreaProvider>);
beforeEach(() => { now = Date.UTC(2026, 6, 15, 7, 0, 0); jest.useFakeTimers({doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask']}); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }); };

test('a normal build offers no background option and keeps the foreground limitation text', async () => {
  const h = setup('none'); await mount(h); await flush();
  expect(screen.queryByTestId('hike-background-switch')).toBeNull();
  expect(screen.getByText(/Ko se zaslon izklopi ali odprete drugo aplikacijo, se sledenje ustavi/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  expect(h.calls.fg).toBe(1); expect(h.calls.bg).toBe(0);
  expect(screen.queryByTestId('hike-background-on')).toBeNull();
});

test('a development build offers the option OFF by default, labelled experimental and unverified; starting without it tracks in the foreground', async () => {
  const h = setup('offered'); await mount(h); await flush();
  const sw = screen.getByTestId('hike-background-switch');
  expect(sw.props.value).toBe(false);
  expect(screen.getByText(/poskusno/)).toBeTruthy(); expect(screen.getByText(/še ni preverjeno/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  expect(h.calls.fg).toBe(1); expect(h.calls.bg).toBe(0);
  expect(screen.queryByTestId('hike-background-on')).toBeNull();
});

test('choosing background tracking: background starts, the active screen says so, and the limitation changes to the honest background one', async () => {
  const h = setup('offered'); await mount(h); await flush();
  await fireEvent(screen.getByTestId('hike-background-switch'), 'valueChange', true); await flush();
  expect(screen.queryByText(/Ko se zaslon izklopi ali odprete drugo aplikacijo, se sledenje ustavi/)).toBeNull();
  expect(screen.getByText(/Če aplikacijo zaprete/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  expect(h.calls.bg).toBe(1); expect(h.calls.fg).toBe(0);
  expect(screen.getByTestId('hike-background-on')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Več')); await flush();
  expect(screen.getByTestId('hike-more')).toHaveTextContent(/Če aplikacijo zaprete/);
  await fireEvent.press(screen.getByLabelText('Pavza')); await flush();
  expect(h.calls.removed).toBe(1);
});

test('when the OS refuses background tracking the screen says the hike tracks in the foreground only', async () => {
  const h = setup('refuses'); await mount(h); await flush();
  await fireEvent(screen.getByTestId('hike-background-switch'), 'valueChange', true); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  expect(h.calls.fg).toBe(1);
  expect(screen.getByTestId('hike-background-fallback')).toHaveTextContent(/le, ko je Walkie odprt/);
  expect(screen.queryByTestId('hike-background-on')).toBeNull();
});

test('the restore card mentions a background hike and still only offers (never starts) tracking', async () => {
  const files = memoryHikeFiles();
  const first = setup('offered', files); await mount(first); await flush();
  await fireEvent(screen.getByTestId('hike-background-switch'), 'valueChange', true); await flush();
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  await screen.unmount();
  const second = setup('offered', files); await mount(second, false); await flush(); await flush();
  expect(screen.getByTestId('hike-restore-background')).toBeTruthy();
  expect(second.calls.bg).toBe(0); expect(second.calls.fg).toBe(0);
});

test('background strings are hedged and contain no guarantee wording', () => {
  const text = Object.values(hikeStrings.background).join(' ');
  expect(text).toMatch(/poskusno/); expect(text).toMatch(/še ni preverjeno/); expect(text).toMatch(/»Vedno« ni potrebno/);
  expect(allHikeStrings().some(x => /zagotavlja delovanje|vedno deluje|zanesljivo|brez skrbi|varno/i.test(x.replace('Walkie ne zagotavlja varnosti na poti.', '')))).toBe(false);
});
