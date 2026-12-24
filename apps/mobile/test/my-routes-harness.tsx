import React from 'react';
import { Text } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import type { HikeSource } from '@walkie/shared';
import { PlansTab } from '../src/my-routes/PlansTab';
import { usePlansStore, type PlansStore } from '../src/saved/PlansStoreProvider';
import { PlannerSaveCard } from '../src/saved/PlannerSaveCard';
import { usePlannerSave } from '../src/saved/use-planner-save';
import { useTrailPlan, type TrailPlanSession } from '../src/trail/use-trail-plan';
import type { PlanningSession } from '../src/use-planning-session';
import { useRouteDraft } from '../src/use-route-draft';

/** The real Planner save card and the real "Načrti" tab over one store, as App.tsx wires them. */
export let plansStore: PlansStore;
export function SavedPlansHarness({session, onOpenPlanner = () => {}, onStartHike = () => {}, trailSession, onOpenTrail = () => {}}: {
  session: PlanningSession; onOpenPlanner?: () => void; onStartHike?: (source: HikeSource | null) => void; trailSession?: TrailPlanSession; onOpenTrail?: (id: string) => void;
}) {
  plansStore = usePlansStore();
  const save = usePlannerSave(session, plansStore);
  const draft = useRouteDraft();
  const ownTrail = useTrailPlan();
  return <>
    <Text>{plansStore.status}</Text>
    {session.plan && !session.stale && <PlannerSaveCard save={save} />}
    <PlansTab session={session} plannerSave={save} onOpenPlanner={onOpenPlanner} createSession={draft} onOpenCreate={() => {}} trailSession={trailSession ?? ownTrail}
      onOpenTrail={onOpenTrail} onStartHike={onStartHike} onFind={() => {}} />
  </>;
}
/** Stored revisions by plan name, read from the store (revision numbers are no longer shown in the list). */
export const storedPlans = () => plansStore.records.map(record => { const plan = JSON.parse(record.payload) as {name: string; revision: number}; return `${plan.name} v${plan.revision}`; }).sort();
type AlertMock = {mock: {calls: unknown[][]}};
const press = (alert: AlertMock, text: string) => (alert.mock.calls.at(-1)![2] as {text: string; onPress?: () => void}[]).find(button => button.text === text)!.onPress?.();
/** "…" → Uredi pot: opens a stored Planner or Create plan in its editor (UI2 §3.1). */
export async function editPlan(name: string, alert: AlertMock, run: (callback: () => Promise<void>) => Promise<unknown>) {
  await fireEvent.press(screen.getByRole('button', {name: `Možnosti: ${name}`}));
  await run(async () => { press(alert, 'Uredi pot'); });
}
/** "…" → Izbriši → confirm. `run` is the caller's act(). */
export async function deletePlan(name: string, alert: AlertMock, run: (callback: () => Promise<void>) => Promise<unknown>) {
  await fireEvent.press(screen.getByRole('button', {name: `Možnosti: ${name}`}));
  await run(async () => { press(alert, 'Izbriši'); });
  await run(async () => { press(alert, 'Izbriši'); });
}
