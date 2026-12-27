import AsyncStorage from '@react-native-async-storage/async-storage';
jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid: 'catalogue-user', providerData: []}, initializing: false}),
}));
jest.mock('../src/favorite-storage', () => {
  const actual = jest.requireActual<typeof import('../src/favorite-storage')>('../src/favorite-storage');
  return {...actual, accountFavoriteStorage: () => actual.favoriteStorage};
});
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { CatalogueIndexSchema } from '@walkie/shared';
import App from '../App';

jest.mock('react-native-maps', () => {
  const React = require('react');
  const {View} = require('react-native');
  return {__esModule: true, default: React.forwardRef((props: object, _ref: unknown) => React.createElement(View, {...props, testID: 'native-map'})),
    Marker: View, Polyline: (props: object) => React.createElement(View, {...props, testID: 'route-line'})};
});
jest.mock('../src/api', () => ({
  PlanClientError: jest.requireActual<typeof import('../src/api')>('../src/api').PlanClientError,
  requestRoutePreview: jest.fn(async () => { throw new Error('preview offline'); }),
  requestPlan: jest.fn(),
  requestForecast: jest.fn(),
}));

// The device-side story end to end: real App, real provider, real shared client, real file store; only the network is a fake server
// that serves the committed catalogue files, so it can be taken away.
const ROOT = join(__dirname, '../../../catalogue/v1');
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).files.index.path), 'utf8')));
const oldUrl = process.env.EXPO_PUBLIC_API_URL;
const currentTestName = () => expect.getState().currentTestName ?? '';
let online = true;
let keepCache = false;
let openedName = '';
let requests: string[] = [];
beforeEach(() => {
  keepCache = currentTestName().includes('after a restart');
  process.env.EXPO_PUBLIC_API_URL = 'https://dev.test';
  const favorites = new File(Paths.document, 'walkie-favorites-v1.json'); if (favorites.exists) favorites.delete();
  // The device cache survives between the two tests below on purpose (it is the "restart").
  if (!keepCache) { const cache = new Directory(Paths.document, 'walkie-catalogue'); if (cache.exists) cache.delete(); }
  online = true; requests = [];
  (global as any).fetch = jest.fn(async (url: string) => {
    requests.push(url);
    if (!online) throw new Error('offline');
    const path = url.replace('https://dev.test/catalogue/v1/', '');
    try { const text = readFileSync(join(ROOT, path), 'utf8'); return {ok: true, status: 200, text: async () => text}; }
    catch { return {ok: false, status: 404, text: async () => ''}; }
  });
});
afterEach(() => { if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl; void AsyncStorage; });

const catalogueCards = () => within(screen.getByTestId('home-suggestions')).getAllByTestId(/^home-card-osm/);
const homeReady = () => waitFor(() => expect(catalogueCards().length).toBeGreaterThan(0), {timeout: 5000});
const count = () => String(screen.getByTestId('discover-count').props.children);
const all = () => within(screen.getByTestId('discover-screen'));
const search = (text: string) => fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'), text);
test('C3 app: Home → catalogue card → Details → 3D → favourite; then offline after a restart: Home from the device, the opened route still opens, an unopened one asks for a connection', async () => {
  await render(<App />);
  await homeReady();
  expect(requests[0]).toBe('https://dev.test/catalogue/v1/manifest.json');
  // The four bundled routes are untouched.
  expect(screen.getAllByRole('button', {name: /^Podrobnosti: (Lovrenška|Storžič|Ojstrica|Piramida)/})).toHaveLength(4);
  const card = within(catalogueCards()[0]!).getByRole('button', {name: /^Podrobnosti:/});
  const name = card.props.accessibilityLabel.replace('Podrobnosti: ', '') as string;
  expect(index.routes.some(r => r.name === name)).toBe(true);
  await fireEvent.press(card);
  await waitFor(() => expect(screen.getByTestId('route-map')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByRole('header', {name})).toBeTruthy();
  expect(screen.getByTestId('details-status')).toBeTruthy();
  // 3D shows this route's own line.
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri pot v 3D pogledu'}));
  await waitFor(() => expect(screen.getByTestId('navigation-preview-screen')).toBeTruthy());
  expect(screen.getByText('Pot iz kataloga')).toBeTruthy();
  expect(screen.getAllByTestId('route-line').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'}));
  // Favourite it from Details.
  const heart = await screen.findByRole('button', {name: `Dodaj med priljubljene: ${name}`});
  await waitFor(() => expect(heart.props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(heart);
  expect(await screen.findByRole('button', {name: `Odstrani iz priljubljenih: ${name}`})).toBeTruthy();
  openedName = name;
});

jest.setTimeout(30000);
test('C3 app after a restart with no network: Home from the device, the opened route still opens, an unopened one asks for a connection', async () => {
  const name = openedName;
  expect(name).not.toBe('');
  online = false; requests = [];
  await render(<App />);
  await homeReady();
  await fireEvent.press(screen.getByRole('button', {name: 'Išči poti'}));
  await waitFor(() => expect(screen.getByTestId('discover-note').props.children).toMatch(/^Prikazujem shranjene poti · posodobljeno /));
  await search(name);
  await fireEvent.press(all().getByRole('button', {name: `Podrobnosti: ${name}`}));
  await waitFor(() => expect(screen.getByTestId('route-map')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByTestId('details-note')).toBeTruthy();
  expect(requests.every(url => url.endsWith('manifest.json'))).toBe(true);   // only the (failed) manifest check; the route came from the device
  // A route that was never opened needs a connection the first time.
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  const other = index.routes.find(r => r.name !== name)!;
  await search(other.name);
  await fireEvent.press(all().getAllByRole('button', {name: `Podrobnosti: ${other.name}`})[0]!);
  // UI5 §3.5: its name and figures come from the saved list; only the map and the plan need the connection.
  expect(await screen.findByText(/Pot v napravi še ni shranjena\. Poveži se/)).toBeTruthy();
  expect(screen.getByRole('header', {name: other.name})).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Načrtuj pohod'})).toBeDisabled();
});

test('UI4 AC2/AC10 app: Home → "Vse poti" → filter → Details → Back keeps the filter; photo routes open their own Details; Back returns Home', async () => {
  await render(<App />);
  await homeReady();
  await fireEvent.press(screen.getByRole('button', {name: 'Vse poti'}));
  expect(screen.getByRole('tab', {name: 'Domov'})).toBeSelected();
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  const sheet = within(screen.getByTestId('discover-filters-panel'));
  await fireEvent.press(sheet.getByRole('button', {name: 'Pohorje in Kozjak'}));
  await fireEvent.press(sheet.getByRole('button', {name: '5–10 km'}));
  await fireEvent.press(sheet.getByRole('button', {name: 'Pokaži 12 poti'}));
  expect(count()).toBe('12 poti');
  const name = String(all().getAllByRole('button', {name: /^Podrobnosti:/})[0]!.props.accessibilityLabel).replace('Podrobnosti: ', '');
  await fireEvent.press(all().getByRole('button', {name: `Podrobnosti: ${name}`}));
  await waitFor(() => expect(screen.getByTestId('route-map')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByRole('header', {name})).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(count()).toBe('12 poti');
  expect(screen.getByRole('button', {name: 'Odstrani filter: 5–10 km'})).toBeTruthy();
  // A photo route from the same list opens its own Details.
  await fireEvent.press(screen.getByRole('button', {name: 'Odstrani filter: 5–10 km'}));
  await search('lovrenska jezera');
  await fireEvent.press(all().getByRole('button', {name: 'Podrobnosti: Lovrenška jezera'}));
  expect(screen.getByTestId('route-details-scroll')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(screen.getByLabelText('Išči pot, vrh ali kraj')).toHaveDisplayValue('lovrenska jezera');
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(screen.getByText('Predlogi zate')).toBeTruthy();
  // Opened anew it starts clean.
  await fireEvent.press(screen.getByRole('button', {name: 'Išči poti'}));
  expect(screen.getByLabelText('Išči pot, vrh ali kraj')).toHaveDisplayValue('');
});

test('UI4 AC10 app: map: select a pin, open Details and come back to the same map and row', async () => {
  await render(<App />);
  await homeReady();
  await fireEvent.press(screen.getByRole('button', {name: 'Vse poti'}));
  await search('Rogla – Lovrenška jezera');
  await fireEvent.press(screen.getByRole('button', {name: 'Zemljevid'}));
  await fireEvent.press(await screen.findByTestId('map-pin-osm-r2122851'));
  const label = 'Podrobnosti: Rogla – Lovrenška jezera';
  await fireEvent.press(within(await screen.findByTestId('map-preview')).getByRole('button', {name: label}));
  await waitFor(() => expect(screen.getByTestId('route-map')).toBeTruthy(), {timeout: 5000});
  expect(screen.queryByTestId('discover-map')).toBeNull();   // one native map at a time
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(screen.getByTestId('discover-map')).toBeTruthy();
  expect(within(screen.getByTestId('map-preview')).getByRole('button', {name: label})).toBeTruthy();
  expect(screen.getByLabelText('Išči pot, vrh ali kraj')).toHaveDisplayValue('Rogla – Lovrenška jezera');
});
