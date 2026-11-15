import React from 'react';
import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { HomeScreen } from '../src/screens/HomeScreen';
import { HomeNavigation } from '../src/components/HomeNavigation';
import { File, Paths } from 'expo-file-system';
import { favoriteStorage } from '../src/favorite-storage';

const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const originalWindow = {...Dimensions.get('window')};
beforeEach(() => {
  Dimensions.set({window:{...originalWindow,width:390,fontScale:1}});
  const file=new File(Paths.document, 'walkie-favorites-v1.json'); if (file.exists) file.delete();
});
afterEach(() => {Dimensions.set({window: originalWindow}); jest.restoreAllMocks();});
async function mount() {
  const select = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider><HomeScreen onSelect={select} /></FavoritesProvider></SafeAreaProvider>);
  return select;
}

test('Home H1/H2: initial composition contains four identifiable cards and each opens its own selection', async () => {
  const select = await mount();
  expect(screen.getByText('Izpostavljena pot')).toBeTruthy();
  expect(screen.getByRole('header', {name: 'Predlogi zate'})).toBeTruthy();
  expect(screen.getByRole('header', {name: 'Okolica Maribora'})).toBeTruthy();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(4);
  for (const name of ['Lovrenška jezera', 'Storžič', 'Ojstrica', 'Piramida (Maribor)']) {
    await fireEvent.press(screen.getByRole('button', {name: `Podrobnosti: ${name}`}));
    expect(select).toHaveBeenLastCalledWith(expect.objectContaining({name}));
  }
  expect(screen.getByText('≈ 3 h 35 min')).toBeTruthy();
  expect(screen.getByText('10,4 km')).toBeTruthy();
  expect(screen.getByText('≈ 20 min')).toBeTruthy();
  expect(screen.queryByText('18 °C')).toBeNull();
});

test('Home H2: search filters, empty feedback is explicit, clearing restores the default composition', async () => {
  await mount();
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), 'storzic');
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(1);
  expect(screen.getByRole('button', {name: 'Podrobnosti: Storžič'})).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), 'Blejski');
  expect(screen.getByRole('button', {name: 'Podrobnosti: Ojstrica'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Podrobnosti: Storžič'})).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'), 'zzz');
  expect(screen.getByText('Ni najdenih poti.')).toBeTruthy();
  expect(screen.queryByRole('button', {name: /^Podrobnosti:/})).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Počisti iskanje'}));
  expect(screen.getByText('Izpostavljena pot')).toBeTruthy();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(4);
});

test.each(['Predlogi zate', 'Okolica Maribora'])('Home H2: Show all from %s exposes its catalogue, and Back restores the selection', async section => {
  await mount();
  await fireEvent.press(screen.getByRole('button', {name: `Prikaži vse: ${section}`}));
  expect(screen.getByRole('header', {name: section === 'Okolica Maribora' ? section : 'Vse poti'})).toBeTruthy();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(section === 'Okolica Maribora' ? 1 : 4);
  if (section === 'Okolica Maribora') expect(screen.getByRole('button', {name:'Podrobnosti: Piramida (Maribor)'})).toBeTruthy();
  expect(screen.queryByText('Izpostavljena pot')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj na izbor'}));
  expect(screen.getByText('Izpostavljena pot')).toBeTruthy();
});

test('Phase 1B images override intrinsic dimensions, clip photos, and keep recommendation/regional information on white surfaces', async () => {
  await mount();
  for (const id of ['lovrenska-jezera', 'storzic', 'ojstrica', 'piramida']) {
    expect(screen.getByTestId(`home-photo-${id}`)).toHaveStyle({width:'100%', height:'100%', position:'absolute'});
    expect(screen.getByTestId(`home-photo-${id}`).props.resizeMode).toBe('cover');
    expect(screen.getByTestId(`home-photo-panel-${id}`)).toHaveStyle({overflow:'hidden'});
    expect(screen.getByTestId(`home-photo-${id}`).props.style.opacity).toBeUndefined();
    if (id !== 'lovrenska-jezera') {
      expect(screen.getByTestId(`home-info-${id}`)).toHaveStyle({backgroundColor:'#ffffff'});
      expect(within(screen.getByTestId(`home-info-${id}`)).queryByTestId(`home-photo-${id}`)).toBeNull();
      expect(within(screen.getByTestId(`home-card-${id}`)).queryByTestId('home-hero-shade')).toBeNull();
    }
  }
  expect(screen.getByTestId('home-hero-shade')).toHaveStyle({width:'100%',height:'100%'});
  expect(screen.getByText('Lovrenška jezera')).toHaveStyle({color:'#ffffff'});
  expect(screen.getByTestId('home-photo-panel-storzic')).toHaveStyle({aspectRatio:1.95});
  expect(screen.getByTestId('home-photo-panel-piramida')).toHaveStyle({width:'43%'});
  expect(screen.getByRole('button', {name:'Dodaj med priljubljene: Piramida (Maribor)'})).toHaveStyle({left:'43%',marginLeft:-50});
});

test('Phase 1B hero arrow opens the supported planner selection', async () => {
  const select=await mount();
  await fireEvent.press(screen.getByTestId('home-hero-arrow'));
  expect(select).toHaveBeenCalledTimes(1);
  expect(select).toHaveBeenCalledWith(expect.objectContaining({id:'lovrenska-jezera'}));
});

test('Phase 1B facts show verified ascent/distance, explicit missing fields, and sourced/unknown difficulty without summit-ascent substitution', async () => {
  await mount();
  const mountain=within(screen.getByTestId('home-card-storzic'));
  expect(mountain.getByText('≈ 3 h 5 min')).toBeTruthy();
  expect(mountain.getByText('3,6 km')).toBeTruthy();
  expect(mountain.getByText('↑ 1.015 m')).toBeTruthy();
  expect(mountain.getByText('Zahtevna')).toBeTruthy();
  const bled=within(screen.getByTestId('home-card-ojstrica'));
  expect(bled.queryByLabelText('Dolžina po viru: Ni podatka')).toBeNull();
  expect(bled.queryByLabelText('Vzpon po viru: Ni podatka')).toBeNull();
  expect(bled.queryByText('—')).toBeNull();
  expect(bled.getByRole('button', {name:'Podrobnosti: Ojstrica'}).props.accessibilityValue.text).toContain('Razdalja in vzpon nista navedena.');
  expect(bled.getByText('Neocenjeno')).toBeTruthy();
  expect(bled.queryByText('↑ 611 m')).toBeNull();
  expect(within(screen.getByTestId('home-card-piramida')).getByText('Lahka')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name:'Viri in fotografije'}));
  expect(screen.getAllByText('Razdalja in vzpon nista navedena.')).toHaveLength(2);
  expect(screen.getByText('Vrh 611 m · nadmorska višina, ne vzpon poti.')).toBeTruthy();
  const open=jest.spyOn(Linking,'openURL').mockResolvedValueOnce(undefined);
  await fireEvent.press(screen.getByRole('link', {name:'Vir zahtevnosti: Storžič'}));
  expect(open).toHaveBeenCalledWith('https://www.planinsko-drustvo-trzic.si/odseki-planinskih-poti/');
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
  await fireEvent.press(screen.getByRole('button', {name:'Prikaži priljubljene poti'}));
  expect(screen.getAllByRole('button', {name:/^Podrobnosti:/})).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button', {name:'Podrobnosti: Storžič'}));
  expect(nextSelect).toHaveBeenCalledWith(expect.objectContaining({id:'storzic'}));
  await fireEvent.press(screen.getByRole('button', {name:'Odstrani iz priljubljenih: Storžič'}));
  expect(screen.getByText('Še nimaš priljubljenih poti.')).toBeTruthy();
  expect(JSON.parse(await favoriteStorage.read() ?? '{}')).toEqual({version:1,ids:[]});
  expect(nextSelect).toHaveBeenCalledTimes(1);
});

test('Phase 1B every card has an accessible independent favorite control, including the featured route', async () => {
  const select=await mount();
  for (const name of ['Lovrenška jezera','Storžič','Ojstrica','Piramida (Maribor)']) {
    const heart=screen.getByRole('button',{name:`Dodaj med priljubljene: ${name}`});
    await waitFor(()=>expect(heart).toBeEnabled());
    expect(heart).toHaveStyle({minHeight:48,minWidth:48});
    expect(heart.props.accessibilityState.selected).toBe(false);
    await fireEvent.press(heart);
    expect(screen.getByRole('button',{name:`Odstrani iz priljubljenih: ${name}`})).toBeSelected();
  }
  expect(select).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name:'Prikaži priljubljene poti'}));
  expect(screen.getAllByRole('button',{name:/^Podrobnosti:/})).toHaveLength(4);
  await fireEvent.changeText(screen.getByLabelText('Išči pohodniške poti'),'blejski');
  expect(screen.getAllByRole('button',{name:/^Podrobnosti:/})).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button',{name:'Počisti iskanje'}));
  expect(screen.getByText('Izpostavljena pot')).toBeTruthy();
});

test('Phase 1B favorites loading is explicit and cannot overwrite unread data; failed reads retry safely', async () => {
  let finish!: (value: string | null) => void;
  const saved=new Promise<string | null>(resolve=>{finish=resolve;});
  jest.spyOn(favoriteStorage,'read').mockReturnValueOnce(saved).mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce('{"version":1,"ids":["storzic"]}');
  await mount();
  expect(screen.getByRole('button',{name:'Dodaj med priljubljene: Storžič'})).toBeDisabled();
  await fireEvent.press(screen.getByRole('button',{name:'Prikaži priljubljene poti'}));
  expect(screen.getByText('Nalagam priljubljene poti…')).toBeTruthy();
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

test('Home H3: photograph failure retains an actionable, identified route; source links include license and handle failure', async () => {
  const select = await mount();
  await fireEvent(screen.getByTestId('home-photo-storzic'), 'error');
  expect(screen.getByText('Fotografija ni na voljo')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Storžič'}));
  expect(select).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', {name: 'Viri in fotografije'}));
  expect(screen.getByText(/JakobZ · CC BY-SA 3.0/)).toBeTruthy();
  const link = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('OS unavailable'));
  await fireEvent.press(screen.getByRole('link', {name: 'Licenca: Storžič · CC BY-SA 3.0'}));
  expect(link).toHaveBeenCalledWith('https://creativecommons.org/licenses/by-sa/3.0/');
  await fireEvent.press(screen.getByRole('link', {name: 'Opis poti: Storžič'}));
  expect(screen.getByRole('alert')).toHaveTextContent('Vira ni mogoče odpreti. Poskusi znova pozneje.');
});

test.each([[320, 1], [375, 1], [390, 1], [430, 1], [390, 2], [844, 1]])('Home H6: %s-point width / %s text scale keeps scalable cards and usable search/navigation', async (width, fontScale) => {
  Dimensions.set({window: {...originalWindow, width, fontScale}});
  await mount();
  expect(screen.getByTestId('home-recommendations')).toHaveStyle({flexDirection: width < 360 || fontScale > 1.3 ? 'column' : 'row'});
  expect(screen.getByText('Lovrenška jezera').props.allowFontScaling).not.toBe(false);
  expect(screen.getByLabelText('Išči pohodniške poti')).toHaveStyle({minHeight: 48});
  expect(screen.getByRole('button', {name:'Prikaži priljubljene poti'})).toHaveStyle({minHeight:48,maxWidth:'100%',flexShrink:1});
  expect(screen.getByText('Priljubljene').props.allowFontScaling).not.toBe(false);
  expect(screen.getByRole('button', {name: 'Podrobnosti: Lovrenška jezera'})).toHaveStyle({minHeight: 48, minWidth: 48});
  const navigate = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><HomeNavigation screen="home" onNavigate={navigate} /></SafeAreaProvider>);
  expect(screen.getByRole('tab', {name: 'Domov'})).toBeSelected();
  expect(screen.getByRole('tab', {name: 'Načrtuj pot'})).not.toBeSelected();
  await act(async () => {await fireEvent.press(screen.getByRole('tab', {name: 'Načrtuj pot'}));});
  expect(navigate).toHaveBeenCalledWith('planner');
});
