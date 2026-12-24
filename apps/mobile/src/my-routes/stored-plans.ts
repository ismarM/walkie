import { useRef } from 'react';
import { Alert } from 'react-native';
import { arrangePlans, parseStoredPlan, planFigures, planLine, storedChecklist, type LngLat, type PlanFigures, type PreparationChecklist, type SavedPlan, type StoredPlan } from '@walkie/shared';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import type { PlannerSave } from '../saved/use-planner-save';
import { createStrings, myRoutesStrings as t } from '../strings';
import type { TrailPlanSession } from '../trail/use-trail-plan';
import type { PlanningSession } from '../use-planning-session';
import type { RouteDraftSession } from '../use-route-draft';

// Reading and opening saved plans, the same way on "Načrti" (UI1 §3.2) and for the next plan on Home (UI4 §4).
type Item = {payload: string; stored: StoredPlan; figures: PlanFigures | null; line: LngLat[]; checklist: PreparationChecklist | null} | {payload: string; stored: null; message: string};
function readItem(payload: string): Item {
  const read = parseStoredPlan(payload);
  if (!read.ok) return {payload, stored: null, message: read.reason === 'unreadable' ? t.unreadable : t.unsupported};
  return {payload, stored: read.stored, figures: planFigures(read.stored), line: planLine(read.stored), checklist: storedChecklist(read.stored)};
}
export function useStoredPlans(records: readonly {id: string; payload: string}[]) {
  // Every sync delivers a new records array; a plan is parsed again only when its stored payload changed.
  const cache = useRef(new Map<string, Item>());
  const items = new Map(records.map(record => {
    const known = cache.current.get(record.id);
    return [record.id, known?.payload === record.payload ? known : readItem(record.payload)] as const;
  }));
  cache.current = items;
  const readable = [...items.values()].flatMap(item => item.stored ? [item] : []);
  return {items, readable, ...arrangePlans(readable.map(item => item.stored), Date.now())};
}

export type OpenPlanProps = {
  session: PlanningSession; plannerSave: PlannerSave; createSession: RouteDraftSession; trailSession: TrailPlanSession;
  /** UI2: a restored Planner or Create plan opens in "Priprava", or in its editor from "Uredi pot". */
  onOpenPlanner: (edit: boolean) => void; onOpenCreate: (edit: boolean) => void; onOpenTrail: (routeId: string) => void;
};
/** Opens a plan; unfinished work in the same planner is replaced only after a question. */
export function useOpenPlan({session, plannerSave, createSession, trailSession, onOpenPlanner, onOpenCreate, onOpenTrail}: OpenPlanProps) {
  const experience = useOptionalHikerProfile()?.profile?.experience ?? null;
  function openOrs(plan: SavedPlan, edit: boolean) {
    if (plan.editor === 'create') {
      const apply = () => { createSession.restore(plan); onOpenCreate(edit); };
      if (createSession.draft.points.length) Alert.alert(createStrings.openTitle, createStrings.openBody, [{text: t.cancel, style: 'cancel'}, {text: t.open, onPress: apply}]);
      else apply();
      return;
    }
    const apply = () => { plannerSave.bind(plan, session.restore(plan)); onOpenPlanner(edit); };
    if (session.start || session.end || session.plan) Alert.alert(t.plannerOpenTitle, t.plannerOpenBody, [{text: t.cancel, style: 'cancel'}, {text: t.open, onPress: apply}]);
    else apply();
  }
  return (stored: StoredPlan, edit = false) => {
    if (stored.kind === 'ors') { openOrs(stored.plan, edit); return; }
    trailSession.restore(stored.plan, experience); onOpenTrail(stored.plan.routeId);
  };
}
