import { CommonActions } from '@react-navigation/routers';
import { HIKING_AREAS } from '@walkie/shared';
import { isCollectionId, type DiscoverPreset } from './catalogue/discover-filters';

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
  // F6C C4: Raziskuj, optionally opened with an area, a Home collection or a search text.
  discover: DiscoverPreset | undefined;
  planner: undefined;
  createRoute: undefined;
  // source 'createRoute' shows the Create Route draft's current calculation (F3).
  // Without routeId the 3D preview shows the planning session's calculation;
  // with routeId it shows that route's associated plan or cached ORS preview.
  navigationPreview: {routeId?: string} | {source: 'createRoute'} | undefined;
  preparation: {planRevision: number};
  routeDetails: {routeId: string; source?: 'server' | 'catalogue'};
  // F6b: plan a hike on the actual line of a catalogue route.
  trailPlan: {routeId: string};
};
export type MountedScreens = ScreenContracts;
export type ScreenName = keyof MountedScreens;
export type Destination = {[K in ScreenName]: {name: K; params: MountedScreens[K]}}[ScreenName];

export function destinationAction(destination: Destination) {
  if (destination.name === 'preparation' &&
      (!Number.isSafeInteger(destination.params.planRevision) || destination.params.planRevision < 0)) {
    throw new Error('A valid plan revision is required.');
  }
  if ((destination.name === 'routeDetails' || destination.name === 'trailPlan') && !validRouteId(destination.params.routeId)) throw new Error('A route ID is required.');
  // Pop to existing destinations instead of pushing duplicate history entries.
  return CommonActions.navigate(destination.name, destination.params, {pop: true});
}

// Navigation state is not domain data; validate restored/injected route references.
export function readDestination(route: {name: string; params?: unknown}): Destination {
  if (route.name === 'hike' || route.name === 'profile' || route.name === 'home' || route.name === 'planner' || route.name === 'catalogue' || route.name === 'createRoute') return {name: route.name, params: undefined};
  if (route.name === 'savedPlans') {
    if (route.params === undefined || route.params === null) return {name: 'savedPlans', params: undefined};
    const {tab, ...extra} = Object(route.params) as {tab?: unknown};
    if (Object.keys(extra).length || !(MY_ROUTES_TABS as readonly unknown[]).includes(tab)) throw new Error('Invalid navigation destination.');
    return {name: 'savedPlans', params: {tab: tab as MyRoutesTab}};
  }
  if (route.name === 'discover') {
    if (route.params === undefined || route.params === null) return {name: 'discover', params: undefined};
    if (typeof route.params !== 'object') throw new Error('Invalid navigation destination.');
    const {area, collection, query, ...extra} = route.params as Record<string, unknown>;
    if (Object.keys(extra).length || (area !== undefined && !(HIKING_AREAS as readonly unknown[]).includes(area)) ||
        (collection !== undefined && !isCollectionId(collection)) || (query !== undefined && (typeof query !== 'string' || query.length > 80))) throw new Error('Invalid navigation destination.');
    return {name: 'discover', params: {...(area !== undefined ? {area: area as DiscoverPreset['area']} : {}), ...(collection !== undefined ? {collection: collection as DiscoverPreset['collection']} : {}),
      ...(query !== undefined ? {query: query as string} : {})}};
  }
  if (route.name === 'navigationPreview') {
    if (route.params === undefined || route.params === null) return {name: 'navigationPreview', params: undefined};
    if (typeof route.params === 'object' && 'source' in route.params && route.params.source === 'createRoute' &&
        Object.keys(route.params).length === 1) {
      return {name: 'navigationPreview', params: {source: 'createRoute'}};
    }
    if (typeof route.params === 'object' && 'routeId' in route.params && validRouteId(route.params.routeId)) {
      return {name: 'navigationPreview', params: {routeId: route.params.routeId}};
    }
    throw new Error('Invalid navigation destination.');
  }
  if (route.name === 'preparation' && typeof route.params === 'object' && route.params !== null &&
      'planRevision' in route.params && typeof route.params.planRevision === 'number' &&
      Number.isSafeInteger(route.params.planRevision) && route.params.planRevision >= 0) {
    return {name: 'preparation', params: {planRevision: route.params.planRevision}};
  }
  if (route.name === 'routeDetails' && typeof route.params === 'object' && route.params !== null &&
      'routeId' in route.params && validRouteId(route.params.routeId)) {
    const source = 'source' in route.params ? route.params.source : undefined;
    if (source !== undefined && source !== 'server' && source !== 'catalogue') throw new Error('Invalid catalogue source.');
    return {name: 'routeDetails', params: {routeId: route.params.routeId, ...(source === 'server' || source === 'catalogue' ? {source} : {})}};
  }
  if (route.name === 'trailPlan' && typeof route.params === 'object' && route.params !== null && 'routeId' in route.params && validRouteId(route.params.routeId) &&
      Object.keys(route.params).length === 1) return {name: 'trailPlan', params: {routeId: route.params.routeId}};
  throw new Error('Invalid navigation destination.');
}

function validRouteId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100 && value.trim() === value;
}
