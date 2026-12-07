import { useEffect, useMemo, useRef, useState } from 'react';
import { HikePlanRequestSchema, buildSelectedRoute, type PointLabel, type GeoPoint, type HikePlanRequest, type HikePlanResponse, type SavedPlan } from '@walkie/shared';
import { PlanClientError, requestPlan } from './api';
import { homeRoutes, type HomeRoute } from './home-routes';
import { createRequestVersion, localCalendarDate } from './planning';
import { strings } from './strings';
import { supportedPreset } from './route-details';
import { scheduleFromSaved, usePlanSchedule } from './plan-schedule';
import { usePlanSeed } from './profile/HikerProfileProvider';

// Session lifetime is independent of the current navigation route.
export function usePlanningSession() {
  const [manualPlanningRoute, setManualPlanningRoute] = useState<HomeRoute | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<HomeRoute | null>(null);
  const [start, setStart] = useState<GeoPoint | null>(null);
  const [end, setEnd] = useState<GeoPoint | null>(null);
  const [target, setTarget] = useState<'start' | 'end'>('start');
  // F5S: display-only names of the chosen points (searched places). Not part of the request.
  const [startLabel, setStartLabel] = useState<PointLabel | null>(null);
  const [endLabel, setEndLabel] = useState<PointLabel | null>(null);
  // The catalogue entry the displayed plan was calculated for; it survives point edits until the next calculation.
  const [plannedRouteId, setPlannedRouteId] = useState<string | null>(null);
  const [date, setDate] = useState(localCalendarDate);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<HikePlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plannedHike, setPlannedHike] = useState<HikePlanRequest | null>(null);
  const [planRevision, setPlanRevision] = useState(0);
  const schedule = usePlanSchedule(usePlanSeed());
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
    setStart(preset?.start ?? null); setEnd(preset?.end ?? null); setTarget('start'); setStartLabel(null); setEndLabel(null);
    setSelectedRoute(route);
  }
  async function loadPlan() {
    if (!parsed.success || pending.current) return;
    pending.current = true;
    const current = version.next();
    // An explicit recalculation still replaces the displayed plan (007 T10). Only point edits keep it (F5S D4).
    setPlanRevision(value => value + 1); setPlannedHike(null);
    setLoading(true); setError(null); setPlan(null);
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PlanClientError(strings.errors.configuration);
      const result = await requestPlan(url, parsed.data);
      if (version.isCurrent(current)) { setPlannedHike(parsed.data); setPlan(result); setPlannedRouteId(selectedRoute?.id ?? null); }
    } catch (cause) {
      if (version.isCurrent(current)) setError(cause instanceof PlanClientError ? cause.message : strings.errors.unavailable);
    } finally { if (version.isCurrent(current)) { pending.current = false; setLoading(false); } }
  }
  // F5: the exact route snapshot the schedule, forecast, checklist and 3D figures read (null until a plan matches the inputs).
  const selectedPlanRoute = useMemo(() => plan && plannedHike ? buildSelectedRoute({request: plannedHike, plan, publishedRouteId: plannedRouteId,
    waypointTimeZones: plan.waypointTimeZones ?? schedule.state.zones}) : null, [plan, plannedHike, plannedRouteId, schedule.state.zones]);
  const samePoint = (a: GeoPoint | null | undefined, b: GeoPoint | null | undefined) => !!a && !!b && a.latitude === b.latitude && a.longitude === b.longitude;
  // F5S/D4: the displayed calculation is stale when the chosen points no longer match the ones it was calculated for.
  const stale = !!plan && !!plannedHike && !(samePoint(start, plannedHike.start) && samePoint(end, plannedHike.end));
  /** Map tap or searched place. Keeps the displayed plan (now stale) instead of clearing it; cancels a pending calculation
   * so an obsolete answer can never arrive for the new points. Nothing is calculated here. */
  function setPoint(role: 'start' | 'end', point: GeoPoint, label: PointLabel | null = null) {
    version.next(); pending.current = false; setLoading(false); setError(null); setSelectedRoute(null); setPlanRevision(value => value + 1);
    if (role === 'start') { setStart(point); setStartLabel(label); setTarget('end'); } else { setEnd(point); setEndLabel(label); }
  }
  /** Restores the points of the displayed calculation. */
  function revert() {
    if (!plannedHike) return;
    version.next(); pending.current = false; setLoading(false); setError(null); setPlanRevision(value => value + 1);
    setStart(plannedHike.start); setEnd(plannedHike.end); setStartLabel(null); setEndLabel(null);
  }
  function openManualPlanning(route: HomeRoute | null) {
    // A different (manual) itinerary is a new selection; null only resumes the current one.
    if (route) newSelection();
    setManualPlanningRoute(route);
  }
  return {startLabel, endLabel, stale, setPoint, revert, schedule, selectedPlanRoute, manualPlanningRoute, openManualPlanning, selectedRoute, selectionId, start, end, target, date, loading, plan, error, plannedHike, planRevision,
    /** Restores a saved plan without routing; returns the new selection identity. */
    restore(saved: SavedPlan) {
      const id = newSelection(); schedule.restore(scheduleFromSaved(saved, schedule.seed().experience));
      invalidate(); setManualPlanningRoute(null); setStart(saved.request.start); setEnd(saved.request.end);
      setDate(saved.request.date); setSelectedRoute(homeRoutes.find(r => r.id === saved.routeId) ?? null);
      setPlannedHike(saved.request); setPlan(saved.results); setPlannedRouteId(saved.routeId);
      setStartLabel(saved.waypointLabels?.[0] ?? null); setEndLabel(saved.waypointLabels?.[saved.waypointLabels.length - 1] ?? null);
      return id;
    },
    parsed, dateInvalid, setStart, setEnd, setTarget, setDate, invalidate, selectRoute, loadPlan};
}
export type PlanningSession = ReturnType<typeof usePlanningSession>;
