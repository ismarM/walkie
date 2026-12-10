import { hikeSourceFromStored } from '../hike/plan-source';
import type { StoredPlan } from '../saved-trail-plan';
import type { LngLat } from './corridor';

// F8-1: how a pack is built from what Walkie already has. Reuses the F7 `hikeSourceFromStored` (saved ORS plans and saved catalogue-trail plans) so the
// corridor follows exactly the line the hike will navigate. Read-only: nothing is written to the plan, the saved record or F7 state.
export type PackInput = {planId: string; name: string; line: LngLat[]};
export function packInputFromStoredPlan(stored: StoredPlan, now: number): PackInput | null {
  const source = hikeSourceFromStored(stored, now);
  if (!source || !source.plan.planId) return null;
  return {planId: source.plan.planId, name: source.plan.name, line: source.line.coordinates.map(c => [c[0], c[1]] as const)};
}
