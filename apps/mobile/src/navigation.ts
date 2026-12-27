import { CommonActions } from '@react-navigation/routers';
import type { DiscoverPreset } from './catalogue/discover-filters';

// UI1: the tabs of "Moje poti" (Načrti, Opravljeni, Shranjene).
export const MY_ROUTES_TABS = ['plans', 'completed', 'saved'] as const;
export type MyRoutesTab = typeof MY_ROUTES_TABS[number];

// Only identifiers belong in navigation params. Domain responses remain in sessions.
export type ScreenContracts = {
  home: undefined;
  profile: undefined;
  // Without a tab, "Moje poti" shows the tab used last.
  savedPlans: {tab: MyRoutesTab} | undefined;
  // F7: the live hike (start sheet, active hike, summary).
  hike: undefined;
  catalogue: undefined;
  // UI4: "Vse poti", from the search field on Home with the keyboard up.
  discover: DiscoverPreset | undefined;
  // UI6: "Nova pot", the one planning screen.
  newRoute: undefined;
  // Without routeId the 3D preview shows the current calculation of "Nova pot";
  // with routeId it shows that route's own line or cached ORS preview.
  navigationPreview: {routeId: string} | undefined;
  // UI2: "Priprava" of the route in "Nova pot", or a plan on a catalogue route's own line (F6b).
  preparation: {plan: 'create'} | {plan: 'trail'; routeId: string};
  routeDetails: {routeId: string; source?: 'server' | 'catalogue'};
};
export type MountedScreens = ScreenContracts;
export type ScreenName = keyof MountedScreens;
export type Destination = {[K in ScreenName]: {name: K; params: MountedScreens[K]}}[ScreenName];

export function destinationAction(destination: Destination) {
  if (destination.name === 'preparation' && !readPreparation(destination.params)) throw new Error('A valid plan is required.');
  if (destination.name === 'routeDetails' && !validRouteId(destination.params.routeId)) throw new Error('A route ID is required.');
  // Pop to existing destinations instead of pushing duplicate history entries.
  return CommonActions.navigate(destination.name, destination.params, {pop: true});
}

// Navigation state is not domain data; validate restored/injected route references.
export function readDestination(route: {name: string; params?: unknown}): Destination {
  if (route.name === 'hike' || route.name === 'profile' || route.name === 'home' || route.name === 'catalogue' || route.name === 'newRoute') return {name: route.name, params: undefined};
  if (route.name === 'savedPlans') {
    if (route.params === undefined || route.params === null) return {name: 'savedPlans', params: undefined};
    const {tab, ...extra} = Object(route.params) as {tab?: unknown};
    if (Object.keys(extra).length || !(MY_ROUTES_TABS as readonly unknown[]).includes(tab)) throw new Error('Invalid navigation destination.');
    return {name: 'savedPlans', params: {tab: tab as MyRoutesTab}};
  }
  if (route.name === 'discover') {
    if (route.params === undefined || route.params === null) return {name: 'discover', params: undefined};
    if (typeof route.params !== 'object') throw new Error('Invalid navigation destination.');
    const {search, ...extra} = route.params as Record<string, unknown>;
    if (Object.keys(extra).length || search !== true) throw new Error('Invalid navigation destination.');
    return {name: 'discover', params: {search}};
  }
  if (route.name === 'navigationPreview') {
    if (route.params === undefined || route.params === null) return {name: 'navigationPreview', params: undefined};
    if (typeof route.params === 'object' && 'routeId' in route.params && validRouteId(route.params.routeId)) {
      return {name: 'navigationPreview', params: {routeId: route.params.routeId}};
    }
    throw new Error('Invalid navigation destination.');
  }
  if (route.name === 'preparation') {
    const params = readPreparation(route.params);
    if (params) return {name: 'preparation', params};
  }
  if (route.name === 'routeDetails' && typeof route.params === 'object' && route.params !== null &&
      'routeId' in route.params && validRouteId(route.params.routeId)) {
    const source = 'source' in route.params ? route.params.source : undefined;
    if (source !== undefined && source !== 'server' && source !== 'catalogue') throw new Error('Invalid catalogue source.');
    return {name: 'routeDetails', params: {routeId: route.params.routeId, ...(source === 'server' || source === 'catalogue' ? {source} : {})}};
  }
  throw new Error('Invalid navigation destination.');
}

/** Exactly one of the two plan kinds with its own identifier; anything else is rejected. */
function readPreparation(params: unknown): ScreenContracts['preparation'] | null {
  if (typeof params !== 'object' || params === null) return null;
  const {plan, routeId, ...extra} = params as Record<string, unknown>;
  if (Object.keys(extra).length) return null;
  if (plan === 'create') return routeId === undefined ? {plan} : null;
  return plan === 'trail' && validRouteId(routeId) ? {plan, routeId} : null;
}
function validRouteId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100 && value.trim() === value;
}
