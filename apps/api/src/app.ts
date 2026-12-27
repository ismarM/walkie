import { catalogueSpikeTransport } from './catalogue/transport';
import { catalogueStatic } from './catalogue/static';
import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { HikePlanRequestSchema, PlanOptionsSchema, MapAreaRequestSchema, RoutePoisRequestSchema, orderedRequestPoints, type ApiError, type HealthResponse } from '@walkie/shared';
import { createRouter, RoutingError } from './routing/ors';

import { createWeather, createPois } from './enrichment';
import { createPoiDiscovery } from './poi-discovery';
import { ForecastError } from './forecast/errors';
import { createDaylightService } from './forecast/daylight';
import { createForecastService } from './forecast/service';
import { createScheduleWeather, type ScheduleWeatherProvider } from './forecast/weather';
import { createPlaceSearch, PlacesRequestError, type PlaceSearch } from './places/service';
import { createMapArea, type MapArea } from './print-map/service';
import { createTimeZoneResolver, resolveWaypointZones, type TimeZoneResolver } from './timezone/resolver';

/** Requests per client in the last minute. Returns the seconds to wait, or 0 when the request is allowed. */
function clientLimit(perMinute: number) {
  const clients = new Map<string, number[]>();
  return (ip = '-') => {
    const now = Date.now(), hits = (clients.get(ip) ?? []).filter(time => time > now - 60000);
    if (hits.length >= perMinute) return Math.max(1, Math.ceil((hits[0]! + 60000 - now) / 1000));
    hits.push(now); clients.set(ip, hits);
    if (clients.size > 1000) for (const [client, times] of clients) if (!times.some(time => time > now - 60000)) clients.delete(client);
    return 0;
  };
}

export function createApp(route = createRouter(), weather = createWeather(), pois = createPois(),
  forecastOptions: {clock?: () => Date} = {}, discoverPois = createPoiDiscovery(),
  scheduleWeather: ScheduleWeatherProvider = createScheduleWeather(), resolveZone: TimeZoneResolver = createTimeZoneResolver(), searchPlaces: PlaceSearch = createPlaceSearch(),
  placesPerMinute = 60, daylight: ReturnType<typeof createDaylightService> = createDaylightService(fetch, forecastOptions.clock),
  mapArea: MapArea = createMapArea(), mapAreasPerMinute = 30) {
  const app = express();
  app.disable('x-powered-by');
  // Correlate device requests with the backend without logging locations or bodies.
  app.use('/api/hikes/plan', (_req, res, next) => {
    const requestId = randomUUID();
    const started = Date.now();
    res.set('X-Walkie-Request-Id', requestId);
    if (process.env.NODE_ENV !== 'production') {
      res.once('finish', () => console.info('Walkie planning response', {
        requestId, status: res.statusCode, elapsedMs: Date.now() - started,
      }));
    }
    next();
  });
  app.use(catalogueSpikeTransport());
  // F6C C2: the versioned static catalogue (read-only files), served like a static host would.
  app.use(catalogueStatic());
  // F5: the forecast works on the exact route snapshot sent by the app and never calls the router.
  // F5R: there is no AI preparation endpoint; clothing and packing are deterministic rules in the app.
  const forecast = createForecastService(scheduleWeather, resolveZone, {clock: forecastOptions.clock});
  app.post('/api/hikes/forecast', express.json({limit: '16kb'}), async (req, res) => {
    res.json(await forecast(req.body));
  });
  // F6b D13: sunrise/sunset at a trail start (no walking-time model needed).
  app.post('/api/hikes/daylight', express.json({limit: '1kb'}), async (req, res) => { res.json(await daylight(req.body)); });
  // F4: on-demand POI discovery along a calculated line. Own body limit for dense
  // geometry (≤3993 vertices); provider failures are reported as coverage, never 5xx.
  app.post('/api/hikes/pois', express.json({limit: '192kb'}), async (req, res) => {
    const parsed = RoutePoisRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: {code: 'INVALID_REQUEST', message: 'Provide a LineString in Slovenia with 2 to 3993 [longitude, latitude] vertices.'}} satisfies ApiError);
      return;
    }
    res.json(await discoverPois(parsed.data));
  });
  const placeLimit = clientLimit(placesPerMinute), mapAreaLimit = clientLimit(mapAreasPerMinute);
  // UI3: relief, roads and paths for one map of the PDF. Only an area and a picture size are sent, never the route.
  app.post('/api/hikes/map-area', express.json({limit: '1kb'}), async (req, res) => {
    const parsed = MapAreaRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: {code: 'INVALID_REQUEST', message: 'Provide an area in Slovenia, a picture size and whether roads are needed.'}} satisfies ApiError);
      return;
    }
    const retryAfter = mapAreaLimit(req.ip);
    if (retryAfter) {
      res.set('Retry-After', String(retryAfter));
      res.status(429).json({error: {code: 'MAP_RATE_LIMITED', message: 'Too many map requests. Try again shortly.'}} satisfies ApiError);
      return;
    }
    res.json(await mapArea(parsed.data));
  });
  // F5S: place search (local gazetteer + ORS geocoder). Own per-client limit; queries and coordinates are never logged.
  app.post('/api/places/search', express.json({limit: '1kb'}), async (req, res) => {
    const retryAfter = placeLimit(req.ip);
    if (retryAfter) {
      res.set('Retry-After', String(retryAfter));
      res.status(429).json({error: {code: 'PLACES_RATE_LIMITED', message: 'Too many searches. Try again shortly.'}} satisfies ApiError);
      return;
    }
    try { res.json(await searchPlaces(req.body)); }
    catch (error) {
      if (error instanceof PlacesRequestError) { res.status(400).json({error: {code: 'INVALID_REQUEST', message: error.message}} satisfies ApiError); return; }
      res.status(503).json({error: {code: 'PLACES_UNAVAILABLE', message: 'Place search is unavailable.'}} satisfies ApiError);
    }
  });
  app.use(express.json({limit: '16kb'}));
  app.get('/api/health', (_req, res) => { res.json({status: 'ok'} satisfies HealthResponse); });
  app.post('/api/hikes/plan', async (req, res) => {
    const parsed = HikePlanRequestSchema.safeParse(req.body), options = PlanOptionsSchema.safeParse(req.body);
    if (!parsed.success || !options.success) {
      res.status(400).json({error: {code: 'INVALID_REQUEST', message: 'Provide distinct valid start/end coordinates, at most 8 via points without consecutive duplicates, and a YYYY-MM-DD calendar date.'}} satisfies ApiError);
      return;
    }
    const plannedRoute = await route(parsed.data);
    // UI6: a caller that shows only the route does not wait for, or spend, an Open-Meteo and an Overpass request.
    const [dailyWeather, pointsOfInterest] = options.data.routeOnly ? [{status: 'unavailable' as const, samples: []}, {status: 'unavailable' as const, items: []}]
      : await Promise.all([weather(plannedRoute, parsed.data.date), pois(plannedRoute)]);
    const waypointTimeZones = resolveWaypointZones(resolveZone, orderedRequestPoints(parsed.data));
    res.json({route: plannedRoute, weather: dailyWeather, pointsOfInterest, warnings: [], ...(waypointTimeZones ? {waypointTimeZones} : {})});
  });
  app.use((_req, res) => { res.status(404).json({error: {code: 'INVALID_REQUEST', message: 'Endpoint not found.'}} satisfies ApiError); });
  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ForecastError) {
      if (error.retryAfter !== undefined) res.set('Retry-After', String(error.retryAfter));
      res.status(error.status).json({error: {code: error.code, message: error.message}} satisfies ApiError);
      return;
    }
    if (error instanceof RoutingError) {
      // Only controlled diagnostic fields: never log credentials or provider bodies.
      console.warn('Walkie routing failed', {code: error.code, reason: error.reason, upstreamStatus: error.upstreamStatus});
      res.status(error.code === 'ROUTE_NOT_FOUND' ? 404 : error.code === 'ROUTING_RATE_LIMITED' ? 429 : 503).json({error: {code: error.code, message: error.message}} satisfies ApiError);
      return;
    }
    const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
    const invalid = status === 400 || status === 413 || status === 415;
    res.status(invalid ? Number(status) : 500).json({error: {
      code: invalid ? 'INVALID_REQUEST' : 'INTERNAL_ERROR',
      message: invalid ? 'Invalid JSON request or request body too large.' : 'An unexpected server error occurred.',
    }} satisfies ApiError);
  };
  app.use(errorHandler);
  return app;
}
