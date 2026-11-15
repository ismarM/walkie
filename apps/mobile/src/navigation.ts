import { CommonActions } from '@react-navigation/routers';

// Only identifiers belong in navigation params. Domain responses remain in sessions.
export type ScreenContracts = {
  home: undefined;
  planner: undefined;
  preparation: {planRevision: number};
  routeDetails: {routeId: string};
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
  if (route.name === 'home' || route.name === 'planner') return {name: route.name, params: undefined};
  if (route.name === 'preparation' && typeof route.params === 'object' && route.params !== null &&
      'planRevision' in route.params && typeof route.params.planRevision === 'number' &&
      Number.isSafeInteger(route.params.planRevision) && route.params.planRevision >= 0) {
    return {name: 'preparation', params: {planRevision: route.params.planRevision}};
  }
  if (route.name === 'routeDetails' && typeof route.params === 'object' && route.params !== null &&
      'routeId' in route.params && validRouteId(route.params.routeId)) {
    return {name: 'routeDetails', params: {routeId: route.params.routeId}};
  }
  throw new Error('Invalid navigation destination.');
}

function validRouteId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100 && value.trim() === value;
}
