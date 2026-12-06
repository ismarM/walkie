import { useEffect, useMemo, useRef, useState } from 'react';
import { HikePlanRequestSchema, buildSelectedRoute, type GeoPoint, type HikePlanRequest, type HikePlanResponse, type SavedPlan } from '@walkie/shared';
import { PlanClientError, requestPlan } from './api';
import { homeRoutes, type HomeRoute } from './home-routes';
import { createRequestVersion, localCalendarDate } from './planning';
import { strings } from './strings';
import { supportedPreset } from './route-details';
import { scheduleFromSaved, usePlanSchedule } from './plan-schedule';

// Session lifetime is independent of the current navigation route.
export function usePlanningSession() {
  const [manualPlanningRoute, setManualPlanningRoute] = useState<HomeRoute | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<HomeRoute | null>(null);
  const [start, setStart] = useState<GeoPoint | null>(null);
  const [end, setEnd] = useState<GeoPoint | null>(null);
  const [target, setTarget] = useState<'start' | 'end'>('start');
  const [date, setDate] = useState(localCalendarDate);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<HikePlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plannedHike, setPlannedHike] = useState<HikePlanRequest | null>(null);
  const [planRevision, setPlanRevision] = useState(0);
  const schedule = usePlanSchedule();
  // Identity of the user's current itinerary choice. It changes whenever another route
  // or a saved plan is selected (not on point edits), so state bound to an earlier
  // selection — such as "Urejanje: X" in Moje poti — can detect that it no longer applies.
  const selection = useRef(0);
  const [selectionId, setSelectionId] = useState(0);
  function newSelection() { selection.current += 1; setSelectionId(selection.current); return selection.current; }
  const version = useRef(createRequestVersion()).current;
  const pending = useRef(false);
  const parsed = HikePlanRequestSchema.safeParse({start, end, date});
  const dateInvalid = !parsed.success && parsed.error.issues.some(issue => issue.path[0] === 'date');
  useEffect(() => () => { version.next(); }, [version]);
  function invalidate(clearPreset = true) {
    if (clearPreset) setSelectedRoute(null);
    setPlanRevision(value => value + 1); setPlannedHike(null);
    version.next(); pending.current = false; setPlan(null); setError(null); setLoading(false);
  }
  function selectRoute(route: HomeRoute) {
    // Selecting a different itinerary is an input edit. Mere navigation never invalidates.
    const preset = supportedPreset(route);
    newSelection(); schedule.reset();
    if (!preset) { setManualPlanningRoute(route); return; }
    setManualPlanningRoute(null);
    invalidate();
    setStart(preset?.start ?? null); setEnd(preset?.end ?? null); setTarget('start');
    setSelectedRoute(route);
  }
  async function loadPlan() {
    if (!parsed.success || pending.current) return;
    pending.current = true;
    const current = version.next();
    setPlanRevision(value => value + 1); setPlannedHike(null);
    setLoading(true); setError(null); setPlan(null);
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PlanClientError(strings.errors.configuration);
      const result = await requestPlan(url, parsed.data);
      if (version.isCurrent(current)) { setPlannedHike(parsed.data); setPlan(result); }
    } catch (cause) {
      if (version.isCurrent(current)) setError(cause instanceof PlanClientError ? cause.message : strings.errors.unavailable);
    } finally { if (version.isCurrent(current)) { pending.current = false; setLoading(false); } }
  }
  // F5: the exact route snapshot the schedule, forecast, AI and 3D figures read (null until a plan matches the inputs).
  const selectedPlanRoute = useMemo(() => plan && plannedHike ? buildSelectedRoute({request: plannedHike, plan, publishedRouteId: selectedRoute?.id ?? null,
    waypointTimeZones: plan.waypointTimeZones ?? schedule.state.zones}) : null, [plan, plannedHike, selectedRoute?.id, schedule.state.zones]);
  function openManualPlanning(route: HomeRoute | null) {
    // A different (manual) itinerary is a new selection; null only resumes the current one.
    if (route) newSelection();
    setManualPlanningRoute(route);
  }
  return {schedule, selectedPlanRoute, manualPlanningRoute, openManualPlanning, selectedRoute, selectionId, start, end, target, date, loading, plan, error, plannedHike, planRevision,
    /** Restores a saved plan without routing; returns the new selection identity. */
    restore(saved: SavedPlan) {
      const id = newSelection(); schedule.restore(scheduleFromSaved(saved));
      invalidate(); setManualPlanningRoute(null); setStart(saved.request.start); setEnd(saved.request.end);
      setDate(saved.request.date); setSelectedRoute(homeRoutes.find(r => r.id === saved.routeId) ?? null);
      setPlannedHike(saved.request); setPlan(saved.results);
      return id;
    },
    parsed, dateInvalid, setStart, setEnd, setTarget, setDate, invalidate, selectRoute, loadPlan};
}
export type PlanningSession = ReturnType<typeof usePlanningSession>;
