import { z } from 'zod';
import { fingerprintOf } from './fingerprint';
import { PacePresetSchema, paceFactor, resolvePace, type PacePreset } from './pace';
import type { SelectedRouteSnapshot } from './selected-route';
import { TimeZoneIdSchema, calendarDateInZone, offsetMatchesZone, parseOffsetIso, toIsoInZone, zoneOffsetMinutes } from './time-zone';

// F5 schedule. Pure: no clock, no I/O, no device zone. Instants are added as absolute
// milliseconds and only then formatted in each waypoint's own IANA zone.
export const MAX_ELAPSED_SECONDS = 24 * 3600; // D9
export const OffsetIsoSchema = z.string().refine(value => parseOffsetIso(value) !== null, 'Expected ISO 8601 with an explicit UTC offset.');
export const ScheduleInputsSchema = z.strictObject({departureDateTime: OffsetIsoSchema.nullable(), pace: PacePresetSchema.nullable()});
export type ScheduleInputs = z.infer<typeof ScheduleInputsSchema>;

export const ScheduleUnavailableReasonSchema = z.enum(['no_departure', 'time_zone_unknown', 'invalid_departure', 'no_timing_model',
  'invalid_legs', 'zero_duration', 'exceeds_one_day']);
export type ScheduleUnavailableReason = z.infer<typeof ScheduleUnavailableReasonSchema>;
export const SchedulePointSchema = z.strictObject({
  index: z.number().int().min(0).max(9), role: z.enum(['start', 'via', 'end']), label: z.string().max(100).nullable(),
  timeZone: TimeZoneIdSchema, arrival: OffsetIsoSchema.nullable(), departure: OffsetIsoSchema,
  walkingSecondsFromPrevious: z.number().nonnegative(), breakMinutes: z.number().int().nonnegative(),
});
export const HikeScheduleSchema = z.strictObject({
  status: z.literal('available'), timeZone: TimeZoneIdSchema, timeZones: z.array(TimeZoneIdSchema).min(1).max(10),
  pace: PacePresetSchema, factor: z.number().positive(), departure: OffsetIsoSchema,
  points: z.array(SchedulePointSchema).min(2).max(10),
  totals: z.strictObject({providerWalkingSeconds: z.number().nonnegative(), adjustedWalkingSeconds: z.number().nonnegative(),
    breakSeconds: z.number().nonnegative(), elapsedSeconds: z.number().nonnegative()}),
  completion: OffsetIsoSchema, crossesMidnight: z.boolean(), fingerprint: z.string().min(1).max(64),
});
export const ScheduleResultSchema = z.discriminatedUnion('status', [
  HikeScheduleSchema, z.strictObject({status: z.literal('unavailable'), reason: ScheduleUnavailableReasonSchema}),
]);
export type SchedulePoint = z.infer<typeof SchedulePointSchema>;
export type HikeSchedule = z.infer<typeof HikeScheduleSchema>;
export type ScheduleResult = z.infer<typeof ScheduleResultSchema>;

type ScheduleRoute = Pick<SelectedRouteSnapshot, 'waypoints' | 'legs' | 'stops' | 'stats'>;
const unavailable = (reason: ScheduleUnavailableReason): ScheduleResult => ({status: 'unavailable', reason});

export function computeSchedule(route: ScheduleRoute, inputs: ScheduleInputs): ScheduleResult {
  const zones = route.waypoints.map(point => point.timeZone);
  if (inputs.departureDateTime === null) return unavailable('no_departure');
  if (zones.some(zone => zone === null)) return unavailable('time_zone_unknown');
  const known = zones as string[];
  const departure = parseOffsetIso(inputs.departureDateTime);
  if (!departure || !offsetMatchesZone(inputs.departureDateTime, known[0]!)) return unavailable('invalid_departure');
  if (route.legs.length !== route.waypoints.length - 1) return unavailable('invalid_legs');
  const durations = route.legs.map(leg => leg.durationSeconds);
  if (durations.some(value => value === null)) return unavailable('no_timing_model');
  const legSeconds = durations as number[];
  if (legSeconds.some(value => !Number.isFinite(value) || value < 0)) return unavailable('invalid_legs');
  const providerWalking = legSeconds.reduce((sum, value) => sum + value, 0);
  if (providerWalking === 0 && route.legs.reduce((sum, leg) => sum + leg.distanceMeters, 0) > 0) return unavailable('zero_duration');
  const pace: PacePreset = resolvePace({perHike: inputs.pace});
  const factor = paceFactor(pace);
  const last = route.waypoints.length - 1;
  const breakOf = (index: number) => index > 0 && index < last ? route.stops.find(stop => stop.waypointIndex === index)?.breakMinutes ?? 0 : 0;
  let instant = departure.epochMs;
  let breakSeconds = 0;
  const points: SchedulePoint[] = [];
  for (let index = 0; index <= last; index++) {
    const zone = known[index]!;
    const walking = index === 0 ? 0 : legSeconds[index - 1]! * factor;
    const arrival = instant + walking * 1000;
    const stay = breakOf(index);
    breakSeconds += stay * 60;
    const leaves = arrival + stay * 60000;
    points.push({index, role: index === 0 ? 'start' : index === last ? 'end' : 'via',
      label: route.stops.find(stop => stop.waypointIndex === index)?.label ?? null, timeZone: zone,
      arrival: index === 0 ? null : toIsoInZone(arrival, zone), departure: toIsoInZone(index === 0 ? instant : leaves, zone),
      walkingSecondsFromPrevious: walking, breakMinutes: stay});
    instant = leaves;
  }
  const completionMs = parseOffsetIso(points[last]!.arrival!)!.epochMs;
  const adjusted = providerWalking * factor;
  const elapsed = adjusted + breakSeconds;
  if (!(elapsed <= MAX_ELAPSED_SECONDS)) return unavailable('exceeds_one_day');
  const completion = points[last]!.arrival!;
  const result = {status: 'available' as const, timeZone: known[0]!, timeZones: [...new Set(known)], pace, factor,
    departure: points[0]!.departure, points,
    totals: {providerWalkingSeconds: providerWalking, adjustedWalkingSeconds: adjusted, breakSeconds, elapsedSeconds: elapsed},
    completion,
    crossesMidnight: calendarDateInZone(completionMs, known[0]!) !== calendarDateInZone(departure.epochMs, known[0]!)};
  return {...result, fingerprint: scheduleFingerprint(route, inputs)};
}

/** Identity of the schedule inputs that matter: instant, pace factor, zones, legs and breaks. */
export function scheduleFingerprint(route: ScheduleRoute, inputs: ScheduleInputs): string {
  const departure = inputs.departureDateTime === null ? null : parseOffsetIso(inputs.departureDateTime)?.epochMs ?? null;
  return fingerprintOf({d: departure, f: paceFactor(resolvePace({perHike: inputs.pace})), z: route.waypoints.map(point => point.timeZone),
    l: route.legs.map(leg => leg.durationSeconds), b: route.stops.map(stop => [stop.waypointIndex, stop.breakMinutes])});
}

/** Number of whole UTC-offset changes along the schedule: clock changes (DST) or zone borders. */
export function offsetChangesOnRoute(schedule: HikeSchedule): boolean {
  const first = parseOffsetIso(schedule.departure)!;
  const end = parseOffsetIso(schedule.completion)!;
  return schedule.points.some(point => zoneOffsetMinutes(point.timeZone, first.epochMs) !== zoneOffsetMinutes(point.timeZone, end.epochMs));
}
