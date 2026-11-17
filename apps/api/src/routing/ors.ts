import { z } from 'zod';
import { PlannedRouteSchema, toGeoJsonCoordinate, type HikePlanRequest, type PlannedRoute } from '@walkie/shared';

export class RoutingError extends Error {
  constructor(public readonly code: 'ROUTE_NOT_FOUND' | 'ROUTING_UNAVAILABLE',
    public readonly reason: 'missing_key' | 'upstream_http' | 'timeout' | 'network' | 'invalid_response' = 'upstream_http',
    public readonly upstreamStatus?: number) {
    super(code === 'ROUTE_NOT_FOUND' ? 'No hiking route was found near these points. Try different locations.' : 'Routing is unavailable. Check server configuration or try again later.');
  }
}
const number = z.number().finite().nonnegative();
const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).rest(z.number().finite());
const responseSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(z.object({
    type: z.literal('Feature'),
    geometry: z.object({type: z.literal('LineString'), coordinates: z.array(coordinate).min(2)}),
    properties: z.object({summary: z.object({distance: number, duration: number}), ascent: number.optional()}),
  })).min(1),
});
export function createRouter(apiKey = process.env.ORS_API_KEY, fetcher: typeof fetch = fetch, timeoutMs = 20000) {
  return async (input: HikePlanRequest): Promise<PlannedRoute> => {
    if (!apiKey?.trim()) throw new RoutingError('ROUTING_UNAVAILABLE', 'missing_key');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let upstreamStatus: number | undefined;
    try {
      const response = await fetcher('https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson', {
        method: 'POST', signal: controller.signal,
        headers: {'Content-Type': 'application/json', Authorization: apiKey},
        body: JSON.stringify({coordinates: [toGeoJsonCoordinate(input.start), toGeoJsonCoordinate(input.end)], elevation: true}),
      });
      upstreamStatus = response.status;
      const data: unknown = await response.json();
      if (!response.ok) {
        const error = z.object({error: z.object({code: z.number()})}).safeParse(data);
        if (response.status === 404 && error.success && [2009, 2010].includes(error.data.error.code)) throw new RoutingError('ROUTE_NOT_FOUND');
        throw new RoutingError('ROUTING_UNAVAILABLE', 'upstream_http', response.status);
      }
      const feature = responseSchema.parse(data).features[0]!;
      return PlannedRouteSchema.parse({
        distanceMeters: feature.properties.summary.distance,
        durationSeconds: feature.properties.summary.duration,
        elevationGainMeters: feature.properties.ascent ?? null,
        geometry: {type: 'LineString', coordinates: feature.geometry.coordinates.map(([lon, lat]) => [lon, lat])},
      });
    } catch (error) {
      if (error instanceof RoutingError) throw error;
      throw new RoutingError('ROUTING_UNAVAILABLE', controller.signal.aborted ? 'timeout'
        : upstreamStatus !== undefined && upstreamStatus >= 400 ? 'upstream_http'
        : error instanceof TypeError ? 'network' : 'invalid_response', upstreamStatus);
    } finally { clearTimeout(timer); }
  };
}
