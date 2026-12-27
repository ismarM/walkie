import { useEffect, useMemo, useRef, useState } from 'react';
import { formatHikingDuration, usableDepartureIn, type PacePreset, type PreparationPreferences, type SavedPlan,
  type StoredForecast, type ChecklistItemId } from '@walkie/shared';
import { usePackingProgress } from './packing-progress';

// F5 schedule state of ONE selected route ("Nova pot" or a catalogue trail). Lives in the session that owns
// the route, so 3D, Details, "Nova pot" and "Priprava" read the same pace and departure. Pure helpers below.
export type PlanScheduleState = {
  departureDateTime: string | null; pace: PacePreset | null; zones: string[] | null;
  forecast: StoredForecast | null; preferences: PreparationPreferences;
  /** F5R: the saved plan this schedule belongs to (null while unsaved) and its ticked checklist items. */
  planId: string | null; packed: ChecklistItemId[];
};
/** F5P: what a NEW plan starts with (profile pace and experience). `pace: null` always means Standard. */
export type PlanSeed = {pace: PacePreset | null; experience: PreparationPreferences['experience']};
export const NO_SEED: PlanSeed = {pace: null, experience: null};
export const emptyScheduleState = (seed: PlanSeed = NO_SEED): PlanScheduleState => ({departureDateTime: null, pace: seed.pace, zones: null, forecast: null,
  preferences: {experience: seed.experience, availableMinutes: null}, planId: null, packed: []});

/** A saved plan keeps its OWN pace (absent = Standard), whatever the profile says now (F5P D4).
 * Experience is not stored on plans, so it comes from the profile. */
export function scheduleFromSaved(saved: SavedPlan, experience: PreparationPreferences['experience'] = null): PlanScheduleState {
  return scheduleFromFields({id: saved.id, departureDateTime: saved.departureDateTime, pace: saved.pace, zones: saved.waypointTimeZones ?? saved.results.waypointTimeZones ?? null,
    forecast: saved.scheduleForecast ?? null}, experience);
}
/** The same for any saved record that stores the schedule inputs (ORS plans and F6b catalogue-trail plans). */
export function scheduleFromFields(saved: {id: string; departureDateTime: string | null; pace?: PacePreset | undefined; zones: string[] | null; forecast: StoredForecast | null},
  experience: PreparationPreferences['experience'] = null): PlanScheduleState {
  return {departureDateTime: saved.departureDateTime, pace: saved.pace ?? null, zones: saved.zones, forecast: saved.forecast,
    preferences: {experience, availableMinutes: null}, planId: saved.id, packed: []};
}
/** A departure whose offset no longer fits the (possibly changed) start zone is dropped, never guessed. */
export function usableDeparture(state: PlanScheduleState, zones: (string | null)[] | null): string | null {
  return usableDepartureIn(state.departureDateTime, zones?.[0] ?? null);
}
/** Fields appended to the F2 saved plan (all optional in the schema). F5R: no AI advice is stored any more. */
export function savedScheduleFields(state: PlanScheduleState, plan: {waypointTimeZones?: string[] | undefined; results: {waypointTimeZones?: string[] | undefined}}) {
  const zones = plan.waypointTimeZones ?? plan.results.waypointTimeZones ?? state.zones;
  const departure = usableDeparture(state, zones);
  return {departureDateTime: departure, ...(zones ? {waypointTimeZones: zones} : {}), ...(state.pace ? {pace: state.pace} : {}),
    ...(state.forecast ? {scheduleForecast: state.forecast} : {})};
}

/** The part of a schedule that a save stores, for telling whether a plan was changed since. Zones alone are not a change:
 * they are looked up, not chosen. A refreshed forecast is one, because the plan card counts items from the stored forecast. */
export const scheduleContent = (value: {departureDateTime: string | null; pace?: PacePreset | null | undefined; forecast?: StoredForecast | null | undefined}) => {
  const {forecast} = value;
  return [value.departureDateTime, value.pace ?? null, !forecast ? null : [forecast.scheduleFingerprint, forecast.weather.status === 'unavailable' ? forecast.weather.reason : forecast.weather.retrievedAt]];
};
// Display helpers. ISO strings already carry the waypoint's own offset, so their digits ARE the local time.
export const localClock = (iso: string) => iso.slice(11, 16);
/** "8.05", as the approved design writes times. */
export const clockLabel = (iso: string) => `${Number(iso.slice(11, 13))}.${iso.slice(14, 16)}`;
/** "Sobota, 15. 5. 2027" of an ISO date or date-time. */
export function longDateLabel(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  const weekday = new Intl.DateTimeFormat('sl-SI', {weekday: 'long', timeZone: 'UTC'}).format(new Date(Date.UTC(year, month - 1, day)));
  return `${weekday.charAt(0).toLocaleUpperCase('sl-SI')}${weekday.slice(1)}, ${day}. ${month}. ${year}`;
}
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
  const stateRef = useRef(state); stateRef.current = state;
  // F5R: ticks of a saved plan persist per account and plan ID. A null store (no account) keeps them in memory only.
  const progress = usePackingProgress();
  const progressRef = useRef(progress); progressRef.current = progress;
  const packedTouched = useRef(false);
  // UI2: counts opened and new plans, so "Priprava" can tell an opened plan (never refreshed on its own) from a change to it.
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (pristine.current) setState(value => value.pace === seed.pace && value.preferences.experience === seed.experience ? value : emptyScheduleState(seed));
  }, [seed.pace, seed.experience]);
  // A plan opened before the stored progress finished loading (cold start) adopts it, unless the user already ticked.
  useEffect(() => {
    const planId = stateRef.current.planId;
    if (!progress?.loaded || planId === null || packedTouched.current) return;
    const stored = progress.get(planId);
    if (stored) setState(value => value.planId === planId ? {...value, packed: stored} : value);
  }, [progress?.loaded]);
  return useMemo(() => ({
    state, epoch,
    seed: () => seedRef.current,
    patch: (change: Partial<PlanScheduleState>) => {pristine.current = false; setState(value => ({...value, ...change}));},
    restore: (next: PlanScheduleState) => {
      pristine.current = false; packedTouched.current = false; setEpoch(value => value + 1);
      setState(next.planId === null ? next : {...next, packed: progressRef.current?.get(next.planId) ?? next.packed});
    },
    reset: () => {pristine.current = true; packedTouched.current = false; setEpoch(value => value + 1); setState(emptyScheduleState(seedRef.current));},
    /** Ticks or unticks; a saved plan's progress is stored at once. */
    setPacked: (items: ChecklistItemId[]) => {
      pristine.current = false; packedTouched.current = true;
      const planId = stateRef.current.planId;
      setState(value => ({...value, packed: items}));
      if (planId !== null) progressRef.current?.set(planId, items);
    },
    /** After a save: the current ticks now belong to that plan (a copy starts with the ticks shown when it was made). */
    bindPlan: (planId: string) => {
      pristine.current = false;
      const items = stateRef.current.packed;
      setState(value => ({...value, planId}));
      progressRef.current?.set(planId, items);
    },
  }), [state, epoch]);
}
export type PlanScheduleSession = ReturnType<typeof usePlanSchedule>;
