jest.mock('../src/auth/AuthProvider', () => ({
  AuthProvider: ({children}: any) => children,
  useAuth: () => ({user: {uid:'regression-user', providerData:[]}, initializing:false}),
}));
jest.mock('../src/favorite-storage', () => {
 const actual = jest.requireActual<typeof import('../src/favorite-storage')>('../src/favorite-storage');
 return {...actual, accountFavoriteStorage: () => actual.favoriteStorage};
});
import React from 'react';
import { jest, test, expect, beforeEach, afterEach } from '@jest/globals';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { File, Paths } from 'expo-file-system';
import { homeRoutes } from '@walkie/shared';
import { AppState } from 'react-native';
import { Code, ConnectError } from '@connectrpc/connect';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import App from '../App';
import { remoteCatalogue } from '../src/catalogue/remote';
import { resolveRouteDetails } from '../src/route-details';
import { RemoteRouteDetails } from '../src/catalogue/RemoteRouteDetails';
import { FavoritesProvider } from '../src/FavoritesProvider';

jest.mock('react-native-maps', () => {
  const React = require('react'); const {View} = require('react-native');
  return {__esModule:true, default:React.forwardRef((props:object, ref:unknown) => {
    React.useImperativeHandle(ref, () => ({fitToCoordinates:jest.fn()}));
    return React.createElement(View, props);
  }), Marker:View, Polyline:View};
});
jest.mock('expo/fetch', () => ({fetch:jest.fn()}));
jest.mock('../src/catalogue/remote', () => ({
  ...jest.requireActual<typeof import('../src/catalogue/remote')>('../src/catalogue/remote'), remoteCatalogue:jest.fn(),
}));
const list = jest.fn<ReturnType<typeof remoteCatalogue>['list']>();
const search = jest.fn<ReturnType<typeof remoteCatalogue>['search']>();
const details = jest.fn<ReturnType<typeof remoteCatalogue>['details']>();
const stream = jest.fn<ReturnType<typeof remoteCatalogue>['stream']>();
beforeEach(() => {
  const file = new File(Paths.document, 'walkie-favorites-v1.json'); if (file.exists) file.delete();
  jest.spyOn(AppState,'addEventListener').mockReturnValue({remove:jest.fn()});
  jest.mocked(remoteCatalogue).mockReturnValue({list, search, details, stream});
  list.mockResolvedValue([...homeRoutes]); search.mockResolvedValue([homeRoutes[1]!]);
  details.mockImplementation(async id => resolveRouteDetails(id)!);
  stream.mockImplementation(async function* () {yield* homeRoutes;});
});
afterEach(async () => {await cleanup(); jest.restoreAllMocks(); jest.resetAllMocks();});
async function openCatalogue() {
  await fireEvent.press(screen.getAllByRole('button', {name:/^Prikaži vse:/})[0]!);
  await fireEvent.press(screen.getByRole('button',{name:'Poti s spleta'}));
}
async function press(name:string) {await fireEvent.press(screen.getByRole('button',{name}));}
function deferred<T>() {let resolve!: (value:T) => void; const promise = new Promise<T>(done => {resolve=done;}); return {promise,resolve};}

test('M3C all user actions use the four adapters; remote Details/favorites/back and bundled browsing preserve identity', async () => {
  await render(<App />); expect(remoteCatalogue).not.toHaveBeenCalled();
  await openCatalogue(); expect(remoteCatalogue).not.toHaveBeenCalled();
  await press('Naloži poti');
  await waitFor(() => expect(screen.getAllByRole('button',{name:/^Podrobnosti:/})).toHaveLength(4));
  expect(list).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(screen.getByLabelText('Išči poti na spletu'),'Storžič');
  expect(search).not.toHaveBeenCalled();
  await press('Išči');
  await waitFor(() => expect(search).toHaveBeenCalledWith('Storžič',expect.any(AbortSignal)));
  await press('Podrobnosti: Storžič');
  await waitFor(() => expect(screen.getByTestId('route-details-scroll')).toBeTruthy());
  expect(details).toHaveBeenCalledWith('storzic',expect.any(AbortSignal));
  // F6: the verified trail is bundled and resolved by id; the server catalogue contract is unchanged.
  expect(screen.getByTestId('published-geometry-verified')).toBeTruthy();
  await press('Dodaj med priljubljene: Storžič');
  await waitFor(() => expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeTruthy());
  await press('Nazaj na prejšnji zaslon');
  expect(screen.getByLabelText('Išči poti na spletu')).toHaveDisplayValue('Storžič');
  expect(details).toHaveBeenCalledTimes(1); expect(search).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(screen.getByLabelText('Išči poti na spletu'),'');
  await press('Prikazuj sproti');
  await waitFor(() => expect(screen.getByText('Nalaganje je končano.')).toBeTruthy());
  expect(stream).toHaveBeenCalledWith('',expect.any(AbortSignal));
  expect(screen.getByText('4 prejetih poti')).toBeTruthy();
  await press('Nazaj na shranjene poti');
  await press('Podrobnosti: Ojstrica');
  expect(screen.getByTestId('route-details-scroll')).toBeTruthy();
  expect(details).toHaveBeenCalledTimes(1); // Local Details do not silently fetch.
});

test('M3C rapid edits cancel obsolete search, duplicate taps are ignored, empty state and query bounds', async () => {
  const old = deferred<Awaited<ReturnType<typeof search>>>(); search.mockReturnValueOnce(old.promise).mockResolvedValueOnce([]);
  await render(<App />); await openCatalogue();
  await fireEvent.changeText(screen.getByLabelText('Išči poti na spletu'),'storzic');
  await press('Išči'); await press('Išči'); expect(search).toHaveBeenCalledTimes(1);
  const signal = search.mock.calls[0]![1];
  await fireEvent.changeText(screen.getByLabelText('Išči poti na spletu'),'no-match');
  expect(signal.aborted).toBe(true);
  await press('Išči');
  await waitFor(() => expect(screen.getByText('Ni zadetkov. Poskusi drug iskalni izraz.')).toBeTruthy());
  await act(async () => {old.resolve([...homeRoutes]);});
  expect(screen.queryByRole('button',{name:'Podrobnosti: Storžič'})).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Išči poti na spletu'),'x'.repeat(201));
  expect(screen.getByRole('button',{name:'Išči'})).toBeDisabled();
  expect(search).toHaveBeenCalledTimes(2);
});

test('M3C genuine per-message processing, cancellation, stale rejection, partial error and retry', async () => {
  const gate = deferred<void>(); let signal!:AbortSignal;
  stream.mockImplementationOnce(async function* (_query, inputSignal) {
    signal=inputSignal; yield homeRoutes[0]!; await gate.promise; yield homeRoutes[1]!;
  }).mockImplementationOnce(async function* () {yield homeRoutes[0]!; throw Error('network disconnected');});
  await render(<App />); await openCatalogue(); await press('Prikazuj sproti');
  await waitFor(() => expect(screen.getByText('1 prejetih poti')).toBeTruthy());
  expect(screen.getByText('Prejemam poti sproti…')).toBeTruthy();
  await press('Prekliči nalaganje'); expect(signal.aborted).toBe(true);
  await act(async () => {gate.resolve();});
  expect(screen.getByText('1 prejetih poti')).toBeTruthy();
  await press('Poskusi znova');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Spletnih podatkov ni mogoče pridobiti. Preveri povezavo in poskusi znova. Prejete poti so lahko nepopolne.'));
  expect(screen.getByText('1 prejetih poti')).toBeTruthy();
  await press('Poskusi znova');
  await waitFor(() => expect(screen.getByText('4 prejetih poti')).toBeTruthy());
  expect(screen.getByText('Nalaganje je končano.')).toBeTruthy();
});

test('M3C network failure offers bundled routes and leaves Planner inputs intact', async () => {
  list.mockRejectedValue(Error('offline'));
  await render(<App />);
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
  await fireEvent.changeText(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)'),'2028-02-29');
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await openCatalogue(); await press('Naloži poti');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Spletnih podatkov ni mogoče pridobiti. Preveri povezavo in poskusi znova. Prejete poti so lahko nepopolne.'));
  expect(screen.queryByRole('button',{name:'Podrobnosti: Storžič'})).toBeNull();
  await press('Nazaj na shranjene poti');
  expect(screen.getAllByRole('button',{name:/^Podrobnosti:/})).toHaveLength(4);
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
  expect(screen.getByLabelText('Datum pohoda (LLLL-MM-DD)')).toHaveDisplayValue('2028-02-29');
});

test('M3C remote Details handles unknown/invalid data, retry, explicit bundled fallback, and selection races', async () => {
  details.mockRejectedValueOnce(new ConnectError('not found',Code.NotFound));
  function SafeArea({children}:{children:React.ReactNode}) {return <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:390,height:844},insets:{top:0,left:0,right:0,bottom:0}}}>{children}</SafeAreaProvider>;}
  const callbacks={onBack:jest.fn(),onOpenPlanner:jest.fn(),onPrepare:jest.fn()};
  const mounted = await render(<FavoritesProvider><RemoteRouteDetails onView3D={jest.fn()} routeId="storzic" associated={null} {...callbacks} /></FavoritesProvider>, {wrapper:SafeArea});
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Te poti ni v spletnem katalogu.'));
  await press('Poskusi znova');
  await waitFor(() => expect(screen.getByTestId('route-details-scroll')).toBeTruthy());
  const gate=deferred<Awaited<ReturnType<typeof details>>>(); details.mockReturnValueOnce(gate.promise);
  await mounted.rerender(<FavoritesProvider><RemoteRouteDetails onView3D={jest.fn()} routeId="ojstrica" associated={null} {...callbacks} /></FavoritesProvider>);
  const signal=details.mock.calls[2]![1];
  await press('Odpri shranjeni opis'); expect(signal.aborted).toBe(true);
  await act(async () => {gate.resolve(resolveRouteDetails('storzic')!);});
  expect(screen.getByRole('header',{name:'Ojstrica'})).toBeTruthy();
  expect(screen.getByText('Prikazan je shranjeni opis poti.')).toBeTruthy();
});

test('M3C leaving catalogue and backgrounding abort pending work; old callbacks cannot replace results', async () => {
  const pending=deferred<Awaited<ReturnType<typeof list>>>(); list.mockReturnValueOnce(pending.promise);
  await render(<App />); await openCatalogue(); await press('Naloži poti');
  const signal=list.mock.calls[0]![0];
  await fireEvent.press(screen.getByRole('tab',{name:'Načrtuj pot'}));
  expect(signal.aborted).toBe(true);
  await act(async () => {pending.resolve([...homeRoutes]);});
  await fireEvent.press(screen.getByRole('tab',{name:'Domov'}));
  await press('Poti s spleta');
  expect(screen.getByText('0 prejetih poti')).toBeTruthy();
  const next=deferred<Awaited<ReturnType<typeof list>>>(); list.mockReturnValueOnce(next.promise);
  await press('Naloži poti');
  const subscriptions=jest.mocked(AppState.addEventListener).mock.calls;
  const change=subscriptions.findLast(([event]) => event === 'change')![1];
  await act(async () => {change('background');});
  expect(list.mock.calls[1]![0].aborted).toBe(true);
  await cleanup();
  await act(async () => {next.resolve([...homeRoutes]);});
});

test('M3C remote Details rejects invalid IDs and ignores an obsolete selection on a new route', async () => {
  function SafeArea({children}:{children:React.ReactNode}) {return <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:390,height:844},insets:{top:0,left:0,right:0,bottom:0}}}>{children}</SafeAreaProvider>;}
  const props={associated:null,onBack:jest.fn(),onOpenPlanner:jest.fn(),onPrepare:jest.fn()};
  details.mockRejectedValueOnce(new ConnectError('invalid',Code.InvalidArgument));
  const mounted=await render(<FavoritesProvider><RemoteRouteDetails onView3D={jest.fn()} {...props} routeId="../invalid" /></FavoritesProvider>,{wrapper:SafeArea});
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Preveri iskalni izraz ali izbrano pot.'));
  const gate=deferred<Awaited<ReturnType<typeof details>>>(); details.mockReturnValueOnce(gate.promise);
  await mounted.rerender(<FavoritesProvider><RemoteRouteDetails onView3D={jest.fn()} {...props} routeId="storzic" /></FavoritesProvider>);
  const signal=details.mock.calls[1]![1];
  await mounted.rerender(<FavoritesProvider><RemoteRouteDetails onView3D={jest.fn()} {...props} routeId="ojstrica" /></FavoritesProvider>);
  await waitFor(() => expect(screen.getByRole('header',{name:'Ojstrica'})).toBeTruthy());
  expect(signal.aborted).toBe(true);
  await act(async () => {gate.resolve(resolveRouteDetails('storzic')!);});
  expect(screen.queryByRole('header',{name:'Storžič'})).toBeNull();
});
