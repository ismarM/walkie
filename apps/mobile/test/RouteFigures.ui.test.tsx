import React from 'react';
import { expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildSelectedRoute, ROUTE_FIGURE_LABELS, type HikePlanResponse, type PacePreset } from '@walkie/shared';
import { RouteSummary } from '../src/components/RouteSummary';
import { HikingResults } from '../src/components/HikingResults';
import { RoutePreviewCard } from '../src/components/RouteDetailsSections';
import { NavigationPreviewScreen } from '../src/screens/NavigationPreviewScreen';
import { PreparationScreen } from '../src/preparation/PreparationScreen';
import { usePlanSchedule } from '../src/plan-schedule';

jest.mock('react-native-maps', () => {
  const React = require('react'); const {View} = require('react-native');
  return {__esModule: true, default: React.forwardRef((props: object, ref: unknown) => { React.useImperativeHandle(ref, () => ({fitToCoordinates: jest.fn(), animateCamera: jest.fn()})); return React.createElement(View, props); }),
    Marker: View, Polyline: View};
});
jest.mock('../src/api', () => ({requestForecast: jest.fn()}));

// AC-R2 / R3: one selected route, one selector, one vocabulary — Planner results, Details map card, 3D and the
// "Priprava" show the same walking time for the same route and pace. Published values are never mixed in.
const plan: HikePlanResponse = {
  route: {distanceMeters: 10400, durationSeconds: 6000, elevationGainMeters: 1162, geometry: {type: 'LineString', coordinates: [[15.37, 46.53], [15.35, 46.51], [15.31, 46.48]]}},
  weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: [],
  waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana'],
};
const request = {start: {latitude: 46.53, longitude: 15.37}, end: {latitude: 46.48, longitude: 15.31}, date: '2027-07-10'};
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, left: 0, right: 0, bottom: 34}};
const preview = {status: 'available', retry: jest.fn()} as never;

function Panel({pace}: {pace: PacePreset | null}) {
  const schedule = usePlanSchedule();
  const selected = buildSelectedRoute({request, plan})!;
  return <PreparationScreen title="Pot" route={selected} schedule={{...schedule, state: {...schedule.state, pace}}} active onBack={() => {}} onStart={() => {}}
    save={{version: null, dirty: true, name: 'Pot', setName: () => {}, canSave: false, busy: false, error: null, save: () => {}}} />;
}
for (const [pace, expected] of [[null, '1 h 40 min'], ['relaxed', '2 h 5 min'], ['brisk', '1 h 25 min']] as const) {
  test(`AC-R2 the same route and pace "${pace ?? 'standard'}" show ${expected} on every surface`, async () => {
    await render(<SafeAreaProvider initialMetrics={metrics}><>
      <RouteSummary route={plan.route} providerEstimate pace={pace} />
      <RoutePreviewCard plan={plan} source="own" preview={preview} onOpen3D={() => {}} pace={pace} />
      <NavigationPreviewScreen plan={plan} routeName="Pot" active pace={pace} onBack={() => {}} />
      <Panel pace={pace} />
    </></SafeAreaProvider>);
    expect(screen.getAllByLabelText(`${ROUTE_FIGURE_LABELS.walkingTime}: ${expected}`).length).toBeGreaterThanOrEqual(1); // RouteSummary
    expect(screen.getByTestId('walking-time')).toHaveTextContent(`Čas hoje: ≈ ${expected}`);                    // "Priprava"
    expect(screen.getAllByText(`~ ${expected}`).length).toBe(1);                      // 3D stat
    expect(screen.getAllByText(`≈ ${expected}`).length).toBeGreaterThanOrEqual(1);    // Details map card
    expect(screen.queryByText('Trajanje')).toBeNull();                                 // retired duplicate vocabulary
    expect(screen.queryByText(/Ocena časa ORS/)).toBeNull();
    // Same distance and ascent everywhere.
    expect(screen.getAllByLabelText('Razdalja: 10,4 km').length).toBeGreaterThanOrEqual(1);
  });
}
