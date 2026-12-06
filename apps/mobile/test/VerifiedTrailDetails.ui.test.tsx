import React from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { RouteDetailsScreen } from '../src/screens/RouteDetailsScreen';
import { requestRoutePreview } from '../src/api';
import { resetRoutePreviews } from '../src/use-route-preview';

// F6 verified trails in Route Details (spec F6 §8.1, §15; D7, D14). Native map mocked.
jest.mock('react-native-maps', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: View, Marker: View, Polyline: View};
});
jest.mock('../src/api', () => ({
  ...jest.requireActual<object>('../src/api'),
  requestRoutePreview: jest.fn(async () => {throw new Error('preview offline');}),
}));

const window = {...Dimensions.get('window')};
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, left: 0, right: 0, bottom: 34}};
beforeEach(() => {
  resetRoutePreviews();
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
  jest.spyOn(favoriteStorage, 'read').mockResolvedValue(null);
  jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
});
afterEach(() => {jest.restoreAllMocks(); Dimensions.set({window});});
async function mount(routeId: string, onView3D = jest.fn()) {
  const onOpenPlanner = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider>
    <RouteDetailsScreen routeId={routeId} associated={null} onBack={jest.fn()} onOpenPlanner={onOpenPlanner} onPrepare={jest.fn()} onView3D={onView3D} />
  </FavoritesProvider></SafeAreaProvider>);
  return {onOpenPlanner, onView3D};
}

test('F6 Lovrenška: verified trail with measured figures beside clearly labelled published figures, profile and no ORS request', async () => {
  const actions = await mount('lovrenska-jezera');
  expect(jest.mocked(requestRoutePreview)).not.toHaveBeenCalled();
  expect(screen.getByLabelText(/^Preverjena trasa: OpenStreetMap, preverjeno 6\. 12\. 2026/)).toBeTruthy();
  const measured = within(screen.getByTestId('trail-figures-measured'));
  expect(measured.getByLabelText('Dolžina na trasi: 10,2 km')).toBeTruthy();
  expect(measured.getByLabelText('Vzpon na trasi: ↑ 1.053 m')).toBeTruthy();
  expect(measured.getByLabelText('Najvišja točka trase: 1.524 m')).toBeTruthy();
  const published = within(screen.getByTestId('trail-figures-published'));
  expect(published.getByText('Po viru · Hribi.net')).toBeTruthy();
  expect(published.getByLabelText('Čas po viru: ≈ 3 h 35 min')).toBeTruthy();
  expect(published.getByLabelText('Dolžina po viru: 10,4 km')).toBeTruthy();
  expect(published.getByLabelText('Vzpon po viru: ↑ 1.050 m')).toBeTruthy();
  // No calculated hiking time anywhere for a trail (D12 not approved).
  expect(screen.queryByText(/Predviden čas hoje|Ocena Walkie/)).toBeNull();
  expect(screen.getByText('Čas je naveden po viru. Walkie časa za preverjene trase še ne računa.')).toBeTruthy();
  expect(screen.getByLabelText(/^Višinski profil: od 4\d\d m do 1\.524 m na 10,2 km, vzpon 1\.053 m$/)).toBeTruthy();
  expect(within(screen.getByTestId('details-trail-map')).getByText('10,2 km  ·  ↑ 1.053 m')).toBeTruthy();
  expect(screen.queryByTestId('details-map-preview')).toBeNull();
  expect(screen.getByText('Zemljevid in 3D prikazujeta preverjeno traso objavljenega opisa.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri preverjeno traso v 3D pogledu'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  expect(actions.onView3D).toHaveBeenCalledTimes(2);
  // Existing ORS planning stays available and is labelled as a calculation, not the trail.
  expect(screen.getByTestId('trail-planner-note')).toHaveTextContent(/izračuna novo povezavo med točkama \(ORS\)\. Ta ni preverjena trasa\./);
  await fireEvent.press(screen.getByRole('button', {name: 'Uredi pot'}));
  expect(actions.onOpenPlanner).toHaveBeenCalledTimes(1);
});

test('F6 Lovrenška: verification, licence and elevation attribution are disclosed with working links', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await mount('lovrenska-jezera');
  expect(screen.getByTestId('trail-attribution')).toHaveTextContent(/Trasa: © OpenStreetMap contributors, ODbL 1\.0 · Višine: Produced using Copernicus data/);
  await fireEvent.press(screen.getByRole('button', {name: 'Zemljevid in točke'}));
  const verification = within(screen.getByTestId('trail-verification'));
  expect(verification.getByText(/ne pomeni, da je pot varna, odprta ali trenutno prehodna/)).toBeTruthy();
  for (const label of ['Neprekinjena trasa', 'Začetek in cilj ustrezata viru', 'Trasa poteka mimo ključnih točk opisa', 'Dolžina ustreza objavljeni',
    'Vzpon ustreza objavljenemu', 'Kakovost višinskih podatkov']) expect(verification.getByLabelText(`${label}: izpolnjeno`)).toBeTruthy();
  expect(verification.getByText(/prvih 504 m označene poti skozi naselje ni vključenih/)).toBeTruthy();
  expect(verification.getByText(/ne terenski ogled/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Viri in podatki'}));
  await fireEvent.press(screen.getByRole('link', {name: 'Trasa: OpenStreetMap relacija 1675080'}));
  expect(open).toHaveBeenLastCalledWith('https://www.openstreetmap.org/relation/1675080');
  await fireEvent.press(screen.getByRole('link', {name: 'Licenca trase · ODbL 1.0'}));
  expect(open).toHaveBeenLastCalledWith('https://opendatacommons.org/licenses/odbl/1-0/');
  expect(screen.getByRole('link', {name: 'Licenca višin · EU-DEM v1.1'})).toBeTruthy();
});

test('F6 Storžič (D14): verified geometry only — no unsupported elevation, no calculated time, no descent suggestion', async () => {
  await mount('storzic');
  expect(jest.mocked(requestRoutePreview)).not.toHaveBeenCalled();
  expect(screen.getByTestId('verified-trail-badge')).toBeTruthy();
  const measured = within(screen.getByTestId('trail-figures-measured'));
  expect(measured.getByLabelText('Dolžina na trasi: 3,5 km')).toBeTruthy();
  expect(measured.queryByLabelText(/Vzpon na trasi|Najvišja točka trase/)).toBeNull();
  expect(screen.getByTestId('trail-elevation-pending')).toHaveTextContent('Višina te trase še ni preverjena, zato vzpona in profila ne prikazujemo.');
  expect(screen.queryByTestId('elevation-profile')).toBeNull();
  expect(within(screen.getByTestId('details-trail-map')).getByText('3,5 km')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon po viru: ↑ 1.015 m')).toBeTruthy();
  expect(screen.queryByText(/Predviden čas hoje|Ocena Walkie/)).toBeNull();
  expect(screen.queryByText(/povratek|po isti poti|tja in nazaj|sestop|spust/i)).toBeNull();
  expect(screen.queryByText(/Višine:/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Zemljevid in točke'}));
  expect(screen.queryByLabelText('Kakovost višinskih podatkov: izpolnjeno')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Viri in podatki'}));
  expect(screen.getByRole('link', {name: 'Trasa: OpenStreetMap relacija 16114976'})).toBeTruthy();
  expect(screen.queryByRole('link', {name: /Licenca višin/})).toBeNull();
});

test('F6: Ojstrica and Piramida stay unverified with the existing published presentation', async () => {
  for (const routeId of ['ojstrica', 'piramida']) {
    await mount(routeId);
    expect(screen.queryByTestId('verified-trail-badge')).toBeNull();
    expect(screen.queryByTestId('trail-figures')).toBeNull();
    expect(screen.getByTestId('details-metric-strip')).toBeTruthy();
    expect(screen.getByTestId('published-geometry-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('details-trail-map')).toBeNull();
  }
  expect(jest.mocked(requestRoutePreview)).toHaveBeenCalledTimes(1); // only Piramida has endpoint presets
});

test('F6: trail figures wrap on a small screen with large text and keep every label', async () => {
  Dimensions.set({window: {...window, width: 320, fontScale: 1.6}});
  await mount('lovrenska-jezera');
  const figures = screen.getByTestId('trail-figures-measured');
  expect(within(figures).getAllByLabelText(/na trasi|trase/)).toHaveLength(3);
  expect(screen.getByTestId('trail-figures-measured-values')).toHaveStyle({flexWrap: 'wrap'});
  expect(screen.getByTestId('trail-figures-published-values')).toHaveStyle({flexWrap: 'wrap'});
});
