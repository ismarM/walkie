import React from 'react';
import { jest, test, expect, afterEach, beforeEach } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react-native';
import { homeRoutes } from '@walkie/shared';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { CatalogueScreen } from '../src/catalogue/CatalogueScreen';
import { remoteCatalogue } from '../src/catalogue/remote';
// Original feasibility-panel regressions now exercise the ordinary catalogue UI.
// Only the network/native boundaries are mocked; lifecycle and rendering stay real.
jest.mock('expo/fetch', () => ({fetch: jest.fn()}));
jest.mock('../src/catalogue/remote', () => ({
  ...jest.requireActual<typeof import('../src/catalogue/remote')>('../src/catalogue/remote'), remoteCatalogue: jest.fn(),
}));
beforeEach(() => {jest.spyOn(AppState, 'addEventListener').mockReturnValue({remove: jest.fn()});});
afterEach(async () => {await cleanup(); jest.restoreAllMocks(); jest.resetAllMocks();});
async function mount() {
  await render(<SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:390,height:844},insets:{top:0,left:0,right:0,bottom:0}}}>
    <FavoritesProvider><CatalogueScreen active onBack={jest.fn()} onSelect={jest.fn()} /></FavoritesProvider>
  </SafeAreaProvider>);
}
const unused = {
  search: jest.fn<ReturnType<typeof remoteCatalogue>['search']>(),
  details: jest.fn<ReturnType<typeof remoteCatalogue>['details']>(),
};

test('catalogue regression: appends before completion, cancels, ignores stale data and retries unary', async () => {
  let release!: () => void;
  const blocked = new Promise<void>(resolve => {release = resolve;});
  let signal: AbortSignal | undefined;
  const list = jest.fn<ReturnType<typeof remoteCatalogue>['list']>().mockResolvedValue([...homeRoutes]);
  jest.mocked(remoteCatalogue).mockReturnValue({...unused, list, async *stream(_query, requestSignal) {
    signal = requestSignal; yield homeRoutes[0]!;
    await blocked; yield homeRoutes[1]!;
  }});
  await mount();
  expect(remoteCatalogue).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button',{name:'Prikazuj sproti'}));
  await waitFor(() => expect(screen.getByText('1 prejetih poti')).toBeTruthy());
  expect(screen.getByText('Prejemam poti sproti…')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Podrobnosti: Lovrenška jezera'})).toBeTruthy();
  await fireEvent.press(screen.getByRole('button',{name:'Prekliči nalaganje'}));
  expect(signal?.aborted).toBe(true);
  await act(async () => {release();});
  expect(screen.queryByRole('button',{name:'Podrobnosti: Storžič'})).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Naloži poti'}));
  await waitFor(() => expect(screen.getByText('4 prejetih poti')).toBeTruthy());
  expect(screen.getByText('Nalaganje je končano.')).toBeTruthy();
});

test('catalogue regression: displays a safe network error and allows explicit retry', async () => {
  const list = jest.fn<ReturnType<typeof remoteCatalogue>['list']>().mockRejectedValueOnce(Error('Offline')).mockResolvedValue([...homeRoutes]);
  jest.mocked(remoteCatalogue).mockReturnValue({...unused, list, async *stream() {}});
  await mount();
  await fireEvent.press(screen.getByRole('button',{name:'Naloži poti'}));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(
    'Spletnih podatkov ni mogoče pridobiti. Preveri povezavo in poskusi znova. Prejete poti so lahko nepopolne.'));
  await fireEvent.press(screen.getByRole('button',{name:'Poskusi znova'}));
  await waitFor(() => expect(screen.getByText('4 prejetih poti')).toBeTruthy());
  expect(screen.getByText('Nalaganje je končano.')).toBeTruthy();
});
