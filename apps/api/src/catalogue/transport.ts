import { Code, ConnectError, type HandlerContext } from '@connectrpc/connect';
import { expressConnectMiddleware } from '@connectrpc/connect-express';
import { encodeCatalogueRoute } from '@walkie/shared/src/catalogue-wire';
import { CatalogueSpikeService } from '@walkie/shared/src/gen/walkie/spike/v1/catalogue_pb';
import { CatalogueError, createCatalogueService } from './service';

export type SpikeEvent = {event: 'write' | 'cancel' | 'complete'; sequence: number};
function rpcError(error: unknown, signal: AbortSignal): ConnectError {
  if (signal.aborted) return new ConnectError('Request cancelled.', Code.Canceled);
  if (error instanceof CatalogueError)
    return new ConnectError(error.message, error.code === 'NOT_FOUND' ? Code.NotFound : Code.InvalidArgument);
  if (error instanceof ConnectError && error.code !== Code.Internal && error.code !== Code.Unknown) return error;
  return new ConnectError('Catalogue request failed.', Code.Internal);
}
export function catalogueSpikeTransport(options: {
  service?: ReturnType<typeof createCatalogueService>;
  observe?: (event: SpikeEvent) => void;
  // Injection seam for deterministic cancellation/error tests; no production delays.
  beforeWrite?: (sequence: number, context: HandlerContext) => Promise<void>;
} = {}) {
  const service = options.service ?? createCatalogueService();
  function unary<T>(context: HandlerContext, work: () => T): T {
    try {context.signal.throwIfAborted(); return work();}
    catch (error) {throw rpcError(error, context.signal);}
  }
  return expressConnectMiddleware({connect: false, grpc: false, grpcWeb: true,
    readMaxBytes: 2048, writeMaxBytes: 65536,
    routes(router) {
      router.service(CatalogueSpikeService, {
        listRoutes(_request, context) {
          return unary(context, () => ({routes: service.listRoutes(context.signal).map(encodeCatalogueRoute)}));
        },
        getRouteDetails(request, context) {
          return unary(context, () => {
            const details = service.getRouteDetails(request.routeId, context.signal);
            return {...details, route: encodeCatalogueRoute(details.route)};
          });
        },
        searchRoutes(request, context) {
          return unary(context, () => ({routes: service.searchRoutes(request.query, context.signal).map(encodeCatalogueRoute)}));
        },
        async *streamRoutes(request, context) {
          let sequence = 0;
          const cancelled = () => options.observe?.({event: 'cancel', sequence});
          context.signal.addEventListener('abort', cancelled, {once: true});
          try {
            for (const message of service.streamRoutes(request.query, context.signal)) {
              await options.beforeWrite?.(message.sequence, context);
              context.signal.throwIfAborted();
              sequence = message.sequence;
              options.observe?.({event: 'write', sequence});
              yield {route: encodeCatalogueRoute(message.route), sequence};
            }
            options.observe?.({event: 'complete', sequence});
          } catch (error) {throw rpcError(error, context.signal);}
          finally { context.signal.removeEventListener('abort', cancelled); }
        },
      });
    },
  });
}
