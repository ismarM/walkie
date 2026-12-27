import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueError, CatalogueIndexSchema, catalogueWalkingSeconds, formatHikingDistance, formatHikingDuration, listedCatalogueRoute, RouteDetailSchema, type CatalogueClient, type CatalogueState, type ListedRoute, type RouteResult } from '@walkie/shared';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { HomeScreen } from '../src/screens/HomeScreen';
import { figuresLine } from '../src/my-routes/format';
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
async function mountHome(client: CatalogueClient, profile = false) {
  const open = jest.fn<(route: ListedRoute) => void>(), openDiscover = jest.fn();
  const tree = <SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={client}>
    <HomeScreen onOpen={open} onOpenDiscover={openDiscover} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>;
  await render(profile ? <HikerProfileProvider uid="u1">{tree}</HikerProfileProvider> : tree);
  return {open, openDiscover};
}
const suggestions = () => within(screen.getByTestId('home-suggestions'));
const catalogueCards = () => suggestions().getAllByTestId(/^home-card-osm/);

test('UI4 Home: the four photo routes stay; "Predlogi zate" ends with six catalogue routes with a line and "Nepregledano", never a held one', async () => {
  const {open} = await mountHome(fakeClient());
  expect(screen.getAllByRole('button', {name: /^Podrobnosti: (Lovrenška jezera|Storžič|Ojstrica|Piramida)/})).toHaveLength(4);
  await waitFor(() => expect(catalogueCards()).toHaveLength(6));
  expect(suggestions().getAllByText('Nepregledano')).toHaveLength(6);
  const order = suggestions().getAllByTestId(/^home-card-/).map(card => String(card.props.testID));
  expect(order.slice(0, 3)).toEqual(['home-card-storzic', 'home-card-ojstrica', 'home-card-piramida']);
  for (const card of catalogueCards()) {
    const route = plain.find(r => `home-card-${r.id}` === card.props.testID)!;   // a held route would not be found here
    expect(within(card).getByTestId('route-trace', {includeHiddenElements: true})).toBeTruthy();
    expect(within(card).getByText(figuresLine(listedCatalogueRoute(route)).text)).toBeTruthy();
  }
  await fireEvent.press(within(catalogueCards()[0]!).getByRole('button', {name: /^Podrobnosti:/}));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({id: expect.stringMatching(/^osm-r\d+$/)}));
});

test('UI4 Home: with nothing cached and no network the photo routes stay complete', async () => {
  await mountHome(fakeClient({cached: state('unavailable'), sync: state('unavailable')}));
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(4);
  expect(screen.queryByText('Nepregledano')).toBeNull();
});

test('UI4 favourites: tapping the heart on a catalogue card saves its id', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  await mountHome(fakeClient());
  await waitFor(() => expect(catalogueCards()).toHaveLength(6));
  const first = within(catalogueCards()[0]!).getByRole('button', {name: /^Dodaj med priljubljene:/});
  await waitFor(() => expect(first.props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(first);
  await waitFor(() => expect(write).toHaveBeenCalledWith(expect.stringMatching(/^\{"version":1,"ids":\["osm-r\d+"\]\}$/)));
});

test('C3 F5P: a preferred area moves its routes up and says why; the rest are not hidden', async () => {
  const cloud = jest.requireMock<{fetchProfile: jest.Mock<(...a: unknown[]) => Promise<unknown>>}>('../src/profile/cloud');
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: {schemaVersion: 1, onboarding: {status: 'completed', version: 1, at: '2026-12-01T00:00:00.000Z'},
    homeRegion: null, preferredAreas: ['pohorje-kozjak'], experience: null, pace: null, hikeLength: null, updatedAt: '2026-12-01T00:00:00.000Z'}});
  await mountHome(fakeClient(), true);
  await waitFor(() => expect(suggestions().getAllByText('Rad hodiš tod: Pohorje in Kozjak').length).toBeGreaterThan(0));
  const cards = catalogueCards();
  expect(cards.filter(card => within(card).queryByText('Rad hodiš tod: Pohorje in Kozjak'))).toHaveLength(3);   // the diversity window keeps at most 3 of one area among the first routes
  expect(within(cards[0]!).getByText('Rad hodiš tod: Pohorje in Kozjak')).toBeTruthy();
});

async function mountDetails(id: string, client: CatalogueClient) {
  const onBack = jest.fn(), onView3D = jest.fn(), onLoaded = jest.fn(), onPlan = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={client}>
    <CatalogueRouteDetails routeId={id} onBack={onBack} onView3D={onView3D} onPlan={onPlan} onLoaded={onLoaded} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>);
  return {onBack, onView3D, onLoaded, onPlan};
}
const loaded = () => waitFor(() => expect(screen.getByTestId('route-map')).toBeTruthy());
const openSheet = async () => { await fireEvent.press(screen.getByRole('button', {name: 'Opis, viri in licence'})); return within(screen.getByTestId('route-sheet')); };

test('C3/UI5 Details: shows the route as unreviewed with measured figures, a map and a profile; key points, checks and licences are in the sheet; never "verified"', async () => {
  const summary = plain.find(r => r.ascentMeters !== null && r.keyPointNames.length > 0)!, detail = detailOf(summary.id);
  const {onView3D, onLoaded, onPlan} = await mountDetails(summary.id, fakeClient());
  await loaded();
  expect(onLoaded).toHaveBeenCalledWith(expect.objectContaining({source: 'network'}));
  expect(screen.getByRole('header', {name: summary.name})).toBeTruthy();
  const status = screen.getByTestId('details-status');
  expect(within(status).getByText('Nepregledano')).toBeTruthy();
  expect(screen.queryByText(/še nihče ni ročno pregledal/)).toBeNull();
  await fireEvent.press(status);   // a tap explains the label
  expect(screen.getByText(/še nihče ni ročno pregledal/)).toBeTruthy();
  // UI4 §5: the same walking time as in the list and in "Priprava".
  expect(within(screen.getByTestId('details-figures')).getByText(`≈ ${formatHikingDuration(catalogueWalkingSeconds(summary)!)}`)).toBeTruthy();
  expect(screen.getByTestId('route-profile')).toBeTruthy();
  expect(screen.queryByTestId('details-hold')).toBeNull();
  expect(screen.queryByText(/Preverjena trasa/)).toBeNull();
  expect(screen.getByTestId('route-map-credit')).toHaveTextContent(/© OpenStreetMap contributors.*Geodetska uprava/);
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri pot v 3D pogledu'}));
  expect(onView3D).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'}));
  expect(onPlan).toHaveBeenCalledTimes(1);
  const sheet = await openSheet();
  expect(sheet.getByText(detail.description.text)).toBeTruthy();
  for (const point of detail.keyPoints) expect(sheet.getAllByLabelText(new RegExp(`^${point.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: `)).length).toBeGreaterThan(0);
  for (const check of detail.checks) expect(sheet.getByLabelText(`${check.label}: ${check.passed ? 'izpolnjeno' : 'ni izpolnjeno'}`)).toBeTruthy();
  expect(sheet.getByRole('link', {name: /^Relacija v OpenStreetMap/})).toBeTruthy();
  expect(sheet.getByRole('link', {name: /^Licenca podatkov · ODbL/})).toBeTruthy();
  expect(sheet.getByRole('link', {name: /^Licenca višin/})).toBeTruthy();
  expect(sheet.getByRole('button', {name: 'Deli pot'})).toBeTruthy();
});

test('C3 Details: a held route says why it is not recommended; a route without elevation shows no ascent, time or profile', async () => {
  await mountDetails(held.id, fakeClient());
  await loaded();
  expect(within(screen.getByTestId('details-hold')).getByText(/Te poti ne predlagamo/)).toBeTruthy();
  await screen.unmount();
  await mountDetails(noElevation.id, fakeClient());
  await loaded();
  expect(screen.getByTestId('route-heights-missing')).toBeTruthy();
  expect(screen.queryByTestId('route-profile')).toBeNull();
  expect(within(screen.getByTestId('details-figures')).queryByText(/Vzpon|Čas hoje|≈/)).toBeNull();
});

test('UI5 AC9: name, figures and warnings come from the list before the route has loaded; "Načrtuj pohod" and the sheet wait for it', async () => {
  let finish!: (result: RouteResult) => void;
  const {onPlan} = await mountDetails(held.id, fakeClient({getRoute: () => new Promise(resolve => { finish = resolve; })}));
  await waitFor(() => expect(screen.getByRole('header', {name: held.name})).toBeTruthy());
  const expected = formatHikingDistance(held.distanceMeters);
  expect(within(screen.getByTestId('details-figures')).getByText(expected)).toBeTruthy();
  expect(screen.getByTestId('details-hold')).toBeTruthy();
  expect(within(screen.getByTestId('route-map-state')).getByText('Nalagam pot …')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Načrtuj pohod'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Opis, viri in licence'})).toBeDisabled();
  await act(async () => finish({detail: detailOf(held.id), source: 'network', version, outdated: false}));
  await loaded();
  expect(within(screen.getByTestId('details-figures')).getByText(expected)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'}));
  expect(onPlan).toHaveBeenCalledTimes(1);
});

test('C3/UI5 Details: states: needs a connection and retries, no longer in the catalogue, invalid data, and a route served from the device', async () => {
  const id = plain[0]!.id;
  let online = false;
  await mountDetails(id, fakeClient({getRoute: async route => { if (!online) throw new CatalogueError('NEEDS_CONNECTION', 'x'); return {detail: detailOf(route), source: 'network', version, outdated: false}; }}));
  await waitFor(() => expect(within(screen.getByTestId('route-map-state')).getByText(/Poveži se in poskusi znova/)).toBeTruthy());
  expect(screen.getByRole('header', {name: plain[0]!.name})).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Načrtuj pohod'})).toBeDisabled();
  online = true;
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  await loaded();
  await screen.unmount();
  // Without an entry in the list there is nothing to show yet.
  await mountDetails('osm-r424242', fakeClient({getRoute: async () => { throw new CatalogueError('NEEDS_CONNECTION', 'x'); }}));
  await waitFor(() => expect(screen.getByText('Pot potrebuje povezavo')).toBeTruthy());
  await screen.unmount();
  const {onBack} = await mountDetails('osm-r424242', fakeClient({getRoute: async () => { throw new CatalogueError('NOT_FOUND', 'x'); }}));
  await waitFor(() => expect(screen.getByText('Ta pot ni več v katalogu')).toBeTruthy());
  expect(screen.queryByRole('button', {name: 'Poskusi znova'})).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'})); expect(onBack).toHaveBeenCalled();
  await screen.unmount();
  await mountDetails(id, fakeClient({getRoute: async () => { throw new CatalogueError('INTEGRITY', 'x'); }}));
  await waitFor(() => expect(screen.getByText('Poti ni mogoče odpreti')).toBeTruthy());
  expect(screen.queryByRole('button', {name: 'Načrtuj pohod'})).toBeNull();
  await screen.unmount();
  await mountDetails(id, fakeClient({getRoute: async () => ({detail: detailOf(id), source: 'cache', version, outdated: true})}));
  await loaded();
  expect(screen.getByTestId('details-note')).toHaveTextContent(/starejši shranjen zapis/);
});

test('C3 Details: the heart saves the catalogue id and the back button works', async () => {
  const write = jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
  const id = plain[0]!.id;
  const {onBack} = await mountDetails(id, fakeClient());
  await loaded();
  const heart = screen.getByRole('button', {name: new RegExp('^Dodaj med priljubljene')});
  await waitFor(() => expect(heart.props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(heart);
  await waitFor(() => expect(write).toHaveBeenCalledWith(`{"version":1,"ids":["${id}"]}`));
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
  expect(onBack).toHaveBeenCalled();
});
