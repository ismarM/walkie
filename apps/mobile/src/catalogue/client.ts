import type { PublishedRouteDetails } from '../route-details';
import { createClient, Code, ConnectError } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import { CatalogueSpikeService } from '@walkie/shared/src/gen/walkie/spike/v1/catalogue_pb';
import type { HomeRoute } from '@walkie/shared';
import { decodeCatalogueRoute } from '@walkie/shared/src/catalogue-wire';

function collection(routes: Parameters<typeof decodeCatalogueRoute>[0][]): HomeRoute[] {
  const decoded = routes.map(decodeCatalogueRoute);
  if (new Set(decoded.map(route => route.id)).size !== decoded.length) throw new Error('Duplicate catalogue record');
  return decoded;
}
export type CatalogueStreamEvent = {type:'message'; routeId:string; sequence:number} | {type:'complete'};
export function createCatalogueClient(baseUrl: string, fetcher: typeof globalThis.fetch, observe?: (event:CatalogueStreamEvent) => void) {
  const client = createClient(CatalogueSpikeService, createGrpcWebTransport({
    baseUrl, fetch: fetcher, useBinaryFormat: true, defaultTimeoutMs: 10000,
  }));
  return {
    async list(signal: AbortSignal) {
      const result = await client.listRoutes({}, {signal});
      return collection(result.routes);
    },
    async search(query: string, signal: AbortSignal) {
      if ([...query.trim()].length > 200) throw new ConnectError('Invalid query', Code.InvalidArgument);
      return collection((await client.searchRoutes({query: query.trim()}, {signal})).routes);
    },
    async details(routeId: string, signal: AbortSignal): Promise<PublishedRouteDetails> {
      if (!/^[a-z0-9-]{1,64}$/.test(routeId)) throw new ConnectError('Invalid route ID', Code.InvalidArgument);
      const result = await client.getRouteDetails({routeId}, {signal});
      const route = decodeCatalogueRoute(result.route);
      if (route.id !== routeId || result.geometry?.reason !== 'not-sourced' || result.waypoints?.reason !== 'not-sourced')
        throw new Error('Invalid route details');
      return {route, geometry: {status: 'unavailable', reason: 'not-sourced'},
        waypoints: {status: 'unavailable', reason: 'not-sourced'}};
    },
    async *stream(query: string, signal: AbortSignal) {
      let expected = 1;
      const ids = new Set<string>();
      for await (const message of client.streamRoutes({query}, {signal})) {
        const route = decodeCatalogueRoute(message.route);
        if (message.sequence !== expected++ || ids.has(route.id)) throw new Error('Invalid stream order');
        ids.add(route.id);
        observe?.({type:'message', routeId:route.id, sequence:message.sequence});
        yield route;
      }
      observe?.({type:'complete'});
    },
  };
}
