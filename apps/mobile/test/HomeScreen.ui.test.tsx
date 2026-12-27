import React from 'react';
import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { HomeScreen } from '../src/screens/HomeScreen';
import { HomeNavigation } from '../src/components/HomeNavigation';
import { File, Paths } from 'expo-file-system';
import { favoriteStorage } from '../src/favorite-storage';

const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const originalWindow = {...Dimensions.get('window')};
beforeEach(() => {
  discover.mockReset();
  Dimensions.set({window:{...originalWindow,width:390,fontScale:1}});
  const file=new File(Paths.document, 'walkie-favorites-v1.json'); if (file.exists) file.delete();
});
afterEach(() => {Dimensions.set({window: originalWindow}); jest.restoreAllMocks();});
const discover = jest.fn();
async function mount() {
  const select = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><HomeScreen onOpen={select} onOpenDiscover={discover} /></FavoritesProvider></SafeAreaProvider>);
  return select;
}

test('Home H1/H2: initial composition contains four identifiable cards and each opens its own selection', async () => {
  const select = await mount();
  expect(screen.getByText('Izpostavljena pot')).toBeTruthy();
  expect(screen.getByRole('header', {name: 'Predlogi zate'})).toBeTruthy();
  // UI4 AC12: nothing else is on Home.
  expect(screen.getAllByRole('header').map(header => header.props.children)).toEqual(['Walkie', 'Predlogi zate']);
  for (const gone of [/Okolica Maribora/, /Raziskuj/, /Priljubljene/, /Ustvari svojo pot/, /Viri in fotografije/, /Poti s spleta/, /Prilagodi predloge/]) expect(screen.queryByText(gone)).toBeNull();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(4);
  for (const name of ['Lovrenška jezera', 'Storžič', 'Ojstrica', 'Piramida (Maribor)']) {
    await fireEvent.press(screen.getByRole('button', {name: `Podrobnosti: ${name}`}));
    expect(select).toHaveBeenLastCalledWith(expect.objectContaining({name}));
  }
  expect(screen.getByText('≈ 4 h 10 min')).toBeTruthy();
  expect(screen.getByText('10,2 km')).toBeTruthy();
  expect(screen.getByText('≈ 20 min')).toBeTruthy();
  expect(screen.getByText('≈ 15–30 min')).toBeTruthy();
  expect(screen.queryByText('18 °C')).toBeNull();
});

test('UI4 AC2: the search field opens "Vse poti" with the keyboard; "Vse poti" opens it without', async () => {
  await mount();
  await fireEvent.press(screen.getByRole('button', {name: 'Išči poti'}));
  expect(discover).toHaveBeenLastCalledWith({search: true});
  await fireEvent.press(screen.getByRole('button', {name: 'Vse poti'}));
  expect(discover).toHaveBeenLastCalledWith();
  expect(discover).toHaveBeenCalledTimes(2);
});

test('Phase 1B images override intrinsic dimensions, clip photos, and keep suggestion information on white surfaces', async () => {
  await mount();
  for (const id of ['lovrenska-jezera', 'storzic', 'ojstrica', 'piramida']) {
    expect(screen.getByTestId(`home-photo-${id}`)).toHaveStyle({width:'100%', height:'100%', position:'absolute'});
    expect(screen.getByTestId(`home-photo-${id}`).props.resizeMode).toBe('cover');
    expect(screen.getByTestId(`home-photo-${id}`).props.style.opacity).toBeUndefined();
    if (id !== 'lovrenska-jezera') {
      expect(screen.getByTestId(`home-card-${id}`)).toHaveStyle({backgroundColor:'#ffffff'});
      expect(within(screen.getByTestId(`home-card-${id}`)).queryByTestId('home-hero-shade')).toBeNull();
    }
  }
  expect(screen.getByTestId('home-photo-panel-lovrenska-jezera')).toHaveStyle({overflow:'hidden'});
  expect(screen.getByTestId('home-hero-shade')).toHaveStyle({width:'100%',height:'100%'});
  expect(screen.getByText('Lovrenška jezera')).toHaveStyle({color:'#ffffff'});
});

test('Phase 1B hero arrow opens the supported planner selection', async () => {
  const select=await mount();
  await fireEvent.press(screen.getByTestId('home-hero-arrow'));
  expect(select).toHaveBeenCalledTimes(1);
  expect(select).toHaveBeenCalledWith(expect.objectContaining({id:'lovrenska-jezera'}));
});

test('UI4 AC3: suggestion cards show the figures of the list; unknown values are left out and a summit height is never shown as ascent', async () => {
  await mount();
  expect(within(screen.getByTestId('home-card-storzic')).getByText('3,5 km · ↑ 1.010 m · ≈ 2 h 45 min')).toBeTruthy();
  const bled=within(screen.getByTestId('home-card-ojstrica'));
  expect(bled.getByText('≈ 20 min')).toBeTruthy();
  expect(bled.queryByText(/—|km|↑|611/)).toBeNull();
  expect(bled.getByRole('button', {name:'Podrobnosti: Ojstrica'}).props.accessibilityValue.text).toBe('Čas hoje: približno 20 min');
  expect(screen.queryByText('Nepregledano')).toBeNull();
});

test('Phase 1B favorites persist stable IDs across Home remounts and remain independent of route selection', async () => {
  const select=await mount();
  const add=()=>screen.getByRole('button', {name:'Dodaj med priljubljene: Storžič'});
  await waitFor(()=>expect(add()).toBeEnabled());
  await fireEvent.press(add());
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByRole('button', {name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  expect(JSON.parse(await favoriteStorage.read() ?? '{}')).toEqual({version:1,ids:['storzic']});
  await screen.unmount();
  const nextSelect=await mount();
  await waitFor(()=>expect(screen.getByRole('button', {name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected());
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Storžič'}));
  expect(nextSelect).toHaveBeenCalledWith(expect.objectContaining({id:'storzic'}));
  await fireEvent.press(screen.getByRole('button', {name:'Odstrani iz priljubljenih: Storžič'}));
  expect(screen.getByRole('button', {name:'Dodaj med priljubljene: Storžič'})).not.toBeSelected();
  expect(JSON.parse(await favoriteStorage.read() ?? '{}')).toEqual({version:1,ids:[]});
  expect(nextSelect).toHaveBeenCalledTimes(1);
});

test('Phase 1B every card has an accessible independent favorite control, including the featured route', async () => {
  const select=await mount();
  for (const name of ['Lovrenška jezera','Storžič','Ojstrica','Piramida (Maribor)']) {
    const heart=screen.getByRole('button',{name:`Dodaj med priljubljene: ${name}`});
    await waitFor(()=>expect(heart).toBeEnabled());
    expect(heart).toHaveStyle(name === 'Lovrenška jezera' ? {minHeight:48,minWidth:48} : {width:48,height:48});
    expect(heart.props.accessibilityState.selected).toBe(false);
    await fireEvent.press(heart);
    expect(screen.getByRole('button',{name:`Odstrani iz priljubljenih: ${name}`})).toBeSelected();
  }
  expect(select).not.toHaveBeenCalled();
});

test('Phase 1B favorites loading is explicit and cannot overwrite unread data; failed reads retry safely', async () => {
  let finish!: (value: string | null) => void;
  const saved=new Promise<string | null>(resolve=>{finish=resolve;});
  jest.spyOn(favoriteStorage,'read').mockReturnValueOnce(saved).mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce('{"version":1,"ids":["storzic"]}');
  await mount();
  expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).toBeDisabled();
  expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}).props.accessibilityState.busy).toBe(true);
  await act(async()=>finish(null));
  await screen.unmount(); await mount();
  expect(screen.getByRole('alert')).toHaveTextContent('Priljubljenih poti ni mogoče prebrati. Poskusi znova.');
  expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).toBeDisabled();
  await fireEvent.press(screen.getByRole('button',{name:'Poskusi znova s priljubljenimi'}));
  expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
});

test('Phase 1B failed save never claims success; retry writes the intended stable IDs', async () => {
  const write=jest.spyOn(favoriteStorage,'write').mockRejectedValueOnce(new Error('disk full'));
  await mount();
  await waitFor(()=>expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).toBeEnabled());
  await fireEvent.press(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}));
  expect(screen.getByRole('alert')).toHaveTextContent('Priljubljenih poti ni mogoče shraniti. Sprememba ni bila shranjena.');
  expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).not.toBeSelected();
  expect(await favoriteStorage.read()).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Poskusi znova s priljubljenimi'}));
  expect(write).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  expect(JSON.parse(await favoriteStorage.read() ?? '{}')).toEqual({version:1,ids:['storzic']});
});

test('Phase 1B pending local saves expose busy/disabled state and prevent overlapping writes', async () => {
  let finish!: () => void;
  const pending=new Promise<void>(resolve=>{finish=resolve;});
  const actualWrite=favoriteStorage.write.bind(favoriteStorage);
  const write=jest.spyOn(favoriteStorage,'write').mockImplementationOnce(async value=>{await pending; await actualWrite(value);});
  const select=await mount();
  await waitFor(()=>expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).toBeEnabled());
  await fireEvent.press(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'}));
  const other=screen.getByRole('button',{name:'Dodaj med priljubljene: Ojstrica'});
  expect(other).toBeDisabled(); expect(other.props.accessibilityState.busy).toBe(true);
  await fireEvent.press(other);
  expect(write).toHaveBeenCalledTimes(1); expect(select).not.toHaveBeenCalled();
  expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).not.toBeSelected();
  await act(async()=>finish());
  expect(screen.getByRole('button',{name:'Odstrani iz priljubljenih: Storžič'})).toBeSelected();
  expect(other.props.accessibilityState.busy).toBe(false);
  expect(JSON.parse(await favoriteStorage.read() ?? '{}')).toEqual({version:1,ids:['storzic']});
});

test('Home H3: photograph failure retains an actionable, identified route', async () => {
  const select = await mount();
  await fireEvent(screen.getByTestId('home-photo-storzic'), 'error');
  expect(screen.getByText('Fotografija ni na voljo')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Storžič'}));
  expect(select).toHaveBeenCalledTimes(1);
});

test.each([[320, 1], [375, 1], [390, 1], [430, 1], [390, 2], [844, 1]])('Home H6: %s-point width / %s text scale keeps scalable cards and usable search/navigation', async (width, fontScale) => {
  Dimensions.set({window: {...originalWindow, width, fontScale}});
  await mount();
  expect(screen.getByText('Lovrenška jezera').props.allowFontScaling).not.toBe(false);
  expect(screen.getByRole('button', {name: 'Išči poti'})).toHaveStyle({minHeight: 52});
  expect(screen.getByRole('button', {name: 'Vse poti'})).toHaveStyle({minHeight: 48});
  expect(screen.getByRole('button', {name: 'Podrobnosti: Lovrenška jezera'})).toHaveStyle({minHeight: 48, minWidth: 48});
  const navigate = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><HomeNavigation screen="home" onNavigate={navigate} /></SafeAreaProvider>);
  expect(screen.getByRole('tab', {name: 'Domov'})).toBeSelected();
  expect(screen.getByRole('tab', {name: 'Poti'})).not.toBeSelected();
  await act(async () => {await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));});
  expect(navigate).toHaveBeenCalledWith('savedPlans');
});
