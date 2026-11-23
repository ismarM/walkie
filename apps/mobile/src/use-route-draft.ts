import { useEffect, useRef, useState } from 'react';
import type { GeoPoint, SavedPlan } from '@walkie/shared';
import { PlanCancelledError, PlanClientError, requestPlan } from './api';
import { localCalendarDate } from './planning';
import { addPoint, clearPoints, currentResult, draftFingerprint, draftFromSaved, draftRequest, emptyDraft, isStale,
  movePoint, removePoint, revertToCalculated, toSavedPlan, type RouteDraft } from './route-draft';
import type { PlansStore } from './saved/PlansStoreProvider';
import { createStrings, strings } from './strings';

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
  useEffect(() => () => { request.current?.controller.abort(); request.current = null; }, []);

  // Point edits never call the router. A previous result stays as "stale" until recalculated.
  function edit(change: (value: RouteDraft) => RouteDraft) {
    setDraft(value => change(value));
    setSaveState({kind: 'idle'});
    setStatus(value => value.kind === 'loading' ? value : {kind: 'idle'});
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
  async function save(store: PlansStore, name: string, mode: 'save' | 'copy') {
    const plan = toSavedPlan(current.current, name.trim(), mode, new Date(), planId);
    if (!plan) { setSaveState({kind: 'error', message: createStrings.saveInvalid}); return null; }
    setSaveState({kind: 'saving'});
    try {
      await store.write(plan.id, JSON.stringify(plan));
      setDraft(value => ({...value, origin: {id: plan.id, name: plan.name, revision: plan.revision,
        routeId: plan.routeId, departureDateTime: plan.departureDateTime}}));
      setSaveState({kind: 'saved'});
      return plan;
    } catch {
      setSaveState({kind: 'error', message: createStrings.saveFailed});
      return null;
    }
  }
  const result = currentResult(draft);
  return {
    draft, status, saveState, result, stale: isStale(draft), request: draftRequest(draft),
    loading: status.kind === 'loading',
    addPoint: (point: GeoPoint) => edit(value => addPoint(value, point, pointId())),
    movePoint: (index: number, delta: -1 | 1) => edit(value => movePoint(value, index, delta)),
    removePoint: (index: number) => edit(value => removePoint(value, index)),
    clear: () => { abortPending(); edit(clearPoints); setStatus({kind: 'idle'}); },
    revert: () => edit(revertToCalculated),
    calculate, save,
    cancel: () => { abortPending(); setStatus({kind: 'cancelled'}); },
    /** Opens a saved Create plan as a new draft. The stored result is current — no routing call. */
    restore: (saved: SavedPlan) => {
      abortPending();
      setDraft(draftFromSaved(saved, pointId));
      setStatus({kind: 'idle'}); setSaveState({kind: 'idle'});
    },
    /** Starts an empty draft, detached from any saved plan. */
    reset: () => { abortPending(); setDraft(emptyDraft(localCalendarDate())); setStatus({kind: 'idle'}); setSaveState({kind: 'idle'}); },
  };
}
export type RouteDraftSession = ReturnType<typeof useRouteDraft>;
