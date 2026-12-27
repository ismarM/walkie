import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CatalogueIndexSchema, RouteDetailSchema, emptyFeatures, type CatalogueClient, type MapAreaResponse } from '@walkie/shared';
import { CatalogueProvider } from '../src/catalogue/CatalogueProvider';
import { exportAvailable, sharePdf } from '../src/export/export-native';
import type { ExportSource } from '../src/export/export-plan';
import { requestMapArea } from '../src/export/map-area-api';
import { PackingProgressProvider } from '../src/packing-progress';
import { usePlanSchedule } from '../src/plan-schedule';
import { CreatePreparation, PlannerPreparation } from '../src/preparation/OrsPreparation';
import { PreparationScreen, type PreparationScreenProps } from '../src/preparation/PreparationScreen';
import { PlansStoreProvider } from '../src/saved/PlansStoreProvider';
import { TrailPreparation } from '../src/trail/TrailPreparation';
import { useTrailPlan } from '../src/trail/use-trail-plan';
import { routeSnapshot } from './preparation-fixtures';

// UI3 (docs/product/UI3_IZVOZ_PDF.md) AC1, AC4 and AC5 on the screen. The native parts and the network are replaced.
jest.mock('../src/api', () => ({requestForecast: jest.fn(async () => { throw new Error('offline'); })}));
jest.mock('../src/export/export-native', () => ({exportAvailable: jest.fn(), sharePdf: jest.fn(), previewComponent: () => require('react-native').View}));
jest.mock('../src/export/map-area-api', () => ({requestMapArea: jest.fn()}));
const available = jest.mocked(exportAvailable), share = jest.mocked(sharePdf), load = jest.mocked(requestMapArea);
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, left: 0, right: 0, bottom: 34}};
const answer = (over: Partial<MapAreaResponse> = {}): MapAreaResponse => ({relief: {png: 'iVBORw0KGgo=', contourMeters: 20, labels: []}, features: emptyFeatures(), names: [], ...over});
const own: ExportSource = {line: [[14.3906, 46.3586], [14.3977, 46.3544], [14.4047, 46.3503]]};
const saved = {version: 'p:1', dirty: false, name: 'Testni pohod', setName: jest.fn(), canSave: true, busy: false, error: null, save: jest.fn()};

beforeEach(() => { process.env.EXPO_PUBLIC_API_URL = 'https://api.test'; available.mockReturnValue(true); share.mockResolvedValue(true); load.mockImplementation(async (_url, input) => answer(input.features ? {} : {features: null})); });
afterEach(() => { jest.clearAllMocks(); });

function Screen(props: Partial<PreparationScreenProps>) {
  const schedule = usePlanSchedule();
  return <SafeAreaProvider initialMetrics={metrics}><PreparationScreen title="Testni pohod" route={routeSnapshot()} schedule={schedule} active onBack={() => {}} onStart={() => {}} save={saved} exportSource={own} {...props} /></SafeAreaProvider>;
}
const openButton = () => screen.getByRole('button', {name: 'Izvozi načrt v PDF'});
async function open(props: Partial<PreparationScreenProps> = {}) {
  await render(<Screen {...props} />); await fireEvent.press(openButton());
  await waitFor(() => expect(screen.getByTestId('export-preview')).toBeTruthy());
}
const html = () => (screen.getByTestId('export-preview').props as {source: {html: string}}).source.html;

test('AC1: "Izvozi" opens the preview; close and Back return and change nothing', async () => {
  await open();
  expect(screen.getByRole('header', {name: 'Izvozi načrt'})).toBeTruthy(); expect(html()).toContain('Testni pohod');
  await fireEvent.press(within(screen.getByTestId('export-screen')).getByRole('button', {name: 'Zapri'}));
  expect(screen.queryByTestId('export-screen')).toBeNull(); expect(openButton()).toBeTruthy(); expect(saved.save).not.toHaveBeenCalled(); expect(share).not.toHaveBeenCalled();
});
test('AC1: with unsaved changes "Izvozi" is a small button beside "Shrani" and still works', async () => {
  await render(<Screen save={{...saved, version: null, dirty: true}} />);
  expect(screen.getByRole('button', {name: 'Shrani'})).toBeTruthy(); expect(screen.queryByText('Izvozi')).toBeNull();
  await fireEvent.press(openButton()); await waitFor(() => expect(screen.getByTestId('export-preview')).toBeTruthy());
});
test('AC1: hidden in a build without the native packages, without a line and behind an unread warning', async () => {
  available.mockReturnValue(false);
  const view = await render(<Screen />); expect(screen.queryByRole('button', {name: 'Izvozi načrt v PDF'})).toBeNull(); expect(screen.getByRole('button', {name: 'Začni pohod'})).toBeTruthy();
  available.mockReturnValue(true);
  await view.rerender(<Screen exportSource={null} />); expect(screen.queryByRole('button', {name: 'Izvozi načrt v PDF'})).toBeNull();
  await view.rerender(<Screen gate={<></>} />); expect(screen.queryByRole('button', {name: 'Izvozi načrt v PDF'})).toBeNull();
});
test('only areas and picture sizes are requested: never the route, its name or its points', async () => {
  await open();
  const inputs = load.mock.calls.map(call => call[1]);
  expect(inputs.map(input => input.features)).toEqual([false, true]);
  for (const input of inputs) expect(Object.keys(input).sort()).toEqual(['east', 'features', 'height', 'north', 'south', 'west', 'width']);
});
test('AC4: switches change the page without loading maps again; one without data is not shown', async () => {
  await open();
  expect(screen.queryByLabelText('Višinski profil')).toBeNull(); expect(html()).toContain('>Oprema<'); const calls = load.mock.calls.length;
  await fireEvent(screen.getByLabelText('Seznam opreme'), 'valueChange', false);
  expect(html()).not.toContain('>Oprema<'); expect(html()).toContain('>Časovnica in postanki<');
  await fireEvent(screen.getByLabelText('Časovnica in postanki'), 'valueChange', false);
  expect(html()).not.toContain('>Časovnica in postanki<'); expect(load.mock.calls.length).toBe(calls);
});
test('the shared PDF is exactly the preview, with the plan name; a failure can be tried again', async () => {
  await open(); share.mockRejectedValueOnce(new Error('disk')).mockResolvedValueOnce(false);
  const button = () => screen.getByRole('button', {name: 'Shrani ali deli PDF'});
  await fireEvent.press(button()); await waitFor(() => expect(screen.getByText('PDF-ja ni bilo mogoče pripraviti. Poskusi znova.')).toBeTruthy());
  await fireEvent.press(button()); await waitFor(() => expect(screen.getByText('Deljenje datotek na tej napravi ni na voljo.')).toBeTruthy());
  await fireEvent.press(button()); await waitFor(() => expect(share).toHaveBeenCalledTimes(3));
  expect(share).toHaveBeenLastCalledWith(html(), 'Walkie – Testni pohod.pdf'); expect(screen.queryByText(/ni na voljo|ni bilo mogoče/)).toBeNull(); // closing the share menu is not an error
});
test('AC5: without roads the screen warns, keeps the relief, and "Poskusi znova" asks only for what is missing', async () => {
  load.mockImplementation(async (_url, input) => answer({features: null, ...(input.features ? {} : {})}));
  await open();
  expect(screen.getByText(/Poti in cest ni bilo mogoče naložiti/)).toBeTruthy(); expect(html()).toContain('data-part="no-roads"'); expect(screen.getByRole('button', {name: 'Shrani ali deli PDF'})).toBeEnabled();
  load.mockClear(); load.mockImplementation(async () => answer({relief: null}));
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  await waitFor(() => expect(screen.queryByTestId('export-problem')).toBeNull());
  expect(load.mock.calls.map(call => call[1].features)).toEqual([true]); expect(html()).not.toContain('data-part="no-roads"'); expect(html()).toContain('data:image/png'); // the relief of the first answer stays
});
test('AC5: without relief or without any map the export still works and says so', async () => {
  load.mockImplementation(async (_url, input) => answer({relief: null, ...(input.features ? {} : {features: null})}));
  await open(); expect(screen.getByText(/Reliefa ni bilo mogoče naložiti/)).toBeTruthy(); expect(html()).toContain('Zemljevid brez reliefa.'); expect(html()).not.toContain('data-part="no-roads"');
  load.mockResolvedValue(null); await act(async () => { screen.unmount(); });
  await open(); expect(screen.getByText(/Zemljevida ni bilo mogoče naložiti/)).toBeTruthy(); expect(html()).toContain('data-part="no-roads"');
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani ali deli PDF'})); await waitFor(() => expect(share).toHaveBeenCalled());
});

test('AC1: Planner and Create plans hand over the calculated line', async () => {
  const plan = {route: {geometry: {type: 'LineString', coordinates: own.line}, legs: []}};
  function Planner() { const schedule = usePlanSchedule(); return <SafeAreaProvider initialMetrics={metrics}><PlannerPreparation active onBack={() => {}} onStartHike={() => {}} session={{schedule, plan, selectedPlanRoute: routeSnapshot(), selectedRoute: null, stale: false, plannedHike: null, startLabel: {name: 'Bled'}, endLabel: null} as never} plannerSave={{...saved, editing: null} as never} /></SafeAreaProvider>; }
  function Create() { const schedule = usePlanSchedule(); return <SafeAreaProvider initialMetrics={metrics}><CreatePreparation active onBack={() => {}} onStartHike={() => {}} store={{ready: true, busy: false} as never}
    session={{schedule, result: {plan}, selectedRoute: routeSnapshot(), name: 'Moja pot', dirty: false, saveState: {kind: 'idle'}, setName: () => {}, draft: {origin: null, date: null, stops: [], points: own.line.map((_, i) => ({id: String(i), label: null}))}} as never} /></SafeAreaProvider>; }
  for (const [App, text] of [[Planner, 'Bled'], [Create, 'Moja pot']] as const) {
    const view = await render(<App />); await fireEvent.press(openButton()); await waitFor(() => expect(screen.getByTestId('export-preview')).toBeTruthy());
    expect(html()).toContain(text); expect(html()).toContain('data-part="route"'); await act(async () => { view.unmount(); });
  }
});
test('AC1/AC8: a catalogue plan brings its heights, "Nepregledano" and, after it was read, its warning', async () => {
  const root = join(__dirname, '../../../catalogue/v1'), version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion as string;
  const index = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8'))), held = index.routes.find(route => route.holds.length > 0 && route.ascentMeters !== null)!;
  const state = {state: 'fresh' as const, index, version, checkedAt: 0, error: null, updated: false};
  const client: CatalogueClient = {cached: async () => state, sync: async () => state, prefetch: async ids => ({cached: [...ids], failed: []}),
    getRoute: async id => ({detail: RouteDetailSchema.parse(JSON.parse(readFileSync(join(root, version, 'routes', `${id}.json`), 'utf8'))), source: 'cache', version, outdated: false})};
  function App() { const trail = useTrailPlan(); return <TrailPreparation session={trail} routeId={held.id} onBack={() => {}} onChangeRoute={() => {}} onStartHike={() => {}} />; }
  await render(<SafeAreaProvider initialMetrics={metrics}><PlansStoreProvider uid="u"><PackingProgressProvider uid="u"><CatalogueProvider apiUrl="https://dev.test" client={client}><App /></CatalogueProvider></PackingProgressProvider></PlansStoreProvider></SafeAreaProvider>);
  const read = await screen.findByRole('button', {name: 'Razumem, vseeno načrtujem'}); expect(screen.queryByRole('button', {name: 'Izvozi načrt v PDF'})).toBeNull();
  await fireEvent.press(read); await fireEvent.press(openButton()); await waitFor(() => expect(screen.getByTestId('export-preview')).toBeTruthy());
  for (const part of ['data-part="unreviewed"', 'data-part="hold"', 'data-part="profile"', 'data-part="safety"']) expect(html()).toContain(part);
  expect(screen.getByLabelText('Višinski profil')).toBeTruthy();
});
test('UI5 AC3/AC5: the plan of a verified trail is exported with its label, profile and the figures of its details, without the catalogue', async () => {
  function App() { const trail = useTrailPlan(); return <TrailPreparation session={trail} routeId="lovrenska-jezera" onBack={() => {}} onChangeRoute={() => {}} onStartHike={() => {}} />; }
  await render(<SafeAreaProvider initialMetrics={metrics}><PlansStoreProvider uid="u"><PackingProgressProvider uid="u"><App /></PackingProgressProvider></PlansStoreProvider></SafeAreaProvider>);
  await fireEvent.press(await screen.findByRole('button', {name: 'Izvozi načrt v PDF'})); await waitFor(() => expect(screen.getByTestId('export-preview')).toBeTruthy());
  for (const part of ['data-part="verified"', 'data-part="profile"', '10,2 km', '1.053 m', '4 h 10 min', 'Copernicus']) expect(html()).toContain(part);
  expect(html()).not.toContain('data-part="unreviewed"');
});
