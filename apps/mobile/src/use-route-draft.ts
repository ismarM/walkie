import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { SavedPlanSchema, buildSelectedRoute, defaultBreakMinutes, type GeoPoint, type PointLabel, type RoutePoi, type RoutePoisResponse, type SavedPlan, type HikePlanResponse } from '@walkie/shared';
import { PlanCancelledError, PlanClientError, requestPlan } from './api';
import { requestRoutePois } from './poi-api';
import { localCalendarDate } from './planning';
import { scheduleFromSaved, usePlanSchedule, type PlanScheduleState } from './plan-schedule';
import { usePlanSeed } from './profile/HikerProfileProvider';
import { homeRoutes, type HomeRoute } from './home-routes';
import { MAX_ROUTE_POINTS, addPoint, insertPoint, replacePoint, currentResult, draftFingerprint, draftFromSaved, draftRequest, emptyDraft, isStale, plannedStops,
  movePoint, removePoint, restorePoints, toSavedPlan, type CalculatedRoute, type DraftPoint, type PointsBefore, type RouteDraft } from './route-draft';
import { candidatesForRoute, routeDelta, setBreak, snapOffsetMeters, stopFromPoi, withInsertedPoint, type RouteDelta } from './route-stops';
import { planContent, savedPlanContent } from './saved/plan-content';
import type { PlansStore } from './saved/PlansStoreProvider';
import { newRouteStrings, stopStrings, strings } from './strings';

/** F4 discovery, bound to the fingerprint of the calculation it was made for (D5). */
export type Discovery = {kind: 'idle'}
  | {kind: 'loading'; fingerprint: string; includeOptional: boolean}
  | {kind: 'done'; fingerprint: string; retainedForFingerprint?: string; includeOptional: boolean; response: RoutePoisResponse}
  | {kind: 'error'; fingerprint: string; includeOptional: boolean; message: string};
/** F4 "Dodaj kot postanek": a recalculation that replaces the plan only after "Sprejmi". */
export type Proposal = {poi: RoutePoi; retrievedAt: string; baseFingerprint: string; points: DraftPoint[]; insertAt: number} & (
  {kind: 'loading'} | {kind: 'error'; message: string}
  | {kind: 'ready'; calculated: CalculatedRoute; delta: RouteDelta; snapOffsetMeters: number | null});
/** One step of "Razveljavi". `accepted` is set when the step added a stop from "Ob poti". */
type Step = PointsBefore & {accepted?: {label: string; discovery: Discovery}; cleared?: Whole};
/** Everything that "Začni znova" removes, so that one step back returns it. */
type Whole = {draft: RouteDraft; ownName: string | null; savedContent: string | null; schedule: PlanScheduleState; steps: Step[]; unmappedRoute: HomeRoute | null};
const MAX_STEPS = 30, MAX_RESULTS = 10;

export type CalculationStatus = {kind: 'idle'} | {kind: 'loading'} | {kind: 'error'; message: string};
let nextId = 0;
const pointId = () => `point-${Date.now().toString(36)}-${(nextId++).toString(36)}`;
const planId = () => `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;

// The one planning session behind "Nova pot" (F3, UI6). It lives above navigation, so visiting 3D, "Priprava" or
// "Moje poti" never discards or recalculates the draft. When to calculate is decided in use-auto-calculate.ts.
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
  const [steps, setSteps] = useState<Step[]>([]);
  // UI6 §4: the last results of this app run, so earlier points need no request. The newest is last.
  const results = useRef(new Map<string, CalculatedRoute>());
  // The photo route without known points that opened this empty draft (Ojstrica), so the screen can say why it is empty.
  const [unmappedRoute, setUnmappedRoute] = useState<HomeRoute | null>(null);
  const [includeOptional, setIncludeOptional] = useState(false);
  const schedule = usePlanSchedule(usePlanSeed());
  // Null until the user names the plan or opens a named one; until then the linked photo route gives the name.
  const [ownName, setOwnName] = useState<string | null>(null);
  const name = ownName ?? homeRoutes.find(route => route.id === draft.routeId)?.name ?? newRouteStrings.defaultName;
  // UI2 §3.7: the content of the stored plan this draft was opened from or last saved as.
  const [savedContent, setSavedContent] = useState<string | null>(null);
  const side = useRef<{discovery: AbortController | null; proposal: {id: number; controller: AbortController} | null}>({discovery: null, proposal: null});
  useEffect(() => () => {
    request.current?.controller.abort(); request.current = null;
    side.current.discovery?.abort(); side.current.proposal?.controller.abort();
  }, []);

  function dropProposal() { side.current.proposal?.controller.abort(); side.current.proposal = null; setProposal(null); }
  function dropDiscovery() { side.current.discovery?.abort(); side.current.discovery = null; setDiscovery({kind: 'idle'}); }
  function abortPending() {
    request.current?.controller.abort();
    request.current = null;
  }
  function remember(calculated: CalculatedRoute) {
    results.current.delete(calculated.fingerprint); results.current.set(calculated.fingerprint, calculated);
    if (results.current.size > MAX_RESULTS) results.current.delete(results.current.keys().next().value!);
  }
  /** A known result for the draft's points becomes its calculation; otherwise the earlier line stays and is stale. */
  function withKnownResult(value: RouteDraft): RouteDraft {
    const known = currentResult(value) ? null : results.current.get(draftFingerprint(value.points));
    const input = known && draftRequest(value);
    if (!known || !input) return value;
    remember(known);
    return {...value, calculated: {...known, request: input}};
  }
  function show(value: RouteDraft) { current.current = value; setDraft(value); }
  /** Every change of points stops a running calculation and a stop proposal, and can be undone. Returns false when nothing changed. */
  function edit(change: (value: RouteDraft) => RouteDraft): boolean {
    const before = current.current, after = change(before);
    if (after === before) return false;
    abortPending(); dropProposal();
    const {points, stops, routeId} = before;
    setSteps(value => [...value, {points, stops, routeId}].slice(-MAX_STEPS));
    show(withKnownResult({...after, routeId: null}));
    setStatus({kind: 'idle'}); setSaveState({kind: 'idle'});
    return true;
  }
  // Counts replaced drafts, so a save that ends late never attaches its plan to another draft.
  const opened = useRef(0);
  /** Replaces the whole draft: nothing of the earlier one is left to undo, cancel or save. */
  function open(next: RouteDraft) {
    opened.current++;
    abortPending(); dropProposal(); dropDiscovery();
    if (next.calculated) remember(next.calculated);
    show(withKnownResult(next)); setSteps([]); setUnmappedRoute(null); setStatus({kind: 'idle'}); setSaveState({kind: 'idle'});
  }
  function undo() {
    const step = steps.at(-1);
    if (!step) return;
    if (step.cleared) {
      const {cleared} = step;
      schedule.restore(cleared.schedule); open(cleared.draft);
      setOwnName(cleared.ownName); setSavedContent(cleared.savedContent); setSteps(cleared.steps); setUnmappedRoute(cleared.unmappedRoute);
      return;
    }
    abortPending(); dropProposal();
    if (step.accepted) { side.current.discovery?.abort(); side.current.discovery = null; setDiscovery(step.accepted.discovery); }
    setSteps(steps.slice(0, -1));
    show(withKnownResult(restorePoints(current.current, step)));
    setStatus({kind: 'idle'}); setSaveState({kind: 'idle'});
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
      const calculated = {fingerprint: draftFingerprint(snapshot.points), request: input, plan};
      remember(calculated); show({...current.current, calculated});
      setStatus({kind: 'idle'});
    } catch (cause) {
      // Cancelled or superseded requests never change state.
      if (request.current?.id !== id || cause instanceof PlanCancelledError) return;
      const message = cause instanceof PlanClientError ? cause.message : strings.errors.unavailable;
      setStatus({kind: 'error', message: message === strings.errors.noRoute ? newRouteStrings.noRoute : message === strings.errors.network ? newRouteStrings.offline : message});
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
      const calculated = {fingerprint: draftFingerprint(points), request: input, plan};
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
    const {points, stops, routeId} = snapshot;
    setSteps(list => [...list, {points, stops, routeId, accepted: {label: value.poi.name ?? stopStrings.unnamed, discovery: discovery.kind === 'done' ? discovery : {kind: 'idle' as const}}}].slice(-MAX_STEPS));
    side.current.discovery?.abort(); side.current.discovery = null;
    setDiscovery(found => found.kind === 'done' &&
      (found.retainedForFingerprint ?? found.fingerprint) === value.baseFingerprint
      ? {...found, retainedForFingerprint: value.calculated.fingerprint} : {kind: 'idle'});
    remember(value.calculated);
    show({...snapshot, points: value.points, calculated: value.calculated, stops: [...snapshot.stops, stop], routeId: null});
    setProposal(null); setSaveState({kind: 'idle'}); setStatus({kind: 'idle'});
  }
  /** The stored version of the opened plan, or null if it was deleted or cannot be read. */
  function stored(store: PlansStore, id: string): SavedPlan | null {
    const record = store.records.find(item => item.id === id);
    if (!record) return null;
    try { const parsed = SavedPlanSchema.safeParse(JSON.parse(record.payload)); return parsed.success ? parsed.data : null; } catch { return null; }
  }
  async function save(store: PlansStore, name: string, mode: 'save' | 'copy'): Promise<SavedPlan | null> {
    const {origin} = current.current;
    if (mode === 'save' && origin) {
      // Never overwrite a plan that was deleted or changed elsewhere (e.g. another device).
      const known = stored(store, origin.id);
      if (known?.revision !== origin.revision) {
        Alert.alert(known ? newRouteStrings.changedElsewhere : newRouteStrings.deletedElsewhere, newRouteStrings.elsewhereBody,
          [{text: newRouteStrings.cancel, style: 'cancel'}, {text: newRouteStrings.saveAsNew, onPress: () => void save(store, name, 'copy')}]);
        return null;
      }
    }
    const plan = toSavedPlan(current.current, name.trim(), mode, new Date(), planId, schedule.state);
    if (!plan) { setSaveState({kind: 'error', message: newRouteStrings.saveInvalid}); return null; }
    const draftId = opened.current;
    setSaveState({kind: 'saving'});
    try {
      await store.write(plan.id, JSON.stringify(plan));
      if (opened.current !== draftId) return plan;
      schedule.bindPlan(plan.id);
      show({...current.current, origin: {id: plan.id, name: plan.name, revision: plan.revision}});
      setOwnName(plan.name); setSavedContent(savedPlanContent(plan)); setSaveState({kind: 'saved'});
      return plan;
    } catch {
      if (opened.current === draftId) setSaveState({kind: 'error', message: newRouteStrings.saveFailed});
      return null;
    }
  }
  const result = currentResult(draft);
  const {departureDateTime, pace, forecast} = schedule.state;
  const dirty = savedContent === null || !result || planContent({name, request: result.request, stops: plannedStops(draft), departureDateTime, pace, forecast}) !== savedContent;
  // F5: the exact route every surface (schedule, forecast, checklist, 3D figures) reads. Null while the calculation is stale.
  const selectedRoute = useMemo(() => result ? buildSelectedRoute({request: result.request, plan: result.plan, stops: plannedStops(draft),
    publishedRouteId: draft.routeId, waypointTimeZones: result.plan.waypointTimeZones ?? schedule.state.zones}) : null,
    [result, draft.stops, draft.routeId, schedule.state.zones]);
  // Only an accepted stop carries the candidate list to its new line. Manual edits
  // still invalidate it. Coverage/provenance remain bound to the original search.
  const discoveryCurrent = discovery.kind !== 'idle' &&
    (discovery.kind === 'done' ? discovery.retainedForFingerprint ?? discovery.fingerprint : discovery.fingerprint) === result?.fingerprint ? discovery : null;
  const discoveryRetained = discoveryCurrent?.kind === 'done' && discoveryCurrent.fingerprint !== result?.fingerprint;
  const candidates = useMemo(() => discoveryCurrent?.kind === 'done' && result
    ? discoveryRetained ? candidatesForRoute(discoveryCurrent.response.items, result.plan.route) : discoveryCurrent.response.items
    : [], [discovery, result, discoveryRetained]);
  const proposalCurrent = proposal && proposal.baseFingerprint === result?.fingerprint ? proposal : null;
  /** Starts an unsaved draft: empty, with the given points, or for a photo route. */
  function start({points = [], routeId = null, plan = null, unmapped = null}: {points?: GeoPoint[]; routeId?: string | null; plan?: HikePlanResponse | null; unmapped?: HomeRoute | null} = {}) {
    setOwnName(null); setSavedContent(null); schedule.reset();
    // A trail can have more points than a route here may have; its end is never dropped.
    const kept = points.length > MAX_ROUTE_POINTS ? [...points.slice(0, MAX_ROUTE_POINTS - 1), points.at(-1)!] : points;
    const next: RouteDraft = {...emptyDraft(localCalendarDate()), points: kept.map(point => ({id: pointId(), point})), routeId};
    const request = plan && draftRequest(next);
    open(request ? {...next, calculated: {fingerprint: draftFingerprint(next.points), request, plan: plan!}} : next);
    setUnmappedRoute(unmapped);
  }
  const input = draftRequest(draft);
  const latest = steps.at(-1);
  return {
    draft, status, saveState, result, selectedRoute, schedule, name, setName: setOwnName, dirty, stale: isStale(draft), request: input,
    loading: status.kind === 'loading',
    /** The line does not match the points yet, but a calculation runs or is about to start by itself. */
    pending: input !== null && !result && status.kind !== 'error',
    /** Points that no saved plan holds. Replacing them needs a question (UI6 §5). */
    unfinished: draft.points.length > 0 && dirty,
    unmappedRoute, canUndo: latest !== undefined, undo,
    discovery: discoveryCurrent, discoveryRetained, candidates, discoveryOutdated: discovery.kind !== 'idle' && !discoveryCurrent,
    /** The stop added last from "Ob poti", while that is still the latest change. */
    proposal: proposalCurrent, accepted: latest?.accepted ?? null, includeOptional, setIncludeOptional,
    discover, cancelDiscovery: dropDiscovery, propose, acceptProposal, discardProposal: dropProposal,
    setBreak: (pointId: string, minutes: number) => { show(setBreak(current.current, pointId, minutes)); setSaveState({kind: 'idle'}); },
    /** The new end of the route. These return false when nothing changed (the 10-point limit). */
    addPoint: (point: GeoPoint, label?: PointLabel) => edit(value => addPoint(value, point, pointId(), label)),
    insertPoint: (index: number, point: GeoPoint) => edit(value => insertPoint(value, index, point, pointId())),
    replacePoint: (index: number, point: GeoPoint, label?: PointLabel) => edit(value => replacePoint(value, index, point, pointId(), label)),
    movePoint: (from: number, to: number) => edit(value => movePoint(value, from, to)),
    removePoint: (index: number) => edit(value => removePoint(value, index)),
    calculate, save,
    /** Opens a saved plan as a new draft. The stored result is current — no routing call. */
    restore: (saved: SavedPlan) => {
      setOwnName(saved.name); setSavedContent(savedPlanContent(saved));
      schedule.restore(scheduleFromSaved(saved, schedule.seed().experience)); open(draftFromSaved(saved, pointId));
    },
    start,
    /** "Začni znova": an empty, unsaved draft. "Razveljavi" brings the earlier one back whole. */
    startOver: () => {
      const cleared = {draft: current.current, ownName, savedContent, schedule: schedule.state, steps, unmappedRoute};
      start(); setSteps([{points: [], stops: [], routeId: null, cleared}]);
    },
    /** The opened plan was deleted in "Moje poti"; its route stays and can be saved as a new plan. */
    release: (id: string) => {
      if (current.current.origin?.id !== id) return;
      show({...current.current, origin: null}); setSavedContent(null);
    },
  };
}
export type RouteDraftSession = ReturnType<typeof useRouteDraft>;
