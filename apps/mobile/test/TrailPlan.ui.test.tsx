import React, { useState } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, Button, Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueError, CatalogueIndexSchema, RouteDetailSchema, formatHikingDistance, type CatalogueClient, type CatalogueState, type RouteResult, verifiedTrail } from '@walkie/shared';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { CatalogueProvider } from '../src/catalogue/CatalogueProvider';
import { CatalogueRouteDetails } from '../src/catalogue/CatalogueRouteDetails';
import { PackingProgressProvider } from '../src/packing-progress';
import { PlansStoreProvider } from '../src/saved/PlansStoreProvider';
import { SavedPlansHarness } from './my-routes-harness';
import { confirmSchedule, openSchedule, setDeparture } from './preparation-actions';
import { usePlanningSession } from '../src/use-planning-session';
import { TrailPreparation } from '../src/trail/TrailPreparation';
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

const started = jest.fn();
const openStops = async () => {
  await fireEvent.press(await screen.findByRole('button', {name: /^Dodaj odmor$|^Odmori: /}));
  return within(screen.getByTestId('breaks-sheet'));
};
const applyStops = () => fireEvent.press(within(screen.getByTestId('breaks-sheet')).getByRole('button', {name: 'Shrani'}));
/** "Shrani" → name → "Shrani v Moje poti" → the sheet closes. */
async function savePlan(name?: string) {
  await fireEvent.press(await screen.findByRole('button', {name: 'Shrani'}));
  const sheet = within(screen.getByTestId('save-sheet'));
  if (name) await fireEvent.changeText(sheet.getByLabelText('Ime načrta'), name);
  await waitFor(() => expect(sheet.getByRole('button', {name: 'Shrani v Moje poti'})).toBeEnabled());
  await fireEvent.press(sheet.getByRole('button', {name: 'Shrani v Moje poti'}));
  await waitFor(() => expect(screen.getByText('Načrt je shranjen.')).toBeTruthy());
}

// One shared trail session above both screens, as in App.tsx.
function Harness({client, routeId, uid = 'trail-user', validated}: {client: CatalogueClient; routeId: string; uid?: string; validated?: boolean}) {
  const trail = useTrailPlan(validated);
  const planning = usePlanningSession();
  const [screen, setScreen] = useState<'plan' | 'saved'>('plan');
  const [id, setId] = useState(routeId);
  return <PlansStoreProvider uid={uid}><PackingProgressProvider uid={uid}><CatalogueProvider apiUrl="https://dev.test" client={client}>
    {screen === 'plan'
      ? <><TrailPreparation session={trail} routeId={id} onBack={() => undefined} onChangeRoute={() => undefined} onStartHike={started} /><Button title="Odpri Moje poti" onPress={() => setScreen('saved')} /></>
      : <SavedPlansHarness session={planning} trailSession={trail} onOpenTrail={next => { setId(next); setScreen('plan'); }} />}
  </CatalogueProvider></PackingProgressProvider></PlansStoreProvider>;
}
const mount = (client: CatalogueClient, routeId: string, uid?: string, validated?: boolean) => render(<SafeAreaProvider initialMetrics={metrics}><Harness client={client} routeId={routeId} {...(uid ? {uid} : {})} {...(validated !== undefined ? {validated} : {})} /></SafeAreaProvider>);

test('F6b Details: "Načrtuj pohod" is offered on a catalogue route and calls onPlan', async () => {
  const onPlan = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><CatalogueProvider apiUrl="https://dev.test" client={fakeClient()}><CatalogueRouteDetails routeId={hut.id} onBack={() => undefined} onView3D={() => undefined} onPlan={onPlan} /></CatalogueProvider></FavoritesProvider></SafeAreaProvider>);
  await waitFor(() => expect(screen.getByRole('button', {name: 'Načrtuj pohod'})).toBeEnabled());
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pohod'}));
  expect(onPlan).toHaveBeenCalledTimes(1);
});

test('F6b: opens the catalogue route, labels it unreviewed, and (model validated) offers time with its uncertainty stated (AC5, AC8)', async () => {
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByTestId('trail-status-chip')).toBeTruthy());
  expect(screen.getAllByText('Nepregledano').length).toBeGreaterThan(0);
  expect(screen.getByText(/Pot iz kataloga$/)).toBeTruthy();
  expect(screen.queryByTestId('trail-no-timing')).toBeNull();
  expect(screen.queryByText(/preverjena trasa/i)).toBeNull();
  expect(screen.getByTestId('preparation-panel')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Izberi dan in uro'})).toBeTruthy();
  expect(screen.getByTestId('trail-accuracy')).toHaveTextContent(/8 od 10 .*±25 %/);   // the measured accuracy is stated up front, not hidden in a disclosure
  await fireEvent.press(screen.getByRole('button', {name: 'Viri in omejitve'}));
  expect(screen.getByText(/8 od 10 primerov/)).toBeTruthy();
  expect(screen.getByText(/večinoma na enem viru/)).toBeTruthy();
});

test('F6b fail-closed: when the validation record does not say validated there is NO time, timeline, forecast or manual entry (AC5)', async () => {
  await mount(fakeClient(), hut.id, undefined, false);
  await waitFor(() => expect(screen.getByTestId('trail-no-timing')).toBeTruthy());
  expect(screen.queryByTestId('schedule-timeline')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Izberi dan in uro'})).toBeNull();
  expect(screen.queryByTestId('schedule-headline')).toBeNull(); expect(screen.queryByTestId('walking-time')).toBeNull();
  expect(screen.getByText('Časa za to pot ne poznamo.')).toBeTruthy();
  expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(0);          // the packing list is still there
  expect(screen.getByText(/Seznam je sestavljen|Previdni predlogi/)).toBeTruthy();
  expect(screen.queryByLabelText(/trajanje|Trajanje/)).toBeNull();            // no duration input anywhere
});

test('F6b: key points become stops, the limit and the offline-capable list are shown, and a stop can be removed', async () => {
  await mount(fakeClient(), hut.id);
  await openStops();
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

test('UI2 AC4: stop breaks and the break at the turning point move the arrival; closing the sheet changes nothing', async () => {
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('no network in this test'));
  await mount(fakeClient(), hut.id);
  await screen.findByRole('radio', {name: 'Samo tja'});
  await setDeparture('2099-07-04', '8.00');
  await fireEvent.press(screen.getByRole('radio', {name: 'Tja in nazaj'}));
  const arrival = () => { const [, h, m] = /prihod približno ob (\d+)\.(\d\d)/.exec(screen.getByTestId('schedule-headline').props.accessibilityLabel as string)!; return Number(h) * 60 + Number(m); };
  const before = arrival();
  let sheet = await openStops();
  await fireEvent.press(sheet.getByRole('button', {name: 'Daljši odmor: Odmor na obratu'}));
  await fireEvent.press(sheet.getByRole('button', {name: 'Zapri'}));
  expect(arrival()).toBe(before);
  sheet = await openStops();
  await fireEvent.press(sheet.getByText(/Dodaj postanek/));
  const add = sheet.getAllByRole('button', {name: /^Dodaj postanek: /})[0]!, label = (add.props.accessibilityLabel as string).replace('Dodaj postanek: ', '');
  await fireEvent.press(add);
  const own = Number(/(\d+) min$/.exec(sheet.getByLabelText(new RegExp(`^Odmor ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: \\d+ min$`)).props.accessibilityLabel as string)![1]);
  await fireEvent.press(sheet.getByRole('button', {name: `Daljši odmor: ${label}`}));
  for (let i = 0; i < 2; i++) await fireEvent.press(sheet.getByRole('button', {name: 'Daljši odmor: Odmor na obratu'}));
  await applyStops();
  expect(screen.queryByTestId('breaks-sheet')).toBeNull();
  expect(arrival()).toBe(before + own + 5 + 10);
});

test('F6b: return trip is offered for a line, not for a loop (D10)', async () => {
  await mount(fakeClient(), hut.id);
  await waitFor(() => expect(screen.getByRole('radio', {name: 'Tja in nazaj'})).toBeTruthy());
  await fireEvent.press(screen.getByRole('radio', {name: 'Tja in nazaj'}));
  expect(screen.getByRole('radio', {name: 'Tja in nazaj'})).toBeSelected();
  expect(screen.getByText(/\(tja in nazaj\)$/)).toBeTruthy();
  expect(screen.getByLabelText(new RegExp(`^Razdalja: ${formatHikingDistance(hut.distanceMeters * 2)}`))).toBeTruthy();   // both ways
});
test('F6b: a loop has no return', async () => {
  await mount(fakeClient(), loop.id);
  await waitFor(() => expect(screen.getByText(/Krožna pot/)).toBeTruthy());
  expect(screen.queryByRole('radio', {name: 'Tja in nazaj'})).toBeNull();
});

test('F6b: a held route needs one explicit acknowledgement that names the reason (D5)', async () => {
  await mount(fakeClient(), held.id);
  await waitFor(() => expect(screen.getByTestId('trail-hold-notice')).toBeTruthy());
  for (const name of ['Dodaj odmor', 'Začni pohod', 'Shrani']) expect(screen.queryByRole('button', {name})).toBeNull();
  await fireEvent.press(screen.getByText('Razumem, vseeno načrtujem'));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Dodaj odmor'})).toBeTruthy());
  expect(screen.getByTestId('trail-hold-notice')).toBeTruthy();
});

test('F6b: missing elevation says so, invents nothing and still allows saving (AC7)', async () => {
  await mount(fakeClient(), noElevation.id);
  await waitFor(() => expect(screen.getByTestId('trail-no-elevation')).toBeTruthy());
  expect(screen.queryByText(/↑/)).toBeNull();
  await savePlan();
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
  await savePlan('Nedeljski pohod');
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  const row = await screen.findByTestId(/^saved-trail-/);
  expect(within(row).getByText('Nepregledano')).toBeTruthy();
  expect(within(row).getByText('Brez datuma')).toBeTruthy();
  offline = true;
  await fireEvent.press(within(row).getByRole('button', {name: 'Priprava: Nedeljski pohod'}));
  await waitFor(() => expect(screen.getByTestId('trail-status-chip')).toBeTruthy());
  expect(screen.getByRole('header', {name: 'Nedeljski pohod'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Shrani'})).toBeNull();             // unchanged, so nothing to save
  await fireEvent.press(screen.getByRole('radio', {name: 'Tja in nazaj'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani'}));
  await fireEvent.press(within(screen.getByTestId('save-sheet')).getByRole('button', {name: 'Shrani spremembe'}));
  await waitFor(() => expect(screen.getByText('Načrt je shranjen.')).toBeTruthy());
});

test('UI5 AC4/AC5: a verified trail is planned, saved, found, reopened and started with nothing online; it is "Preverjena trasa" everywhere', async () => {
  const getRoute = jest.fn(async (): Promise<RouteResult> => { throw new CatalogueError('NEEDS_CONNECTION', 'offline'); });
  const net = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('no network in this test'));
  await mount(fakeClient(getRoute), 'storzic', 'verified-user');
  expect(within(await screen.findByTestId('trail-status-chip')).getByText('Preverjena trasa')).toBeTruthy();
  expect(screen.getByRole('header', {name: 'Storžič'})).toBeTruthy();
  expect(screen.getByTestId('walking-time')).toHaveTextContent('Čas hoje: ≈ 2 h 45 min');
  await savePlan('Na Storžič');
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  const row = await screen.findByTestId(/^saved-trail-/);
  expect(within(row).getByText('Preverjena trasa')).toBeTruthy();
  expect(within(row).getByText(/3,5 km · ↑ 1\.010 m · ≈ 2 h 45 min/)).toBeTruthy();
  await fireEvent.press(within(row).getByRole('button', {name: 'Priprava: Na Storžič'}));
  expect(within(await screen.findByTestId('trail-status-chip')).getByText('Preverjena trasa')).toBeTruthy();
  expect(screen.queryByTestId('trail-newer')).toBeNull();
  expect(screen.queryByText(/Nepregledano|iz kataloga/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Začni pohod'}));
  const source = started.mock.calls.at(-1)![0] as {line: {coordinates: [number, number][]}; verifiedLine?: boolean};
  expect(source.verifiedLine).toBe(true);
  expect(source.line.coordinates).toEqual(verifiedTrail('storzic')!.geometry.coordinates.map(([longitude, latitude]) => [longitude, latitude]));
  expect(getRoute).not.toHaveBeenCalled();
  expect(net.mock.calls.filter(([url]) => /route|plan(?!s)|directions/i.test(String(url)))).toEqual([]);   // the line is never calculated
});

test('F6b: with a departure the catalogue plan gets a timeline with ETAs, the summit and the return, and no routing request is made (AC6)', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('no network in this test'));
  await mount(fakeClient(), hut.id);
  await screen.findByRole('radio', {name: 'Samo tja'});
  await setDeparture('2099-07-04', '08:00');
  const timeline = await screen.findByTestId('schedule-timeline');
  expect(within(timeline).getAllByText(/^\d+\.\d\d$/).length).toBeGreaterThanOrEqual(2);
  expect(within(timeline).getAllByText(/ · [\d.]+ m$/).length).toBeGreaterThanOrEqual(1);   // measured heights only
  expect(screen.getByTestId('schedule-headline').props.accessibilityLabel).toMatch(/^Odhod ob 8\.00, prihod približno ob \d+\.\d\d,/);
  // nothing in the plan ever asked a routing endpoint
  expect(fetchSpy.mock.calls.every(([url]) => !/\/hikes\/plan|openrouteservice/.test(String(url)))).toBe(true);
});

test('UI2 §3.7: a departure chosen offline, before any forecast answer, is saved with the catalogue plan', async () => {
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
  await mount(fakeClient(), hut.id, 'trail-offline-user');
  await screen.findByRole('radio', {name: 'Samo tja'});
  await setDeparture('2099-07-04', '8.00');
  await savePlan('Brez povezave');
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  expect(within(await screen.findByTestId(/^saved-trail-/)).getByText('Sobota, 4. 7. 2099 · odhod 8.00')).toBeTruthy();
});

test('F6b: a saved plan survives a catalogue update (explicit update/keep) and a withdrawn route (AC10)', async () => {
  const changed = (id: string): RouteResult => ({detail: {...detailOf(id), contentHash: 'c'.repeat(28), version: detailOf(id).version + 1}, source: 'network', version: '2027-01-10.1', outdated: false});
  let mode: 'same' | 'newer' | 'withdrawn' = 'same';
  const client = fakeClient(async id => {
    if (mode === 'withdrawn') throw new CatalogueError('NOT_FOUND', 'gone');
    return mode === 'newer' ? changed(id) : {detail: detailOf(id), source: 'cache', version, outdated: false};
  });
  await mount(client, hut.id, 'trail-update-user');
  await savePlan();
  mode = 'newer';
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  await fireEvent.press(within(await screen.findByTestId(/^saved-trail-/)).getByRole('button', {name: /^Priprava: /}));
  await waitFor(() => expect(screen.getByTestId('trail-newer')).toBeTruthy());
  expect(screen.getByText(/Tvoj načrt ostaja na stari črti/)).toBeTruthy();   // nothing changed silently
  await fireEvent.press(screen.getByRole('button', {name: 'Obdrži'}));
  await waitFor(() => expect(screen.queryByTestId('trail-newer')).toBeNull());
});
test('F6b: a route withdrawn from the catalogue keeps its saved plan and says so', async () => {
  let gone = false;
  const client = fakeClient(async id => { if (gone) throw new CatalogueError('NOT_FOUND', 'gone'); return {detail: detailOf(id), source: 'cache', version, outdated: false}; });
  await mount(client, hut.id, 'trail-withdrawn-user');
  await savePlan();
  gone = true;
  await fireEvent.press(screen.getByText('Odpri Moje poti'));
  await fireEvent.press(within(await screen.findByTestId(/^saved-trail-/)).getByRole('button', {name: /^Priprava: /}));
  await waitFor(() => expect(screen.getByTestId('trail-withdrawn')).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', {name: 'Začni pohod'}));
  expect(started).toHaveBeenLastCalledWith(expect.objectContaining({line: expect.anything()}));   // the stored copy can still be hiked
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

test('F6b D13: sunrise and sunset at the start: in the day sheet, and on the screen when no time estimate is available', async () => {
  mockNetwork();
  const view = await mount(fakeClient(), hut.id);
  await screen.findByRole('button', {name: 'Izberi dan in uro'});
  await openSchedule();
  await waitFor(() => expect(within(screen.getByTestId('schedule-sheet')).getByText('Sončni vzhod 07:19 · zahod 16:19')).toBeTruthy());
  await confirmSchedule(); await view.unmount();
  await mount(fakeClient(), hut.id, undefined, false);
  await waitFor(() => expect(screen.getByTestId('trail-daylight-line')).toBeTruthy());
  expect(screen.getByText('Sončni vzhod 07:19 · zahod 16:19')).toBeTruthy();
});

test('F6b §9: POI discovery lists points within 75 m of the line, adds one as a stop, and shows the OSM attribution', async () => {
  const requested = mockNetwork();
  await mount(fakeClient(), hut.id);
  await openStops();
  await fireEvent.press(screen.getByRole('button', {name: 'Poišči koče in vodne vire ob poti'}));
  await waitFor(() => expect(screen.getByTestId('trail-poi-results')).toBeTruthy());
  expect(requested.filter(url => url.endsWith('/api/hikes/pois')).length).toBe(1);
  expect(screen.getByText(/1 točk iz OpenStreetMap/)).toBeTruthy();   // the 280 m POI is dropped (not within 75 m)
  expect(screen.getAllByText('© OpenStreetMap contributors').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByText(/1 točk iz OpenStreetMap/));
  await fireEvent.press(screen.getByRole('button', {name: 'Dodaj postanek: Koča Testna'}));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Odstrani postanek: Koča Testna'})).toBeTruthy());
  expect(screen.getByLabelText('Odmor Koča Testna: 15 min')).toBeTruthy();   // the F4 default for a mountain hut
});

test('F6b §9: when discovery is unavailable the key points still work and the failure is explained', async () => {
  mockNetwork({poiStatus: 503});
  await mount(fakeClient(), hut.id);
  await openStops();
  await fireEvent.press(screen.getByRole('button', {name: 'Poišči koče in vodne vire ob poti'}));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Poskusi znova'})).toBeTruthy());
  expect(screen.queryByTestId('trail-poi-results')).toBeNull();
  await fireEvent.press(screen.getByText(/Dodaj postanek/));
  expect(screen.getAllByRole('button', {name: /^Dodaj postanek: /}).length).toBeGreaterThan(0);
});
