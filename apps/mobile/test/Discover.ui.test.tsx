import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueIndexSchema, type CatalogueClient, type CatalogueState } from '@walkie/shared';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { CatalogueProvider } from '../src/catalogue/CatalogueProvider';
import { DiscoverScreen } from '../src/screens/DiscoverScreen';
import type { DiscoverPreset } from '../src/catalogue/discover-filters';

jest.mock('react-native-maps', () => { const {View} = require('react-native'); return {__esModule: true, default: View, Marker: View, Polyline: View}; });

const ROOT = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).catalogueVersion as string;
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'index.json'), 'utf8')));
const heldRoutes = index.routes.filter(r => r.holds.length > 0);
const held = heldRoutes.find(r => /mangart/i.test(r.name))!;
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const originalWindow = {...Dimensions.get('window')};
beforeEach(() => {
  Dimensions.set({window: {...originalWindow, width: 390, fontScale: 1}});
  jest.spyOn(favoriteStorage, 'read').mockResolvedValue(null);
  jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
});
afterEach(() => { Dimensions.set({window: originalWindow}); jest.restoreAllMocks(); });

const state = (kind: CatalogueState['state']): CatalogueState => ({state: kind, index: kind === 'unavailable' ? null : index, version: kind === 'unavailable' ? null : version,
  checkedAt: Date.UTC(2026, 11, 7, 12), error: kind === 'fresh' ? null : {code: 'NETWORK', message: 'offline'}, updated: false});
const client = (cached: CatalogueState, sync: CatalogueState = cached): CatalogueClient => ({cached: async () => cached, sync: async () => sync,
  getRoute: async () => { throw new Error('unused'); }, prefetch: async ids => ({cached: [...ids], failed: []})});

async function mount(over: {client?: CatalogueClient; preset?: DiscoverPreset} = {}) {
  const select = jest.fn(), back = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={over.client ?? client(state('fresh'))}>
    <DiscoverScreen preset={over.preset} presetKey="1" onBack={back} onSelectCatalogue={select} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>);
  return {select, back};
}
const count = () => Number(/^(\d+)/.exec(screen.getByTestId('discover-count').props.children.join(''))![1]);
const rows = () => screen.queryAllByTestId(/^route-row-(?!hold)/).filter(row => !/hold/.test(String(row.props.testID)));

test('C4 Raziskuj: lists the catalogue without held routes, every row honest: unreviewed, difficulty, measured figures, no walking time', async () => {
  await mount();
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  expect(count()).toBe(index.routes.length - heldRoutes.length);
  expect(screen.queryByTestId(`route-row-${held.id}`)).toBeNull();
  expect(screen.getByText('Poti iz OpenStreetMap, ki jih še nihče ni ročno pregledal. Časa hoje ne prikazujemo.')).toBeTruthy();
  const first = screen.getAllByTestId(/^route-row-osm/)[0]!;
  expect(within(first).getByText('Nepregledano')).toBeTruthy();
  expect(within(first).getByTestId('route-trace', {includeHiddenElements: true})).toBeTruthy();
  expect(within(first).queryByText(/\b\d+ h\b|\bmin\b|≈/)).toBeNull();
  expect(screen.queryByText(/preverjena trasa/i)).toBeNull();
});

test('C4 Raziskuj: text search finds held routes, with their caution; clearing returns to browsing', async () => {
  const {select} = await mount();
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText('Išči po katalogu poti'), 'mangart');
  await waitFor(() => expect(screen.getByTestId(`route-row-${held.id}`)).toBeTruthy());
  expect(screen.getByTestId(`route-row-hold-${held.id}`)).toBeTruthy();
  await fireEvent.press(within(screen.getByTestId(`route-row-${held.id}`)).getByRole('button', {name: `Podrobnosti: ${held.name}`}));
  expect(select).toHaveBeenCalledWith(held.id);
  await fireEvent.press(screen.getByRole('button', {name: 'Počisti iskanje'}));
  await waitFor(() => expect(screen.queryByTestId(`route-row-${held.id}`)).toBeNull());
});

test('C4 Raziskuj: filters narrow the list, show removable chips and a count; ascent filters say how many routes lack elevation', async () => {
  await mount();
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  const total = count();
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  await fireEvent.press(within(screen.getByTestId('discover-filters-panel')).getByRole('button', {name: 'Pohorje in Kozjak'}));
  const pohorje = count();
  expect(pohorje).toBeLessThan(total);
  await fireEvent.press(within(screen.getByTestId('discover-filters-panel')).getByRole('button', {name: 'nad 1200 m'}));
  expect(count()).toBeLessThanOrEqual(pohorje);
  expect(screen.getByRole('button', {name: 'Filtri, 2 aktivnih'})).toBeTruthy();
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  const chips = within(screen.getByTestId('discover-active-chips'));
  expect(chips.getByRole('button', {name: 'Odstrani filter: Pohorje in Kozjak'})).toBeTruthy();
  await fireEvent.press(chips.getByRole('button', {name: 'Odstrani filter: vzpon nad 1200 m'}));
  expect(count()).toBe(pohorje);
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  await fireEvent.press(within(screen.getByTestId('discover-filters-panel')).getByRole('button', {name: 'do 300 m'}));
  if (index.routes.some(r => r.area === 'pohorje-kozjak' && r.ascentMeters === null && r.holds.length === 0)) expect(screen.getByTestId('discover-excluded')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Počisti filtre'}));
  expect(count()).toBe(total);
});

test('C4 Raziskuj: held routes can be added to browsing on request and are labelled', async () => {
  await mount();
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  const before = count();
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  await fireEvent.press(screen.getByRole('button', {name: 'Pokaži tudi poti, ki čakajo na pregled'}));
  expect(count()).toBe(before + heldRoutes.length);
});

test('C4 Raziskuj: sorting by distance and by ascent orders the list; there is no time sort', async () => {
  await mount();
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  await fireEvent.press(screen.getByTestId('discover-sort-toggle'));
  const labels = within(screen.getByTestId('discover-sort-panel')).getAllByRole('button').map(b => b.props.accessibilityLabel);
  expect(labels).toEqual(['Priporočeno', 'Najkrajše', 'Najdaljše', 'Najmanj vzpona', 'Največ vzpona', 'Ime A–Ž']);
  await fireEvent.press(within(screen.getByTestId('discover-sort-panel')).getByRole('button', {name: 'Najkrajše'}));
  const shortest = index.routes.filter(r => r.holds.length === 0).sort((a, b) => a.distanceMeters - b.distanceMeters || (a.id < b.id ? -1 : 1))[0]!;
  expect(screen.getAllByTestId(/^route-row-osm/)[0]!.props.testID).toBe(`route-row-${shortest.id}`);
  expect(screen.getByRole('button', {name: 'Razvrsti: Najkrajše'})).toBeTruthy();
});

test('C4 Raziskuj: opened from a Home collection or an area it starts on that filter', async () => {
  await mount({preset: {collection: 'loops'}});
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  expect(count()).toBe(index.routes.filter(r => r.loop && r.holds.length === 0).length);
  expect(within(screen.getByTestId('discover-active-chips')).getByRole('button', {name: 'Odstrani filter: krožne poti'})).toBeTruthy();
  await screen.unmount();
  await mount({preset: {area: 'julijske-alpe'}});
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  expect(count()).toBe(index.routes.filter(r => r.area === 'julijske-alpe' && r.holds.length === 0).length);
});

test('C4 Raziskuj: nothing matches → an explicit empty state with a way out', async () => {
  await mount();
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText('Išči po katalogu poti'), 'zzzzqqqq');
  await waitFor(() => expect(screen.getByText('Ni najdenih poti.')).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', {name: 'Počisti vse'}));
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
});

test('C4 Raziskuj: from the device cache it says so; with no catalogue at all it says the catalogue is unavailable and offers a retry', async () => {
  await mount({client: client(state('stale'), state('stale'))});
  await waitFor(() => expect(screen.getByTestId('discover-note')).toBeTruthy());
  expect(screen.getByTestId('discover-note').props.children).toBe('Prikazujem shranjene poti · posodobljeno 7. 12. 2026');
  expect(rows().length).toBeGreaterThan(0);
  await screen.unmount();
  const sync = jest.fn(async () => state('unavailable'));
  await mount({client: {...client(state('unavailable')), sync}});
  await waitFor(() => expect(screen.getByText('Katalog ni na voljo')).toBeTruthy());
  expect(screen.getByText(/Štiri poti na domu delujejo brez povezave/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  await waitFor(() => expect(sync.mock.calls.length).toBeGreaterThan(1));
});

test('C4 Raziskuj: hearts save catalogue ids, back works', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  const {back} = await mount();
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  const heart = screen.getAllByRole('button', {name: /^Dodaj med priljubljene:/})[0]!;
  await waitFor(() => expect(heart.props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(heart);
  await waitFor(() => expect(write).toHaveBeenCalledWith(expect.stringMatching(/^\{"version":1,"ids":\["osm-r\d+"\]\}$/)));
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(back).toHaveBeenCalled();
});
