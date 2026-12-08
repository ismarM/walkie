import { useMemo, useState } from 'react';
import { TRAIL_TIMING_VALIDATED, buildCatalogueTrailRoute, defaultBreakMinutes, stopCapacity, type CatalogueTrailCopy, type SavedTrailPlan, type TrailDirection,
  type TrailPlanIssue, type TrailStop } from '@walkie/shared';
import { scheduleFromFields, usePlanSchedule } from '../plan-schedule';
import { usePlanSeed } from '../profile/HikerProfileProvider';

// F6b: the session of ONE trail plan (like useRouteDraft for Create). It lives above navigation, so visiting Details, 3D or Moje poti
// never discards it. It never requests a route: the line is the catalogue's own.
export type TrailDraft = {
  copy: CatalogueTrailCopy; direction: TrailDirection; stops: TrailStop[]; includeHighest: boolean; turnAroundBreakMinutes: number;
  holdAcknowledged: boolean; name: string;
  /** The saved plan this draft was opened from or last saved as (null while unsaved). */
  saved: {id: string; revision: number; keptAgainst?: string} | null;
};
const initialName = (copy: CatalogueTrailCopy) => `Pohod: ${copy.name}`.slice(0, 100);
const KEY_POINT_BREAK: Record<string, number> = {hut: 15, shelter: 10, spring: 5, water: 5};

/** A key point of the route as a possible stop. */
export function stopFromKeyPoint(point: CatalogueTrailCopy['keyPoints'][number]): TrailStop {
  return {id: `kp-${point.osmId.replace('/', '-')}`, alongMeters: Math.round(point.alongMeters), label: point.label.slice(0, 100),
    breakMinutes: KEY_POINT_BREAK[point.kind] ?? defaultBreakMinutes('viewpoint'), source: 'key-point'};
}

export function useTrailPlan() {
  const schedule = usePlanSchedule(usePlanSeed());
  const [draft, setDraft] = useState<TrailDraft | null>(null);
  // Development builds only: previews the timeline of a model that has NOT passed validation, under a banner. Never available in release builds.
  const [devPreview, setDevPreview] = useState(false);
  const validated = TRAIL_TIMING_VALIDATED || (__DEV__ && devPreview);
  const result = useMemo(() => draft === null ? null : buildCatalogueTrailRoute({copy: draft.copy, direction: draft.direction, stops: draft.stops,
    includeHighest: draft.includeHighest, turnAroundBreakMinutes: draft.turnAroundBreakMinutes, validated}), [draft, validated]);
  const plan = result?.ok ? result.plan : null;

  function change(next: (value: TrailDraft) => TrailDraft) { setDraft(value => value === null ? value : next(value)); }
  /** Applies an edit only if the result is a valid plan; returns the issue otherwise (the draft stays as it was). */
  function tryChange(next: (value: TrailDraft) => TrailDraft): TrailPlanIssue | null {
    if (draft === null) return null;
    const candidate = next(draft);
    const built = buildCatalogueTrailRoute({copy: candidate.copy, direction: candidate.direction, stops: candidate.stops, includeHighest: candidate.includeHighest,
      turnAroundBreakMinutes: candidate.turnAroundBreakMinutes, validated});
    if (!built.ok) return built.issue;
    setDraft(candidate); return null;
  }
  return {
    draft, result, plan, route: plan?.route ?? null, schedule, validated, devPreview, setDevPreview, capacity: draft && result ? stopCapacity(draft.direction, plan?.summit != null) : 0,
    /** Opens a catalogue route as a NEW plan (replaces the current draft). */
    start: (copy: CatalogueTrailCopy) => {
      schedule.reset();
      setDraft({copy, direction: 'one-way', stops: [], includeHighest: true, turnAroundBreakMinutes: 0, holdAcknowledged: copy.holds.length === 0, name: initialName(copy), saved: null});
    },
    /** Opens a saved plan from its own stored copy: no catalogue, no network, no recalculation. */
    restore: (saved: SavedTrailPlan, experience: 'beginner' | 'regular' | 'experienced' | null = null) => {
      schedule.restore(scheduleFromFields({id: saved.id, departureDateTime: saved.departureDateTime, pace: saved.pace, zones: saved.waypointTimeZones ?? null,
        forecast: saved.scheduleForecast ?? null}, experience));
      setDraft({copy: saved.trail, direction: saved.direction, stops: saved.stops, includeHighest: saved.includeHighest, turnAroundBreakMinutes: saved.turnAroundBreakMinutes,
        holdAcknowledged: true, name: saved.name, saved: {id: saved.id, revision: saved.revision, ...(saved.keptAgainst ? {keptAgainst: saved.keptAgainst} : {})}});
    },
    /** "Uporabi novo različico": a new revision on the newer line; stops that no longer fit the new line are dropped by the builder's rules, so they are kept only if valid. */
    replaceCopy: (copy: CatalogueTrailCopy): TrailPlanIssue | null => tryChange(value => ({...value, copy, stops: [], saved: value.saved})),
    keep: (version: string) => change(value => ({...value, saved: value.saved ? {...value.saved, keptAgainst: version} : value.saved})),
    clear: () => { schedule.reset(); setDraft(null); },
    setName: (name: string) => change(value => ({...value, name})),
    acknowledgeHold: () => change(value => ({...value, holdAcknowledged: true})),
    setDirection: (direction: TrailDirection) => tryChange(value => ({...value, direction})),
    setTurnBreak: (minutes: number) => change(value => ({...value, turnAroundBreakMinutes: minutes})),
    setIncludeHighest: (include: boolean) => tryChange(value => ({...value, includeHighest: include})),
    addStop: (stop: TrailStop) => tryChange(value => ({...value, stops: [...value.stops.filter(entry => entry.id !== stop.id), stop]})),
    removeStop: (id: string) => change(value => ({...value, stops: value.stops.filter(stop => stop.id !== id)})),
    setStopBreak: (id: string, minutes: number) => change(value => ({...value, stops: value.stops.map(stop => stop.id === id ? {...stop, breakMinutes: minutes} : stop)})),
    markSaved: (saved: {id: string; revision: number}, name: string) => change(value => ({...value, saved: {...saved, ...(value.saved?.keptAgainst ? {keptAgainst: value.saved.keptAgainst} : {})}, name})),
  };
}
export type TrailPlanSession = ReturnType<typeof useTrailPlan>;
