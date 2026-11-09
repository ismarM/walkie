import { PreparationDto, type PreparationContext } from '@walkie/shared';
import { serializeBoundedJson } from './context';
import { buildPreparationPrompt, MAX_PROMPT_BYTES } from './prompt';
import { PreparationError } from './service';

export const MISTRAL_ENDPOINT = 'https://api.eu.mistral.ai/v1/chat/completions';
export const MISTRAL_MODEL = 'mistral-small-2603';
export const MISTRAL_MAX_TOKENS = 4096;
const MAX_BODY_BYTES = 64 * 1024;
const invalid = () => new PreparationError(502, 'PREPARATION_INVALID_RESPONSE');
const timeout = () => new PreparationError(504, 'PREPARATION_TIMEOUT');
const unavailable = () => new PreparationError(503, 'PREPARATION_UNAVAILABLE');

/** Exact raw REST format from Mistral's OpenAPI; no SDK field-name conversion. */
export function buildMistralRequest(context: PreparationContext) {
  const prompt = buildPreparationPrompt(context);
  return serializeBoundedJson({
    model: MISTRAL_MODEL, messages: prompt.messages,
    response_format: {type: 'json_schema', json_schema: {
      name: 'hiking_preparation', strict: true, schema: prompt.responseSchema,
    }},
    stream: false, n: 1, max_tokens: MISTRAL_MAX_TOKENS, service_tier: 'standard_only',
    reasoning_effort: 'none', temperature: 0,
  }, MAX_PROMPT_BYTES);
}

async function readBody(response: Response, signal: AbortSignal): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw invalid();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => {void reader.cancel().catch(() => {});};
  signal.addEventListener('abort', cancel, {once: true});
  try {
    if (signal.aborted) throw timeout();
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) throw invalid();
      chunks.push(value);
    }
    if (signal.aborted) throw timeout();
    try {return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks)));}
    catch {throw invalid();}
  } finally {
    signal.removeEventListener('abort', cancel);
    // Do not await cancellation: even a broken/slow stream must not extend a deadline.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}

function completedContent(value: unknown): string {
  const envelope = object(value);
  if (envelope.model !== MISTRAL_MODEL || !Array.isArray(envelope.choices) || envelope.choices.length !== 1) throw invalid();
  const choice = object(envelope.choices[0]);
  const message = object(choice.message);
  if (choice.index !== 0 || choice.finish_reason !== 'stop' || message.role !== 'assistant' ||
      (message.refusal !== undefined && message.refusal !== null) ||
      (message.tool_calls != null && (!Array.isArray(message.tool_calls) || message.tool_calls.length !== 0)) ||
      message.function_call != null || typeof message.content !== 'string' || !message.content.trim() ||
      Buffer.byteLength(message.content, 'utf8') > 16 * 1024) throw invalid();
  PreparationDto.fromJson(message.content);
  return message.content;
}

function retryAfter(value: string | null): number {
  return value !== null && /^[0-9]+$/.test(value) && Number(value) > 0
    ? Math.min(86400, Number(value)) : 60;
}

/** No requests at construction, retries, tools, redirects or model/region fallbacks.
 * Contextual validation remains in the shared response validator used by service.ts.
 */
export function createMistralProvider(options: {apiKey?: string; fetch?: typeof fetch} = {}) {
  const fetcher = options.fetch ?? globalThis.fetch;
  return async (context: PreparationContext, signal: AbortSignal): Promise<string> => {
    const key = options.apiKey?.trim();
    if (!key) throw unavailable();
    const body = buildMistralRequest(context); // Validate and bound before any network access.
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort = () => {};
    const expires = performance.now() + 20000;
    try {
      return await Promise.race([
        new Promise<never>((_, reject) => {
          abort = () => {controller.abort(); reject(timeout());};
          signal.addEventListener('abort', abort, {once: true});
          timer = setTimeout(abort, 20000);
          if (signal.aborted) abort();
        }),
        (async () => {
          if (controller.signal.aborted) throw timeout();
          const response = await fetcher(MISTRAL_ENDPOINT, {
            method: 'POST', headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
            body, redirect: 'error', signal: controller.signal,
          });
          if (controller.signal.aborted) {void response.body?.cancel().catch(() => {}); throw timeout();}
          if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            if (response.status === 429) throw new PreparationError(429, 'PREPARATION_RATE_LIMITED', retryAfter(response.headers.get('Retry-After')));
            throw unavailable();
          }
          const envelope = await readBody(response, controller.signal);
          let content: string;
          try {content = completedContent(envelope);}
          catch (error) {if (error instanceof PreparationError) throw error; throw invalid();}
          if (performance.now() >= expires || controller.signal.aborted) throw timeout();
          return content;
        })(),
      ]);
    } catch (error) {
      if (error instanceof PreparationError) throw error;
      throw unavailable(); // Never retain a provider body, network error, key or cause.
    } finally {
      clearTimeout(timer); signal.removeEventListener('abort', abort); controller.abort();
    }
  };
}
