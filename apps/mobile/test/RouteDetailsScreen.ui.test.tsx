import React from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, Linking, Share } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { verifiedTrail } from '@walkie/shared';
import { requestRoutePreview } from '../src/api';
import { PhotoRouteDetails } from '../src/catalogue/PhotoRouteDetails';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { resetRoutePreviews } from '../src/use-route-preview';

// UI5: the one details screen, with the four photo routes. The catalogue is in CatalogueMobile, gRPC in Catalogue.
jest.mock('react-native-maps', () => {
  const React = require('react'), {View} = require('react-native');
  return {__esModule: true, default: (props: object) => React.createElement(View, {...props, testID: 'native-map'}), Marker: View, Polyline: View};
});
jest.mock('../src/api', () => ({
  ...jest.requireActual<object>('../src/api'),
  requestRoutePreview: jest.fn(),
}));
const window = {...Dimensions.get('window')};
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, left: 0, right: 0, bottom: 34}};
beforeEach(() => {
  resetRoutePreviews(); process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
  jest.mocked(requestRoutePreview).mockReset().mockRejectedValue(new Error('preview offline'));
  jest.spyOn(favoriteStorage, 'read').mockResolvedValue(null);
  jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
});
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({window}); });
async function mount(routeId: string, active = true) {
  const actions = {onBack: jest.fn(), onPlan: jest.fn(), onView3D: jest.fn()};
  const tree = (shown: boolean) => <SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><PhotoRouteDetails routeId={routeId} active={shown} {...actions} /></FavoritesProvider></SafeAreaProvider>;
  const view = await render(tree(active));
  return {...actions, show: (shown: boolean) => view.rerender(tree(shown))};
}
const figures = () => within(screen.getByTestId('details-figures'));
const openSheet = async () => { await fireEvent.press(screen.getByRole('button', {name: 'Opis, viri in licence'})); return within(screen.getByTestId('route-sheet')); };

test('AC1/AC4: a verified trail shows measured figures, its own line, profile and label, without any route request', async () => {
  const actions = await mount('storzic');
  expect(screen.getByRole('header', {name: 'Storžič'})).toBeTruthy();
  expect(screen.getByText('Kamniško-Savinjske Alpe')).toBeTruthy();
  expect(screen.getByLabelText(/^Zahtevnost: Zahtevna/)).toBeTruthy();
  for (const label of ['Razdalja: 3,5 km', 'Vzpon: 1.010 m', 'Čas hoje: približno 2 h 45 min']) expect(figures().getByLabelText(label)).toBeTruthy();
  expect(screen.getByTestId('details-direction')).toHaveTextContent('V eno smer · Dom pod Storžičem → Storžič, čez Škarjev rob');
  expect(screen.getByTestId('details-line').props.coordinates).toHaveLength(verifiedTrail('storzic')!.geometry.coordinates.length);
  expect(screen.getByLabelText(/^Višinski profil: od 1\.1\d\d m do 2\.13\d m na 3,5 km$/)).toBeTruthy();
  const status = screen.getByTestId('details-status');
  expect(within(status).getByText('Preverjena trasa')).toBeTruthy();
  await fireEvent.press(status);
  expect(screen.getByText(/ne pomeni, da je pot varna, odprta ali trenutno prehodna/)).toBeTruthy();
  await fireEvent.press(status);
  expect(screen.queryByText(/ne pomeni, da je pot varna/)).toBeNull();
  expect(jest.mocked(requestRoutePreview)).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri pot v 3D pogledu'})); expect(actions.onView3D).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'})); expect(actions.onPlan).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'})); expect(actions.onBack).toHaveBeenCalledTimes(1);
});

test('AC1: one main button; no sample content, forecast or equipment is left on the screen', async () => {
  await mount('lovrenska-jezera');
  for (const name of [/Uredi pot/, /Vreme in priprava/, /Ogled v 3D/, /pripravo/, /Začni navigacijo/, /Prenesi/]) expect(screen.queryByRole('button', {name})).toBeNull();
  for (const text of [/Demo/, /Ocene pohodnikov/, /°C/, /po viru/]) expect(screen.queryByText(text)).toBeNull();
  expect(figures().getByLabelText('Čas hoje: približno 4 h 10 min')).toBeTruthy();
});

test('AC8: photo and map credits are visible; the sheet has the published figures, checks, sources and licences with working links', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(true as never);
  await mount('lovrenska-jezera');
  expect(screen.getByTestId('details-photo-credit')).toHaveTextContent(/Mojpe · CC0 1\.0/);
  expect(screen.getByTestId('route-map-credit')).toHaveTextContent(/© OpenStreetMap contributors, ODbL 1\.0 · Višine: Produced using Copernicus data/);
  const sheet = await openSheet();
  expect(sheet.getByText('Po poteh Pohorja do jezerc med ruševjem in lesenih stezic nad barjem.')).toBeTruthy();
  expect(within(screen.getByTestId('sheet-published')).getByText('10,4 km · ≈ 3 h 35 min · ↑ 1.050 m')).toBeTruthy();
  const checks = within(screen.getByTestId('sheet-checks'));
  for (const label of ['Neprekinjena trasa', 'Začetek in cilj ustrezata viru', 'Trasa poteka mimo ključnih točk opisa', 'Dolžina ustreza objavljeni', 'Vzpon ustreza objavljenemu', 'Kakovost višinskih podatkov'])
    expect(checks.getByLabelText(`${label}: izpolnjeno`)).toBeTruthy();
  expect(checks.getByText(/prvih 504 m označene poti skozi naselje ni vključenih/)).toBeTruthy();
  expect(checks.getByText(/ne terenski ogled/)).toBeTruthy();
  await fireEvent.press(sheet.getByRole('link', {name: 'Izvirni opis poti'}));
  expect(await sheet.findByText('Vira ni mogoče odpreti. Poskusi znova.')).toBeTruthy();
  for (const [name, url] of [['Izvirni opis poti', 'https://www.hribi.net/izlet/lovrenc_na_pohorju_lovrenska_jezera/4/514/4912'], ['Trasa: OpenStreetMap relacija 1675080', 'https://www.openstreetmap.org/relation/1675080'],
    ['Licenca trase · ODbL 1.0', 'https://opendatacommons.org/licenses/odbl/1-0/'], ['Licenca fotografije · CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/']] as const) {
    await fireEvent.press(sheet.getByRole('link', {name})); expect(open).toHaveBeenLastCalledWith(url);
  }
  expect(sheet.getByRole('link', {name: 'Licenca višin · EU-DEM v1.1'})).toBeTruthy();
  expect(sheet.queryByText('Vira ni mogoče odpreti. Poskusi znova.')).toBeNull();
  const share = jest.spyOn(Share, 'share').mockResolvedValue({action: 'sharedAction'} as never);
  await fireEvent.press(sheet.getByRole('button', {name: 'Deli pot'}));
  expect(share).toHaveBeenCalledWith({message: 'Lovrenška jezera · https://www.hribi.net/izlet/lovrenc_na_pohorju_lovrenska_jezera/4/514/4912'});
  await fireEvent.press(sheet.getByRole('button', {name: 'Zapri opis, vire in licence'}));
  expect(screen.queryByTestId('route-sheet')).toBeNull();
});

test('AC1/AC7: Ojstrica has no map, only the reason; unknown figures are left out and "Načrtuj pohod" still works', async () => {
  const actions = await mount('ojstrica');
  expect(screen.queryByTestId('native-map')).toBeNull();
  expect(within(screen.getByTestId('route-map-state')).getByText(/nimamo točnega izhodišča.*točki izbereš na zemljevidu/)).toBeTruthy();
  expect(figures().queryByText(/Razdalja|Vzpon/)).toBeNull();
  expect(figures().getByLabelText('Čas hoje: približno 20 min')).toBeTruthy();
  expect(screen.getByText('Podatki po objavljenem opisu · Turizem Bled')).toBeTruthy();
  expect(screen.getByLabelText(/^Zahtevnost: Neocenjena/)).toBeTruthy();
  expect(screen.queryByTestId('details-status')).toBeNull();
  expect(jest.mocked(requestRoutePreview)).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'})); expect(actions.onPlan).toHaveBeenCalledTimes(1);
  const sheet = await openSheet();
  expect(sheet.getByText('Vrh 611 m · nadmorska višina, ne vzpon poti.')).toBeTruthy();
  expect(sheet.getByText('Razdalja in vzpon nista navedena.')).toBeTruthy();
});

test('§3.4: a failed calculation for Piramida can be repeated, and planning does not wait for it', async () => {
  const actions = await mount('piramida');
  expect(jest.mocked(requestRoutePreview)).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole('button', {name: 'Poskusi znova'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Odpri pot v 3D pogledu'})).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'})); expect(actions.onPlan).toHaveBeenCalledTimes(1);
});

test('AC10: the native map is released and the sheet closes while the screen is hidden', async () => {
  const {show} = await mount('storzic');
  await openSheet();
  await show(false);
  expect(screen.queryByTestId('native-map', {includeHiddenElements: true})).toBeNull();
  expect(screen.queryByTestId('route-sheet')).toBeNull();
  await show(true);
  expect(screen.getAllByTestId('native-map')).toHaveLength(1);
});

test('AC11: on a small screen with large text the figures stack, "Načrtuj pohod" is outside the scrolling part, and a missing photo is said', async () => {
  Dimensions.set({window: {...window, width: 320, fontScale: 1.6}});
  await mount('lovrenska-jezera');
  expect(screen.getByTestId('details-figures')).toHaveStyle({flexDirection: 'column'});
  expect(within(screen.getByTestId('route-details-scroll')).queryByRole('button', {name: 'Načrtuj pohod'})).toBeNull();
  for (const name of ['Nazaj na prejšnji zaslon', 'Dodaj med priljubljene: Lovrenška jezera']) expect(screen.getByRole('button', {name})).toHaveStyle({width: 48, height: 48});
  for (const name of ['Odpri pot v 3D pogledu', 'Opis, viri in licence', 'Preverjena trasa']) expect(screen.getByRole('button', {name})).toHaveStyle({minHeight: 48});
  for (const id of ['details-photo', 'details-shade']) expect(screen.getByTestId(id)).toHaveStyle({position: 'absolute', width: '100%', height: '100%'});
  await fireEvent(screen.getByTestId('details-photo'), 'error');
  expect(screen.getByText('Fotografija ni na voljo.')).toBeTruthy();
  expect(screen.getByRole('header', {name: 'Lovrenška jezera'})).toBeTruthy();
});

test('an unknown route can only go back', async () => {
  const actions = await mount('not-in-catalogue');
  expect(screen.getByRole('header', {name: 'Pot ni na voljo'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Načrtuj pohod'})).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(actions.onBack).toHaveBeenCalledTimes(1); expect(actions.onPlan).not.toHaveBeenCalled();
});
