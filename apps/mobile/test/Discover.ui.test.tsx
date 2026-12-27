import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions, TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueIndexSchema, homeRoutes, type CatalogueClient, type CatalogueState, type ListedRoute } from '@walkie/shared';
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

const NEVER = new Promise<CatalogueState>(() => {});
async function mount(over: {client?: CatalogueClient; preset?: DiscoverPreset} = {}) {
  const open = jest.fn<(route: ListedRoute) => void>(), back = jest.fn();
  const tree = (presetKey: string, preset?: DiscoverPreset) => <SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={over.client ?? CLIENT}>
    <DiscoverScreen preset={preset} presetKey={presetKey} onBack={back} onOpen={open} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>;
  const view = await render(tree('1', over.preset));
  return {open, back, openAgain: () => view.rerender(tree('2'))};
}
const CLIENT = client(state('fresh'));
const open = index.routes.filter(r => r.holds.length === 0), PHOTO = homeRoutes.length;
const count = () => Number(/^\d+/.exec(String(screen.getByTestId('discover-count').props.children))![0]);
const loaded = () => waitFor(() => expect(count()).toBeGreaterThan(PHOTO));
const rows = () => screen.queryAllByTestId(/^route-row-[a-z0-9-]+$/).filter(row => !/warning/.test(String(row.props.testID)));
const row = (id: string) => within(screen.getByTestId(`route-row-${id}`));
const search = (text: string) => fireEvent.changeText(screen.getByLabelText('Išči pot, vrh ali kraj'), text);
const sheet = () => within(screen.getByTestId('discover-filters-panel'));
const choose = (name: string) => fireEvent.press(sheet().getByRole('button', {name}));
const openFilters = () => fireEvent.press(screen.getByTestId('discover-filters-toggle'));
const apply = () => fireEvent.press(sheet().getByRole('button', {name: /^Pokaži/}));

test('AC1/AC3 lists the photo routes and the catalogue without held routes; catalogue rows say "Nepregledano" and show measured figures and the time', async () => {
  await mount(); await loaded();
  expect(count()).toBe(open.length + PHOTO);
  expect(screen.queryByTestId(`route-row-${held.id}`)).toBeNull();
  expect(screen.getByText('Razdalje in časi so ocene v eno smer, pri krožnih poteh za cel krog.')).toBeTruthy();
  expect(row('storzic').getByText('3,5 km · ↑ 1.010 m · ≈ 2 h 45 min')).toBeTruthy();
  expect(row('storzic').queryByText('Nepregledano')).toBeNull();
  await search('Rogla – Lovrenška jezera');
  const rogla = row('osm-r2122851');
  expect(rogla.getByText('7,0 km · ↑ 140 m · ≈ 1 h 50 min')).toBeTruthy();
  expect(rogla.getByText('Nepregledano')).toBeTruthy();
  expect(rogla.getByTestId('route-trace', {includeHiddenElements: true})).toBeTruthy();
  expect(rogla.getByRole('button', {name: 'Podrobnosti: Rogla – Lovrenška jezera'}).props.accessibilityValue.text).toBe('Dolžina: 7,0 km. Vzpon: 140 m. Čas hoje: približno 1 h 50 min. Nepregledano');
  expect(screen.queryByText(/preverjena trasa/i)).toBeNull();
  // A route without measured heights shows its length only.
  const flat = index.routes.find(r => r.ascentMeters === null)!;
  await search(flat.name);
  expect(row(flat.id).queryByText(/↑|≈/)).toBeNull();
});

test('AC1/AC7 search ignores case and č/š/ž, finds photo and held routes, and a held row says why', async () => {
  const {open: select} = await mount(); await loaded();
  await search('STORZIC');
  expect(screen.getByTestId('route-row-storzic')).toBeTruthy();
  await search('mangart');
  expect(row(held.id).getByText(/Ne predlagamo\.$/)).toBeTruthy();
  await fireEvent.press(row(held.id).getByRole('button', {name: `Podrobnosti: ${held.name}`}));
  expect(select).toHaveBeenCalledWith(expect.objectContaining({id: held.id, origin: expect.objectContaining({kind: 'catalogue'})}));
  await fireEvent.press(screen.getByRole('button', {name: 'Počisti iskanje'}));
  expect(screen.queryByTestId(`route-row-${held.id}`)).toBeNull();
});

test('AC5 the sheet shows a live count, applies only with its button, and every way of closing it changes nothing', async () => {
  await mount(); await loaded();
  const total = count();
  await openFilters();
  expect(sheet().getByRole('button', {name: `Pokaži ${total} poti`})).toBeTruthy();
  await choose('Pohorje in Kozjak'); await choose('5–10 km');
  expect(sheet().getByRole('button', {name: 'Pokaži 12 poti'})).toBeTruthy();
  expect(count()).toBe(total);
  await fireEvent.press(sheet().getByRole('button', {name: 'Zapri'}));
  expect(screen.queryByTestId('discover-filters-panel')).toBeNull();
  expect(count()).toBe(total);
  await openFilters();
  expect(sheet().getByRole('button', {name: '5–10 km'})).not.toBeSelected();
  await choose('Pohorje in Kozjak'); await choose('5–10 km'); await apply();
  expect(count()).toBe(12);
  expect(screen.getByRole('button', {name: 'Filtri, izbrani: 2'})).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Odstrani filter: 5–10 km'}));
  expect(count()).toBe(open.filter(r => r.area === 'pohorje-kozjak').length + 1);   // and Lovrenška jezera
  await openFilters();
  await fireEvent.press(sheet().getByRole('button', {name: 'Počisti'}));
  await apply();
  expect(count()).toBe(total);
});

test('AC5 no match: the button says "Ni poti" and cannot be pressed; several difficulties can be chosen, one ascent', async () => {
  await mount(); await loaded();
  await openFilters();
  await choose('Lahka'); await choose('Neocenjena'); await choose('do 300 m'); await choose('nad 1200 m');
  for (const name of ['Lahka', 'Neocenjena', 'nad 1200 m']) expect(sheet().getByRole('button', {name})).toBeSelected();
  expect(sheet().getByRole('button', {name: 'do 300 m'})).not.toBeSelected();
  await choose('Kamniško-Savinjske Alpe');
  expect(sheet().getByRole('button', {name: 'Ni poti'})).toBeDisabled();
});

test('AC6 a filter on ascent or length says how many routes were left out because the value is unknown', async () => {
  await mount(); await loaded();
  await openFilters(); await choose('do 300 m'); await apply();
  const unknown = open.filter(r => r.ascentMeters === null).length + homeRoutes.filter(r => r.ascentMeters === undefined).length;
  expect(screen.getByTestId('discover-excluded').props.children).toBe(`Skrite poti brez podatka o vzponu: ${unknown}`);
  await fireEvent.press(screen.getByRole('button', {name: 'Odstrani filter: vzpon do 300 m'}));
  expect(screen.queryByTestId('discover-excluded')).toBeNull();
  await openFilters(); await choose('do 5 km'); await apply();
  expect(screen.getByTestId('discover-excluded').props.children).toBe('Skrite poti brez podatka o dolžini: 2');
});

test('AC7 the end of the list counts the held routes; "Pokaži" adds them with the reason and "Skrij" removes them', async () => {
  await mount(); await loaded();
  const total = count();
  const end = () => within(screen.getByTestId('discover-held'));
  expect(end().getByText(`${heldRoutes.length} poti ne predlagamo`)).toBeTruthy();
  await fireEvent.press(end().getByRole('button', {name: /^Pokaži/}));
  expect(count()).toBe(total + heldRoutes.length);
  await fireEvent.press(within(screen.getByTestId('discover-held-shown')).getByRole('button', {name: /^Skrij/}));
  expect(count()).toBe(total);
});

test('AC11 nothing matches: an explicit empty state with a way out', async () => {
  await mount(); await loaded();
  const total = count();
  await search('zzzzqqqq');
  expect(screen.getByText('Ni najdenih poti.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Počisti vse'}));
  expect(count()).toBe(total);
  expect(screen.getByLabelText('Išči pot, vrh ali kraj')).toHaveDisplayValue('');
});

test('AC11 loading: the photo routes are there at once with a message; offline from the device it says the date', async () => {
  await mount({client: {...CLIENT, cached: () => NEVER, sync: () => NEVER}});
  expect(rows()).toHaveLength(PHOTO);
  expect(screen.getByText('Nalagam ostale poti …')).toBeTruthy();
  await search('zzzz');
  expect(screen.queryByText('Ni najdenih poti.')).toBeNull();   // not known before the catalogue is read
  await screen.unmount();
  await mount({client: client(state('stale'), state('stale'))}); await loaded();
  expect(screen.getByTestId('discover-note').props.children).toBe('Prikazujem shranjene poti · posodobljeno 7. 12. 2026');
});

test('AC11 offline without a saved catalogue: the photo routes, "Ni povezave" and a retry that works', async () => {
  const sync = jest.fn(async () => state('unavailable'));
  await mount({client: {...client(state('unavailable')), sync}});
  await waitFor(() => expect(within(screen.getByTestId('discover-offline')).getByText('Ni povezave')).toBeTruthy());
  expect(rows()).toHaveLength(PHOTO);
  sync.mockResolvedValue(state('fresh'));
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  await loaded();
  expect(screen.queryByTestId('discover-offline')).toBeNull();
});

test('AC2 from the search field the input is focused; opening the screen anew starts clean', async () => {
  const focus = (TextInput as unknown as {prototype: {focus: jest.Mock}}).prototype.focus;   // the native focus call, mocked by the React Native preset
  await mount(); expect(focus).not.toHaveBeenCalled(); await screen.unmount();
  const {openAgain} = await mount({preset: {search: true}}); await loaded();
  expect(focus).toHaveBeenCalledTimes(1);
  await search('mangart');
  await openAgain();
  expect(screen.getByLabelText('Išči pot, vrh ali kraj')).toHaveDisplayValue('');
  expect(focus).toHaveBeenCalledTimes(1);
  expect(count()).toBe(open.length + PHOTO);
});

test('hearts save catalogue ids, back works, and controls are at least 48 pt', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  const {back, open: select} = await mount(); await loaded();
  await search('Rogla – Lovrenška jezera');
  const heart = row('osm-r2122851').getByRole('button', {name: /^Dodaj med priljubljene:/});
  await waitFor(() => expect(heart).toBeEnabled());
  expect(heart).toHaveStyle({width: 48, height: 48});
  await fireEvent.press(heart);
  await waitFor(() => expect(write).toHaveBeenCalledWith('{"version":1,"ids":["osm-r2122851"]}'));
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByTestId('discover-filters-toggle')).toHaveStyle({minHeight: 48}); expect(screen.getByTestId('discover-mode')).toHaveStyle({minHeight: 52});
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(back).toHaveBeenCalled();
});
