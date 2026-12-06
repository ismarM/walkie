import { useEffect, useMemo, useRef, useState } from 'react';
import { fingerprintOf, offsetMatchesZone, scheduleFingerprint, weatherFingerprint, formatHikingDuration,
  type PacePreset, type PreparationPreferences, type SavedPlan, type ScheduleInputs, type SelectedRouteSnapshot,
  type StoredForecast, type StoredPreparation } from '@walkie/shared';

// F5 schedule state of ONE selected route (Create draft or Planner plan). Lives in the session that owns
// the route, so 3D, Details, Planner and Create read the same pace and departure. Pure helpers below.
export type PlanScheduleState = {
  departureDateTime: string | null; pace: PacePreset | null; zones: string[] | null;
  forecast: StoredForecast | null; preparation: StoredPreparation | null; preferences: PreparationPreferences;
};
/** F5P: what a NEW plan starts with (profile pace and experience). `pace: null` always means Standard. */
export type PlanSeed = {pace: PacePreset | null; experience: PreparationPreferences['experience']};
export const NO_SEED: PlanSeed = {pace: null, experience: null};
export const emptyScheduleState = (seed: PlanSeed = NO_SEED): PlanScheduleState => ({departureDateTime: null, pace: seed.pace, zones: null, forecast: null,
  preparation: null, preferences: {experience: seed.experience, availableMinutes: null}});

/** A saved plan keeps its OWN pace (absent = Standard), whatever the profile says now (F5P D4).
 * Experience is not stored on plans, so it comes from the profile. */
export function scheduleFromSaved(saved: SavedPlan, experience: PreparationPreferences['experience'] = null): PlanScheduleState {
  return {departureDateTime: saved.departureDateTime, pace: saved.pace ?? null, zones: saved.waypointTimeZones ?? saved.results.waypointTimeZones ?? null,
    forecast: saved.scheduleForecast ?? null, preparation: saved.preparation ?? null,
    preferences: {experience, availableMinutes: null}};
}
/** A departure whose offset no longer fits the (possibly changed) start zone is dropped, never guessed. */
export function usableDeparture(state: PlanScheduleState, zones: (string | null)[] | null): string | null {
  const zone = zones?.[0] ?? null;
  return state.departureDateTime !== null && zone !== null && offsetMatchesZone(state.departureDateTime, zone) ? state.departureDateTime : null;
}
/** Fields appended to the F2 saved plan (all optional in the schema). */
export function savedScheduleFields(state: PlanScheduleState, plan: {waypointTimeZones?: string[] | undefined; results: {waypointTimeZones?: string[] | undefined}}) {
  const zones = plan.waypointTimeZones ?? plan.results.waypointTimeZones ?? state.zones;
  const departure = usableDeparture(state, zones);
  return {departureDateTime: departure, ...(zones ? {waypointTimeZones: zones} : {}), ...(state.pace ? {pace: state.pace} : {}),
    ...(state.forecast ? {scheduleForecast: state.forecast} : {}), ...(state.preparation ? {preparation: state.preparation} : {})};
}

export const preferencesFingerprint = (preferences: PreparationPreferences) => fingerprintOf([preferences.experience, preferences.availableMinutes]);
export function inputsOf(state: PlanScheduleState, route: SelectedRouteSnapshot | null): ScheduleInputs {
  return {departureDateTime: usableDeparture(state, route?.waypoints.map(point => point.timeZone) ?? null), pace: state.pace};
}
export type OutdatedReason = 'route' | 'schedule' | 'weather' | 'preferences';
export const outdatedText: Record<OutdatedReason, string> = {
  route: 'pot se je spremenila', schedule: 'časovnica se je spremenila', weather: 'napoved se je spremenila', preferences: 'nastavitve so se spremenile',
};
/** Forecast is current for exactly this route and schedule. */
export function forecastCurrent(state: PlanScheduleState, route: SelectedRouteSnapshot | null, inputs: ScheduleInputs): StoredForecast | null {
  return route && state.forecast && state.forecast.routeFingerprint === route.fingerprint
    && state.forecast.scheduleFingerprint === scheduleFingerprint(route, inputs) ? state.forecast : null;
}
/** Reasons the saved advice no longer matches what the user sees (empty = current). */
export function adviceOutdatedReasons(state: PlanScheduleState, route: SelectedRouteSnapshot | null, inputs: ScheduleInputs): OutdatedReason[] {
  const advice = state.preparation;
  if (!advice || !route) return [];
  const reasons: OutdatedReason[] = [];
  if (advice.routeFingerprint !== route.fingerprint) reasons.push('route');
  if (advice.scheduleFingerprint !== scheduleFingerprint(route, inputs)) reasons.push('schedule');
  const current = forecastCurrent(state, route, inputs);
  if (current && weatherFingerprint(current.weather) !== advice.weatherFingerprint) reasons.push('weather');
  if (advice.preferencesFingerprint !== preferencesFingerprint(state.preferences)) reasons.push('preferences');
  return reasons;
}

// Display helpers. ISO strings already carry the waypoint's own offset, so their digits ARE the local time.
export const localClock = (iso: string) => iso.slice(11, 16);
export function localDateLabel(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  const weekday = new Intl.DateTimeFormat('sl-SI', {weekday: 'short', timeZone: 'UTC'}).format(new Date(Date.UTC(year, month - 1, day)));
  return `${weekday}, ${day}. ${month}. ${year}`;
}
export function ageLabel(minutes: number): string {
  if (minutes < 1) return 'pravkar';
  return minutes < 60 ? `pred ${minutes} min` : `pred ${formatHikingDuration(minutes * 60)}`;
}

export function usePlanSchedule(seed: PlanSeed = NO_SEED) {
  const seedRef = useRef(seed); seedRef.current = seed;
  // Untouched new state follows later profile edits; anything the user did, or a restored plan, never does.
  const pristine = useRef(true);
  const [state, setState] = useState<PlanScheduleState>(() => emptyScheduleState(seed));
  useEffect(() => {
    if (pristine.current) setState(value => value.pace === seed.pace && value.preferences.experience === seed.experience ? value : emptyScheduleState(seed));
  }, [seed.pace, seed.experience]);
  return useMemo(() => ({
    state,
    seed: () => seedRef.current,
    patch: (change: Partial<PlanScheduleState>) => {pristine.current = false; setState(value => ({...value, ...change}));},
    restore: (next: PlanScheduleState) => {pristine.current = false; setState(next);},
    reset: () => {pristine.current = true; setState(emptyScheduleState(seedRef.current));},
  }), [state]);
}
export type PlanScheduleSession = ReturnType<typeof usePlanSchedule>;
