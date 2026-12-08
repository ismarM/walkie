import React, { useState } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueError, CatalogueIndexSchema, RouteDetailSchema, type CatalogueClient, type CatalogueState, type RouteResult } from '@walkie/shared';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { CatalogueProvider } from '../src/catalogue/CatalogueProvider';
import { CatalogueRouteDetailsScreen } from '../src/screens/CatalogueRouteDetailsScreen';
import { PackingProgressProvider } from '../src/packing-progress';
import { PlansStoreProvider } from '../src/saved/PlansStoreProvider';
import { SavedPlansScreen } from '../src/saved/SavedPlansScreen';
import { usePlanningSession } from '../src/use-planning-session';
import { TrailPlanScreen } from '../src/trail/TrailPlanScreen';
import { useTrailPlan } from '../src/trail/use-trail-plan';

jest.mock('react-native-maps', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: View, Marker: View, Polyline: View};
});

const ROOT = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).catalogueVersion as string;
const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'index.json'), 'utf8')));
const detailOf = (id: string) => RouteDetailSchema.parse(JSON.parse(readFileSync(join(ROOT, version, 'routes', `${id}.json`), 'utf8')));
const hut = index.routes.find(r => r.holds.length === 0 && r.ascentMeters !== null && !r.loop && detailOf(r.id).keyPoints.some(p => p.alongMeters > 200 && p.alongMeters < r.distanceMeters - 200))!;
const held = index.routes.find(r => r.holds.length > 0 && r.ascentMeters !== null)!;
const noElevation = index.routes.find(r => r.ascentMeters === null && r.holds.length === 0)!;
const loop = index.routes.find(r => r.loop && r.holds.length === 0 && r.ascentMeters !== null)!;

const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const originalWindow = {...Dimensions.get('window')};
beforeEach(() => {
  Dimensions.set({window: {...originalWindow, width: 390, fontScale: 1}});
  jest.spyOn(favoriteStorage, 'read').mockResolvedValue(null);
  jest.spyOn(favoriteStorage, 'write').mockResolvedValue(undefined);
});
afterEach(() => { Dimensions.set({window: originalWindow}); jest.restoreAllMocks(); });

const state = (): CatalogueState => ({state: 'fresh', index, version, checkedAt: Date.UTC(2026, 11, 7, 12), error: null, updated: false});
function fakeClient(getRoute?: (id: string) => Promise<RouteResult>): CatalogueClient {
  return {cached: async () => state(), sync: async () => state(),
    getRoute: getRoute ?? (async id => ({detail: detailOf(id), source: 'cache', version, outdated: false})), prefetch: async ids => ({cached: [...ids], failed: []})};
}

// One shared trail session above both screens, as in App.tsx.
function Harness({client, routeId, uid = 'trail-user'}: {client: CatalogueClient; routeId: string; uid?: string}) {
  const trail = useTrailPlan();
  const planning = usePlanningSession();
  const [screen, setScreen] = useState<'plan' | 'saved'>('plan');
  const [id, setId] = useState(routeId);
  return <PlansStoreProvider uid={uid}><PackingProgressProvider uid={uid}><CatalogueProvider apiUrl="https://dev.test" client={client}>
    {screen === 'plan'
      ? <TrailPlanScreen session={trail} routeId={id} onBack={() => undefined} onChangeRoute={() => undefined} onShowSaved={() => setScreen('saved')} />
      : <SavedPlansScreen session={planning} onOpen={() => undefined} trailSession={trail} onOpenTrail={next => { setId(next); setScreen('plan'); }} />}
  </CatalogueProvider></PackingProgressProvider></PlansStoreProvider>;
}
const mount = (client: CatalogueClient, routeId: string, uid?: string) => render(<SafeAreaProvider initialMetrics={metrics}><Harness client={client} routeId={routeId} {...(uid ? {uid} : {})} /></SafeAreaProvider>);

test('F6b Details: "Načrtuj pohod" is offered on a catalogue route and calls onPlan', async () => {
  const onPlan = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueRouteDetailsScreen detail={detailOf(hut.id)} source="cache" outdated={false} onBack={() => undefined} onView3D={() => undefined} onPlan={onPlan} /></FavoritesProvider></SafeAreaProvider>);
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'}));
  expect(onPlan).toHaveBeenCalledTimes(1);
});

test('F6b: opens the catalogue route, labels it unreviewed, and shows NO time while the model is not validated (AC5, AC8)', async () => {
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByTestId('trail-status-chip')).toBeTruthy());
  expect(screen.getAllByText('Nepregledano').length).toBeGreaterThan(0);
  expect(screen.getByText(/Pot iz kataloga · Nepregledano/)).toBeTruthy();
  expect(screen.getByTestId('trail-no-timing')).toBeTruthy();
  expect(screen.queryByTestId('schedule-timeline')).toBeNull();
  expect(screen.queryByTestId('schedule-headline')).toBeNull();
  expect(screen.queryByText(/prihod ≈/)).toBeNull();
  expect(screen.queryByText(/preverjena trasa/i)).toBeNull();
  expect(screen.getByTestId('preparation-panel')).toBeTruthy();
  expect(screen.getByText('Čas poti za to pot ni na voljo.')).toBeTruthy();   // the existing preparation card, with its packing list
  expect(screen.getByText(/Seznam je sestavljen|Previdni predlogi/)).toBeTruthy();
});

test('F6b: key points become stops, the limit and the offline-capable list are shown, and a stop can be removed', async () => {
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByTestId('trail-stops')).toBeTruthy());
  expect(screen.getByText(/Brez postankov/)).toBeTruthy();
  await fireEvent.press(screen.getByText(/Dodaj postanek/));
  const add = screen.getAllByRole('button', {name: /^Dodaj postanek: /})[0]!;
  const label = (add.props.accessibilityLabel as string).replace('Dodaj postanek: ', '');
  await fireEvent.press(add);
  await waitFor(() => expect(screen.getByRole('button', {name: `Odstrani postanek: ${label}`})).toBeTruthy());
  expect(screen.queryByText(/Brez postankov/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: `Odstrani postanek: ${label}`}));
  await waitFor(() => expect(screen.getByText(/Brez postankov/)).toBeTruthy());
});

test('F6b: return trip is offered for a line, not for a loop (D10)', async () => {
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByRole('radio', {name: 'Tja in nazaj'})).toBeTruthy());
  await fireEvent.press(screen.getByRole('radio', {name: 'Tja in nazaj'}));
  expect(screen.getByText(/vzpon in spust se zamenjata/i)).toBeTruthy();
  expect(screen.getByText(/dvojna razdalja/)).toBeTruthy();
});
test('F6b: a loop has no return', async () => {
  await mount(fakeClient(), loop.id);
  await waitFor(() => expect(screen.getByText(/Krožna pot/)).toBeTruthy());
  expect(screen.queryByRole('radio', {name: 'Tja in nazaj'})).toBeNull();
});

test('F6b: a held route needs one explicit acknowledgement that names the reason (D5)', async () => {
  await mount(fakeClient(), held.id);
  await waitFor(() => expect(screen.getByTestId('trail-hold-notice')).toBeTruthy());
  expect(screen.queryByTestId('trail-stops')).toBeNull();
  await fireEvent.press(screen.getByText('Razumem, vseeno načrtujem'));
  await waitFor(() => expect(screen.getByTestId('trail-stops')).toBeTruthy());
  expect(screen.getByTestId('trail-hold-notice')).toBeTruthy();
});

test('F6b: missing elevation says so, invents nothing and still allows saving (AC7)', async () => {
  await mount(fakeClient(), noElevation.id);
  await waitFor(() => expect(screen.getByTestId('trail-no-elevation')).toBeTruthy());
  expect(screen.queryByText(/↑/)).toBeNull();
  expect(screen.getByRole('button', {name: 'Shrani pohod'})).toBeTruthy();
});

test('F6b: the catalogue cannot be reached and the route was never opened: says so, offers retry', async () => {
  await mount(fakeClient(async () => { throw new CatalogueError('NEEDS_CONNECTION', 'offline'); }), hut.id);
  await waitFor(() => expect(screen.getByText('Poti ni mogoče odpreti.')).toBeTruthy());
  expect(screen.getByText(/Poveži se in poskusi znova/)).toBeTruthy();
});

test('F6b: save, find in Moje poti, reopen from the stored copy with the catalogue offline (AC10, AC13)', async () => {
  let offline = false;
  const client = fakeClient(async id => { if (offline) throw new CatalogueError('NEEDS_CONNECTION', 'offline'); return {detail: detailOf(id), source: 'cache', version, outdated: false}; });
  await mount(client, hut.id, 'trail-save-user');
  await waitFor(() => expect(screen.getByTestId('trail-save')).toBeTruthy());
  await waitFor(() => expect(screen.getByRole('button', {name: 'Shrani pohod'}).props.accessibilityState?.disabled).not.toBe(true));
  await fireEvent.changeText(screen.getByLabelText('Ime pohoda'), 'Nedeljski pohod');
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani pohod'}));
  await waitFor(() => expect(screen.getByText(/Črta poti je shranjena skupaj z načrtom/)).toBeTruthy());
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  const row = await screen.findByTestId(/^saved-trail-/);
  expect(within(row).getByText(/Pot iz kataloga · Nepregledano/)).toBeTruthy();
  expect(within(row).getByText(/Črta poti je shranjena v načrtu/)).toBeTruthy();
  offline = true;
  await fireEvent.press(within(row).getByRole('button', {name: 'Odpri pohod: Nedeljski pohod'}));
  await waitFor(() => expect(screen.getByTestId('trail-status-chip')).toBeTruthy());
  expect(screen.getByDisplayValue('Nedeljski pohod')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Shrani spremembe'})).toBeTruthy();
});

test('F6b dev preview: the unvalidated timeline appears only behind an explicit development switch, under a banner (AC5 in release builds)', async () => {
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByLabelText('Razvojni predogled časa (NI POTRJEN)')).toBeTruthy());
  expect(screen.queryByTestId('trail-dev-banner')).toBeNull();
  await fireEvent(screen.getByLabelText('Razvojni predogled časa (NI POTRJEN)'), 'valueChange', true);
  await waitFor(() => expect(screen.getByTestId('trail-dev-banner')).toBeTruthy());
  expect(screen.queryByTestId('trail-no-timing')).toBeNull();
  expect(screen.getByText(/NEPOTRJENA OCENA ČASA/)).toBeTruthy();
});

test('F6b dev preview: with a departure the catalogue plan gets a timeline with ETAs, the summit and the return, and no routing request is made (AC6)', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('no network in this test'));
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByLabelText('Razvojni predogled časa (NI POTRJEN)')).toBeTruthy());
  await fireEvent(screen.getByLabelText('Razvojni predogled časa (NI POTRJEN)'), 'valueChange', true);
  await fireEvent.press(await screen.findByText('Nastavi uro odhoda'));
  await fireEvent.changeText(screen.getByLabelText('Datum odhoda'), '2099-07-04');
  await fireEvent.changeText(screen.getByLabelText('Ura odhoda'), '08:00');
  await fireEvent.press(screen.getByText('Uporabi čas odhoda'));
  const timeline = await screen.findByTestId('schedule-timeline');
  expect(within(timeline).getAllByText(/\d\d:\d\d/).length).toBeGreaterThanOrEqual(2);
  expect(screen.getByTestId('schedule-headline').props.children.join('')).toMatch(/Odhod 08:00 · prihod ≈ \d\d:\d\d/);
  // nothing in the plan ever asked a routing endpoint
  expect(fetchSpy.mock.calls.every(([url]) => !/\/hikes\/plan|openrouteservice/.test(String(url)))).toBe(true);
});

test('F6b: a saved plan survives a catalogue update (explicit update/keep) and a withdrawn route (AC10)', async () => {
  const changed = (id: string): RouteResult => ({detail: {...detailOf(id), contentHash: 'c'.repeat(28), version: detailOf(id).version + 1}, source: 'network', version: '2027-01-10.1', outdated: false});
  let mode: 'same' | 'newer' | 'withdrawn' = 'same';
  const client = fakeClient(async id => {
    if (mode === 'withdrawn') throw new CatalogueError('NOT_FOUND', 'gone');
    return mode === 'newer' ? changed(id) : {detail: detailOf(id), source: 'cache', version, outdated: false};
  });
  await mount(client, hut.id, 'trail-update-user');
  await waitFor(() => expect(screen.getByRole('button', {name: 'Shrani pohod'}).props.accessibilityState?.disabled).not.toBe(true));
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani pohod'}));
  await waitFor(() => expect(screen.getByText('Odpri Moje poti')).toBeTruthy());
  mode = 'newer';
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  await fireEvent.press(within(await screen.findByTestId(/^saved-trail-/)).getByRole('button', {name: /^Odpri pohod/}));
  await waitFor(() => expect(screen.getByTestId('trail-newer')).toBeTruthy());
  expect(screen.getByText(/Tvoj načrt ostaja na stari črti/)).toBeTruthy();   // nothing changed silently
  await fireEvent.press(screen.getByRole('button', {name: 'Obdrži'}));
  await waitFor(() => expect(screen.queryByTestId('trail-newer')).toBeNull());
});
test('F6b: a route withdrawn from the catalogue keeps its saved plan and says so', async () => {
  let gone = false;
  const client = fakeClient(async id => { if (gone) throw new CatalogueError('NOT_FOUND', 'gone'); return {detail: detailOf(id), source: 'cache', version, outdated: false}; });
  await mount(client, hut.id, 'trail-withdrawn-user');
  await waitFor(() => expect(screen.getByRole('button', {name: 'Shrani pohod'}).props.accessibilityState?.disabled).not.toBe(true));
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani pohod'}));
  await waitFor(() => expect(screen.getByText('Odpri Moje poti')).toBeTruthy());
  gone = true;
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  await fireEvent.press(within(await screen.findByTestId(/^saved-trail-/)).getByRole('button', {name: /^Odpri pohod/}));
  await waitFor(() => expect(screen.getByTestId('trail-withdrawn')).toBeTruthy());
  expect(screen.getByRole('button', {name: 'Shrani spremembe'})).toBeTruthy();
});

// --- F4 POI stops and the D13 daylight card ----------------------------------------------------------------------------------
function mockNetwork(options: {poiStatus?: number} = {}) {
  const line = detailOf(hut.id).geometry.coordinates;
  const mid = line[Math.floor(line.length / 2)]!;
  const poiBody = {status: 'complete', reason: null, coverage: {coveredMeters: 1000, totalMeters: 1000, chunks: 1, coveredChunks: 1}, corridorMeters: 300,
    retrievedAt: '2026-12-08T10:00:00.000Z', source: 'openstreetmap', attribution: '© OpenStreetMap contributors', queryVersion: 'f4-2',
    items: [{id: 'osm-node-11', osmType: 'node', osmId: 11, category: 'mountain_hut', name: 'Koča Testna', locationKind: 'node', distanceFromRouteMeters: 12, alongRouteMeters: 1000, latitude: mid[1], longitude: mid[0]},
      {id: 'osm-node-12', osmType: 'node', osmId: 12, category: 'spring', name: 'Daleč', locationKind: 'node', distanceFromRouteMeters: 280, alongRouteMeters: 1100, latitude: mid[1] + 0.01, longitude: mid[0]}]};
  const requested: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation((async (input: unknown) => {
    const url = String(input); requested.push(url);
    if (url.endsWith('/api/hikes/pois')) return options.poiStatus ? new Response('{}', {status: options.poiStatus}) : Response.json(poiBody);
    if (url.endsWith('/api/hikes/daylight')) return Response.json({date: '2026-12-08', timeZone: 'Europe/Ljubljana', sunrise: '2026-12-08T07:19:00+01:00', sunset: '2026-12-08T16:19:00+01:00', retrievedAt: '2026-12-08T10:00:00.000Z', source: 'open-meteo'});
    throw new Error(`unexpected ${url}`);
  }) as never);
  return requested;
}
beforeEach(() => { process.env.EXPO_PUBLIC_API_URL = 'https://dev.test'; });
afterEach(() => { delete process.env.EXPO_PUBLIC_API_URL; });

test('F6b D13: the workspace shows sunrise and sunset at the start without any walking-time estimate', async () => {
  mockNetwork();
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByTestId('trail-daylight-line')).toBeTruthy());
  expect(screen.getByText('Sončni vzhod 07:19 · zahod 16:19')).toBeTruthy();
  expect(screen.getByTestId('trail-no-timing')).toBeTruthy();
});

test('F6b §9: POI discovery lists points within 75 m of the line, adds one as a stop, and shows the OSM attribution', async () => {
  const requested = mockNetwork();
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByRole('button', {name: 'Poišči koče in vodne vire ob poti'})).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', {name: 'Poišči koče in vodne vire ob poti'}));
  await waitFor(() => expect(screen.getByTestId('trail-poi-results')).toBeTruthy());
  expect(requested.filter(url => url.endsWith('/api/hikes/pois')).length).toBe(1);
  expect(screen.getByText(/1 točk iz OpenStreetMap/)).toBeTruthy();   // the 280 m POI is dropped (not within 75 m)
  expect(screen.getAllByText('© OpenStreetMap contributors').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByText(/1 točk iz OpenStreetMap/));
  await fireEvent.press(screen.getByRole('button', {name: 'Dodaj postanek: Koča Testna'}));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Odstrani postanek: Koča Testna'})).toBeTruthy());
  expect(screen.getByText(/odmor 15 min/)).toBeTruthy();   // the F4 default for a mountain hut
});

test('F6b §9: when discovery is unavailable the key points still work and the failure is explained', async () => {
  mockNetwork({poiStatus: 503});
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByRole('button', {name: 'Poišči koče in vodne vire ob poti'})).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', {name: 'Poišči koče in vodne vire ob poti'}));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Poskusi znova'})).toBeTruthy());
  expect(screen.queryByTestId('trail-poi-results')).toBeNull();
  await fireEvent.press(screen.getByText(/Dodaj postanek/));
  expect(screen.getAllByRole('button', {name: /^Dodaj postanek: /}).length).toBeGreaterThan(0);
});
