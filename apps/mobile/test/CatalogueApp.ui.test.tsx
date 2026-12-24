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

// Home may still be settling (profile gate) right after a restart: type until the text sticks.
async function search(text: string) {
  await waitFor(async () => { await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), text); expect(screen.getByLabelText('Išči pohodniške poti').props.value).toBe(text); });
}
test('C3 app: Home → catalogue card → Details → 3D → favourite; then offline after a restart: Home from the device, the opened route still opens, an unopened one asks for a connection', async () => {
  await render(<App />);
  await waitFor(() => expect(screen.getByTestId('catalogue-section')).toBeTruthy(), {timeout: 5000});
  expect(requests[0]).toBe('https://dev.test/catalogue/v1/manifest.json');
  // The four bundled routes are untouched.
  expect(screen.getAllByRole('button', {name: /^Podrobnosti: (Lovrenška|Storžič|Ojstrica|Piramida)/})).toHaveLength(4);
  const card = within(screen.getByTestId('catalogue-section')).getAllByRole('button', {name: /^Podrobnosti:/})[0]!;
  const name = card.props.accessibilityLabel.replace('Podrobnosti: ', '') as string;
  expect(index.routes.some(r => r.name === name)).toBe(true);
  await fireEvent.press(card);
  await waitFor(() => expect(screen.getByTestId('catalogue-details-scroll')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByRole('header', {name})).toBeTruthy();
  expect(screen.getByTestId('catalogue-status-chip')).toBeTruthy();
  // 3D shows this route's own line.
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri pot iz kataloga v 3D pogledu'}));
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
  await waitFor(() => expect(screen.getByTestId('catalogue-section')).toBeTruthy(), {timeout: 5000});
  await waitFor(() => expect(screen.getAllByTestId('catalogue-note')[0]!.props.children).toMatch(/^Prikazujem shranjene poti · posodobljeno /));
  await search(name);
  await fireEvent.press(within(await screen.findByTestId('catalogue-results')).getByRole('button', {name: `Podrobnosti: ${name}`}));
  await waitFor(() => expect(screen.getByTestId('catalogue-details-scroll')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByTestId('catalogue-offline-note')).toBeTruthy();
  expect(requests.every(url => url.endsWith('manifest.json'))).toBe(true);   // only the (failed) manifest check; the route came from the device
  // A route that was never opened needs a connection the first time.
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  const other = index.routes.find(r => r.name !== name)!;
  await search(other.name);
  await fireEvent.press(within(await screen.findByTestId('catalogue-results')).getAllByRole('button', {name: `Podrobnosti: ${other.name}`})[0]!);
  expect(await screen.findByText('Pot potrebuje povezavo')).toBeTruthy();
});

test('C4 app: Home → Raziskuj (area preset) → filter → route Details → back keeps the filters; Domov tab stays selected; Home collections open their own list', async () => {
  await render(<App />);
  await waitFor(() => expect(screen.getByTestId('discover-entry')).toBeTruthy(), {timeout: 5000});
  expect(screen.getAllByRole('button', {name: /^Podrobnosti: (Lovrenška|Storžič|Ojstrica|Piramida)/})).toHaveLength(4);
  await fireEvent.press(screen.getByRole('button', {name: /^Pohorje in Kozjak, \d+ poti$/}));
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByRole('tab', {name: 'Domov'})).toBeSelected();
  const expected = index.routes.filter(r => r.area === 'pohorje-kozjak' && r.holds.length === 0).length;
  expect(screen.getByTestId('discover-count').props.children.join('')).toBe(`${expected} poti`);
  // narrow further, open a route, come back
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  await fireEvent.press(within(screen.getByTestId('discover-filters-panel')).getByRole('button', {name: 'do 5 km'}));
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  const narrowed = screen.getByTestId('discover-count').props.children.join('');
  const row = screen.getAllByTestId(/^route-row-osm/)[0]!;
  const name = within(row).getAllByRole('button')[0]!.props.accessibilityLabel.replace('Podrobnosti: ', '') as string;
  await fireEvent.press(within(row).getByRole('button', {name: `Podrobnosti: ${name}`}));
  await waitFor(() => expect(screen.getByTestId('catalogue-details-scroll')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByRole('header', {name})).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(screen.getByTestId('discover-count').props.children.join('')).toBe(narrowed);
  expect(within(screen.getByTestId('discover-active-chips')).getByRole('button', {name: 'Odstrani filter: do 5 km'})).toBeTruthy();
  // Home again: a collection opens Raziskuj on that collection
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  await waitFor(() => expect(screen.getByTestId('collection-loops')).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', {name: 'Prikaži vse: Krožne poti'}));
  await waitFor(() => expect(screen.getByTestId('discover-count').props.children.join('')).toBe(`${index.routes.filter(r => r.loop && r.holds.length === 0).length} poti`));
});

test('C5 app: Raziskuj map: filter, open a pin\'s preview, go to Details and back to the same map and preview', async () => {
  await render(<App />);
  await waitFor(() => expect(screen.getByTestId('discover-entry')).toBeTruthy(), {timeout: 5000});
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri Raziskuj'}));
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy(), {timeout: 5000});
  await fireEvent.press(screen.getByRole('tab', {name: 'Zemljevid'}));
  await waitFor(() => expect(screen.getByTestId('discover-map')).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText('Išči po katalogu poti'), index.routes.filter(r => r.holds.length === 0)[0]!.name);
  await fireEvent.press((await screen.findAllByTestId(/^map-pin-osm/))[0]!);
  const preview = await screen.findByTestId('map-preview');
  const name = within(preview).getAllByRole('button').find(b => /^Odpri podrobnosti: /.test(b.props.accessibilityLabel))!.props.accessibilityLabel.replace('Odpri podrobnosti: ', '') as string;
  await fireEvent.press(within(preview).getByRole('button', {name: `Odpri podrobnosti: ${name}`}));
  await waitFor(() => expect(screen.getByTestId('catalogue-details-scroll')).toBeTruthy(), {timeout: 5000});
  expect(screen.getByRole('header', {name})).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(screen.getByTestId('discover-map')).toBeTruthy();
  expect(within(screen.getByTestId('map-preview')).getByText(name)).toBeTruthy();
  expect(screen.getByLabelText('Išči po katalogu poti').props.value).toBe(index.routes.filter(r => r.holds.length === 0)[0]!.name);
  expect(screen.getByRole('tab', {name: 'Domov'})).toBeSelected();
});
