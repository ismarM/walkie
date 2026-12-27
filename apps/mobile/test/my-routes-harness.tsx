import React from 'react';
import { expect } from '@jest/globals';
import { Text } from 'react-native';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { HikeSource } from '@walkie/shared';
import { PlansTab } from '../src/my-routes/PlansTab';
import { CreatePreparation } from '../src/preparation/OrsPreparation';
import { usePlansStore, type PlansStore } from '../src/saved/PlansStoreProvider';
import { useTrailPlan, type TrailPlanSession } from '../src/trail/use-trail-plan';
import { useRouteDraft, type RouteDraftSession } from '../src/use-route-draft';

const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 0, left: 0, right: 0, bottom: 0}};
/** The real "Priprava" of a route from "Nova pot" (where it is saved) and the real "Načrti" tab over one store, as App.tsx wires them. */
export let plansStore: PlansStore;
export let draft: RouteDraftSession;
export function SavedPlansHarness({onOpenCreate = () => {}, onStartHike = () => {}, trailSession, onOpenTrail = () => {}}: {
  onOpenCreate?: (edit: boolean) => void; onStartHike?: (source: HikeSource | null) => void; trailSession?: TrailPlanSession; onOpenTrail?: (id: string) => void;
}) {
  plansStore = usePlansStore();
  draft = useRouteDraft();
  const ownTrail = useTrailPlan();
  return <SafeAreaProvider initialMetrics={metrics}>
    <Text>{plansStore.status}</Text>
    {draft.selectedRoute && <CreatePreparation key={draft.schedule.epoch} session={draft} store={plansStore} active onBack={() => {}} onStartHike={onStartHike} />}
    <PlansTab createSession={draft} replaceDraft={action => action()} onOpenCreate={onOpenCreate} trailSession={trailSession ?? ownTrail}
      onOpenTrail={onOpenTrail} onStartHike={onStartHike} onFind={() => {}} />
  </SafeAreaProvider>;
}
/** "Priprava" → "Shrani" → a button of the sheet. */
export async function savePlan(button: string, name?: string) {
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani'}));
  const sheet = within(screen.getByTestId('save-sheet'));
  if (name) await fireEvent.changeText(sheet.getByLabelText('Ime načrta'), name);
  await waitFor(() => expect(sheet.getByRole('button', {name: button})).toBeEnabled());
  await fireEvent.press(sheet.getByRole('button', {name: button}));
}
/** Stored revisions by plan name, read from the store (revision numbers are no longer shown in the list). */
export const storedPlans = () => plansStore.records.map(record => { const plan = JSON.parse(record.payload) as {name: string; revision: number}; return `${plan.name} v${plan.revision}`; }).sort();
type AlertMock = {mock: {calls: unknown[][]}};
const press = (alert: AlertMock, text: string) => (alert.mock.calls.at(-1)![2] as {text: string; onPress?: () => void}[]).find(button => button.text === text)!.onPress?.();
/** "…" → Uredi pot: opens a stored route in "Nova pot" (UI2 §3.1, UI6 §5). */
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
