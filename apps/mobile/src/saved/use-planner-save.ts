import { useState } from 'react';
import { Alert } from 'react-native';
import { SavedPlanSchema, type SavedPlan } from '@walkie/shared';
import { savedScheduleFields } from '../plan-schedule';
import type { PlanningSession } from '../use-planning-session';
import { planContent, savedPlanContent } from './plan-content';
import type { PlansStore } from './PlansStoreProvider';

const DEFAULT_NAME = 'Moj pohod';

// UI1 §3.5: saving the Planner's calculation, with the F2 rules. It lives above navigation, like the planning session.
// The opened plan is bound to the Planner selection it was opened or saved in. Selecting another route or plan changes
// session.selectionId, which detaches it, so saving can never overwrite it with an unrelated route.
export function usePlannerSave(session: PlanningSession, store: PlansStore) {
  const [edited, setEdited] = useState<{plan: SavedPlan; selection: number} | null>(null);
  const [draftName, setDraftName] = useState<{text: string; owner: string | null}>({text: DEFAULT_NAME, owner: null});
  const [error, setError] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const editing = edited && edited.selection === session.selectionId ? edited.plan : null;
  const owner = editing?.id ?? null;
  // A name typed for one plan never carries over to another one.
  const name = draftName.owner === owner ? draftName.text : editing?.name ?? DEFAULT_NAME;
  const contentKey = JSON.stringify([owner, name, session.planRevision, savedScheduleFields(session.schedule.state, {results: session.plan ?? {}})]);

  const {departureDateTime, pace, forecast} = session.schedule.state;
  /** UI2 §3.7: there is something to save, because the plan is new or differs from the opened one. */
  const dirty = editing === null || session.plannedHike === null
    || planContent({name, request: session.plannedHike, stops: [], departureDateTime, pace, forecast}) !== savedPlanContent(editing);

  /** The stored version of a plan, or null if it was deleted or is unreadable. */
  function stored(id: string): SavedPlan | null {
    const record = store.records.find(item => item.id === id);
    if (!record) return null;
    try { const parsed = SavedPlanSchema.safeParse(JSON.parse(record.payload)); return parsed.success ? parsed.data : null; } catch { return null; }
  }
  async function save(copy = false) {
    try {
      if (!session.plan || !session.plannedHike) return;
      if (!copy && editing) {
        // Never overwrite a plan that was deleted or changed elsewhere (e.g. another device).
        const current = stored(editing.id);
        if (!current || current.revision !== editing.revision) {
          Alert.alert(current ? 'Načrt je bil medtem spremenjen' : 'Načrt ne obstaja več',
            'Izvirnega načrta ne bom prepisal. Shranim trenutno pot kot nov načrt?',
            [{text: 'Prekliči', style: 'cancel'}, {text: 'Shrani kot nov načrt', onPress: () => void save(true)}]);
          return;
        }
      }
      const id = !copy && editing ? editing.id : `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const fields = savedScheduleFields(session.schedule.state, {results: session.plan});
      const plan = SavedPlanSchema.parse({id, name, routeId: session.selectedRoute?.id ?? null,
        geometrySource: 'openrouteservice', orderedWaypoints: [session.plannedHike.start, session.plannedHike.end],
        plannedStops: [], revision: !copy && editing ? editing.revision + 1 : 1,
        lastModified: new Date().toISOString(), request: session.plannedHike, results: session.plan, ...fields});
      await store.write(id, JSON.stringify(plan));
      session.schedule.bindPlan(id);
      setEdited({plan, selection: session.selectionId}); setDraftName({text: plan.name, owner: id}); setError(null);
      setSavedKey(JSON.stringify([id, plan.name, session.planRevision, fields]));
    } catch { setError('Načrta ni mogoče shraniti. Preveri ime, velikost trase ali počakaj na sinhronizacijo.'); }
  }
  return {
    editing, name, error, save, dirty, busy: store.busy,
    /** True only while the shown calculation, name and schedule are exactly the saved ones. */
    saved: editing !== null && savedKey === contentKey,
    canSave: store.ready && !store.busy && session.plan !== null && session.plannedHike !== null && !session.stale,
    setName: (text: string) => setDraftName({text, owner}),
    /** After session.restore(plan): the opened plan is edited in that selection. */
    bind(plan: SavedPlan, selection: number) {
      setEdited({plan, selection}); setDraftName({text: plan.name, owner: plan.id}); setError(null); setSavedKey(null);
    },
    /** The plan was deleted in "Moje poti"; the calculation stays and can be saved as a new plan. */
    release(id: string) { setEdited(value => value?.plan.id === id ? null : value); },
  };
}
export type PlannerSave = ReturnType<typeof usePlannerSave>;
