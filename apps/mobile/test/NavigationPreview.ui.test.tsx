jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid:'regression-user', providerData:[]}, initializing:false}),
}));
jest.mock('../src/favorite-storage', () => {
 const actual = jest.requireActual<typeof import('../src/favorite-storage')>('../src/favorite-storage');
 return {...actual, accountFavoriteStorage: () => actual.favoriteStorage};
});
import React from 'react';
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { resetRoutePreviews } from '../src/use-route-preview';
import { requestPlan, requestRoutePreview } from '../src/api';
import type { HikePlanResponse } from '@walkie/shared';
import App from '../App';

// Regression suite for the physical-device sequence:
// Home → Lovrenška jezera → Planner → calculate → Ogled v 3D → back → reopen 3D.
// Mocks only the native map boundary; session, navigation and effects are real.
jest.mock('react-native-maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  const fit = jest.fn();
  const animate = jest.fn();
  return {
    __esModule: true,
    default: React.forwardRef((props: {onMapReady?: () => void}, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({fitToCoordinates: fit, animateCamera: animate}));
      React.useEffect(() => { props.onMapReady?.(); }, []);
      return React.createElement(View, {...props, testID: 'native-map'});
    }),
    Marker: (props: object) => React.createElement(View, {...props, testID: 'marker'}),
    Polyline: (props: object) => React.createElement(View, {...props, testID: 'route-line'}),
    fit, animate,
  };
});
jest.mock('../src/api', () => ({
  PlanClientError: jest.requireActual<typeof import('../src/api')>('../src/api').PlanClientError,
  requestRoutePreview: jest.fn(async () => {throw new Error('preview offline');}),
  requestPlan: jest.fn(), requestPreparation: jest.fn(),
}));
const request = jest.mocked(requestPlan);
const animate = (jest.requireMock('react-native-maps') as {animate: ReturnType<typeof jest.fn>}).animate;

const geometry = {type: 'LineString' as const,
  coordinates: [[15.37, 46.53], [15.35, 46.51], [15.31, 46.48]] as [number, number][]};
const plan: HikePlanResponse = {
  route: {distanceMeters: 10400, durationSeconds: 7440, elevationGainMeters: 1162, geometry},
  weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: [],
};
const expectedLine = geometry.coordinates.map(([longitude, latitude]) => ({latitude, longitude}));
const presetMarkers = [
  {latitude: 46.53480, longitude: 15.37920}, {latitude: 46.48336, longitude: 15.31557},
];

beforeEach(() => { resetRoutePreviews(); jest.mocked(requestRoutePreview).mockReset().mockRejectedValue(new Error('preview offline')); process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com'; });

async function openCalculatedPlanner() {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Lovrenška jezera'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Uredi pot'}));
  request.mockResolvedValueOnce(plan);
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 10,4 km')).toBeTruthy();
}
const preview = () => within(screen.getByTestId('navigation-preview-screen'));
const planner = () => within(screen.getByTestId('planner-screen', {includeHiddenElements: true}));

test('3D N1: Planner → 3D shows the same calculated geometry with statistics, then Back preserves the plan without recalculating', async () => {
  await openCalculatedPlanner();
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  // Same geometry, same stats, rendered from the session, not from Planner's map.
  const lines = preview().getAllByTestId('route-line');
  expect(lines).toHaveLength(2);
  for (const line of lines) expect(line.props.coordinates).toEqual(expectedLine);
  expect(preview().getByText('10,4 km')).toBeTruthy();
  expect(preview().getByText('~ 2 h 4 min')).toBeTruthy();
  expect(preview().getByText('↑ 1.162 m')).toBeTruthy();
  // Start/end markers plus the 3D fallback dot chain come from the same geometry.
  const markerCoordinates = preview().getAllByTestId('marker').map(marker => marker.props.coordinate);
  expect(markerCoordinates).toContainEqual(expectedLine[0]);
  expect(markerCoordinates).toContainEqual(expectedLine[2]);
  expect(markerCoordinates).toContainEqual(expectedLine[1]);
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'}));
  // The preview map unmounts entirely; only Planner's retained map remains.
  expect(screen.queryByTestId('navigation-preview-screen', {includeHiddenElements: true})).toBeNull();
  expect(screen.getAllByTestId('native-map')).toHaveLength(1);
  // Planner still holds endpoints, geometry and results; no second request happened.
  expect(screen.getByLabelText('Razdalja: 10,4 km')).toBeTruthy();
  expect(planner().getAllByTestId('marker').map(marker => marker.props.coordinate)).toEqual(presetMarkers);
  expect(planner().getAllByTestId('route-line')[0].props.coordinates).toEqual(expectedLine);
  expect(request).toHaveBeenCalledTimes(1);
  // Reopening shows the identical current route again.
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  expect(preview().getAllByTestId('route-line')[0].props.coordinates).toEqual(expectedLine);
  expect(request).toHaveBeenCalledTimes(1);
});

test('3D N2: 2D/3D toggle keeps the route, drops the dot fallback in 2D and reframes the camera', async () => {
  await openCalculatedPlanner();
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  const dotCount = preview().getAllByTestId('marker').length;
  expect(dotCount).toBeGreaterThan(2);
  animate.mockClear();
  await fireEvent.press(screen.getByRole('button', {name: 'Preklopi na 2D pogled'}));
  expect(preview().getAllByTestId('route-line')).toHaveLength(2);
  expect(preview().getAllByTestId('marker')).toHaveLength(2);
  expect(animate).toHaveBeenCalled();
  const flat = animate.mock.calls.at(-1)?.[0] as {pitch: number};
  expect(flat.pitch).toBe(0);
  await fireEvent.press(screen.getByRole('button', {name: 'Preklopi na 3D pogled'}));
  expect(preview().getAllByTestId('marker')).toHaveLength(dotCount);
  const angled = animate.mock.calls.at(-1)?.[0] as {pitch: number};
  expect(angled.pitch).toBeGreaterThan(0);
  // Recenter re-frames the current route rather than any stale target.
  animate.mockClear();
  await fireEvent.press(screen.getByRole('button', {name: 'Poravnaj pogled na pot'}));
  expect(animate).toHaveBeenCalledTimes(1);
});

test('3D N3: recalculating replaces the previous result and the reopened preview never shows stale geometry', async () => {
  await openCalculatedPlanner();
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'}));
  // A new endpoint tap invalidates the current result before recalculation.
  await fireEvent(planner().getByTestId('native-map'), 'press',
    {nativeEvent: {coordinate: {latitude: 46.2, longitude: 14.5}}});
  expect(screen.queryByRole('button', {name: 'Ogled v 3D'})).toBeNull();
  const replacement: HikePlanResponse = {...plan,
    route: {...plan.route, distanceMeters: 5200, durationSeconds: 3600,
      geometry: {type: 'LineString', coordinates: [[14.5, 46.2], [14.6, 46.3]]}}};
  request.mockResolvedValueOnce(replacement);
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  expect(screen.getByLabelText('Razdalja: 5,2 km')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  expect(preview().getAllByTestId('route-line')[0].props.coordinates).toEqual([
    {latitude: 46.2, longitude: 14.5}, {latitude: 46.3, longitude: 14.6},
  ]);
  expect(preview().getByText('5,2 km')).toBeTruthy();
});

test('3D N4: without a calculated route the preview shows a clean empty state and no fabricated geometry', async () => {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri 3D predogled navigacije (razvojno)'}));
  expect(preview().getByText('Ni izbrane poti')).toBeTruthy();
  expect(preview().queryAllByTestId('route-line')).toHaveLength(0);
  expect(preview().queryAllByTestId('marker')).toHaveLength(0);
  expect(request).not.toHaveBeenCalled();
});


test('Premium D1: automatic Details preview → 3D → Back reuses geometry and retains expanded Details without editing Planner', async () => {
  jest.mocked(requestRoutePreview).mockResolvedValueOnce(plan);
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Lovrenška jezera'}));
  expect(screen.getByTestId('details-map-preview')).toBeTruthy();
  const detailsMap = within(screen.getByTestId('details-map-preview'));
  for (const value of ['10,4 km', '≈ 2 h 4 min', '↑ 1.162 m']) expect(detailsMap.getByText(value)).toBeTruthy();
  expect(screen.getByLabelText('Čas po viru: ≈ 3 h 35 min')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon po viru: ↑ 1.050 m')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Ogled v 3D'})).toBeEnabled();
  expect(screen.queryByTestId('planner-screen', {includeHiddenElements: true})).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'O poti in zahtevnosti'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  expect(screen.getAllByTestId('native-map', {includeHiddenElements: true})).toHaveLength(1);
  expect(preview().getAllByTestId('route-line')[0].props.coordinates).toEqual(expectedLine);
  for (const value of ['10,4 km', '~ 2 h 4 min', '↑ 1.162 m']) expect(preview().getByText(value)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'}));
  expect(screen.getByRole('button', {name: 'O poti in zahtevnosti'}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getAllByTestId('native-map', {includeHiddenElements: true})).toHaveLength(1);
  expect(jest.mocked(requestRoutePreview)).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name: 'Uredi pot'}));
  expect(screen.getAllByTestId('marker').map(marker => marker.props.coordinate)).toEqual(presetMarkers);
  expect(screen.queryByLabelText('Razdalja: 10,4 km')).toBeNull(); // Preview never becomes a session calculation.
});

test('Premium D2: a late Lovrenška preview cannot replace Storžič; retry and 3D use only Storžič geometry', async () => {
  let resolveOld!: (value: HikePlanResponse) => void;
  const previewRequest = jest.mocked(requestRoutePreview);
  previewRequest.mockReturnValueOnce(new Promise(resolve => {resolveOld = resolve;}));
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Lovrenška jezera'}));
  expect(screen.getByRole('button', {name: 'Ogled v 3D'})).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  previewRequest.mockRejectedValueOnce(new Error('offline'));
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Storžič'}));
  await act(async () => resolveOld(plan));
  expect(screen.getByRole('button', {name: 'Ogled v 3D'})).toBeDisabled();
  const other: HikePlanResponse = {...plan, route: {...plan.route,
    geometry: {type: 'LineString', coordinates: [[14.4,46.3],[14.41,46.35]]}}};
  previewRequest.mockResolvedValueOnce(other);
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova s predogledom'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  expect(preview().getAllByTestId('route-line')[0].props.coordinates).toEqual([
    {longitude:14.4,latitude:46.3},{longitude:14.41,latitude:46.35}]);
  expect(preview().getByText('Storžič')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});
