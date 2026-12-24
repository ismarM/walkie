import { useEffect, useMemo, useRef, useState } from 'react';
import { preparePlan, type SelectedRouteSnapshot } from '@walkie/shared';
import { requestForecast } from '../api';
import type { PlanScheduleSession } from '../plan-schedule';
import { createRequestVersion } from '../planning';
import { PreparationClientError } from '../preparation-api';
import { prepStrings } from '../strings';

// Correlation only: session-local sequence, with no device/user identifiers.
let requestSequence = 0;
export type ForecastBusy = {kind: 'idle'} | {kind: 'loading'} | {kind: 'error'; message: string};

/** Schedule, hourly forecast and checklist of the EXACT selected route (F5, F5R). It never calculates or requests a route.
 * Mount it once per opened plan (key it by `schedule.epoch`): opening a plan never refreshes its forecast, a later change does. */
export function usePreparation(route: SelectedRouteSnapshot | null, schedule: PlanScheduleSession, active: boolean) {
  const {departureDateTime, pace, forecast: stored, zones} = schedule.state;
  const prepared = useMemo(() => route && preparePlan(route, {departureDateTime, pace, forecast: stored}), [route, departureDateTime, pace, stored]);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState<ForecastBusy>({kind: 'idle'});
  const version = useRef(createRequestVersion()).current;
  const abort = useRef<AbortController | null>(null);
  const routeId = route?.fingerprint ?? null, scheduleId = prepared?.scheduleFingerprint ?? null;
  const baseline = useRef({route: routeId, schedule: scheduleId});
  const zoneAsked = useRef<string | null>(null);
  const zone = route?.waypoints[0]?.timeZone ?? null;

  useEffect(() => () => { version.next(); abort.current?.abort(); }, [version]);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer);
  }, [active]);

  async function load(purpose: 'forecast' | 'zones' = 'forecast') {
    const url = process.env.EXPO_PUBLIC_API_URL;
    if (!route || !prepared) return;
    if (!url) { setBusy({kind: 'error', message: prepStrings.noConnection}); return; }
    if (purpose === 'forecast') baseline.current = {route: routeId, schedule: scheduleId};
    abort.current?.abort();
    const controller = new AbortController(); abort.current = controller;
    const current = version.next();
    setBusy({kind: 'loading'});
    try {
      const response = await requestForecast(url, {schemaVersion: 2, requestId: `forecast_${++requestSequence}`, route,
        schedule: purpose === 'zones' ? {departureDateTime: null, pace: null} : prepared.inputs}, controller.signal);
      if (!version.isCurrent(current)) return;
      schedule.patch({zones: response.waypointTimeZones ?? zones, ...(purpose === 'forecast' ? {forecast: {routeFingerprint: response.routeFingerprint,
        scheduleFingerprint: prepared.scheduleFingerprint, weather: response.weather}} : {})});
      setBusy({kind: 'idle'});
    } catch (error) {
      if (!version.isCurrent(current)) return;
      setBusy({kind: 'error', message: error instanceof PreparationClientError ? error.message : prepStrings.forecastFailed});
    }
  }
  // Older plans carry no destination zone: it is resolved once, online, from the coordinates (never the device).
  useEffect(() => {
    if (active && route && zone === null && zoneAsked.current !== route.fingerprint) { zoneAsked.current = route.fingerprint; void load('zones'); }
  }, [active, routeId, zone]);
  // After a change made in this session (departure, pace, breaks, route) the forecast follows; opening a plan never refreshes it.
  const available = prepared?.schedule.status === 'available', current = prepared?.forecast != null;
  useEffect(() => {
    if (!active || !available || current) return;
    if (baseline.current.route === routeId && baseline.current.schedule === scheduleId) return;
    const timer = setTimeout(() => { void load(); }, 600);
    return () => clearTimeout(timer);
  }, [active, routeId, scheduleId, available, current]);

  return {prepared, zone, now, busy, load: () => { void load(); }, retryZone: () => { void load('zones'); }};
}
