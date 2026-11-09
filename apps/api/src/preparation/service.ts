import {
  PlannedRouteSchema, PreparationDto, PreparationNoticeCodeSchema,
  PreparationRequestSchema, PreparationResponseSchema,
  type ApiError, type PreparationContext, type PreparationResponse,
} from '@walkie/shared';
import { createRouter } from '../routing/ors';
import { createWeather, createPois } from '../enrichment';
import { createPreparationContext, PreparationSizeError, serializeBoundedJson } from './context';
import { buildPreparationPrompt } from './prompt';
import { generateMockPreparation } from './mock';

type ErrorCode = ApiError['error']['code'];
export class PreparationError extends Error {
  constructor(public readonly status: number, public readonly code: ErrorCode,
    public readonly retryAfter?: number) {
    super(code === 'INVALID_REQUEST' ? 'Invalid preparation request or input too large.' : 'Preparation could not be generated.');
  }
}
const unavailable = () => new PreparationError(503, 'PREPARATION_UNAVAILABLE');
const timeout = () => new PreparationError(504, 'PREPARATION_TIMEOUT');
const invalidOutput = () => new PreparationError(502, 'PREPARATION_INVALID_RESPONSE');

/** Single-process demo limits; reservation happens synchronously before retrieval. */
export function createPreparationUsageGuard() {
  let inFlight = false;
  let attempts: number[] = [];
  let day = '';
  let daily = 0;
  return (now: number) => {
    const utcDay = new Date(now).toISOString().slice(0, 10);
    if (utcDay !== day) {day = utcDay; daily = 0;}
    attempts = attempts.filter(time => time > now - 60000);
    const retry = inFlight ? 1 : daily >= 100
      ? Math.ceil((Date.parse(`${utcDay}T00:00:00Z`) + 86400000 - now) / 1000)
      : attempts.length >= 6 ? Math.ceil((attempts[0]! + 60000 - now) / 1000) : 0;
    if (retry) throw new PreparationError(429, 'PREPARATION_RATE_LIMITED', Math.max(1, retry));
    inFlight = true; daily++; attempts.push(now);
    return () => {inFlight = false;};
  };
}
const reserveProcessAttempt = createPreparationUsageGuard();

export function createPreparationCooldown() {
  let until = 0;
  return {
    check(now: number) {
      if (now < until) throw new PreparationError(429, 'PREPARATION_RATE_LIMITED', Math.ceil((until - now) / 1000));
    },
    block(now: number, seconds: number) {until = Math.max(until, now + seconds * 1000);},
  };
}
const processCooldown = createPreparationCooldown();

type Generation = (context: PreparationContext, signal: AbortSignal) => Promise<string>;
type Options = {
  env?: Partial<Pick<NodeJS.ProcessEnv, 'PREPARATION_MODE' | 'NODE_ENV' | 'MISTRAL_API_KEY'>>;
  generate?: Generation;
  // Explicit injection only until the separately authorized live preflight passes.
  mistralGenerate?: Generation;
  cooldown?: ReturnType<typeof createPreparationCooldown>;
  clock?: () => Date;
  reserve?: ReturnType<typeof createPreparationUsageGuard>;
  deadlines?: Partial<{overall: number; route: number; enrichment: number; generation: number}>;
};

// Also settles when an injected operation ignores cancellation. No later stage starts.
async function bounded<T>(operation: () => Promise<T>, ms: number, signal: AbortSignal,
  failure: () => Error): Promise<T> {
  if (signal.aborted) throw timeout();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort = () => {};
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        abort = () => reject(timeout());
        signal.addEventListener('abort', abort, {once: true});
        timer = setTimeout(() => reject(failure()), ms);
      }),
      Promise.resolve().then(() => {if (signal.aborted) throw timeout(); return operation();}),
    ]);
  } finally {clearTimeout(timer); signal.removeEventListener('abort', abort);}
}

export function createPreparationService(
  route: ReturnType<typeof createRouter>, weather: ReturnType<typeof createWeather>,
  pois: ReturnType<typeof createPois>, options: Options = {},
) {
  const {env = process.env, generate = generateMockPreparation, clock = () => new Date(),
    reserve = reserveProcessAttempt, cooldown = processCooldown} = options;
  const deadlines = {overall: 40000, route: 10000, enrichment: 8000, generation: 20000, ...options.deadlines};
  return async (input: unknown): Promise<PreparationResponse> => {
    const parsed = PreparationRequestSchema.safeParse(input);
    if (!parsed.success) throw new PreparationError(400, 'INVALID_REQUEST');
    let source: PreparationResponse['source'];
    let generation: Generation;
    if (env.PREPARATION_MODE === 'mock' && ['development', 'test'].includes(env.NODE_ENV ?? '')) {
      source = 'mock'; generation = generate;
    } else if (env.PREPARATION_MODE === 'mistral' && env.MISTRAL_API_KEY?.trim() && options.mistralGenerate) {
      source = 'mistral'; generation = options.mistralGenerate;
      cooldown.check(clock().getTime());
    } else {
      throw unavailable();
    }
    const release = reserve(clock().getTime());
    const controller = new AbortController();
    const expiresAt = performance.now() + deadlines.overall;
    const timer = setTimeout(() => controller.abort(), deadlines.overall);
    const signal = controller.signal;
    const checkDeadline = () => {
      if (performance.now() >= expiresAt) controller.abort();
      if (signal.aborted) throw timeout();
    };
    try {
      let context: PreparationContext;
      try {
        const plannedRoute = PlannedRouteSchema.parse(await bounded(() => route(parsed.data.hike), deadlines.route, signal, unavailable));
        checkDeadline();
        const [forecast, pointsOfInterest] = await Promise.all([
          bounded(() => weather(plannedRoute, parsed.data.hike.date), deadlines.enrichment, signal, unavailable)
            .catch(() => ({status: 'unavailable' as const, samples: []})),
          bounded(() => pois(plannedRoute), deadlines.enrichment, signal, unavailable)
            .catch(() => ({status: 'unavailable' as const, items: []})),
        ]);
        checkDeadline();
        context = createPreparationContext(parsed.data, {route: plannedRoute, weather: forecast, pointsOfInterest, warnings: []}, clock());
        buildPreparationPrompt(context); // Enforce the existing validated prompt boundary before generation.
      } catch (error) {
        if (error instanceof PreparationSizeError) throw new PreparationError(413, 'INVALID_REQUEST');
        if (error instanceof PreparationError) throw error;
        throw unavailable();
      }
      let json: string;
      try {
        checkDeadline();
        json = await bounded(() => generation(context, signal), deadlines.generation, signal, timeout);
      } catch (error) {
        if (source === 'mistral' && error instanceof PreparationError && error.status === 429) {
          cooldown.block(clock().getTime(), error.retryAfter ?? 60);
        }
        if (error instanceof PreparationSizeError) throw new PreparationError(413, 'INVALID_REQUEST');
        if (error instanceof PreparationError) throw error;
        throw unavailable();
      }
      try {
        if (typeof json !== 'string' || Buffer.byteLength(json, 'utf8') > 16 * 1024) throw invalidOutput();
        const suggestions = PreparationDto.fromJson(json).toJSON();
        const noticeCodes = PreparationNoticeCodeSchema.options.filter(code => {
          switch (code) {
            case 'WEATHER_UNAVAILABLE': return context.weather.status === 'unavailable';
            case 'POIS_UNAVAILABLE': return context.pointsOfInterest.status === 'unavailable';
            case 'NO_POIS_FOUND': return context.pointsOfInterest.status === 'available' && context.pointsOfInterest.items.length === 0;
            case 'POIS_TRUNCATED': return context.pointsOfInterest.omittedCount > 0;
            case 'ELEVATION_UNAVAILABLE': return context.route.elevationGainMeters === null;
          }
        });
        const response = PreparationResponseSchema.parse({schemaVersion: 1, requestId: parsed.data.requestId,
          source, context, suggestions, noticeCodes});
        serializeBoundedJson(response, 32 * 1024);
        checkDeadline();
        return response;
      } catch (error) {
        if (error instanceof PreparationError) throw error;
        throw invalidOutput();
      }
    } finally {clearTimeout(timer); controller.abort(); release();}
  };
}
