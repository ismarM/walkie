import React from 'react';
import { expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildSelectedRoute, type HikePlanResponse, type PacePreset } from '@walkie/shared';
import { NewRouteScreen } from '../src/screens/NewRouteScreen';
import { useRouteDraft } from '../src/use-route-draft';
import { NavigationPreviewScreen } from '../src/screens/NavigationPreviewScreen';
import { PreparationScreen } from '../src/preparation/PreparationScreen';
import { usePlanSchedule } from '../src/plan-schedule';

jest.mock('react-native-maps', () => {
  const React = require('react'); const {View} = require('react-native');
  return {__esModule: true, default: React.forwardRef((props: object, ref: unknown) => { React.useImperativeHandle(ref, () => ({fitToCoordinates: jest.fn(), animateCamera: jest.fn()})); return React.createElement(View, props); }),
    Marker: View, Polyline: View};
});
jest.mock('../src/api', () => ({requestForecast: jest.fn()}));

// AC-R2 / R3: one selected route, one selector, one vocabulary — "Nova pot", 3D and the
// "Priprava" show the same walking time for the same route and pace. Published values are never mixed in.
const plan: HikePlanResponse = {
  route: {distanceMeters: 10400, durationSeconds: 6000, elevationGainMeters: 1162, geometry: {type: 'LineString', coordinates: [[15.37, 46.53], [15.35, 46.51], [15.31, 46.48]]}},
  weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: [],
  waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana'],
};
const request = {start: {latitude: 46.53, longitude: 15.37}, end: {latitude: 46.48, longitude: 15.31}, date: '2027-07-10'};
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, left: 0, right: 0, bottom: 34}};

function Panel({pace}: {pace: PacePreset | null}) {
  const schedule = usePlanSchedule();
  const selected = buildSelectedRoute({request, plan})!;
  return <PreparationScreen title="Pot" route={selected} schedule={{...schedule, state: {...schedule.state, pace}}} active onBack={() => {}} onStart={() => {}}
    save={{version: null, dirty: true, name: 'Pot', setName: () => {}, canSave: false, busy: false, error: null, save: () => {}}} />;
}
function NewRoute({pace}: {pace: PacePreset | null}) {
  const session = useRouteDraft();
  React.useEffect(() => { session.start({points: [request.start, request.end], plan}); if (pace) session.schedule.patch({pace}); }, []);
  return <NewRouteScreen session={session} active={false} onBack={() => {}} onNext={() => {}} onView3D={() => {}} />;
}
for (const [pace, expected] of [[null, '1 h 40 min'], ['relaxed', '2 h 5 min'], ['brisk', '1 h 25 min']] as const) {
  test(`AC-R2 the same route and pace "${pace ?? 'standard'}" show ${expected} on every surface`, async () => {
    await render(<SafeAreaProvider initialMetrics={metrics}><>
      <NewRoute pace={pace} />
      <NavigationPreviewScreen plan={plan} routeName="Pot" active pace={pace} onBack={() => {}} />
      <Panel pace={pace} />
    </></SafeAreaProvider>);
    expect(screen.getByTestId('route-figures').props.accessibilityLabel).toBe(`10,4 km, ↑ 1.162 m, ≈ ${expected}. O izračunu`);   // "Nova pot"
    expect(screen.getByTestId('walking-time')).toHaveTextContent(`Čas hoje: ≈ ${expected}`);                    // "Priprava"
    expect(screen.getAllByText(`~ ${expected}`).length).toBe(1);                      // 3D stat
    expect(screen.queryByText('Trajanje')).toBeNull();                                 // retired duplicate vocabulary
    expect(screen.queryByText(/Ocena časa ORS/)).toBeNull();
    // Same distance and ascent everywhere.
    expect(screen.getAllByText(/10,4 km/).length).toBeGreaterThanOrEqual(3);
  });
}
