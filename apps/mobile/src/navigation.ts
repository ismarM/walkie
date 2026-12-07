import { CommonActions } from '@react-navigation/routers';

// Only identifiers belong in navigation params. Domain responses remain in sessions.
export type ScreenContracts = {
  home: undefined;
  profile: undefined;
  savedPlans: undefined;
  catalogue: undefined;
  planner: undefined;
  createRoute: undefined;
  // source 'createRoute' shows the Create Route draft's current calculation (F3).
  // Without routeId the 3D preview shows the planning session's calculation;
  // with routeId it shows that route's associated plan or cached ORS preview.
  navigationPreview: {routeId?: string} | {source: 'createRoute'} | undefined;
  preparation: {planRevision: number};
  routeDetails: {routeId: string; source?: 'server' | 'catalogue'};
};
export type MountedScreens = ScreenContracts;
export type ScreenName = keyof MountedScreens;
export type Destination = {[K in ScreenName]: {name: K; params: MountedScreens[K]}}[ScreenName];

export function destinationAction(destination: Destination) {
  if (destination.name === 'preparation' &&
      (!Number.isSafeInteger(destination.params.planRevision) || destination.params.planRevision < 0)) {
    throw new Error('A valid plan revision is required.');
  }
  if (destination.name === 'routeDetails' && !validRouteId(destination.params.routeId)) throw new Error('A route ID is required.');
  // Pop to existing destinations instead of pushing duplicate history entries.
  return CommonActions.navigate(destination.name, destination.params, {pop: true});
}

// Navigation state is not domain data; validate restored/injected route references.
export function readDestination(route: {name: string; params?: unknown}): Destination {
  if (route.name === 'savedPlans' || route.name === 'profile' || route.name === 'home' || route.name === 'planner' || route.name === 'catalogue' || route.name === 'createRoute') return {name: route.name, params: undefined};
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
  throw new Error('Invalid navigation destination.');
}

function validRouteId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100 && value.trim() === value;
}
