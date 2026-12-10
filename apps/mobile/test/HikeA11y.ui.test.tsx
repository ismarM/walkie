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


/** Every control a hiker can press or toggle must expose a role and a non-empty accessible name (VoiceOver), on every hike screen. */
function unnamedControls(): string[] {
  const bad: string[] = [];
  let count = 0;
  for (const role of ['button', 'switch', 'link', 'checkbox', 'radio'] as const) for (const node of screen.queryAllByRole(role)) {
    count++;
    const name = String(node.props.accessibilityLabel ?? '').trim() || flatten(node.children);
    if (!name) bad.push(`${role} without a name: ${node.props.testID ?? ''}`);
  }
  expect(count).toBeGreaterThan(0);
  return bad;
}
function flatten(children: unknown[]): string {
  return children.map(c => typeof c === 'string' ? c : c && typeof c === 'object' && 'children' in c ? flatten((c as {children: unknown[]}).children) : '').join('').trim();
}

test('a11y: start sheet (with the experimental switch), active hike, expanded options, paused and restore expose roles and names', async () => {
  const files = memoryHikeFiles();
  const h = setup('offered', files); await mount(h); await flush();
  expect(unnamedControls()).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Razumem, začni')); await flush();
  expect(unnamedControls()).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Več')); await flush();
  expect(unnamedControls()).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Pavza')); await flush();
  expect(unnamedControls()).toEqual([]);
  await screen.unmount();
  const second = setup('offered', files); await mount(second, false); await flush(); await flush();
  expect(screen.getByTestId('hike-restore')).toBeTruthy();
  expect(unnamedControls()).toEqual([]);
});
