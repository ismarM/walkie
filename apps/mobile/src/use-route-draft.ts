import { useEffect, useMemo, useRef, useState } from 'react';
import { buildSelectedRoute, defaultBreakMinutes, type GeoPoint, type PointLabel, type RoutePoi, type RoutePoisResponse, type SavedPlan } from '@walkie/shared';
import { PlanCancelledError, PlanClientError, requestPlan } from './api';
import { requestRoutePois } from './poi-api';
import { localCalendarDate } from './planning';
import { scheduleFromSaved, usePlanSchedule } from './plan-schedule';
import { usePlanSeed } from './profile/HikerProfileProvider';
import { addPoint, clearPoints, placePoint, replacePoint, type PlaceRole, currentResult, draftFingerprint, draftFromSaved, draftRequest, emptyDraft, isStale, plannedStops,
  movePoint, removePoint, revertToCalculated, toSavedPlan, type CalculatedRoute, type DraftPoint, type DraftStop, type RouteDraft } from './route-draft';
import { candidatesForRoute, routeDelta, setBreak, snapOffsetMeters, stopFromPoi, withInsertedPoint, type RouteDelta } from './route-stops';
import { planContent, savedPlanContent } from './saved/plan-content';
import type { PlansStore } from './saved/PlansStoreProvider';
import { createStrings, stopStrings, strings } from './strings';

/** F4 discovery, bound to the fingerprint of the calculation it was made for (D5). */
export type Discovery = {kind: 'idle'}
  | {kind: 'loading'; fingerprint: string; includeOptional: boolean}
  | {kind: 'done'; fingerprint: string; retainedForFingerprint?: string; includeOptional: boolean; response: RoutePoisResponse}
  | {kind: 'error'; fingerprint: string; includeOptional: boolean; message: string};
/** F4 "Dodaj kot postanek": a recalculation that replaces the plan only after "Sprejmi". */
export type Proposal = {poi: RoutePoi; retrievedAt: string; baseFingerprint: string; points: DraftPoint[]; insertAt: number} & (
  {kind: 'loading'} | {kind: 'error'; message: string}
  | {kind: 'ready'; calculated: CalculatedRoute; delta: RouteDelta; snapOffsetMeters: number | null});
type Undo = {points: DraftPoint[]; calculated: CalculatedRoute | null; stops: DraftStop[]; label: string; discovery: Discovery};

export type CalculationStatus = {kind: 'idle'} | {kind: 'loading'} | {kind: 'cancelled'} | {kind: 'error'; message: string};
let nextId = 0;
const pointId = () => `point-${Date.now().toString(36)}-${(nextId++).toString(36)}`;
const planId = () => `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;

// F3 Create Route session. Lives above navigation (like usePlanningSession), so visiting
// 3D, Moje poti or Profile never discards or recalculates the draft. Uses the same API
// client and backend router as the Planner; it never touches the Planner's session.
export function useRouteDraft() {
  const [draft, setDraft] = useState<RouteDraft>(() => emptyDraft(localCalendarDate()));
  const [status, setStatus] = useState<CalculationStatus>({kind: 'idle'});
  const [saveState, setSaveState] = useState<{kind: 'idle' | 'saving' | 'saved'} | {kind: 'error'; message: string}>({kind: 'idle'});
  const current = useRef(draft);
  current.current = draft;
  const request = useRef<{id: number; controller: AbortController} | null>(null);
  const sequence = useRef(0);
  const [discovery, setDiscovery] = useState<Discovery>({kind: 'idle'});
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [includeOptional, setIncludeOptional] = useState(false);
  const schedule = usePlanSchedule(usePlanSeed());
  const [name, setName] = useState<string>(createStrings.defaultName);
  // UI2 §3.7: the content of the stored plan this draft was opened from or last saved as.
  const [savedContent, setSavedContent] = useState<string | null>(null);
  const side = useRef<{discovery: AbortController | null; proposal: {id: number; controller: AbortController} | null}>({discovery: null, proposal: null});
  useEffect(() => () => {
    request.current?.controller.abort(); request.current = null;
    side.current.discovery?.abort(); side.current.proposal?.controller.abort();
  }, []);

  function dropProposal() { side.current.proposal?.controller.abort(); side.current.proposal = null; setProposal(null); }
  function dropDiscovery() { side.current.discovery?.abort(); side.current.discovery = null; setDiscovery({kind: 'idle'}); }
  // Point edits never call the router. A previous result stays as "stale" until recalculated.
  // They cancel a pending stop proposal and the one-level "undo add stop".
  function edit(change: (value: RouteDraft) => RouteDraft) {
    setDraft(value => change(value));
    setSaveState({kind: 'idle'});
    setStatus(value => value.kind === 'loading' ? value : {kind: 'idle'});
    dropProposal(); setUndo(null);
  }
  function abortPending() {
    request.current?.controller.abort();
    request.current = null;
  }
  async function calculate() {
    const snapshot = current.current;
    const input = draftRequest(snapshot);
    if (!input || request.current) return;
    if (currentResult(snapshot)) return; // Already calculated for exactly these points.
    const controller = new AbortController();
    const id = ++sequence.current;
    request.current = {id, controller};
    setStatus({kind: 'loading'});
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PlanClientError(strings.errors.configuration);
      const plan = await requestPlan(url, input, fetch, 35000, controller.signal);
      if (request.current?.id !== id) return;
      setDraft(value => ({...value, calculated: {fingerprint: draftFingerprint(snapshot.points, snapshot.date),
        points: snapshot.points, request: input, plan}}));
      setStatus({kind: 'idle'});
    } catch (cause) {
      // Cancelled or superseded requests never change state; cancel() reports itself.
      if (request.current?.id !== id || cause instanceof PlanCancelledError) return;
      const message = cause instanceof PlanClientError ? cause.message : strings.errors.unavailable;
      setStatus({kind: 'error', message: message === strings.errors.noRoute ? createStrings.noRoute : message});
    } finally { if (request.current?.id === id) request.current = null; }
  }
  async function discover(includeOptional = false) {
    const result = currentResult(current.current);
    if (!result || side.current.discovery) return;
    const controller = new AbortController();
    side.current.discovery = controller;
    const base = {fingerprint: result.fingerprint, includeOptional};
    setDiscovery({kind: 'loading', ...base});
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PlanClientError(strings.errors.configuration);
      const response = await requestRoutePois(url, result.plan.route.geometry, includeOptional, fetch, 45000, controller.signal);
      if (side.current.discovery === controller) setDiscovery({kind: 'done', ...base, response});
    } catch (cause) {
      if (side.current.discovery !== controller || cause instanceof PlanCancelledError) return;
      setDiscovery({kind: 'error', ...base, message: cause instanceof PlanClientError ? cause.message : stopStrings.errors.unavailable});
    } finally { if (side.current.discovery === controller) side.current.discovery = null; }
  }
  /** Calculates the route with the candidate inserted; the accepted plan is untouched. */
  async function propose(poi: RoutePoi, retrievedAt: string, insertAt: number) {
    const snapshot = current.current;
    const result = currentResult(snapshot);
    if (!result || request.current) return;
    side.current.proposal?.controller.abort();
    const entry = {id: pointId(), point: {latitude: poi.latitude, longitude: poi.longitude}};
    const points = withInsertedPoint(snapshot.points, insertAt, entry);
    const base = {poi, retrievedAt, baseFingerprint: result.fingerprint, points, insertAt};
    const input = draftRequest({...snapshot, points});
    if (!input) { setProposal({...base, kind: 'error', message: stopStrings.proposalFailed}); return; }
    const controller = new AbortController();
    const id = ++sequence.current;
    side.current.proposal = {id, controller};
    setProposal({...base, kind: 'loading'});
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PlanClientError(strings.errors.configuration);
      const plan = await requestPlan(url, input, fetch, 35000, controller.signal);
      if (side.current.proposal?.id !== id) return;
      const calculated = {fingerprint: draftFingerprint(points, snapshot.date), points, request: input, plan};
      setProposal({...base, kind: 'ready', calculated, delta: routeDelta(result.plan.route, plan.route),
        snapOffsetMeters: snapOffsetMeters(plan.route, insertAt, poi)});
    } catch (cause) {
      if (side.current.proposal?.id !== id || cause instanceof PlanCancelledError) return;
      const message = cause instanceof PlanClientError && cause.message !== strings.errors.noRoute ? cause.message : stopStrings.proposalFailed;
      setProposal({...base, kind: 'error', message});
    } finally { if (side.current.proposal?.id === id) side.current.proposal = null; }
  }
  /** Atomically replaces points + calculation and adds the stop; keeps one undo level. */
  function acceptProposal() {
    const value = proposal;
    const snapshot = current.current;
    if (!value || value.kind !== 'ready' || currentResult(snapshot)?.fingerprint !== value.baseFingerprint) return;
    const entry = value.points[value.insertAt]!;
    const stop = stopFromPoi(entry.id, value.poi, value.retrievedAt, value.snapOffsetMeters, defaultBreakMinutes(value.poi.category));
    setUndo({points: snapshot.points, calculated: snapshot.calculated, stops: snapshot.stops,
      label: value.poi.name ?? stopStrings.unnamed, discovery: discovery.kind === 'done' ? discovery : {kind: 'idle'}});
    side.current.discovery?.abort(); side.current.discovery = null;
    setDiscovery(found => found.kind === 'done' &&
      (found.retainedForFingerprint ?? found.fingerprint) === value.baseFingerprint
      ? {...found, retainedForFingerprint: value.calculated.fingerprint} : {kind: 'idle'});
    setDraft(draftValue => ({...draftValue, points: value.points, calculated: value.calculated, stops: [...draftValue.stops, stop]}));
    setProposal(null); setSaveState({kind: 'idle'}); setStatus({kind: 'idle'});
  }
  function undoAccept() {
    if (!undo) return;
    const previous = undo;
    side.current.discovery?.abort(); side.current.discovery = null;
    setDiscovery(previous.discovery);
    setDraft(value => ({...value, points: previous.points, calculated: previous.calculated, stops: previous.stops}));
    setUndo(null); dropProposal(); setSaveState({kind: 'idle'});
  }
  async function save(store: PlansStore, name: string, mode: 'save' | 'copy') {
    const plan = toSavedPlan(current.current, name.trim(), mode, new Date(), planId, schedule.state);
    if (!plan) { setSaveState({kind: 'error', message: createStrings.saveInvalid}); return null; }
    setSaveState({kind: 'saving'});
    try {
      await store.write(plan.id, JSON.stringify(plan));
      schedule.bindPlan(plan.id);
      setDraft(value => ({...value, origin: {id: plan.id, name: plan.name, revision: plan.revision,
        routeId: plan.routeId, departureDateTime: plan.departureDateTime}}));
      setName(plan.name); setSavedContent(savedPlanContent(plan)); setSaveState({kind: 'saved'});
      return plan;
    } catch {
      setSaveState({kind: 'error', message: createStrings.saveFailed});
      return null;
    }
  }
  const result = currentResult(draft);
  const {departureDateTime, pace, forecast} = schedule.state;
  const dirty = savedContent === null || !result || planContent({name, request: result.request, stops: plannedStops(draft), departureDateTime, pace, forecast}) !== savedContent;
  // F5: the exact route every surface (schedule, forecast, checklist, 3D figures) reads. Null while the calculation is stale.
  const selectedRoute = useMemo(() => result ? buildSelectedRoute({request: result.request, plan: result.plan, stops: plannedStops(draft),
    publishedRouteId: draft.origin?.routeId ?? null, waypointTimeZones: result.plan.waypointTimeZones ?? schedule.state.zones}) : null,
    [result, draft.stops, draft.origin?.routeId, schedule.state.zones]);
  // Only an accepted stop carries the candidate list to its new line. Manual edits
  // still invalidate it. Coverage/provenance remain bound to the original search.
  const discoveryCurrent = discovery.kind !== 'idle' &&
    (discovery.kind === 'done' ? discovery.retainedForFingerprint ?? discovery.fingerprint : discovery.fingerprint) === result?.fingerprint ? discovery : null;
  const discoveryRetained = discoveryCurrent?.kind === 'done' && discoveryCurrent.fingerprint !== result?.fingerprint;
  const candidates = useMemo(() => discoveryCurrent?.kind === 'done' && result
    ? discoveryRetained ? candidatesForRoute(discoveryCurrent.response.items, result.plan.route) : discoveryCurrent.response.items
    : [], [discovery, result, discoveryRetained]);
  const proposalCurrent = proposal && proposal.baseFingerprint === result?.fingerprint ? proposal : null;
  return {
    draft, status, saveState, result, selectedRoute, schedule, name, setName, dirty, stale: isStale(draft), request: draftRequest(draft),
    loading: status.kind === 'loading',
    discovery: discoveryCurrent, discoveryRetained, candidates, discoveryOutdated: discovery.kind !== 'idle' && !discoveryCurrent,
    proposal: proposalCurrent, undo, includeOptional, setIncludeOptional,
    discover, cancelDiscovery: dropDiscovery, propose, acceptProposal, discardProposal: dropProposal, undoAccept,
    setBreak: (pointId: string, minutes: number) => { setDraft(value => setBreak(value, pointId, minutes)); setSaveState({kind: 'idle'}); setUndo(null); },
    addPoint: (point: GeoPoint) => edit(value => addPoint(value, point, pointId())),
    /** F5S: puts a searched/located place into the draft. Never calculates, saves or discards the calculation.
     * Returns false when nothing changed (the 10-point limit). */
    addPlace: (point: GeoPoint, label: PointLabel, role: PlaceRole = 'auto') => {
      if (placePoint(current.current, role, point, 'probe', label) === current.current) return false;
      edit(value => placePoint(value, role, point, pointId(), label)); return true;
    },
    replacePlace: (index: number, point: GeoPoint, label: PointLabel) => {
      if (replacePoint(current.current, index, point, 'probe', label) === current.current) return false;
      edit(value => replacePoint(value, index, point, pointId(), label)); return true;
    },
    movePoint: (index: number, delta: -1 | 1) => edit(value => movePoint(value, index, delta)),
    removePoint: (index: number) => edit(value => removePoint(value, index)),
    clear: () => { abortPending(); edit(clearPoints); setStatus({kind: 'idle'}); dropDiscovery(); },
    revert: () => edit(revertToCalculated),
    calculate, save,
    cancel: () => { abortPending(); setStatus({kind: 'cancelled'}); },
    /** Opens a saved Create plan as a new draft. The stored result is current — no routing call. */
    restore: (saved: SavedPlan) => {
      abortPending();
      setName(saved.name); setSavedContent(savedPlanContent(saved));
      setDraft(draftFromSaved(saved, pointId)); schedule.restore(scheduleFromSaved(saved, schedule.seed().experience));
      setStatus({kind: 'idle'}); setSaveState({kind: 'idle'}); dropProposal(); dropDiscovery(); setUndo(null);
    },
    /** Starts an empty draft, detached from any saved plan. */
    reset: () => { abortPending(); schedule.reset(); setName(createStrings.defaultName); setSavedContent(null); setDraft(emptyDraft(localCalendarDate())); setStatus({kind: 'idle'}); setSaveState({kind: 'idle'});
      dropProposal(); dropDiscovery(); setUndo(null); },
  };
}
export type RouteDraftSession = ReturnType<typeof useRouteDraft>;
