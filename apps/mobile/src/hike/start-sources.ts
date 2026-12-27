import { hikeSourceFromStored, hikeSourceFromTrail, type HikeSource } from '@walkie/shared';
import { toSavedPlan, type RouteDraft } from '../route-draft';
import type { PlanScheduleState } from '../plan-schedule';
import type { TrailPlanSession } from '../trail/use-trail-plan';

// F7: where a hike can start from. Each helper reuses the existing plan builders (same validation as saving) and never recalculates a
// route, requests ORS or reads the catalogue: the hike copies the plan's own geometry. Unsaved plans may be started.
// An unsaved plan has no stored id: the hike must not point at a plan that does not exist.
const unsaved = (source: HikeSource | null): HikeSource | null => source && {...source, plan: {...source.plan, planId: null}};
const guard = (build: () => HikeSource | null) => { try { return build(); } catch { return null; } };

export const sourceFromTrailSession = (session: TrailPlanSession, now = Date.now()): HikeSource | null => guard(() => {
  const d = session.draft;
  if (!d || !session.plan) return null;
  return hikeSourceFromTrail({copy: d.copy, direction: d.direction, stops: d.stops, includeHighest: d.includeHighest, turnAroundBreakMinutes: d.turnAroundBreakMinutes,
    pace: session.schedule.state.pace, name: d.name, planId: d.saved?.id ?? null}, now, session.validated);
});

export const sourceFromCreateDraft = (draft: RouteDraft, schedule: PlanScheduleState, name: string, now = Date.now()): HikeSource | null => guard(() => {
  const plan = toSavedPlan(draft, name, 'copy', new Date(now), () => `hike-plan-${now}`, schedule);
  return plan ? unsaved(hikeSourceFromStored({kind: 'ors', plan}, now)) : null;
});
