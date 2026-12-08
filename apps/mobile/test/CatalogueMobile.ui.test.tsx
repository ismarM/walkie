import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueError, CatalogueIndexSchema, RouteDetailSchema, type CatalogueClient, type CatalogueState, type RouteResult } from '@walkie/shared';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { HomeScreen } from '../src/screens/HomeScreen';
import { CatalogueProvider } from '../src/catalogue/CatalogueProvider';
import { CatalogueRouteDetails } from '../src/catalogue/CatalogueRouteDetails';
import { HikerProfileProvider } from '../src/profile/HikerProfileProvider';

jest.mock('react-native-maps', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: View, Marker: View, Polyline: View};
});

const ROOT = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).catalogueVersion as string;
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'index.json'), 'utf8')));
const detailOf = (id: string) => RouteDetailSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'routes', `${id}.json`), 'utf8')));
const held = index.routes.find(r => r.holds.length > 0)!;
const plain = index.routes.filter(r => r.holds.length === 0);
const noElevation = index.routes.find(r => r.ascentMeters === null)!;

const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const originalWindow = {...Dimensions.get('window')};
beforeEach(() => {
  Dimensions.set({window: {...originalWindow, width: 390, fontScale: 1}});
  jest.spyOn(favoriteStorage, 'read').mockResolvedValue(null);
  jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
});
afterEach(() => { Dimensions.set({window: originalWindow}); jest.restoreAllMocks(); });

function state(kind: CatalogueState['state'], over: Partial<CatalogueState> = {}): CatalogueState {
  return {state: kind, index: kind === 'unavailable' ? null : index, version: kind === 'unavailable' ? null : version, checkedAt: Date.UTC(2026, 11, 7, 12),
    error: kind === 'fresh' ? null : {code: 'NETWORK', message: 'offline'}, updated: false, ...over};
}
function fakeClient(over: {cached?: CatalogueState; sync?: CatalogueState; getRoute?: (id: string) => Promise<RouteResult>} = {}): CatalogueClient {
  return {
    cached: async () => over.cached ?? state('stale'),
    sync: async () => over.sync ?? state('fresh'),
    getRoute: over.getRoute ?? (async id => ({detail: detailOf(id), source: 'network', version, outdated: false})),
    prefetch: async ids => ({cached: [...ids], failed: []}),
  };
}
async function mountHome(client: CatalogueClient, select = jest.fn(), selectCatalogue = jest.fn(), profile = false) {
  const tree = <SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={client}>
    <HomeScreen onSelect={select} onSelectCatalogue={selectCatalogue} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>;
  await render(profile ? <HikerProfileProvider uid="u1">{tree}</HikerProfileProvider> : tree);
  return {select, selectCatalogue};
}

test('C3 Home: the four editorial routes stay, and a catalogue rail offers unreviewed routes, never a held one', async () => {
  const {selectCatalogue} = await mountHome(fakeClient());
  expect(screen.getAllByRole('button', {name: /^Podrobnosti: (Lovrenška|Storžič|Ojstrica|Piramida)/})).toHaveLength(4);
  await waitFor(() => expect(screen.getByTestId('catalogue-section')).toBeTruthy());
  const section = within(screen.getByTestId('catalogue-section'));
  const cards = section.getAllByRole('button', {name: /^Podrobnosti:/});
  expect(cards).toHaveLength(8);
  expect(section.getAllByText('Nepregledano')).toHaveLength(8);
  expect(screen.getByTestId('catalogue-unreviewed-note')).toBeTruthy();
  expect(screen.queryByTestId(`rail-card-${held.id}`)).toBeNull();
  for (const group of ['short-gentle', 'big-climbs']) expect(within(screen.getByTestId(`collection-${group}`)).queryByTestId(`rail-card-${held.id}`)).toBeNull();
  expect(section.queryByText(/\b\d+ h\b|\bmin\b/)).toBeNull();   // no walking time while it is provisional
  await fireEvent.press(cards[0]!);
  expect(selectCatalogue).toHaveBeenCalledWith(expect.stringMatching(/^osm-r\d+$/));
  expect(plain.some(r => r.id === selectCatalogue.mock.calls[0]![0])).toBe(true);
});

test('C3 Home: shown from the device first, with a calm dated note when the server cannot be reached', async () => {
  await mountHome(fakeClient({sync: state('stale')}));
  await waitFor(() => expect(screen.getByTestId('catalogue-note')).toBeTruthy());
  expect(screen.getAllByTestId('catalogue-note')[0]!.props.children).toBe('Prikazujem shranjene poti · posodobljeno 7. 12. 2026');
  expect(screen.getByTestId('catalogue-section')).toBeTruthy();
});

test('C3 Home: with nothing cached and no network the bundled routes stay complete and the note says more will load', async () => {
  await mountHome(fakeClient({cached: state('unavailable'), sync: state('unavailable')}));
  await waitFor(() => expect(screen.getByTestId('catalogue-note')).toBeTruthy());
  expect(screen.getByText('Več poti se naloži, ko bo povezava na voljo.')).toBeTruthy();
  expect(screen.queryByTestId('catalogue-section')).toBeNull();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(4);
});

test('C3 Home: search finds catalogue routes, including held ones with their reason, next to editorial matches', async () => {
  const {selectCatalogue} = await mountHome(fakeClient());
  await waitFor(() => expect(screen.getByTestId('catalogue-section')).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), held.name.split(' ')[0]!);
  await waitFor(() => expect(screen.getByTestId('catalogue-results')).toBeTruthy());
  const card = screen.getByTestId(`catalogue-card-${held.id}`);
  expect(card).toBeTruthy();
  expect(screen.getByTestId(`catalogue-hold-${held.id}`)).toBeTruthy();
  await fireEvent.press(within(card).getByRole('button', {name: `Podrobnosti: ${held.name}`}));
  expect(selectCatalogue).toHaveBeenCalledWith(held.id);
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), 'zzzzqqq');
  expect(screen.getByText('Ni najdenih poti.')).toBeTruthy();
});

test('C3 Home → C4: "Prikaži vse" and the Raziskuj entry open Raziskuj, with the area or search as the preset', async () => {
  const open = jest.fn();
  const tree = <SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={fakeClient()}>
    <HomeScreen onSelect={jest.fn()} onSelectCatalogue={jest.fn()} onOpenDiscover={open} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>;
  await render(tree);
  await waitFor(() => expect(screen.getByTestId('catalogue-section')).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', {name: 'Prikaži vse: Za tebe iz kataloga'}));
  expect(open).toHaveBeenLastCalledWith(undefined);
  await fireEvent.press(screen.getByRole('button', {name: /^Julijske Alpe, \d+ poti$/}));
  expect(open).toHaveBeenLastCalledWith({area: 'julijske-alpe'});
  await fireEvent.press(screen.getByRole('button', {name: 'Prikaži vse: Krožne poti'}));
  expect(open).toHaveBeenLastCalledWith({collection: 'loops'});
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), 'pot');
  await fireEvent.press(await screen.findByRole('button', {name: /^Vseh \d+ v Raziskuj$/}));
  expect(open).toHaveBeenLastCalledWith({query: 'pot'});
});

test('C3 favourites: a catalogue route is saved by id, listed under Priljubljene, and a withdrawn one says so and can be removed', async () => {
  const id = plain[0]!.id;
  jest.spyOn(favoriteStorage, 'read').mockResolvedValue(JSON.stringify({version: 1, ids: ['storzic', id, 'osm-r424242']}));
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  await mountHome(fakeClient());
  await waitFor(() => expect(screen.getByTestId('catalogue-section')).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', {name: 'Prikaži priljubljene poti'}));
  expect(screen.getByRole('button', {name: 'Podrobnosti: Storžič'})).toBeTruthy();
  expect(within(screen.getByTestId('catalogue-favorites')).getByTestId(`catalogue-card-${id}`)).toBeTruthy();
  expect(within(screen.getByTestId('catalogue-missing-osm-r424242')).getByText('Ta pot ni več v katalogu')).toBeTruthy();
  await fireEvent.press(within(screen.getByTestId('catalogue-missing-osm-r424242')).getByRole('button', {name: 'Odstrani iz priljubljenih'}));
  await waitFor(() => expect(write).toHaveBeenCalledWith('{"version":1,"ids":["storzic","' + id + '"]}'));
});

test('C3 favourites: tapping the heart on a catalogue card saves its id', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  await mountHome(fakeClient());
  await waitFor(() => expect(screen.getByTestId('catalogue-section')).toBeTruthy());
  const first = within(screen.getByTestId('catalogue-section')).getAllByRole('button', {name: /^Dodaj med priljubljene:/})[0]!;
  await waitFor(() => expect(first.props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(first);
  await waitFor(() => expect(write).toHaveBeenCalledWith(expect.stringMatching(/^\{"version":1,"ids":\["osm-r\d+"\]\}$/)));
});

test('C3 F5P: a preferred area moves its routes up and says why; the rest are not hidden', async () => {
  const cloud = jest.requireMock<{fetchProfile: jest.Mock<(...a: unknown[]) => Promise<unknown>>}>('../src/profile/cloud');
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: {schemaVersion: 1, onboarding: {status: 'completed', version: 1, at: '2026-12-01T00:00:00.000Z'},
    homeRegion: null, preferredAreas: ['pohorje-kozjak'], experience: null, pace: null, hikeLength: null, updatedAt: '2026-12-01T00:00:00.000Z'}});
  await mountHome(fakeClient(), jest.fn(), jest.fn(), true);
  await waitFor(() => expect(screen.getAllByText('Rad hodiš tod: Pohorje in Kozjak').length).toBeGreaterThan(0));
  const cards = within(screen.getByTestId('catalogue-section')).getAllByTestId(/^rail-card-/);
  const firstSix = cards.slice(0, 6).filter(card => within(card).queryByText('Rad hodiš tod: Pohorje in Kozjak'));
  expect(firstSix).toHaveLength(3);   // the diversity window keeps at most 3 of one area among the first routes
  expect(within(cards[0]!).getByText('Rad hodiš tod: Pohorje in Kozjak')).toBeTruthy();
});

async function mountDetails(id: string, client: CatalogueClient) {
  const onBack = jest.fn(), onView3D = jest.fn(), onLoaded = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={client}>
    <CatalogueRouteDetails routeId={id} onBack={onBack} onView3D={onView3D} onLoaded={onLoaded} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>);
  return {onBack, onView3D, onLoaded};
}

test('C3 Details: shows the route as unreviewed with measured figures, a map, a profile, key points, checks and licences; never "verified"', async () => {
  const summary = plain.find(r => r.ascentMeters !== null && r.keyPointNames.length > 0)!;
  const {onView3D, onLoaded} = await mountDetails(summary.id, fakeClient());
  await waitFor(() => expect(screen.getByTestId('catalogue-details-scroll')).toBeTruthy());
  expect(onLoaded).toHaveBeenCalledWith(expect.objectContaining({source: 'network'}));
  expect(screen.getByRole('header', {name: summary.name})).toBeTruthy();
  expect(within(screen.getByTestId('catalogue-status-chip')).getByText('Nepregledano')).toBeTruthy();
  expect(screen.getByTestId('catalogue-figures')).toBeTruthy();
  expect(screen.getByTestId('catalogue-map')).toBeTruthy();
  expect(screen.getByTestId('catalogue-profile')).toBeTruthy();
  expect(screen.queryByTestId('catalogue-hold-notice')).toBeNull();
  expect(screen.queryByText(/Preverjena trasa/)).toBeNull();
  expect(screen.getByText(/© OpenStreetMap contributors/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri pot iz kataloga v 3D pogledu'}));
  expect(onView3D).toHaveBeenCalled();
});

test('C3 Details: a held route says why it is not recommended; a route without elevation shows no ascent or profile', async () => {
  await mountDetails(held.id, fakeClient());
  await waitFor(() => expect(screen.getByTestId('catalogue-hold-notice')).toBeTruthy());
  expect(within(screen.getByTestId('catalogue-hold-notice')).getByText(/Te poti ne predlagamo/)).toBeTruthy();
  await screen.unmount();
  await mountDetails(noElevation.id, fakeClient());
  await waitFor(() => expect(screen.getByTestId('catalogue-elevation-missing')).toBeTruthy());
  expect(screen.queryByTestId('catalogue-profile')).toBeNull();
  expect(within(screen.getByTestId('catalogue-figures')).queryByText(/↑/)).toBeNull();
});

test('C3 Details: states: needs a connection, no longer in the catalogue, and a route served from the device', async () => {
  await mountDetails(plain[0]!.id, fakeClient({getRoute: async () => { throw new CatalogueError('NEEDS_CONNECTION', 'x'); }}));
  await waitFor(() => expect(screen.getByText('Pot potrebuje povezavo')).toBeTruthy());
  expect(screen.getByRole('button', {name: 'Poskusi znova'})).toBeTruthy();
  await screen.unmount();
  await mountDetails('osm-r424242', fakeClient({getRoute: async () => { throw new CatalogueError('NOT_FOUND', 'x'); }}));
  await waitFor(() => expect(screen.getByText('Ta pot ni več v katalogu')).toBeTruthy());
  expect(screen.queryByRole('button', {name: 'Poskusi znova'})).toBeNull();
  await screen.unmount();
  const id = plain[0]!.id;
  await mountDetails(id, fakeClient({getRoute: async () => ({detail: detailOf(id), source: 'cache', version, outdated: true})}));
  await waitFor(() => expect(screen.getByTestId('catalogue-offline-note')).toBeTruthy());
  expect(screen.getByText(/starejši shranjen zapis/)).toBeTruthy();
});

test('C3 Details: the heart saves the catalogue id and the back button works', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  const id = plain[0]!.id;
  const {onBack} = await mountDetails(id, fakeClient());
  await waitFor(() => expect(screen.getByTestId('catalogue-details-scroll')).toBeTruthy());
  const heart = screen.getByRole('button', {name: new RegExp('^Dodaj med priljubljene')});
  await waitFor(() => expect(heart.props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(heart);
  await waitFor(() => expect(write).toHaveBeenCalledWith(`{"version":1,"ids":["${id}"]}`));
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(onBack).toHaveBeenCalled();
  void act;
});
