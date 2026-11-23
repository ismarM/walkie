import { useEffect, useState } from 'react';
import type { HikePlanResponse, HomeRoute } from '@walkie/shared';
import { PlanClientError, requestRoutePreview } from './api';
import { localCalendarDate } from './planning';
import { supportedPreset } from './route-details';
import { strings } from './strings';

// Preview state is independent of Planner and is never used by AI preparation.
export type RoutePreview =
  | {status: 'unsupported'}
  | {status: 'loading'}
  | {status: 'error'; message: string}
  | {status: 'available'; plan: HikePlanResponse; date: string; routeId: string};
type Available = Extract<RoutePreview, {status: 'available'}>;
let epoch = 0;
const cache = new Map<string, Available>();
const pending = new Map<string, Promise<RoutePreview>>();
const latest = new Map<string, string>();
export function cachedRoutePreview(routeId: string): Available | null {
  const key = latest.get(routeId);
  const result = key ? cache.get(key) : null;
  return result?.date === localCalendarDate() ? result : null;
}
export function resetRoutePreviews() { epoch++; cache.clear(); pending.clear(); latest.clear(); }
function previewKey(route: HomeRoute) {
  const preset = supportedPreset(route);
  return preset ? JSON.stringify([process.env.EXPO_PUBLIC_API_URL, route.id, preset.start, preset.end, localCalendarDate()]) : null;
}
async function loadPreview(route: HomeRoute, key: string): Promise<RoutePreview> {
  const requestEpoch = epoch;
  const preset = supportedPreset(route);
  if (!preset) return {status: 'unsupported'};
  const url = process.env.EXPO_PUBLIC_API_URL;
  if (!url) return {status: 'error', message: strings.errors.configuration};
  const date = localCalendarDate();
  try {
    const plan = await requestRoutePreview(url, {start: preset.start, end: preset.end, date});
    const entry = {status: 'available', plan, date, routeId: route.id} as const;
    if (epoch === requestEpoch) cache.set(key, entry);
    return entry;
  } catch (cause) {
    return {status: 'error', message: cause instanceof PlanClientError ? cause.message : strings.errors.unavailable};
  }
}
export function useRoutePreview(route: HomeRoute | null, enabled = true): RoutePreview & {retry: () => void} {
  const key = route && enabled ? previewKey(route) : null;
  const [state, setState] = useState<{key: string; result: RoutePreview} | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!route || !key) return;
    latest.set(route.id, key);
    if (cache.has(key)) return;
    let alive = true;
    const flight = pending.get(key) ?? loadPreview(route, key).finally(() => pending.delete(key));
    pending.set(key, flight);
    void flight.then(result => { if (alive) setState({key, result}); });
    return () => { alive = false; };
  }, [key, attempt]);
  const result: RoutePreview = !key ? {status: 'unsupported'} : cache.get(key) ??
    (state?.key === key ? state.result : {status: 'loading'});
  return {...result, retry: () => { setState(null); setAttempt(value => value + 1); }};
}
