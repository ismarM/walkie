import { useRef } from 'react';
import { arrangePlans, parseStoredPlan, planFigures, planLine, storedChecklist, type LngLat, type PlanFigures, type PreparationChecklist, type StoredPlan } from '@walkie/shared';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { myRoutesStrings as t } from '../strings';
import type { TrailPlanSession } from '../trail/use-trail-plan';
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
  createSession: RouteDraftSession; trailSession: TrailPlanSession;
  /** UI6 §5: runs the action, after one question when it would remove unfinished work. */
  replaceDraft: (action: () => void) => void;
  /** UI2: a restored plan opens in "Priprava", or in "Nova pot" from "Uredi pot". */
  onOpenCreate: (edit: boolean) => void; onOpenTrail: (routeId: string) => void;
};
/** Opens a plan. Plans of the old Planner open in the same draft as all others (UI6 §5). */
export function useOpenPlan({createSession, trailSession, replaceDraft, onOpenCreate, onOpenTrail}: OpenPlanProps) {
  const experience = useOptionalHikerProfile()?.profile?.experience ?? null;
  return (stored: StoredPlan, edit = false) => {
    if (stored.kind === 'ors') { const {plan} = stored; replaceDraft(() => { createSession.restore(plan); onOpenCreate(edit); }); return; }
    trailSession.restore(stored.plan, experience); onOpenTrail(stored.plan.routeId);
  };
}
