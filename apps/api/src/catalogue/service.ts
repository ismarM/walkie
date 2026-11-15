import { homeRoutes, filterHomeRoutes } from '@walkie/shared';

export class CatalogueError extends Error {
  constructor(readonly code: 'INVALID_ARGUMENT' | 'NOT_FOUND', message: string) {super(message);}
}
function queryText(query: unknown): string {
  if (typeof query !== 'string' || [...query.trim()].length > 200)
    throw new CatalogueError('INVALID_ARGUMENT', 'Query must be at most 200 characters after trimming.');
  return query.trim();
}

// Domain service: no HTTP, protobuf or Connect dependencies, and no provider calls.
export function createCatalogueService() {
  function listRoutes(signal: AbortSignal) {
    signal.throwIfAborted();
    return homeRoutes;
  }
  function searchRoutes(query: unknown, signal: AbortSignal) {
    signal.throwIfAborted();
    return filterHomeRoutes(homeRoutes, queryText(query));
  }
  return {
    listRoutes,
    getRouteDetails(routeId: unknown, signal: AbortSignal) {
      signal.throwIfAborted();
      if (typeof routeId !== 'string' || !/^[a-z0-9-]{1,64}$/.test(routeId))
        throw new CatalogueError('INVALID_ARGUMENT', 'Provide a valid route ID.');
      const route = homeRoutes.find(item => item.id === routeId);
      if (!route) throw new CatalogueError('NOT_FOUND', 'Route not found.');
      return {route, geometry: {reason: 'not-sourced'}, waypoints: {reason: 'not-sourced'}};
    },
    searchRoutes,
    *streamRoutes(query: unknown, signal: AbortSignal) {
      const routes = searchRoutes(query, signal);
      let sequence = 0;
      for (const route of routes) {
        signal.throwIfAborted();
        yield {route, sequence: ++sequence};
      }
    },
  };
}
