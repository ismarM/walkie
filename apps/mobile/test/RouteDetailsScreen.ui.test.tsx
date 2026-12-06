import React from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';
import { RouteDetailsScreen } from '../src/screens/RouteDetailsScreen';
import type { AssociatedRoutePlan } from '../src/route-details';

jest.mock('react-native-maps', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: View, Marker: View, Polyline: View};
});
jest.mock('../src/api', () => ({
  ...jest.requireActual<object>('../src/api'),
  requestRoutePreview: jest.fn(async () => {throw new Error('preview offline');}),
}));

const window = {...Dimensions.get('window')};
const metrics = {frame:{x:0,y:0,width:390,height:844},insets:{top:47,left:0,right:0,bottom:34}};
beforeEach(() => {
  jest.spyOn(favoriteStorage,'read').mockResolvedValue(null);
  jest.spyOn(favoriteStorage,'write').mockResolvedValue(undefined);
});
afterEach(() => {jest.restoreAllMocks(); Dimensions.set({window});});
async function mount(routeId = 'storzic', associated: AssociatedRoutePlan | null = null, onView3D?: () => void) {
  const onBack = jest.fn(), onOpenPlanner = jest.fn(), onPrepare = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><FavoritesProvider>
    <RouteDetailsScreen routeId={routeId} associated={associated} onBack={onBack} onOpenPlanner={onOpenPlanner} onPrepare={onPrepare} onView3D={onView3D} />
  </FavoritesProvider></SafeAreaProvider>);
  return {onBack,onOpenPlanner,onPrepare};
}
const associated: AssociatedRoutePlan = {
  routeId:'storzic',revision:4,hike:{start:{latitude:46,longitude:14},end:{latitude:47,longitude:15},date:'2028-02-29'},
  plan:{route:{distanceMeters:2400,durationSeconds:4020,elevationGainMeters:1016,geometry:{type:'LineString',coordinates:[[14,46],[15,47]]}},
    weather:{status:'available',samples:[{latitude:46,longitude:14,date:'2028-02-29',temperatureC:0,precipitationProbability:0,windSpeedKmh:0}]},
    pointsOfInterest:{status:'available',items:[{id:'osm-node-1',name:'Synthetic POI',type:'viewpoint',latitude:46,longitude:14}]},warnings:[]},
};

test('M2B B2: published hero, sourced statistics/difficulty and itinerary never copy mockup facts', async () => {
  const actions = await mount();
  expect(screen.getByRole('header',{name:'Storžič'})).toBeTruthy();
  expect(screen.getByText('Kamniško-Savinjske Alpe')).toBeTruthy();
  expect(screen.getByLabelText('Dolžina po viru: 3,6 km')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon po viru: ↑ 1.015 m')).toBeTruthy();
  expect(screen.getByLabelText('Čas po viru: ≈ 3 h 5 min')).toBeTruthy();
  expect(screen.getByLabelText(/Zahtevnost: Zahtevna/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button',{name:'O poti in zahtevnosti'}));
  await fireEvent.press(screen.getByRole('button',{name:'Viri in podatki'}));
  await fireEvent.press(screen.getByRole('button',{name:'Zemljevid in točke'}));
  expect(screen.getByText('Dom pod Storžičem → Storžič, čez Škarjev rob · enosmerno')).toBeTruthy();
  expect(screen.getByText(/Hribi.net · čez Škarjev rob/)).toBeTruthy();
  expect(screen.getByText(/JakobZ · CC BY-SA 3.0/)).toBeTruthy();
  // F6 (spec §15.1, D14): Storžič now has a bundled verified trail; waypoints/times stay unavailable.
  expect(screen.getByTestId('published-geometry-verified')).toBeTruthy();
  expect(screen.getByTestId('published-waypoints-unavailable')).toBeTruthy();
  for (const unsupported of [/7,8 km/,/820 m/,/Vreme danes/,/18 °C/,/4 točke/]) {
    expect(screen.queryByText(unsupported)).toBeNull();
  }
  for (const name of [/Začni navigacijo/,/Prenesi offline/,/Odpri AI pripravo/]) expect(screen.queryByRole('button',{name})).toBeNull();
  expect(screen.queryByTestId('details-demo-timeline')).toBeNull();
  expect(screen.queryByTestId('details-demo-reviews')).toBeNull();
  expect(screen.queryByText('Demo podatki')).toBeNull();
  expect(actions.onPrepare).not.toHaveBeenCalled(); expect(actions.onOpenPlanner).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button',{name:'Uredi pot'}));
  expect(actions.onOpenPlanner).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'})); expect(actions.onBack).toHaveBeenCalledTimes(1);
});

test('M2B B2: sparse published facts and unavailable photo remain honest and readable at small width/large text', async () => {
  Dimensions.set({window:{...window,width:320,fontScale:1.6}});
  await mount('ojstrica');
  expect(screen.getByText('Razdalja in vzpon nista navedena.')).toBeTruthy();
  expect(screen.getByLabelText(/Zahtevnost: Neocenjeno/)).toBeTruthy();
  expect(screen.queryByLabelText(/Vzpon po viru/)).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'O poti in zahtevnosti'}));
  expect(screen.getByText('Vrh 611 m · nadmorska višina, ne vzpon poti.')).toBeTruthy();
  expect(screen.getByTestId('details-information-layout')).toHaveStyle({flexDirection:'column'});
  expect(screen.getByTestId('details-photo')).toHaveStyle({position:'absolute',width:'100%',height:'100%'});
  expect(screen.getByTestId('details-shade')).toHaveStyle({position:'absolute',width:'100%',height:'100%'});
  expect(screen.getByTestId('details-hero')).toHaveStyle({overflow:'hidden'});
  expect(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'})).toHaveStyle({minHeight:48,minWidth:48});
  await fireEvent(screen.getByTestId('details-photo'),'error');
  expect(screen.getByText('Fotografija ni na voljo.')).toBeTruthy();
  expect(screen.getByRole('header',{name:'Ojstrica'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'Uredi pot'})).toBeEnabled();
});

test('M2B B1/B2: unknown route is recoverable without another route or planning action', async () => {
  const actions = await mount('not-in-catalogue');
  expect(screen.getByRole('header',{name:'Pot ni na voljo'})).toBeTruthy();
  expect(screen.queryByTestId('details-photo')).toBeNull();
  expect(screen.queryByRole('button',{name:'Uredi pot'})).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Nazaj na prejšnji zaslon'}));
  expect(actions.onBack).toHaveBeenCalledTimes(1); expect(actions.onOpenPlanner).not.toHaveBeenCalled();
});

test('M2B B2: source and photo-license links open and failed links have a retryable error', async () => {
  const open = jest.spyOn(Linking,'openURL').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await mount();
  await fireEvent.press(screen.getByRole('button',{name:'Viri in podatki'}));
  await fireEvent.press(screen.getByRole('link',{name:'Izvirni opis poti'}));
  expect(screen.getByText('Vira ni mogoče odpreti. Poskusi znova.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link',{name:'Izvirni opis poti'}));
  expect(open).toHaveBeenLastCalledWith('https://www.hribi.net/izlet/dom_pod_storzicem_storzic_cez_skarjev_rob/3/85/229');
  expect(screen.queryByText('Vira ni mogoče odpreti. Poskusi znova.')).toBeNull();
  await fireEvent.press(screen.getByRole('link',{name:'Licenca fotografije · CC BY-SA 3.0'}));
  expect(open).toHaveBeenLastCalledWith('https://creativecommons.org/licenses/by-sa/3.0/');
});

test('M2B B5: calculated forecasts are separate, preserve zero values and never become a published map or waypoint list', async () => {
  const actions = await mount('storzic',associated);
  await fireEvent.press(screen.getByRole('button',{name:'Vreme in priprava'}));
  const calculated = within(screen.getByTestId('calculated-route-context'));
  expect(calculated.getByText('Napoved za izračunano povezavo')).toBeTruthy();
  expect(calculated.getByText('Izračunana povezava · 2028-02-29')).toBeTruthy();
  expect(calculated.getByText('0,0 °C')).toBeTruthy(); expect(calculated.getByText('Padavine 0 %')).toBeTruthy();
  expect(calculated.getByText('Veter 0 km/h')).toBeTruthy(); expect(calculated.queryByText('Vir napovedi: Open-Meteo.')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti napovedi'}));
  expect(calculated.getByText('Vir napovedi: Open-Meteo.')).toBeTruthy();
  expect(screen.getByLabelText('Dolžina po viru: 3,6 km')).toBeTruthy();
  // F6: with a verified trail the map shows that trail; the user's own calculation never
  // appears in the trail map or in the measured/published figures.
  expect(screen.queryByTestId('details-map-preview')).toBeNull();
  expect(within(screen.getByTestId('details-trail-map')).queryByText(/2,4 km/)).toBeNull();
  expect(within(screen.getByTestId('trail-figures')).queryByText('2,4 km')).toBeNull();
  expect(screen.queryByText('Synthetic POI')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Zemljevid in točke'}));
  expect(screen.getByTestId('published-geometry-verified')).toBeTruthy();
  expect(actions.onPrepare).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button',{name:'Odpri AI pripravo'})); expect(actions.onPrepare).toHaveBeenCalledTimes(1);
});

test('M2B B5: an unrelated association cannot show another route forecast or enable preparation', async () => {
  const actions = await mount('ojstrica',associated);
  expect(screen.queryByText('0,0 °C')).toBeNull(); expect(screen.queryByRole('button',{name:'Odpri AI pripravo'})).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Vreme in priprava'}));
  await fireEvent.press(screen.getByRole('button',{name:'Najprej načrtuj za AI pripravo'}));
  expect(actions.onOpenPlanner).toHaveBeenCalledTimes(1); expect(actions.onPrepare).not.toHaveBeenCalled();
});

test('M2B B5: missing calculated weather stays unavailable while preparation still requires an explicit action', async () => {
  const actions = await mount('storzic',{...associated,plan:{...associated.plan,weather:{status:'unavailable',samples:[]}}});
  await fireEvent.press(screen.getByRole('button',{name:'Vreme in priprava'}));
  expect(screen.getByText(/Napoved za izračunano povezavo ni na voljo/)).toBeTruthy();
  expect(screen.queryByText('0,0 °C')).toBeNull(); expect(screen.getByRole('button',{name:'Odpri AI pripravo'})).toBeEnabled();
  expect(actions.onPrepare).not.toHaveBeenCalled();
});

test('M2C C2: secondary information is collapsed, legal photo credit stays visible and normal strip does not wrap', async () => {
  Dimensions.set({window:{...window,width:390,fontScale:1}});
  await mount('piramida'); // the published strip remains for routes without a verified trail (F6)
  expect(screen.getByTestId('details-metric-strip')).toHaveStyle({flexWrap:'nowrap'});
  await mount();
  expect(screen.queryByTestId('details-metric-strip')).toBeNull();
  expect(screen.getByTestId('trail-figures')).toBeTruthy();
  for (const name of ['O poti in zahtevnosti','Zemljevid in točke','Viri in podatki']) {
    expect(screen.getByRole('button',{name}).props.accessibilityState.expanded).toBe(false);
  }
  expect(screen.queryByRole('link',{name:'Izvirni opis poti'})).toBeNull();
  expect(screen.getByText(/JakobZ · CC BY-SA 3.0/)).toBeTruthy();
  expect(screen.getByRole('link',{name:'Izvirna fotografija'})).toBeTruthy();
  expect(screen.getByRole('link',{name:'Licenca fotografije · CC BY-SA 3.0'})).toBeTruthy();
});

test('Premium: real itinerary replaces demo stops and preparation is revealed explicitly', async () => {
  const actions = await mount('lovrenska-jezera');
  expect(screen.getByText('Lovrenc na Pohorju → Lovrenška jezera · enosmerno')).toBeTruthy();
  expect(screen.getByLabelText('Čas po viru: ≈ 3 h 35 min')).toBeTruthy();
  expect(screen.getByLabelText('Vzpon po viru: ↑ 1.050 m')).toBeTruthy();
  expect(screen.queryByText(/Rogla/)).toBeNull();
  expect(screen.queryByText('Krožna pot')).toBeNull();
  expect(screen.queryByTestId('details-demo-timeline')).toBeNull();
  expect(screen.queryByTestId('calculated-route-context')).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Vreme in priprava'}));
  expect(screen.getByTestId('calculated-route-context')).toBeTruthy();
  expect(actions.onPrepare).not.toHaveBeenCalled();
});

test('Polish: map expand affordance opens the 3D preview for an associated calculation', async () => {
  const onView3D = jest.fn();
  await mount('piramida', {...associated, routeId: 'piramida'}, onView3D); // a route without a verified trail
  expect(screen.getByTestId('details-map-preview')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Zemljevid poti'})).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri pot v 3D pogledu'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Ogled v 3D'}));
  expect(onView3D).toHaveBeenCalledTimes(2);
});

test('M2C C3: spatial three-card forecast hides coordinates and keeps missing middle truthful', async () => {
  const weather={status:'available' as const,samples:[
    {latitude:46,longitude:14,date:'2028-02-29',temperatureC:0,precipitationProbability:0,windSpeedKmh:0},
    {latitude:47,longitude:15,date:'2028-02-29',temperatureC:5,precipitationProbability:20,windSpeedKmh:10},
  ]};
  await mount('storzic',{...associated,plan:{...associated.plan,weather}});
  await fireEvent.press(screen.getByRole('button',{name:'Vreme in priprava'}));
  expect(within(screen.getByTestId('details-forecast-0')).getByText('0,0 °C')).toBeTruthy();
  expect(within(screen.getByTestId('details-forecast-1')).getByText('Ni podatka')).toBeTruthy();
  expect(within(screen.getByTestId('details-forecast-2')).getByText('5,0 °C')).toBeTruthy();
  expect(screen.queryByText('2028-02-29 · 46,0000; 14,0000')).toBeNull();
  expect(within(screen.getByTestId('details-ai-preview')).queryByText(/°C/)).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Podrobnosti napovedi'}));
  expect(screen.getByText('2028-02-29 · 46,0000; 14,0000')).toBeTruthy();
});

test('M2C C3: complete spatial samples show three distinct forecasts without duplicate AI weather', async () => {
  const samples=[{latitude:46,longitude:14,date:'2028-02-29',temperatureC:1,precipitationProbability:10,windSpeedKmh:5},
    {latitude:46.5,longitude:14.5,date:'2028-02-29',temperatureC:2,precipitationProbability:20,windSpeedKmh:6},
    {latitude:47,longitude:15,date:'2028-02-29',temperatureC:3,precipitationProbability:30,windSpeedKmh:7}];
  await mount('storzic',{...associated,plan:{...associated.plan,route:{...associated.plan.route,
    geometry:{type:'LineString',coordinates:[[14,46],[14.5,46.5],[15,47]]}},weather:{status:'available',samples}}});
  await fireEvent.press(screen.getByRole('button',{name:'Vreme in priprava'}));
  for(let index=0;index<3;index++) {
    const card=within(screen.getByTestId(`details-forecast-${index}`));
    expect(card.getByText(['Izhodišče','Sredina','Cilj'][index])).toBeTruthy();
    expect(card.getByText(`${index+1},0 °C`)).toBeTruthy();
    expect(card.getByText(`Padavine ${(index+1)*10} %`)).toBeTruthy();
    expect(card.getByText(`Veter ${index+5} km/h`)).toBeTruthy();
  }
  expect(screen.getByRole('button',{name:'Podrobnosti napovedi'}).props.accessibilityState.expanded).toBe(false);
  expect(within(screen.getByTestId('details-ai-preview')).queryByText(/°C|Padavine|Veter/)).toBeNull();
});
