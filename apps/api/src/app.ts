import { catalogueSpikeTransport } from './catalogue/transport';
import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { HikePlanRequestSchema, RoutePoisRequestSchema, orderedRequestPoints, type ApiError, type HealthResponse } from '@walkie/shared';
import { createRouter, RoutingError } from './routing/ors';

import { createWeather, createPois } from './enrichment';
import { createPoiDiscovery } from './poi-discovery';
import { createPreparationService, PreparationError } from './preparation/service';
import { createMistralProvider } from './preparation/provider';
import { createForecastService } from './forecast/service';
import { createScheduleWeather, type ScheduleWeatherProvider } from './forecast/weather';
import { createPlaceSearch, PlacesRequestError, type PlaceSearch } from './places/service';
import { createTimeZoneResolver, resolveWaypointZones, type TimeZoneResolver } from './timezone/resolver';

export function createApp(route = createRouter(), weather = createWeather(), pois = createPois(),
  preparationOptions?: Parameters<typeof createPreparationService>[2], discoverPois = createPoiDiscovery(),
  scheduleWeather: ScheduleWeatherProvider = createScheduleWeather(), resolveZone: TimeZoneResolver = createTimeZoneResolver(), searchPlaces: PlaceSearch = createPlaceSearch(),
  placesPerMinute = 60) {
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
  const env = preparationOptions?.env ?? process.env;
  const prepare = createPreparationService(scheduleWeather, resolveZone, {
    ...preparationOptions, env,
    mistralGenerate: preparationOptions?.mistralGenerate ??
      (env.PREPARATION_MODE === 'mistral' && env.MISTRAL_API_KEY?.trim()
        ? createMistralProvider({apiKey: env.MISTRAL_API_KEY}) : undefined),
  });
  // F5: both endpoints work on the exact route snapshot sent by the app. Neither calls the router.
  const forecast = createForecastService(scheduleWeather, resolveZone, {clock: preparationOptions?.clock});
  app.post('/api/hikes/preparation', express.json({limit: '16kb'}), async (req, res) => {
    res.json(await prepare(req.body));
  });
  app.post('/api/hikes/forecast', express.json({limit: '16kb'}), async (req, res) => {
    res.json(await forecast(req.body));
  });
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
  // F5S: place search (local gazetteer + ORS geocoder). Own per-client limit; queries and coordinates are never logged.
  const placeHits = new Map<string, number[]>();
  app.post('/api/places/search', express.json({limit: '1kb'}), async (req, res) => {
    const now = Date.now();
    const hits = (placeHits.get(req.ip ?? '-') ?? []).filter(time => time > now - 60000);
    if (hits.length >= placesPerMinute) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((hits[0]! + 60000 - now) / 1000))));
      res.status(429).json({error: {code: 'PLACES_RATE_LIMITED', message: 'Too many searches. Try again shortly.'}} satisfies ApiError);
      return;
    }
    hits.push(now); placeHits.set(req.ip ?? '-', hits);
    if (placeHits.size > 1000) for (const [client, times] of placeHits) if (!times.some(time => time > now - 60000)) placeHits.delete(client);
    try { res.json(await searchPlaces(req.body)); }
    catch (error) {
      if (error instanceof PlacesRequestError) { res.status(400).json({error: {code: 'INVALID_REQUEST', message: error.message}} satisfies ApiError); return; }
      res.status(503).json({error: {code: 'PLACES_UNAVAILABLE', message: 'Place search is unavailable.'}} satisfies ApiError);
    }
  });
  app.use(express.json({limit: '16kb'}));
  app.get('/api/health', (_req, res) => { res.json({status: 'ok'} satisfies HealthResponse); });
  app.post('/api/hikes/plan', async (req, res) => {
    const parsed = HikePlanRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: {code: 'INVALID_REQUEST', message: 'Provide distinct valid start/end coordinates, at most 8 via points without consecutive duplicates, and a YYYY-MM-DD calendar date.'}} satisfies ApiError);
      return;
    }
    const plannedRoute = await route(parsed.data);
    const [dailyWeather, pointsOfInterest] = await Promise.all([weather(plannedRoute, parsed.data.date), pois(plannedRoute)]);
    const waypointTimeZones = resolveWaypointZones(resolveZone, orderedRequestPoints(parsed.data));
    res.json({route: plannedRoute, weather: dailyWeather, pointsOfInterest, warnings: [], ...(waypointTimeZones ? {waypointTimeZones} : {})});
  });
  app.use((_req, res) => { res.status(404).json({error: {code: 'INVALID_REQUEST', message: 'Endpoint not found.'}} satisfies ApiError); });
  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof PreparationError) {
      if (error.retryAfter !== undefined) res.set('Retry-After', String(error.retryAfter));
      res.status(error.status).json({error: {code: error.code, message: error.message}} satisfies ApiError);
      return;
    }
    if (error instanceof RoutingError) {
      // Only controlled diagnostic fields: never log credentials or provider bodies.
      console.warn('Walkie routing failed', {code: error.code, reason: error.reason, upstreamStatus: error.upstreamStatus});
      res.status(error.code === 'ROUTE_NOT_FOUND' ? 404 : 503).json({error: {code: error.code, message: error.message}} satisfies ApiError);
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
