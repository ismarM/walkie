import type { HikeSource } from '@walkie/shared';
import { sourceFromCreateDraft, sourceFromPlanner } from '../hike/start-sources';
import { stopLabel } from '../route-draft';
import type { PlannerSave } from '../saved/use-planner-save';
import type { PlansStore } from '../saved/PlansStoreProvider';
import { createStrings } from '../strings';
import type { PlanningSession } from '../use-planning-session';
import type { RouteDraftSession } from '../use-route-draft';
import { BreaksSheet, type BreakPoint } from './BreaksSheet';
import { PreparationScreen } from './PreparationScreen';

type Shared = {active: boolean; onBack: () => void; onStartHike: (source: HikeSource | null) => void};

/** "Priprava" of the Planner's calculation: two points, so no breaks. */
export function PlannerPreparation({session, plannerSave, active, onBack, onStartHike}: Shared & {session: PlanningSession; plannerSave: PlannerSave}) {
  const {editing} = plannerSave;
  const title = editing ? plannerSave.name : session.selectedRoute?.name ?? plannerSave.name;
  return <PreparationScreen title={title} route={session.selectedPlanRoute} schedule={session.schedule} active={active} onBack={onBack}
    names={session.stale ? [] : [session.startLabel?.name ?? null, session.endLabel?.name ?? null]} plannedDay={session.plannedHike?.date ?? null}
    exportSource={session.plan && {line: session.plan.route.geometry.coordinates}}
    onStart={() => onStartHike(sourceFromPlanner(session, title.trim() || createStrings.defaultName))}
    save={{version: editing && `${editing.id}:${editing.revision}`, dirty: plannerSave.dirty, name: plannerSave.name, setName: plannerSave.setName,
      canSave: plannerSave.canSave, busy: plannerSave.busy, error: plannerSave.error, save: copy => { void plannerSave.save(copy); }}} />;
}

/** "Priprava" of the Create draft: breaks sit on its intermediate points. */
export function CreatePreparation({session, store, active, onBack, onStartHike}: Shared & {session: RouteDraftSession; store: PlansStore}) {
  const {draft, name, saveState} = session, {origin} = draft, last = draft.points.length - 1;
  const legs = session.result?.plan.route.legs;
  const points: BreakPoint[] = draft.points.slice(1, -1).map((entry, i) => {
    const stop = draft.stops.find(value => value.pointId === entry.id);
    return {id: entry.id, label: entry.label?.name ?? (stop ? stopLabel(stop, i + 1) : createStrings.via(i + 1)), minutes: stop?.breakMinutes ?? 0,
      distanceMeters: legs?.length === last ? legs.slice(0, i + 1).reduce((sum, leg) => sum + leg.distanceMeters, 0) : null};
  });
  const title = name.trim() || createStrings.defaultName;
  return <PreparationScreen title={title} route={session.selectedRoute} schedule={session.schedule} active={active} onBack={onBack}
    names={draft.points.map(entry => entry.label?.name ?? null)} plannedDay={draft.date}
    breaks={close => <BreaksSheet points={points} onClose={close} onSave={minutes => {
      for (const point of points) if (minutes[point.id] !== undefined && minutes[point.id] !== point.minutes) session.setBreak(point.id, minutes[point.id]!);
      close();
    }} />}
    exportSource={session.result && {line: session.result.plan.route.geometry.coordinates}}
    onStart={() => onStartHike(sourceFromCreateDraft(draft, session.schedule.state, title))}
    save={{version: origin && `${origin.id}:${origin.revision}`, dirty: session.dirty, name, setName: session.setName,
      canSave: session.result !== null && store.ready && !store.busy, busy: saveState.kind === 'saving', error: saveState.kind === 'error' ? saveState.message : null,
      save: copy => { void session.save(store, name, copy ? 'copy' : 'save'); }}} />;
}
