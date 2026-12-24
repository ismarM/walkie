import { orderedRequestPoints, type HikePlanRequest, type SavedPlan } from '@walkie/shared';
import { scheduleContent } from '../plan-schedule';

type Content = {name: string; request: HikePlanRequest; stops: readonly {waypointIndex: number; breakMinutes: number}[]} & Parameters<typeof scheduleContent>[0];
/** What the user can change in an ORS plan, as one comparable string. Equal content means there is nothing to save (UI2 §3.7). */
export const planContent = (plan: Content) => JSON.stringify([plan.name.trim(), plan.request.date, orderedRequestPoints(plan.request).map(point => [point.latitude, point.longitude]),
  plan.stops.map(stop => [stop.waypointIndex, stop.breakMinutes]), scheduleContent(plan)]);
export const savedPlanContent = (plan: SavedPlan) => planContent({name: plan.name, request: plan.request, stops: plan.plannedStops,
  departureDateTime: plan.departureDateTime, pace: plan.pace, forecast: plan.scheduleForecast});
