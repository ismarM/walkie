import React from 'react';
import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, userEvent, within } from '@testing-library/react-native';
import { PlanClientError, requestPlan, requestPreparation } from '../src/api';
import { PreparationDto } from '@walkie/shared';
import { PreparationClientError, type PreparationResult } from '../src/preparation-api';
import { preparationResult } from './preparation-fixtures';
import type { HikePlanResponse } from '@walkie/shared';
import App from '../App';
import * as ReactNative from 'react-native';
import { HikingResults } from '../src/components/HikingResults';

// Mock only the native map boundary. Screen state, controls and effects are real.
jest.mock('react-native-maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  const fit = jest.fn();
  return {
    __esModule: true,
    default: React.forwardRef((props: object, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({fitToCoordinates: fit}));
      return React.createElement(View, {...props, testID:'native-map'});
    }),
    Marker: (props: object) => React.createElement(View, {...props,testID:'marker'}),
    Polyline: (props: object) => React.createElement(View, {...props,testID:'route-line'}),
    fit,
  };
});
jest.mock('../src/api', () => ({
  PlanClientError: jest.requireActual<typeof import('../src/api')>('../src/api').PlanClientError,
  requestPlan: jest.fn(), requestPreparation: jest.fn(),
}));
const prepare = jest.mocked(requestPreparation);
const request = jest.mocked(requestPlan);
const fit = (jest.requireMock('react-native-maps') as {fit: ReturnType<typeof jest.fn>}).fit;
const plan: HikePlanResponse = {
  route:{distanceMeters:4321,durationSeconds:6789,elevationGainMeters:null,geometry:{type:'LineString',coordinates:[[14,46],[14.2,46.4],[15,47]]}},
  weather:{status:'unavailable',samples:[]},pointsOfInterest:{status:'unavailable',items:[]},warnings:[],
};
const oldUrl = process.env.EXPO_PUBLIC_API_URL;
beforeEach(() => { process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com'; });
afterEach(() => { if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl; });
async function choosePoints() {
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:46,longitude:14}}});
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:47,longitude:15}}});
}
async function mountReady() {
  await render(<App />);
  await fireEvent(screen.getByTestId('native-map'),'mapReady');
  await choosePoints();
}
function markersDescriptions() { return screen.getAllByTestId('marker').slice(2).map(marker => marker.props.description); }
function deferred() {
  let resolve!: (value: HikePlanResponse) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<HikePlanResponse>((yes,no) => {resolve=yes; reject=no;});
  return {promise,resolve,reject};
}

test('002 AC1/2: starts empty, validates dates and distinct endpoints, and permits replacement', async () => {
  await render(<App />);
  expect(screen.getByText('Tvoja pot se začne tukaj. Izberi točki na zemljevidu in načrtuj pohod.')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeDisabled();
  await choosePoints();
  const markers = screen.getAllByTestId('marker');
  expect(markers.map(marker => marker.props.title)).toEqual(['Izhodišče','Cilj']);
  expect(markers[0].props.pinColor).not.toBe(markers[1].props.pinColor);
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeEnabled();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-02-30');
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeDisabled();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(request).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Izberi izhodišče'}));
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:47,longitude:15}}});
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeDisabled();
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
  expect(screen.getByRole('button',{name:'Načrtuj pot'})).toBeEnabled();
  expect(screen.getByText('Cilj: 48,00000; 16,00000')).toBeTruthy();
});

test('002 AC3/4/5: shows loading, suppresses duplicate taps, then displays accurate units and full route', async () => {
  const pending = deferred(); request.mockReturnValueOnce(pending.promise);
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Načrtovanje poti poteka')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Načrtujem pot…'})).toBeDisabled();
  expect(screen.getByRole('button',{name:'Načrtujem pot…'}).props.accessibilityState.busy).toBe(true);
  await userEvent.press(screen.getByRole('button',{name:'Načrtujem pot…'}));
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(plan));
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(screen.getByLabelText('Predvidena hoja: 1 h 53 min')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon: Ni na voljo')).toBeTruthy();
  expect(screen.getByText('Napoved na poti')).toBeTruthy();
  expect(screen.getByRole('link')).toBeTruthy();
  const points = [{latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15}];
  expect(screen.getByTestId('route-line').props.coordinates).toEqual(points);
  expect(fit).toHaveBeenCalledWith(points,expect.objectContaining({edgePadding:expect.objectContaining({top:expect.any(Number),bottom:expect.any(Number)})}));
  fit.mockClear();
  await userEvent.press(screen.getByRole('button',{name:'Prikaži celotno pot'}));
  expect(fit).toHaveBeenCalledTimes(1);
});

test('002 AC4: waits for map readiness before fitting the route', async () => {
  request.mockResolvedValueOnce(plan);
  await render(<App />); await choosePoints();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByTestId('route-line')).toBeTruthy();
  expect(fit).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('native-map'),'mapReady');
  expect(fit).toHaveBeenCalledTimes(1);
});

test('002 AC6: errors retain inputs and allow successful retry without invented data', async () => {
  request.mockRejectedValueOnce(new PlanClientError('Poti med izbranima točkama ni bilo mogoče najti. Poskusi z drugima točkama.')).mockResolvedValueOnce({...plan,route:{...plan.route,elevationGainMeters:123}});
  await mountReady();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByRole('alert')).toHaveTextContent('Poti med izbranima točkama ni bilo mogoče najti. Poskusi z drugima točkama.');
  expect(screen.queryByTestId('route-line')).toBeNull();
  expect(screen.getByText('Izhodišče: 46,00000; 14,00000')).toBeTruthy();
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue('2028-02-29');
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByLabelText('Vzpon: 123 m')).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith('https://test.trycloudflare.com',{start:{latitude:46,longitude:14},end:{latitude:47,longitude:15},date:'2028-02-29'});
});

for (const result of ['resolve','reject'] as const) {
  test('002 AC7: ignores stale ' + result + ' after input change while newer request is pending', async () => {
    const first = deferred(); const second = deferred();
    request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await mountReady();
    await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
    await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
    await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
    await act(async () => { if(result === 'resolve') first.resolve(plan); else first.reject(new Error('Obsolete failure')); });
    expect(screen.getByLabelText('Načrtovanje poti poteka')).toBeTruthy();
    expect(screen.queryByTestId('route-line')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => second.resolve({...plan,route:{...plan.route,distanceMeters:9000}}));
    expect(screen.getByLabelText('Razdalja: 9,0 km')).toBeTruthy();
  });
}

test('002 AC7: editing endpoints or date clears an already displayed plan', async () => {
  request.mockResolvedValue(plan);
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await fireEvent(screen.getByTestId('native-map'),'press',{nativeEvent:{coordinate:{latitude:48,longitude:16}}});
  expect(screen.queryByTestId('route-line')).toBeNull();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByTestId('route-line')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  expect(screen.queryByTestId('route-line')).toBeNull();
});

test('002: missing backend configuration gives an actionable error and makes no request', async () => {
  delete process.env.EXPO_PUBLIC_API_URL;
  await mountReady();
  await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByRole('alert')).toHaveTextContent(/Povezava ni nastavljena pravilno/);
  expect(request).not.toHaveBeenCalled();
});

test('003 U1 forecasts and category markers preserve route fit; edits clear enrichment', async () => {
  const enriched: HikePlanResponse = {...plan,
    weather:{status:'available',samples:[{latitude:46,longitude:14,date:'2026-11-09',temperatureC:8,precipitationProbability:30,windSpeedKmh:12}]},
    pointsOfInterest:{status:'available',items:(['mountain_hut','drinking_water','shelter','viewpoint'] as const).map((type,index)=>({id:String(index),name:`Place ${index}`,type,latitude:46.1,longitude:14.1}))},
  };
  request.mockResolvedValueOnce(enriched);
  await mountReady();await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti napovedi'}));
  expect(screen.getByText('2026-11-09 · 46,0000; 14,0000')).toBeTruthy();
  expect(screen.getByText('Temperatura 8,0 °C · verjetnost padavin 30 % · veter 12 km/h')).toBeTruthy();
  expect(markersDescriptions()).toEqual(['Planinska koča', 'Pitna voda', 'Zavetje', 'Razgledna točka']);
  const markers=screen.getAllByTestId('marker');expect(markers).toHaveLength(6);
  expect(markers.slice(2).map(marker=>marker.props.title)).toEqual(['Place 0','Place 1','Place 2','Place 3']);
  expect(markers[2].props.coordinate.latitude).toBe(46.1);
  expect(screen.getByText(/Napoved: Open-Meteo/)).toBeTruthy();
  expect(fit).toHaveBeenCalledWith([{latitude:46,longitude:14},{latitude:46.4,longitude:14.2},{latitude:47,longitude:15}],expect.anything());
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-11-10');
  expect(screen.getAllByTestId('marker')).toHaveLength(2);expect(screen.queryByText(/Temperatura 8,0 °C/)).toBeNull();
});

test('003 U2 distinguishes empty POIs from unavailable enrichment while retaining route',async()=>{
  request.mockResolvedValueOnce({...plan,pointsOfInterest:{status:'available',items:[]}});
  await mountReady();await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByText('V bližini poti ni bilo najdenih točk.')).toBeTruthy();
  expect(screen.getByText(/Vremenska napoved ni na voljo/)).toBeTruthy();expect(screen.getByTestId('route-line')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2026-11-10');
  request.mockResolvedValueOnce(plan);await userEvent.press(screen.getByRole('button',{name:'Načrtuj pot'}));
  expect(screen.getByText('Podatki o točkah ob poti niso na voljo. Načrt poti ostaja prikazan.')).toBeTruthy();expect(screen.getByTestId('route-line')).toBeTruthy();
});

async function plannedScreen() {
  request.mockResolvedValue(plan);
  await mountReady();
  await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
}
function pendingPreparation() {
  let resolve!: (value: PreparationResult) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<PreparationResult>((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}
const aiButton = () => screen.getByRole('button', {name: 'Pripravi AI priporočila'});

test('007 T9 optional preferences gate AI only; no automatic generation, valid captured request and loading', async () => {
  const pending = pendingPreparation(); prepare.mockReturnValueOnce(pending.promise);
  await render(<App />);
  expect(aiButton()).toBeDisabled(); expect(screen.getByText('Najprej načrtujte pohod.')).toBeTruthy();
  request.mockResolvedValueOnce(plan); await choosePoints();
  await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  expect(prepare).not.toHaveBeenCalled(); expect(aiButton()).toBeEnabled();
  expect(screen.getByRole('radio', {name: 'Brez izbire'})).toBeSelected();
  for (const value of ['0', '1441', '1.5', '-1', 'abc']) {
    await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), value);
    expect(aiButton()).toBeDisabled(); expect(screen.getByRole('button', {name: 'Načrtuj pot'})).toBeEnabled();
    expect(screen.getByTestId('route-line')).toBeTruthy();
  }
  await userEvent.press(screen.getByRole('radio', {name: 'Začetnik'}));
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '180');
  await userEvent.press(aiButton());
  const sent = prepare.mock.calls[0]!;
  expect(sent[0]).toBe('https://test.trycloudflare.com');
  expect(sent[1]).toEqual({schemaVersion: 1, requestId: expect.stringMatching(/^preparation_\d+$/),
    hike: {start: {latitude: 46, longitude: 14}, end: {latitude: 47, longitude: 15}, date: screen.getByLabelText('Datum pohoda (LLLL-MM-DD)').props.value},
    preferences: {experience: 'beginner', availableMinutes: 180}});
  expect(sent[2]).toBeInstanceOf(AbortSignal);
  expect(screen.getByLabelText('Priprava priporočil poteka')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Pripravljam predloge…'})).toBeDisabled();
  await userEvent.press(screen.getByRole('button', {name: 'Pripravljam predloge…'}));
  expect(prepare).toHaveBeenCalledTimes(1); expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  await act(async () => pending.resolve(preparationResult(sent[1])));
});

for (const source of ['mock', 'mistral'] as const) {
  test(`007 T9 structured ${source} fixture has truthful provenance, fresh facts, source POIs and preserved plan`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => preparationResult(input, source));
    await plannedScreen(); await userEvent.press(aiButton());
    expect(screen.getByText(source === 'mock' ? 'Demonstracijska priprava' : 'Priprava, ustvarjena z UI')).toBeTruthy();
    expect(screen.getByText(source === 'mock' ? 'Demonstracijski podatki — odgovor ni bil ustvarjen z resničnim modelom UI.' : 'Vir predlogov: Mistral. To so predlogi, ustvarjeni z UI, in niso preverjena varnostna navodila.')).toBeTruthy();
    expect(screen.queryByText(source === 'mistral' ? 'Demonstracijska priprava' : 'Priprava, ustvarjena z UI')).toBeNull();
    expect(prepare).toHaveBeenCalledTimes(1);
    for (const text of ['Pripravite se na pohod in odmore.', 'Pohodni čevlji', 'Izberite obutev za načrtovano hojo.',
      '• Pred odhodom preverite načrt.', '• Preverite uradno vremensko napoved.', 'Testna koča (planinska koča)',
      'Pred obiskom preverite dostop.', 'Opozorila UI', '• Predlogi ne potrjujejo varnosti poti.',
      'Omejitve predlogov UI', '• Trenutno stanje poti ni preverjeno.', '5,2 km', '2 h 0 min', '140 m',
      'Podatki za pripravo z UI so bili pridobljeni znova in se lahko razlikujejo od prikazanega načrta.',
      'Vremenska napoved — dnevne najvišje vrednosti']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText('Temperatura 8,0 °C · verjetnost padavin 30 % · veter 12 km/h')).toBeTruthy();
    expect(screen.queryByText('Napoved 1 · 46,0000; 14,0000')).toBeNull();
    expect(screen.getByRole('button', {name: 'Podrobnosti podatkov'}).props.accessibilityState.expanded).toBe(false);
    await userEvent.press(screen.getByRole('button', {name: 'Podrobnosti podatkov'}));
    expect(screen.getByText('Napoved 1 · 46,0000; 14,0000')).toBeTruthy();
    expect(screen.getByText('Dnevne najvišje vrednosti: temperatura 8,0 °C; verjetnost padavin 30 %; veter 12 km/h')).toBeTruthy();
    expect(screen.getByText(/Priprava, ustvarjena z UI, je lahko napačna ali nepopolna/)).toBeTruthy();
    expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy(); expect(screen.getByText(/Vremenska napoved ni na voljo/)).toBeTruthy();
    expect(screen.getAllByTestId('marker')).toHaveLength(2);
    expect(screen.getByTestId('route-line').props.coordinates).toHaveLength(3);
  });
}

test('Step 5 Mistral provenance clears on preference and route edits without automatic regeneration', async () => {
  prepare.mockImplementationOnce(async (_url, input) => preparationResult(input, 'mistral'));
  await plannedScreen();
  expect(prepare).not.toHaveBeenCalled();
  await userEvent.press(aiButton());
  expect(screen.getByText('Priprava, ustvarjena z UI')).toBeTruthy();
  expect(screen.queryByText('Demonstracijska priprava')).toBeNull();
  await userEvent.press(screen.getByRole('radio', {name: 'Začetnik'}));
  expect(screen.queryByText('Priprava, ustvarjena z UI')).toBeNull();
  expect(screen.getByTestId('route-line')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '180');
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2026-11-13');
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Vir predlogov: Mistral/)).toBeNull();
});

test('Phone grounding: mocked Mistral response keeps daily maxima spatially labelled with its time limitation', async () => {
  prepare.mockImplementationOnce(async (_url, input) => {
    const result = preparationResult(input, 'mistral');
    result.context.weather = {status: 'available', samples: [
      {...input.hike.start, date: input.hike.date, temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12},
      {...input.hike.end, date: input.hike.date, temperatureC: 3, precipitationProbability: 70, windSpeedKmh: 5},
    ]};
    result.dto = PreparationDto.fromUnknown({...result.suggestions,
      weatherConsiderations: ['Preverite uradno napoved za izbrani datum.'],
      limitations: ['Vrednosti so dnevne najvišje napovedi; ne opisujejo vremena ob določeni uri pohoda.']});
    return result;
  });
  await plannedScreen(); await userEvent.press(aiButton());
  expect(screen.getByText('Vremenska napoved — dnevne najvišje vrednosti')).toBeTruthy();
  expect(screen.getByText('Najvišje vrednosti med napovedmi za izbrana mesta na poti:')).toBeTruthy();
  expect(screen.getByText('Temperatura 8,0 °C · verjetnost padavin 70 % · veter 12 km/h')).toBeTruthy();
  expect(screen.getByText('• Vrednosti so dnevne najvišje napovedi; ne opisujejo vremena ob določeni uri pohoda.')).toBeTruthy();
  await userEvent.press(screen.getByRole('button', {name: 'Podrobnosti podatkov'}));
  expect(screen.getByText('Napoved 1 · 46,0000; 14,0000')).toBeTruthy();
  expect(screen.getByText('Napoved 2 · 47,0000; 15,0000')).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti: temperatura 3,0 °C; verjetnost padavin 70 %; veter 5 km/h')).toBeTruthy();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(1);
});

for (const state of ['unavailable', 'empty', 'truncated'] as const) {
  test(`Phone grounding: mocked Mistral ${state} POIs retain the distinct factual notice`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => {
      const result = preparationResult(input, 'mistral');
      result.context.pointsOfInterest = state === 'truncated'
        ? {status: 'available', items: Array.from({length: 10}, (_, index) => ({id: `osm-node-${index + 1}`, name: `Točka ${index + 1}`, type: 'viewpoint'})), omittedCount: 2}
        : {status: state === 'unavailable' ? 'unavailable' : 'available', items: [], omittedCount: 0};
      result.noticeCodes = [state === 'unavailable' ? 'POIS_UNAVAILABLE' : state === 'empty' ? 'NO_POIS_FOUND' : 'POIS_TRUNCATED'];
      result.dto = PreparationDto.fromUnknown({...result.suggestions, poiSuggestions: [],
        limitations: [state === 'unavailable' ? 'Podatki o točkah ob poti niso na voljo.'
          : state === 'empty' ? 'Poizvedba ni našla ustreznih točk.' : 'Kontekst vključuje le del pridobljenih točk.']});
      return result;
    });
    await plannedScreen(); await userEvent.press(aiButton());
    const notices = ['Podatki o točkah ob poti niso na voljo.', 'V bližini poti ni bilo najdenih točk za pripravo.',
      'Priprava z UI upošteva 10 od 12 razpoložljivih točk.'];
    for (const [index, notice] of notices.entries()) {
      if (index === ['unavailable', 'empty', 'truncated'].indexOf(state)) expect(screen.getByText(notice)).toBeTruthy();
      else expect(screen.queryByText(notice)).toBeNull();
    }
    expect(screen.queryByText('Postanki ob poti — predlogi UI')).toBeNull();
    expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
    expect(prepare).toHaveBeenCalledTimes(1);
  });
}

for (const status of ['unavailable', 'available'] as const) {
  test(`007 T5/T9 empty optional lists omitted and ${status} notices remain separate from AI prose`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => {
      const result = preparationResult(input);
      result.context.weather = {status: 'unavailable', samples: []};
      result.context.pointsOfInterest = {status, items: [], omittedCount: 0};
      result.context.route.elevationGainMeters = null;
      result.noticeCodes = ['WEATHER_UNAVAILABLE', status === 'available' ? 'NO_POIS_FOUND' : 'POIS_UNAVAILABLE', 'ELEVATION_UNAVAILABLE'];
      result.dto = PreparationDto.fromUnknown({...result.suggestions, weatherConsiderations: [], poiSuggestions: [], warnings: []});
      return result;
    });
    await plannedScreen(); await userEvent.press(aiButton());
    expect(screen.queryByText('Vreme — predlogi UI')).toBeNull();
    expect(screen.queryByText('Postanki ob poti — predlogi UI')).toBeNull(); expect(screen.queryByText('Opozorila UI')).toBeNull();
    expect(screen.getByText('Vremenska napoved ni na voljo; vremensko prilagojenih predlogov ni.')).toBeTruthy();
    expect(screen.getByText(status === 'available' ? 'V bližini poti ni bilo najdenih točk za pripravo.' : 'Podatki o točkah ob poti niso na voljo.')).toBeTruthy();
    expect(screen.getByText('Podatek o višinskem vzponu ni na voljo.')).toBeTruthy();
  });
}

test('007 T9 truncated context lists all ten names and the actual omitted count', async () => {
  prepare.mockImplementationOnce(async (_url, input) => {
    const result = preparationResult(input);
    result.context.pointsOfInterest = {status: 'available', items: Array.from({length: 10}, (_, index) => ({id: `osm-node-${index + 1}`, name: `Testna točka ${index + 1}`, type: 'viewpoint'})), omittedCount: 2};
    result.noticeCodes = ['POIS_TRUNCATED'];
    result.dto = PreparationDto.fromUnknown({...result.suggestions, poiSuggestions: []});
    return result;
  });
  await plannedScreen(); await userEvent.press(aiButton());
  expect(screen.getByText('Priprava z UI upošteva 10 od 12 razpoložljivih točk.')).toBeTruthy();
  await userEvent.press(screen.getByRole('button', {name: 'Podrobnosti podatkov'}));
  expect(screen.getByText('Testna točka 10 · razgledna točka')).toBeTruthy();
});

test('007 T9 failure and explicit retry preserve preferences, original forecast, POIs and map interactions', async () => {
  const enriched = {...plan, weather: {status: 'available' as const, samples: [{latitude: 46, longitude: 14, date: '2026-11-12', temperatureC: 10, precipitationProbability: 20, windSpeedKmh: 5}]},
    pointsOfInterest: {status: 'available' as const, items: [{id: 'osm-node-456', name: 'Prvotna koča', type: 'mountain_hut' as const, latitude: 46.1, longitude: 14.1}]}};
  request.mockResolvedValueOnce(enriched);
  prepare.mockRejectedValueOnce(new PreparationClientError('Priprava trenutno ni na voljo. Načrt ostaja prikazan; poskusite pozneje.'))
    .mockImplementationOnce(async (_url, input) => preparationResult(input));
  await mountReady(); await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  await userEvent.press(screen.getByRole('radio', {name: 'Izkušen pohodnik'}));
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '90');
  await userEvent.press(aiButton());
  expect(screen.getByRole('alert')).toHaveTextContent(/Priprava trenutno ni na voljo/);
  expect(screen.getByLabelText('Razpoložljivi čas v minutah')).toHaveDisplayValue('90');
  expect(screen.getByRole('radio', {name: 'Izkušen pohodnik'})).toBeSelected();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti napovedi'}));
  expect(screen.getByText(/Temperatura 10,0 °C · verjetnost padavin 20 % · veter 5 km\/h/)).toBeTruthy();
  expect(screen.getByText('Prvotna koča')).toBeTruthy();
  expect(screen.getByText('Planinska koča')).toBeTruthy();
  expect(screen.getAllByTestId('marker')).toHaveLength(3);
  fit.mockClear(); await userEvent.press(screen.getByRole('button', {name: 'Prikaži celotno pot'})); expect(fit).toHaveBeenCalledTimes(1);
  expect(prepare).toHaveBeenCalledTimes(1);
  await userEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  expect(screen.queryByRole('alert')).toBeNull(); expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(prepare.mock.calls[1]![1].requestId).not.toBe(prepare.mock.calls[0]![1].requestId);
});

for (const edit of ['experience', 'time', 'date', 'start', 'end', 'replan'] as const) {
  for (const completion of ['resolve', 'reject'] as const) {
    test(`007 T10 ${edit} invalidates late ${completion}, aborts A and leaves newer B loading untouched`, async () => {
      const first = pendingPreparation(); const second = pendingPreparation();
      prepare.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      await plannedScreen(); await userEvent.press(aiButton());
      const original = prepare.mock.calls[0]!;
      if (edit === 'experience') {
        await userEvent.press(screen.getByRole('radio', {name: 'Redni pohodnik'}));
        await userEvent.press(screen.getByRole('radio', {name: 'Brez izbire'}));
      } else if (edit === 'time') {
        await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '60');
        await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '');
      } else if (edit === 'date') {
        const date = screen.getByLabelText('Datum pohoda (LLLL-MM-DD)').props.value;
        await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2028-02-29');
        await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), date);
      } else if (edit === 'start' || edit === 'end') {
        await userEvent.press(screen.getByRole('button', {name: edit === 'start' ? 'Izberi izhodišče' : 'Izbiranje cilja'}));
        await fireEvent(screen.getByTestId('native-map'), 'press', {nativeEvent: {coordinate: {latitude: 48, longitude: 16}}});
      }
      if (['date', 'start', 'end', 'replan'].includes(edit)) {
        if (edit !== 'replan') expect(aiButton()).toBeDisabled();
        request.mockResolvedValueOnce({...plan, route: {...plan.route, distanceMeters: 9000}});
        await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
        expect(screen.getByLabelText('Razdalja: 9,0 km')).toBeTruthy();
      } else expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
      expect(original[2]?.aborted).toBe(true);
      await userEvent.press(aiButton());
      await act(async () => completion === 'resolve' ? first.resolve(preparationResult(original[1])) : first.reject(new Error('Obsolete failure')));
      expect(screen.queryByText('Demonstracijska priprava')).toBeNull(); expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByLabelText('Priprava priporočil poteka')).toBeTruthy();
      expect(screen.getByRole('button', {name: 'Pripravljam predloge…'})).toBeDisabled();
      await act(async () => second.resolve(preparationResult(prepare.mock.calls[1]![1])));
      expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
    });
  }
}

test('007 T10 late A after B success and unmount cannot replace current suggestions', async () => {
  const first = pendingPreparation(); const third = pendingPreparation();
  prepare.mockReturnValueOnce(first.promise).mockImplementationOnce(async (_url, input) => {
    const result = preparationResult(input); result.dto = PreparationDto.fromUnknown({...result.suggestions, summary: 'Novejši predlog.'}); return result;
  }).mockReturnValueOnce(third.promise);
  await plannedScreen(); await userEvent.press(aiButton());
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '60');
  await userEvent.press(aiButton()); expect(screen.getByText('Novejši predlog.')).toBeTruthy();
  await act(async () => first.resolve(preparationResult(prepare.mock.calls[0]![1])));
  expect(screen.queryByText('Pripravite se na pohod in odmore.')).toBeNull();
  await userEvent.press(aiButton()); expect(screen.queryByText('Novejši predlog.')).toBeNull();
  const signal = prepare.mock.calls[2]![2];
  await screen.unmount(); expect(signal?.aborted).toBe(true);
  await act(async () => third.reject(new Error('Late unmount failure')));
});

test('007 T9 cooldown disables manual retry then enables it without automatic generation', async () => {
  jest.useFakeTimers();
  try {
    prepare.mockRejectedValueOnce(new PreparationClientError('Dosežena je omejitev zahtev.', 2));
    request.mockResolvedValueOnce(plan); await mountReady();
    await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
    await fireEvent.press(aiButton());
    expect(screen.getByRole('button', {name: 'Poskusi znova'})).toBeDisabled();
    expect(screen.getByText('Ponovni poskus čez 2 s.')).toBeTruthy();
    await act(async () => {jest.advanceTimersByTime(2000);});
    expect(screen.getByRole('button', {name: 'Poskusi znova'})).toBeEnabled(); expect(prepare).toHaveBeenCalledTimes(1);
  } finally {jest.useRealTimers();}
});

for (const edit of ['experience', 'time', 'replan failure'] as const) {
  test(`007 T10 completed preparation clears immediately on ${edit}`, async () => {
    prepare.mockImplementationOnce(async (_url, input) => preparationResult(input));
    await plannedScreen(); await userEvent.press(aiButton());
    expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
    if (edit === 'experience') await userEvent.press(screen.getByRole('radio', {name: 'Začetnik'}));
    else if (edit === 'time') await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '1440');
    else {
      request.mockRejectedValueOnce(new Error('Planning failed'));
      await userEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
      expect(aiButton()).toBeDisabled(); expect(screen.getByRole('alert')).toHaveTextContent('Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.');
    }
    expect(screen.queryByText('Demonstracijska priprava')).toBeNull(); expect(prepare).toHaveBeenCalledTimes(1);
    if (edit !== 'replan failure') expect(screen.getByTestId('route-line')).toBeTruthy();
  });
}

test('007 T9 timeout message permits explicit retry and keeps the plan', async () => {
  prepare.mockRejectedValueOnce(new PreparationClientError('Priprava je trajala predolgo. Poskusite znova.'))
    .mockImplementationOnce(async (_url, input) => preparationResult(input));
  await plannedScreen(); await userEvent.press(aiButton());
  expect(screen.getByRole('alert')).toHaveTextContent('Priprava je trajala predolgo. Poskusite znova.');
  expect(screen.getByTestId('route-line')).toBeTruthy(); expect(prepare).toHaveBeenCalledTimes(1);
  await userEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  expect(screen.getByText('Demonstracijska priprava')).toBeTruthy();
});

test('007 T10 late rejection after newer success cannot replace that result or offer retry', async () => {
  const first = pendingPreparation();
  prepare.mockReturnValueOnce(first.promise).mockImplementationOnce(async (_url, input) => preparationResult(input));
  await plannedScreen(); await userEvent.press(aiButton());
  await userEvent.press(screen.getByRole('radio', {name: 'Redni pohodnik'}));
  await userEvent.press(aiButton());
  await act(async () => first.reject(new Error('Old failure')));
  expect(screen.getByText('Demonstracijska priprava')).toBeTruthy(); expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Poskusi znova'})).toBeNull();
});

test('007 device feedback: compact localized facts, result sections and reversible details preserve notices and source data', async () => {
  let result!: PreparationResult;
  prepare.mockImplementationOnce(async (_url, input) => {
    result = preparationResult(input);
    result.context.route = {distanceMeters: 9876.543210987, durationSeconds: 6789.123456789, elevationGainMeters: 1234.56789};
    result.context.weather = {status: 'available', samples: [
      {...input.hike.start, latitude: 46.123456789, longitude: 14.987654321, date: input.hike.date, temperatureC: -2.567891, precipitationProbability: 30.123456789, windSpeedKmh: 12.987654321},
      {...input.hike.end, date: input.hike.date, temperatureC: 8.123456789, precipitationProbability: 48.987654321, windSpeedKmh: 20.123456789},
    ]};
    return result;
  });
  await plannedScreen(); await userEvent.press(aiButton());
  for (const title of ['Povzetek', 'Priporočena oprema', 'Nasveti za pripravo', 'Vreme — predlogi UI', 'Opozorila UI', 'Omejitve predlogov UI', 'Podatki za pripravo']) {
    expect(screen.getByRole('header', {name: title})).toBeTruthy();
  }
  const preparationFacts = within(screen.getByRole('header', {name: 'Podatki za pripravo'}).parent!);
  for (const value of ['9,9 km', '1 h 53 min', '1.235 m', 'Temperatura 8,1 °C · verjetnost padavin 49 % · veter 20 km/h']) expect(preparationFacts.getByText(value)).toBeTruthy();
  expect(screen.getByText('Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.')).toBeTruthy();
  expect(screen.getByText(/Podatki o točkah ne potrjujejo dostopa/)).toBeTruthy();
  expect(screen.getByText(/Priprava, ustvarjena z UI, je lahko napačna ali nepopolna/)).toBeTruthy();
  expect(screen.queryByText(/Napoved 1 ·/)).toBeNull();
  await userEvent.press(screen.getByRole('button', {name: 'Podrobnosti podatkov'}));
  expect(screen.getByRole('button', {name: 'Podrobnosti podatkov'}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('Napoved 1 · 46,1235; 14,9877')).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti: temperatura −2,6 °C; verjetnost padavin 30 %; veter 13 km/h')).toBeTruthy();
  expect(screen.getByText('Napoved 2 · 47,0000; 15,0000')).toBeTruthy();
  expect(screen.queryByText(/123456789/)).toBeNull();
  expect(result.context.route.durationSeconds).toBe(6789.123456789);
  expect(result.context.weather.samples[0]!.temperatureC).toBe(-2.567891);
  await userEvent.press(screen.getByRole('button', {name: 'Podrobnosti podatkov'}));
  expect(screen.queryByText(/Napoved 1 ·/)).toBeNull();
  expect(screen.getByText('Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.')).toBeTruthy();
  expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy(); expect(prepare).toHaveBeenCalledTimes(1);
});

for (const source of ['mock', 'mistral'] as const) {
  for (const [available, expected] of [
    [70, 'Na voljo: 1 h 10 min. Predvidena hoja: 2 h 10 min. Manjka 1 h 0 min. Izberite krajšo pot ali si zagotovite več časa.'],
    [130, 'Na voljo: 2 h 10 min. Predvidena hoja: 2 h 10 min. Za odmore in morebitne zamude ni časovne rezerve. Izberite krajšo pot ali si zagotovite več časa.'],
    [160, 'Na voljo: 2 h 40 min. Predvidena hoja: 2 h 10 min. Časovna rezerva: 30 min. Upoštevajte še odmore in morebitne zamude.'],
    [null, 'Razpoložljivi čas ni določen. Predvidenemu času hoje dodajte čas za odmore.'],
  ] as const) {
    test(`007 final feedback: independent factual comparison for ${source} fixture and ${available ?? 'unspecified'} minutes`, async () => {
      prepare.mockImplementationOnce(async (_url, input) => {
        const result = preparationResult(input, source);
        result.context.route.durationSeconds = 7800;
        return result;
      });
      await plannedScreen();
      if (available !== null) await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), String(available));
      await userEvent.press(aiButton());
      expect(screen.getByText('Čas za pohod — primerjava podatkov')).toBeTruthy();
      expect(screen.getByText(expected)).toBeTruthy();
      expect(screen.getByLabelText('Razdalja: 4,3 km')).toBeTruthy();
      expect(screen.getByLabelText('Predvidena hoja: 1 h 53 min')).toBeTruthy();
      expect(screen.getByTestId('route-line')).toBeTruthy();
      expect(prepare).toHaveBeenCalledTimes(1);
    });
  }
}

test('Phase 1 P1-B: endpoint buttons expose selection, wrap without truncation and have accessible touch targets', async () => {
  await render(<App />);
  const start = screen.getByRole('button', {name: 'Izbiranje izhodišča'});
  expect(start.props.accessibilityState.selected).toBe(true);
  expect(start).toHaveStyle({minHeight: 48, minWidth: 48});
  expect(screen.getByRole('button', {name: 'Izberi cilj'}).props.accessibilityState.selected).toBe(false);
  expect(screen.getByRole('button', {name: 'Načrtuj pot'})).toBeDisabled();
  const title = screen.getByRole('header', {name: 'Načrtuj svoj naslednji pohod'});
  expect(title.props.numberOfLines).toBeUndefined();
  expect(title.props.allowFontScaling).not.toBe(false);
  await fireEvent.press(screen.getByRole('button', {name: 'Izberi cilj'}));
  expect(screen.getByRole('button', {name: 'Izbiranje cilja'}).props.accessibilityState.selected).toBe(true);
  expect(screen.getByRole('button', {name: 'Izberi izhodišče'}).props.accessibilityState.selected).toBe(false);
  expect(screen.getByText('Dotakni se zemljevida in izberi cilj.')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
});

test('Phase 1 P1-A: unexpected screen failures cannot expose technical messages', async () => {
  request.mockRejectedValueOnce(new Error('private server detail EXPO_PUBLIC_API_URL'));
  await mountReady();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  expect(screen.getByRole('alert')).toHaveTextContent('Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.');
  expect(screen.queryByText(/private server detail/)).toBeNull();
  expect(screen.getByText('Izhodišče: 46,00000; 14,00000')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Načrtuj pot'})).toBeEnabled();
});

test('Phase 1 P1-D: all spatial daily forecasts, source names and safety notices remain visible', async () => {
  const enriched: HikePlanResponse = {...plan,
    weather: {status: 'available', samples: [
      {latitude: 46, longitude: 14, date: '2026-11-10', temperatureC: -2.5, precipitationProbability: 0, windSpeedKmh: 0},
      {latitude: 46.4, longitude: 14.2, date: '2026-11-10', temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12},
      {latitude: 47, longitude: 15, date: '2026-11-10', temperatureC: 3.2, precipitationProbability: 70, windSpeedKmh: 25},
    ]}, pointsOfInterest: {status: 'available', items: [
      {id: 'hut', name: 'Koča pri Triglavskih jezerih', type: 'mountain_hut', latitude: 46.4, longitude: 14.2},
    ]},
  };
  request.mockResolvedValueOnce(enriched);
  await mountReady();
  await fireEvent.press(screen.getByRole('button', {name: 'Načrtuj pot'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti napovedi'}));
  expect(screen.getByText('2026-11-10 · 46,0000; 14,0000')).toBeTruthy();
  expect(screen.getByText('2026-11-10 · 46,4000; 14,2000')).toBeTruthy();
  expect(screen.getByText('2026-11-10 · 47,0000; 15,0000')).toBeTruthy();
  expect(screen.getByText('Temperatura −2,5 °C · verjetnost padavin 0 % · veter 0 km/h')).toBeTruthy();
  expect(screen.getByText('Temperatura 8,0 °C · verjetnost padavin 30 % · veter 12 km/h')).toBeTruthy();
  expect(screen.getByText('Temperatura 3,2 °C · verjetnost padavin 70 % · veter 25 km/h')).toBeTruthy();
  expect(screen.getByText('Koča pri Triglavskih jezerih')).toBeTruthy();
  expect(screen.getByText('Planinska koča')).toBeTruthy();
  expect(screen.getByText(/Oznake vode ne potrjujejo njene varnosti za pitje/)).toBeTruthy();
  expect(screen.getByText('Načrt je informativen. Pred odhodom preveri stanje poti in lokalne razmere.')).toBeTruthy();
  expect(screen.getByRole('link')).toHaveTextContent('Izračun poti: © openrouteservice.org by HeiGIT | Podatki zemljevida © OpenStreetMap contributors');
  expect(prepare).not.toHaveBeenCalled();
});

test('Phase 2A: three compact daily cards preserve values, disclosures toggle and reset without AI requests', async () => {
  request.mockResolvedValueOnce({...plan, route: {...plan.route, elevationGainMeters: 0}, weather: {status: 'available', samples: [
    {latitude:46,longitude:14,date:'2026-11-10',temperatureC:-2.5,precipitationProbability:0,windSpeedKmh:0},
    {latitude:46.4,longitude:14.2,date:'2026-11-10',temperatureC:8,precipitationProbability:30,windSpeedKmh:12},
    {latitude:47,longitude:15,date:'2026-11-10',temperatureC:3.2,precipitationProbability:70,windSpeedKmh:25},
  ]}});
  await mountReady(); await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Vzpon: 0 m')).toBeTruthy();
  expect(screen.getByText('Dnevne najvišje vrednosti na lokacijah ob poti. Ne opisujejo vremena ob uri prihoda.')).toBeTruthy();
  for (const [index, title, temperature, rain, wind] of [
    [0,'Začetek poti','−2,5 °C','Padavine 0 %','Veter 0 km/h'],
    [1,'Sredina poti','8,0 °C','Padavine 30 %','Veter 12 km/h'],
    [2,'Konec poti','3,2 °C','Padavine 70 %','Veter 25 km/h'],
  ] as const) {
    const card = within(screen.getByTestId(`route-weather-${index}`));
    for (const value of [title, temperature, rain, wind, '2026-11-10']) expect(card.getByText(value)).toBeTruthy();
    expect(card.getByText(temperature).props.allowFontScaling).not.toBe(false);
    expect(card.getByText(temperature).props.numberOfLines).toBeUndefined();
  }
  expect(screen.queryByText('2026-11-10 · 46,4000; 14,2000')).toBeNull();
  const toggle = screen.getByRole('button', {name:'Podrobnosti napovedi'});
  expect(toggle.props.accessibilityState.expanded).toBe(false);
  expect(toggle).toHaveStyle({minHeight:48,minWidth:48});
  await fireEvent.press(toggle);
  expect(screen.getByRole('button', {name:'Skrij podrobnosti napovedi'}).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('2026-11-10 · 46,4000; 14,2000')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name:'Skrij podrobnosti napovedi'}));
  expect(screen.queryByText('2026-11-10 · 46,4000; 14,2000')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti napovedi'}));
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'), '2026-11-11');
  expect(screen.queryByTestId('route-weather-0')).toBeNull();
  expect(screen.queryByText('2026-11-10 · 46,4000; 14,2000')).toBeNull();
  expect(prepare).not.toHaveBeenCalled();
});

test('Phase 2A: deduplicated endpoint forecasts do not invent midpoint data and POIs stay independently available', async () => {
  request.mockResolvedValueOnce({...plan,weather:{status:'available',samples:[
    {latitude:46,longitude:14,date:'2026-11-10',temperatureC:8,precipitationProbability:30,windSpeedKmh:12},
    {latitude:47,longitude:15,date:'2026-11-10',temperatureC:5,precipitationProbability:70,windSpeedKmh:25},
  ]},pointsOfInterest:{status:'available',items:[]}});
  await mountReady(); await fireEvent.press(screen.getByRole('button', {name:'Načrtuj pot'}));
  expect(within(screen.getByTestId('route-weather-1')).getByText('Za to lokacijo ni ločenega vzorca napovedi.')).toBeTruthy();
  expect(within(screen.getByTestId('route-weather-2')).getByText('5,0 °C')).toBeTruthy();
  expect(screen.getByText('V bližini poti ni bilo najdenih točk.')).toBeTruthy();
  expect(screen.queryByText('Podatki o točkah ob poti niso na voljo. Načrt poti ostaja prikazan.')).toBeNull();
  expect(screen.getByTestId('route-line')).toBeTruthy();
});

for (const [width, fontScale, basis] of [[390, 1, 96], [320, 1, '100%'], [430, 2, '100%']] as const) {
  test(`Phase 2A: result cards adapt to width ${width} and font scale ${fontScale}`, async () => {
    const original = {window: ReactNative.Dimensions.get('window'), screen: ReactNative.Dimensions.get('screen')};
    const dimensions = {width, height:844, scale:3, fontScale};
    await act(async () => ReactNative.Dimensions.set({window: dimensions, screen: dimensions}));
    try {
      await render(<HikingResults plan={{...plan, weather:{status:'available',samples:[]}, pointsOfInterest:{status:'available',items:[
        {id:'long',name:'Koča z zelo dolgim imenom ob planinski poti',type:'mountain_hut',latitude:46,longitude:14},
      ]}}} />);
      expect(screen.getByTestId('route-weather-0')).toHaveStyle({flexBasis:basis});
      const name = screen.getByText('Koča z zelo dolgim imenom ob planinski poti');
      expect(name.props.numberOfLines).toBeUndefined();
      expect(name.props.allowFontScaling).not.toBe(false);
      expect(screen.getByLabelText('Razdalja: 4,3 km')).toHaveStyle({flexBasis:basis === 96 ? 80 : '100%'});
      expect(name.parent).toHaveStyle({flexBasis:basis === 96 ? 140 : '100%'});
    } finally { await act(async () => ReactNative.Dimensions.set(original)); }
  });
}
