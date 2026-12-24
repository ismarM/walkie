import type { StoredForecast } from './saved-plan';
import type { PacePreset } from './pace';
import { buildPreparationChecklist, type ChecklistItemId, type PreparationChecklist } from './preparation';
import { trailSnapshotOf, type StoredPlan } from './saved-trail-plan';
import { computeSchedule, scheduleFingerprint, type ScheduleInputs, type ScheduleResult } from './schedule';
import { buildSelectedRoute, planTimeZones, routeFigures, type SelectedRouteSnapshot } from './selected-route';
import { offsetMatchesZone } from './time-zone';

// UI2: everything "Priprava" derives from one route and its schedule inputs. The screen and the count on the plan card
// ("Priprava 6/9") both use this function, so they cannot disagree. Pure: no clock, no network.
export type PlanInputs = {departureDateTime: string | null; pace: PacePreset | null; forecast: StoredForecast | null};
export type PlanPreparation = {
  inputs: ScheduleInputs; schedule: ScheduleResult; scheduleFingerprint: string;
  /** Null when the stored forecast belongs to another route or schedule. */
  forecast: StoredForecast | null;
  figures: ReturnType<typeof routeFigures>; checklist: PreparationChecklist;
};

/** A departure whose offset no longer fits the (possibly changed) start zone is dropped, never guessed. */
export function usableDepartureIn(departure: string | null, zone: string | null): string | null {
  return departure !== null && zone !== null && offsetMatchesZone(departure, zone) ? departure : null;
}
export function preparePlan(route: SelectedRouteSnapshot, plan: PlanInputs): PlanPreparation {
  const inputs = {departureDateTime: usableDepartureIn(plan.departureDateTime, route.waypoints[0]!.timeZone), pace: plan.pace};
  const schedule = computeSchedule(route, inputs);
  const fingerprint = scheduleFingerprint(route, inputs);
  const forecast = plan.forecast && plan.forecast.routeFingerprint === route.fingerprint && plan.forecast.scheduleFingerprint === fingerprint ? plan.forecast : null;
  const figures = routeFigures({distanceMeters: route.stats.distanceMeters, elevationGainMeters: route.stats.elevationGainMeters,
    durationSeconds: route.stats.providerDurationSeconds}, inputs.pace);
  return {inputs, schedule, scheduleFingerprint: fingerprint, forecast, figures,
    checklist: buildPreparationChecklist({route, schedule, weather: forecast?.weather ?? null, walkingSeconds: figures.walkingSeconds})};
}

/** The exact route of a stored plan, from its own data. Null when the record is inconsistent (never guessed). */
export function storedPlanRoute(stored: StoredPlan): SelectedRouteSnapshot | null {
  if (stored.kind === 'catalogue-trail') { const built = trailSnapshotOf(stored.plan); return built.ok ? built.plan.route : null; }
  const {plan} = stored;
  return buildSelectedRoute({request: plan.request, plan: plan.results, stops: plan.plannedStops, publishedRouteId: plan.routeId, waypointTimeZones: planTimeZones(plan)});
}
export type PackingCount = {done: number; total: number};
/** Ticks count only while their item is on the list. */
export function packingCount(checklist: PreparationChecklist, packed: readonly ChecklistItemId[]): PackingCount {
  const ticked = new Set(packed);
  return {done: checklist.items.filter(item => ticked.has(item.id)).length, total: checklist.items.length};
}
/** The list "Priprava" shows for a stored plan, from stored data only. Null when its route cannot be read. */
export function storedChecklist(stored: StoredPlan): PreparationChecklist | null {
  const route = storedPlanRoute(stored);
  return route && preparePlan(route, {departureDateTime: stored.plan.departureDateTime, pace: stored.plan.pace ?? null, forecast: stored.plan.scheduleForecast ?? null}).checklist;
}
