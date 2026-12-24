import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueIndexSchema, haversineMeters, homeRoutes, type CatalogueClient, type CatalogueState, type ListedRoute } from '@walkie/shared';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { CatalogueProvider } from '../src/catalogue/CatalogueProvider';
import { DiscoverScreen } from '../src/screens/DiscoverScreen';
import * as location from '../src/device-location';

jest.mock('react-native-maps', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: View, Marker: View, Polyline: View};
});
jest.mock('../src/device-location', () => ({currentPoint: jest.fn(), openSettings: jest.fn()}));
const currentPoint = jest.mocked(location.currentPoint);

const ROOT = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).catalogueVersion as string;
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'index.json'), 'utf8')));
const ordinary = index.routes.filter(r => r.holds.length === 0);
const held = index.routes.find(r => /mangart/i.test(r.name) && r.holds.length > 0)!;
const bled = {latitude: 46.37, longitude: 14.11};   // a point in the Julian Alps: some routes are near, Pohorje is not
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const originalWindow = {...Dimensions.get('window')};
beforeEach(() => {
  Dimensions.set({window: {...originalWindow, width: 390, fontScale: 1}});
  jest.spyOn(favoriteStorage, 'read').mockResolvedValue(null);
  jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  currentPoint.mockReset();
});
afterEach(() => { Dimensions.set({window: originalWindow}); jest.restoreAllMocks(); });

const state = (kind: CatalogueState['state']): CatalogueState => ({state: kind, index, version, checkedAt: Date.UTC(2026, 11, 7, 12), error: kind === 'fresh' ? null : {code: 'NETWORK', message: 'x'}, updated: false});
const client = (kind: CatalogueState['state'] = 'fresh'): CatalogueClient => ({cached: async () => state(kind), sync: async () => state(kind), getRoute: async () => { throw new Error('unused'); }, prefetch: async ids => ({cached: [...ids], failed: []})});
const LABEL = 'Išči pot, vrh ali kraj';
const PHOTO_ON_MAP = homeRoutes.filter(route => route.preset).length, ON_MAP = ordinary.length + PHOTO_ON_MAP;
async function mount(over: {active?: boolean; kind?: CatalogueState['state']} = {}) {
  const open = jest.fn<(route: ListedRoute) => void>(), stable = client(over.kind);
  const tree = (active: boolean) => <SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={stable}>
    <DiscoverScreen presetKey="1" onBack={jest.fn()} onOpen={open} active={active} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>;
  const view = await render(tree(over.active ?? true));
  await waitFor(() => expect(count()).toBeGreaterThan(homeRoutes.length));
  return {open, setActive: (active: boolean) => view.rerender(tree(active))};
}
const count = () => Number(/^\d+/.exec(String(screen.getByTestId('discover-count').props.children))![0]);
const showMap = async () => { await fireEvent.press(screen.getByRole('button', {name: 'Zemljevid'})); await waitFor(() => expect(screen.getByTestId('discover-map')).toBeTruthy()); };
const search = (text: string) => fireEvent.changeText(screen.getByLabelText(LABEL), text);
const sizeOf = (cluster: {props: Record<string, unknown>}) => Number(/^(\d+) pot/.exec(String(cluster.props.accessibilityLabel))![1]);
const markers = () => ({clusters: screen.queryAllByTestId(/^map-cluster-/), pins: screen.queryAllByTestId(/^map-pin-/)});
const shown = () => { const {clusters, pins} = markers(); return pins.length + clusters.reduce((n, c) => n + sizeOf(c), 0); };
const nativeMap = () => screen.getByLabelText('Zemljevid poti');

test('AC9 list and map hold the same routes; a route without a start is named, held routes are not on the map', async () => {
  await mount();
  const listed = count();
  await showMap();
  expect(count()).toBe(listed);
  expect(shown()).toBe(ON_MAP);
  expect(ON_MAP).toBe(listed - 1);
  expect(screen.getByTestId('discover-not-mapped').props.children).toBe('Ni na zemljevidu, ker začetek ni znan: Ojstrica');
  expect(screen.queryByTestId(`map-pin-${held.id}`)).toBeNull();
  await search('koča');
  const found = count();
  await fireEvent.press(screen.getByRole('button', {name: 'Seznam'}));
  expect(count()).toBe(found);
  expect(screen.getByLabelText(LABEL)).toHaveDisplayValue('koča');
});

test('C5 map: tapping a cluster zooms into it and splits it into smaller clusters or single pins', async () => {
  await mount(); await showMap();
  const big = markers().clusters.map(c => ({c, n: sizeOf(c)})).sort((a, b) => b.n - a.n)[0]!;
  await fireEvent.press(big.c);
  expect(shown()).toBeGreaterThanOrEqual(big.n);
  expect(Math.max(0, ...markers().clusters.map(sizeOf))).toBeLessThan(big.n);
});

test('§3.6 every route that is not in a group shows its line; a grouped route does not', async () => {
  await mount(); await showMap();
  const singles = () => markers().pins.map(pin => String(pin.props.testID).replace('map-pin-', ''));
  const lines = () => screen.queryAllByTestId(/^map-line-/).map(line => String(line.props.testID).replace('map-line-', ''));
  const withLine = (id: string) => id.startsWith('osm-') || id === 'storzic' || id === 'lovrenska-jezera';   // the two photo routes with a verified line
  expect(lines().sort()).toEqual(singles().filter(withLine).sort());
  const before = lines().length;
  // Zoomed in on one area nothing is grouped.
  await fireEvent(nativeMap(), 'regionChangeComplete', {...ordinary[0]!.start, latitudeDelta: 0.04, longitudeDelta: 0.06});
  expect(markers().clusters).toHaveLength(0);
  expect(lines()).toContain(ordinary[0]!.id);
  expect(before).toBeLessThan(ON_MAP);
});

test('§3.6 a pin shows the same row as the list with a darker, thicker line; the row opens the details and the heart saves', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  const {open} = await mount();
  await search('Rogla – Lovrenška jezera');
  const figures = '7,0 km · ↑ 140 m · ≈ 1 h 50 min', id = 'osm-r2122851';
  expect(within(screen.getByTestId(`route-row-${id}`)).getByText(figures)).toBeTruthy();
  await showMap();
  const other = screen.queryAllByTestId(/^map-line-/)[0];
  const pin = await screen.findByTestId(`map-pin-${id}`);
  await fireEvent.press(pin);
  const preview = within(await screen.findByTestId('map-preview'));
  expect(preview.getByText(figures)).toBeTruthy(); expect(preview.getByText('Nepregledano')).toBeTruthy();
  const line = screen.getByTestId('map-selected-line');
  expect(line.props.strokeColor).toBe('#193d29'); expect(line.props.strokeWidth).toBeGreaterThan(Number(other!.props.strokeWidth));
  expect(screen.queryByTestId(`map-line-${id}`)).toBeNull();
  const heart = preview.getByRole('button', {name: /^Dodaj med priljubljene/});
  await waitFor(() => expect(heart).toBeEnabled());
  await fireEvent.press(heart);
  await waitFor(() => expect(write).toHaveBeenCalledWith(`{"version":1,"ids":["${id}"]}`));
  await fireEvent.press(preview.getByRole('button', {name: 'Podrobnosti: Rogla – Lovrenška jezera'}));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({id}));
  await fireEvent.press(nativeMap());
  expect(screen.queryByTestId('map-preview')).toBeNull();
});

test('AC7 a search shows a held route on the map with its caution', async () => {
  await mount();
  await search('mangart'); await showMap();
  await fireEvent.press(await screen.findByTestId(`map-pin-${held.id}`));
  expect(within(await screen.findByTestId('map-preview')).getByText(/Ne predlagamo\.$/)).toBeTruthy();
});

test('C5 map: filters apply to the map too and the pins follow', async () => {
  await mount(); await showMap();
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  const sheet = within(screen.getByTestId('discover-filters-panel'));
  await fireEvent.press(sheet.getByRole('button', {name: 'Pohorje in Kozjak'}));
  await fireEvent.press(sheet.getByRole('button', {name: '5–10 km'}));
  await fireEvent.press(sheet.getByRole('button', {name: 'Pokaži 12 poti'}));
  expect(shown()).toBe(12);
});

test('AC10 coming back from the details keeps the search, the map view and the selected route', async () => {
  const {setActive} = await mount(); await showMap();
  const target = ordinary[0]!, region = {...target.start, latitudeDelta: 0.04, longitudeDelta: 0.06};
  await fireEvent(nativeMap(), 'regionChangeComplete', region);
  await fireEvent.press(screen.getByTestId(`map-pin-${target.id}`));
  await setActive(false);
  expect(screen.getByTestId('discover-map-suspended')).toBeTruthy(); expect(screen.queryByTestId('discover-map')).toBeNull();
  await setActive(true);
  expect(nativeMap().props.initialRegion).toEqual(region);
  expect(within(screen.getByTestId('map-preview')).getByText(target.name)).toBeTruthy();
  // List and back: the view stays too.
  await fireEvent.press(screen.getByRole('button', {name: 'Seznam'})); await showMap();
  expect(nativeMap().props.initialRegion).toEqual(region);
});

test('AC8 near me: asks only after the tap, once; sorts by distance, labels every row that has a start, hides nothing', async () => {
  currentPoint.mockResolvedValue({ok: true, point: bled});
  await mount();
  expect(currentPoint).not.toHaveBeenCalled();
  const total = count();
  await fireEvent.press(screen.getByTestId('discover-near-toggle'));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Blizu mene, vklopljeno'})).toBeSelected());
  expect(currentPoint).toHaveBeenCalledTimes(1);
  expect(count()).toBe(total);
  const nearest = [...ordinary].sort((a, b) => haversineMeters(bled, a.start) - haversineMeters(bled, b.start))[0]!;
  const rows = screen.getAllByTestId(/^route-row-/);
  expect(rows[0]!.props.testID).toBe(`route-row-${nearest.id}`);
  expect(within(rows[0]!).getByText(`${Math.round(haversineMeters(bled, nearest.start) / 1000)} km od tebe`)).toBeTruthy();
  await search('Ojstrica');
  expect(within(screen.getByTestId('route-row-ojstrica')).queryByText(/od tebe/)).toBeNull();
  await search('');
  await showMap();
  expect(nativeMap().props.showsUserLocation).toBe(true);
  await fireEvent.press(screen.getByTestId('discover-near-toggle'));
  expect(screen.getByTestId('discover-near-toggle').props.accessibilityLabel).toBe('Blizu mene');
  expect(currentPoint).toHaveBeenCalledTimes(1);
  expect(nativeMap().props.showsUserLocation).toBe(false);
});

test('AC8 near me: every failure is explained, and settings are offered when they help', async () => {
  for (const [reason, text, settings] of [['denied', /Brez dovoljenja/, false], ['blocked', /Dostop do lokacije je izključen/, true], ['services_off', /izklopljene/, true], ['outside', /zunaj Slovenije/, false],
    ['timeout', /pravočasno/, false], ['unavailable', /ni mogoče dobiti/, false]] as const) {
    currentPoint.mockResolvedValue({ok: false, reason});
    await mount();
    await fireEvent.press(screen.getByTestId('discover-near-toggle'));
    const error = within(await screen.findByTestId('discover-location-error'));
    expect(error.getByText(text)).toBeTruthy();
    expect(error.queryAllByRole('button', {name: 'Odpri nastavitve'})).toHaveLength(settings ? 1 : 0);
    expect(screen.getByRole('button', {name: 'Blizu mene'})).not.toBeSelected();
    await screen.unmount();
  }
});

test('C5 offline: from the device cache the map says the base map may be missing', async () => {
  await mount({kind: 'stale'}); await showMap();
  expect(screen.getByTestId('discover-map-offline').props.children).toMatch(/podlaga zemljevida morda ni na voljo/);
  expect(shown()).toBe(ON_MAP);
});
