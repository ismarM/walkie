import express, { type ErrorRequestHandler } from 'express';
import { HikePlanRequestSchema, type ApiError, type HealthResponse } from '@walkie/shared';
import { createMockPlan } from './fixture';

export function createApp(environment = process.env.NODE_ENV ?? 'development') {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '16kb'}));
  app.get('/api/health', (_req, res) => { res.json({status: 'ok'} satisfies HealthResponse); });
  app.post('/api/hikes/plan', (req, res) => {
    if (environment !== 'development') {
      res.status(503).json({error: {code: 'ROUTING_UNAVAILABLE', message: 'Planning is only available as a development mock.'}} satisfies ApiError);
      return;
    }
    const parsed = HikePlanRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: {code: 'INVALID_REQUEST', message: 'Provide distinct valid start/end coordinates and a YYYY-MM-DD calendar date.'}} satisfies ApiError);
      return;
    }
    res.set('X-Walkie-Data-Source', 'development-mock').json(createMockPlan(parsed.data));
  });
  app.use((_req, res) => { res.status(404).json({error: {code: 'INVALID_REQUEST', message: 'Endpoint not found.'}} satisfies ApiError); });
  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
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
