import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueIndexSchema, haversineMeters, type CatalogueClient, type CatalogueState } from '@walkie/shared';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { CatalogueProvider } from '../src/catalogue/CatalogueProvider';
import { DiscoverScreen } from '../src/screens/DiscoverScreen';
import { HikerProfileProvider } from '../src/profile/HikerProfileProvider';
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
async function mount(over: {active?: boolean; kind?: CatalogueState['state']} = {}) {
  const select = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={client(over.kind)}>
    <DiscoverScreen presetKey="1" onBack={jest.fn()} onSelectCatalogue={select} active={over.active ?? true} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>);
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  return select;
}
const showMap = async () => { await fireEvent.press(screen.getByRole('tab', {name: 'Zemljevid'})); await waitFor(() => expect(screen.getByTestId('discover-map')).toBeTruthy()); };
const markers = () => ({clusters: screen.queryAllByTestId(/^map-cluster-/), pins: screen.queryAllByTestId(/^map-pin-/)});
const shown = () => { const {clusters, pins} = markers(); return pins.length + clusters.reduce((n, c) => n + Number(/^(\d+) poti/.exec(c.props.accessibilityLabel)![1]), 0); };

test('C5 map: switching list ⇄ map keeps the search and filters and the same routes', async () => {
  await mount();
  await fireEvent.changeText(screen.getByLabelText('Išči po katalogu poti'), 'koča');
  const listCount = screen.getByTestId('discover-count').props.children.join('');
  await showMap();
  expect(screen.getByLabelText('Išči po katalogu poti').props.value).toBe('koča');
  expect(screen.getByTestId('discover-count').props.children.join('')).toBe(`${listCount} na zemljevidu`);
  await fireEvent.press(screen.getByRole('tab', {name: 'Seznam'}));
  expect(screen.getByTestId('discover-count').props.children.join('')).toBe(listCount);
  expect(screen.getByLabelText('Išči po katalogu poti').props.value).toBe('koča');
});

test('C5 map: every browsable route is on the map exactly once, merged into counted clusters when zoomed out; held routes are not', async () => {
  await mount(); await showMap();
  const {clusters} = markers();
  expect(clusters.length).toBeGreaterThan(0);
  expect(shown()).toBe(ordinary.length);
  expect(screen.queryByTestId(`map-pin-${held.id}`)).toBeNull();
});

test('C5 map: tapping a cluster zooms into it and splits it into smaller clusters or single pins', async () => {
  await mount(); await showMap();
  const before = markers();
  const big = before.clusters.map(c => ({c, n: Number(/^(\d+) poti/.exec(c.props.accessibilityLabel)![1])})).sort((a, b) => b.n - a.n)[0]!;
  await fireEvent.press(big.c);
  await waitFor(() => expect(markers().clusters.length + markers().pins.length).toBeGreaterThan(0));
  const after = markers();
  const inView = after.pins.length + after.clusters.reduce((n, c) => n + Number(/^(\d+) poti/.exec(c.props.accessibilityLabel)![1]), 0);
  expect(inView).toBeGreaterThanOrEqual(big.n);
  expect(Math.max(0, ...after.clusters.map(c => Number(/^(\d+) poti/.exec(c.props.accessibilityLabel)![1])))).toBeLessThan(big.n);
});

test('C5 map: tapping a pin previews the route (honest labels, line drawn) and opens its Details; the heart saves it', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  const select = await mount();
  await fireEvent.changeText(screen.getByLabelText('Išči po katalogu poti'), ordinary[0]!.name);
  await showMap();
  await fireEvent.press((await screen.findAllByTestId(/^map-pin-osm/))[0]!);
  const preview = await screen.findByTestId('map-preview');
  const route = ordinary.find(r => r.name === ordinary[0]!.name)!;
  expect(within(preview).getByText(route.name)).toBeTruthy();
  expect(within(preview).getByText('Nepregledano')).toBeTruthy();
  expect(within(preview).queryByText(/\b\d+ h\b|\bmin\b|≈/)).toBeNull();
  expect(screen.getByTestId('map-selected-line')).toBeTruthy();
  const heart = within(preview).getByRole('button', {name: `Dodaj med priljubljene: ${route.name}`});
  await waitFor(() => expect(heart.props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(heart);
  await waitFor(() => expect(write).toHaveBeenCalledWith(`{"version":1,"ids":["${route.id}"]}`));
  await fireEvent.press(within(preview).getByRole('button', {name: `Odpri podrobnosti: ${route.name}`}));
  expect(select).toHaveBeenCalledWith(route.id);
  await fireEvent.press(within(preview).getByRole('button', {name: 'Zapri predogled poti'}));
  expect(screen.queryByTestId('map-preview')).toBeNull();
});

test('C5 map: a search shows a held route on the map with its caution; without a search it is absent', async () => {
  await mount();
  await fireEvent.changeText(screen.getByLabelText('Išči po katalogu poti'), 'mangart');
  await showMap();
  await fireEvent.press(await screen.findByTestId(`map-pin-${held.id}`));
  expect(within(await screen.findByTestId('map-preview')).getByText(/Ne predlagamo je, dokler je nihče ne pregleda/)).toBeTruthy();
});

test('C5 map: filters apply to the map too and the pins follow', async () => {
  await mount(); await showMap();
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  await fireEvent.press(within(screen.getByTestId('discover-filters-panel')).getByRole('button', {name: 'Krožne poti'}));
  await waitFor(() => expect(shown()).toBe(ordinary.filter(r => r.loop).length));
});

test('C5 near me: nothing asks for location until the button is pressed; a fix filters by distance, sorts nearest and labels rows', async () => {
  currentPoint.mockResolvedValue({ok: true, point: bled});
  await mount();
  expect(currentPoint).not.toHaveBeenCalled();
  const total = Number(screen.getByTestId('discover-count').props.children[0]);
  await fireEvent.press(screen.getByTestId('discover-near-toggle'));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Odstrani filter: blizu mene · 25 km'})).toBeTruthy());
  expect(currentPoint).toHaveBeenCalledTimes(1);
  const near = ordinary.filter(r => haversineMeters(bled, r.start) <= 25000);
  expect(near.length).toBeGreaterThan(0);
  expect(near.length).toBeLessThan(total);
  expect(Number(screen.getByTestId('discover-count').props.children[0])).toBe(near.length);
  const first = screen.getAllByTestId(/^route-row-osm/)[0]!;
  const nearest = [...near].sort((a, b) => haversineMeters(bled, a.start) - haversineMeters(bled, b.start))[0]!;
  expect(first.props.testID).toBe(`route-row-${nearest.id}`);
  expect(within(first).getByText(new RegExp(`\\b${Math.round(haversineMeters(bled, nearest.start) / 1000)} km od tebe`))).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Razvrsti: Najbližje meni'})).toBeTruthy();
  await showMap();
  expect(shown()).toBe(near.length);
  await fireEvent.press(screen.getByTestId('discover-near-toggle'));
  await waitFor(() => expect(screen.queryByRole('button', {name: 'Odstrani filter: blizu mene · 25 km'})).toBeNull());
  expect(screen.queryByTestId('discover-near-toggle')!.props.accessibilityLabel).toBe('Blizu mene');
});

test('C5 near me: a larger radius adds routes; denied, blocked and outside-Slovenia answers are explained, never silently ignored', async () => {
  currentPoint.mockResolvedValue({ok: true, point: bled});
  await mount();
  await fireEvent.press(screen.getByTestId('discover-near-toggle'));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Odstrani filter: blizu mene · 25 km'})).toBeTruthy());
  const at25 = Number(screen.getByTestId('discover-count').props.children[0]);
  await fireEvent.press(screen.getByTestId('discover-filters-toggle'));
  await fireEvent.press(within(screen.getByTestId('discover-filters-panel')).getByRole('button', {name: '50 km'}));
  expect(Number(screen.getByTestId('discover-count').props.children[0])).toBeGreaterThanOrEqual(at25);
  await screen.unmount();
  for (const [reason, text] of [['denied', /Brez dovoljenja/], ['blocked', /Dostop do lokacije je izključen/], ['outside', /zunaj Slovenije/], ['timeout', /pravočasno/]] as const) {
    currentPoint.mockResolvedValue({ok: false, reason});
    await mount();
    await fireEvent.press(screen.getByTestId('discover-near-toggle'));
    await waitFor(() => expect(within(screen.getByTestId('discover-location-error')).getByText(text)).toBeTruthy());
    expect(screen.queryByRole('button', {name: /^Odstrani filter: blizu mene/})).toBeNull();
    if (reason === 'blocked') expect(within(screen.getByTestId('discover-location-error')).getByRole('button', {name: 'Odpri nastavitve'})).toBeTruthy();
    await screen.unmount();
  }
});

test('C5 offline and suspension: from the device cache the map says the base map may be missing; an inactive screen releases the native map', async () => {
  await mount({kind: 'stale'}); await showMap();
  expect(screen.getByTestId('discover-map-offline').props.children).toMatch(/podlaga zemljevida morda ni na voljo/);
  expect(shown()).toBe(ordinary.length);
  await screen.unmount();
  await mount({active: false}); await showMap().catch(() => undefined);
  expect(screen.queryByTestId('discover-map')).toBeNull();
  expect(screen.getByTestId('discover-map-suspended')).toBeTruthy();
});

test('C5 map: personalised: routes that match the profile are marked as suggested and say why in the preview', async () => {
  const cloud = jest.requireMock<{fetchProfile: jest.Mock<(...a: unknown[]) => Promise<unknown>>}>('../src/profile/cloud');
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: {schemaVersion: 1, onboarding: {status: 'completed', version: 1, at: '2026-12-01T00:00:00.000Z'},
    homeRegion: null, preferredAreas: ['pohorje-kozjak'], experience: null, pace: null, hikeLength: null, updatedAt: '2026-12-01T00:00:00.000Z'}});
  await render(<SafeAreaProvider initialMetrics={metrics}><HikerProfileProvider uid="u1"><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={client()}>
    <DiscoverScreen presetKey="1" onBack={jest.fn()} onSelectCatalogue={jest.fn()} active /></CatalogueProvider></FavoritesProvider></HikerProfileProvider></SafeAreaProvider>);
  await waitFor(() => expect(screen.getByTestId('discover-count')).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText('Išči po katalogu poti'), 'Šteharski');
  await showMap();
  await fireEvent.press((await screen.findAllByTestId(/^map-pin-osm/))[0]!);
  expect(within(await screen.findByTestId('map-preview')).getByText('Rad hodiš tod: Pohorje in Kozjak')).toBeTruthy();
});
