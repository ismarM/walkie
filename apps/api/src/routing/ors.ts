import { z } from 'zod';
import { orderedRequestPoints, PlannedRouteSchema, toGeoJsonCoordinate, type HikePlanRequest, type PlannedRoute } from '@walkie/shared';

export class RoutingError extends Error {
  constructor(public readonly code: 'ROUTE_NOT_FOUND' | 'ROUTING_UNAVAILABLE' | 'ROUTING_RATE_LIMITED',
    public readonly reason: 'missing_key' | 'upstream_http' | 'timeout' | 'network' | 'invalid_response' = 'upstream_http',
    public readonly upstreamStatus?: number) {
    super(code === 'ROUTE_NOT_FOUND' ? 'No hiking route was found near these points. Try different locations.' : code === 'ROUTING_RATE_LIMITED' ? 'Too many route requests. Try again in a minute.' : 'Routing is unavailable. Check server configuration or try again later.');
  }
}
const number = z.number().finite().nonnegative();
const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).rest(z.number().finite());
const responseSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(z.object({
    type: z.literal('Feature'),
    geometry: z.object({type: z.literal('LineString'), coordinates: z.array(coordinate).min(2)}),
    properties: z.object({summary: z.object({distance: number, duration: number}), ascent: number.optional(),
      segments: z.array(z.object({distance: number, duration: number})).optional(),
      way_points: z.array(z.number().int().nonnegative()).optional()}),
  })).min(1),
});
export function createRouter(apiKey = process.env.ORS_API_KEY, fetcher: typeof fetch = fetch, timeoutMs = 20000) {
  return async (input: HikePlanRequest): Promise<PlannedRoute> => {
    if (!apiKey?.trim()) throw new RoutingError('ROUTING_UNAVAILABLE', 'missing_key');
    const points = orderedRequestPoints(input);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let upstreamStatus: number | undefined;
    try {
      const response = await fetcher('https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson', {
        method: 'POST', signal: controller.signal,
        headers: {'Content-Type': 'application/json', Authorization: apiKey},
        body: JSON.stringify({coordinates: points.map(toGeoJsonCoordinate), elevation: true}),
      });
      upstreamStatus = response.status;
      // UI6: more than 40 routes a minute. The answer may have no JSON body.
      if (response.status === 429) throw new RoutingError('ROUTING_RATE_LIMITED', 'upstream_http', 429);
      const data: unknown = await response.json();
      if (!response.ok) {
        const error = z.object({error: z.object({code: z.number()})}).safeParse(data);
        if (response.status === 404 && error.success && [2009, 2010].includes(error.data.error.code)) throw new RoutingError('ROUTE_NOT_FOUND');
        throw new RoutingError('ROUTING_UNAVAILABLE', 'upstream_http', response.status);
      }
      const feature = responseSchema.parse(data).features[0]!;
      const legs = routeLegs(feature.properties, points.length, feature.geometry.coordinates.length);
      return PlannedRouteSchema.parse({
        distanceMeters: feature.properties.summary.distance,
        durationSeconds: feature.properties.summary.duration,
        elevationGainMeters: feature.properties.ascent ?? null,
        geometry: {type: 'LineString', coordinates: feature.geometry.coordinates.map(([lon, lat]) => [lon, lat])},
        ...(legs ? {legs} : {}),
      });
    } catch (error) {
      if (error instanceof RoutingError) throw error;
      throw new RoutingError('ROUTING_UNAVAILABLE', controller.signal.aborted ? 'timeout'
        : upstreamStatus !== undefined && upstreamStatus >= 400 ? 'upstream_http'
        : error instanceof TypeError ? 'network' : 'invalid_response', upstreamStatus);
    } finally { clearTimeout(timer); }
  };
}

// ORS returns one segment per pair of requested points and one way_point index per
// requested point. Legs are only derived from that data, never synthesized. With
// intermediate points the legs are required; inconsistent data is an invalid response.
function routeLegs(properties: {segments?: {distance: number; duration: number}[]; way_points?: number[]},
  pointCount: number, vertexCount: number) {
  const {segments, way_points: indices} = properties;
  const consistent = segments !== undefined && indices !== undefined && segments.length === pointCount - 1 &&
    indices.length === pointCount && indices[0] === 0 && indices[indices.length - 1] === vertexCount - 1 &&
    indices.every((value, index) => index === 0 || value >= indices[index - 1]!);
  if (!consistent) {
    if (pointCount > 2) throw new Error('Inconsistent route segments.');
    return undefined;
  }
  return segments.map((segment, index) => ({distanceMeters: segment.distance, durationSeconds: segment.duration,
    startIndex: indices[index]!, endIndex: indices[index + 1]!}));
}
