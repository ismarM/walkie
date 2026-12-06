import { useCallback, useEffect, useRef, useState } from 'react';
import { PLACE_QUERY_MIN, type GeoPoint, type PlaceCandidate, type PlaceSearchResponse } from '@walkie/shared';
import { PlanCancelledError } from './api';
import { PlaceSearchError, searchPlaces } from './places-api';

export type PlaceSearchState =
  | {kind: 'idle'} | {kind: 'loading'}
  | {kind: 'results'; results: PlaceCandidate[]; partial: boolean; attributions: PlaceSearchResponse['attributions']}
  | {kind: 'empty'; partial: boolean}
  | {kind: 'error'; reason: PlaceSearchError['kind']; message: string};

const CACHE_SIZE = 20;
/** F5S place search: debounce, minimum length, cancellation, stale-response protection and a small session cache.
 * UI-free. It never touches the route draft: choosing a result is the caller's explicit command. */
export function usePlaceSearch(options: {debounceMs?: number; focus?: () => GeoPoint | undefined; fetcher?: typeof fetch} = {}) {
  const {debounceMs = 300, focus, fetcher} = options;
  const [text, setTextState] = useState('');
  const [state, setState] = useState<PlaceSearchState>({kind: 'idle'});
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cache = useRef(new Map<string, PlaceSearchResponse>());
  const last = useRef<string | null>(null);
  const focusRef = useRef(focus); focusRef.current = focus;

  const cancel = useCallback(() => {
    sequence.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null; controller.current?.abort(); controller.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const show = useCallback((response: PlaceSearchResponse) => {
    const partial = response.coverage === 'partial';
    setState(response.results.length ? {kind: 'results', results: response.results, partial, attributions: response.attributions} : {kind: 'empty', partial});
  }, []);
  const run = useCallback(async (query: string, forceRemote: boolean) => {
    const id = ++sequence.current;
    const key = `${query.toLowerCase()}|${forceRemote}`;
    const hit = cache.current.get(key);
    if (hit) { show(hit); last.current = key; return; }
    controller.current?.abort();
    const next = new AbortController(); controller.current = next;
    setState({kind: 'loading'});
    try {
      const url = process.env.EXPO_PUBLIC_API_URL ?? '';
      const point = focusRef.current?.();
      const response = await searchPlaces(url, {query, ...(point ? {focus: point} : {}), ...(forceRemote ? {forceRemote: true} : {})}, fetcher, 8000, next.signal);
      if (id !== sequence.current) return; // a newer request or a cancel superseded this one
      // Partial answers are not cached: the missing provider may be back a moment later.
      if (response.coverage !== 'partial') { cache.current.delete(key); cache.current.set(key, response); if (cache.current.size > CACHE_SIZE) cache.current.delete(cache.current.keys().next().value!); }
      last.current = key; show(response);
    } catch (error) {
      if (id !== sequence.current || error instanceof PlanCancelledError) return;
      last.current = null;
      setState(error instanceof PlaceSearchError ? {kind: 'error', reason: error.kind, message: error.message} : {kind: 'error', reason: 'unavailable', message: ''});
    }
  }, [fetcher, show]);

  const setText = useCallback((value: string) => {
    setTextState(value);
    const query = value.trim().replace(/\s+/g, ' ');
    cancel();
    if (query.length < PLACE_QUERY_MIN) { last.current = null; setState({kind: 'idle'}); return; }
    if (last.current === `${query.toLowerCase()}|false`) return;
    timer.current = setTimeout(() => { timer.current = null; void run(query, false); }, debounceMs);
  }, [cancel, run, debounceMs]);
  const retry = useCallback(() => {
    const query = text.trim().replace(/\s+/g, ' ');
    if (query.length >= PLACE_QUERY_MIN) { cancel(); void run(query, false); }
  }, [text, cancel, run]);
  /** Explicit "search addresses and places": asks the remote provider even if local results exist. */
  const searchRemote = useCallback(() => {
    const query = text.trim().replace(/\s+/g, ' ');
    if (query.length >= PLACE_QUERY_MIN) { cancel(); void run(query, true); }
  }, [text, cancel, run]);
  const reset = useCallback(() => { cancel(); setTextState(''); setState({kind: 'idle'}); last.current = null; }, [cancel]);
  return {text, setText, state, retry, searchRemote, reset, cancel};
}
export type PlaceSearchSession = ReturnType<typeof usePlaceSearch>;
