import {z} from 'zod';
import {climbBetween} from '../trail-plan';
import type {NavLine} from './nav-line';
import type {HikeState} from './engine';
import type {HikePlanRef} from './plan-source';
import {MAX_CRUMBS} from './engine';

/** The versioned device-local records of F7-3 (spec §9). Zod-validated on read: unknown versions, corrupt or oversized files are refused, never half-loaded. */
export const HIKE_RECORD_VERSION = 1;
export const MAX_RECORD_CHARS = 4_000_000;
const num = z.number().finite(), int = z.number().int();
const lon = z.number().min(-180).max(180), lat = z.number().min(-90).max(90);
const FixSchema = z.strictObject({t: num, latitude: lat, longitude: lon, accuracyM: num.nullable(), altitudeM: num.nullable().optional(), altitudeAccuracyM: num.nullable().optional(),
  speedMps: num.nullable().optional(), courseDeg: num.nullable().optional()});
const GapSchema = z.strictObject({fromT: num, toT: num, reason: z.enum(['pause', 'gps_lost', 'interruption', 'relocation'])});
export const NavLineSchema = z.strictObject({
  kind: z.enum(['catalogue-trail', 'ors']),
  coordinates: z.array(z.tuple([lon, lat])).min(2).max(60_000), cumulative: z.array(num).min(2).max(60_000),
  lengthMeters: num.positive(),
  profile: z.array(z.tuple([num, num])).max(60_000).nullable(),
  waypoints: z.array(z.strictObject({alongMeters: num, label: z.string().max(100).nullable(), role: z.enum(['start', 'stop', 'summit', 'turnaround', 'end']), breakMinutes: num.nonnegative()})).max(12),
  turnaroundAlongMeters: num.nullable(), loop: z.boolean(), ascentTotalMeters: num.nullable(),
}).refine(l => l.coordinates.length === l.cumulative.length, 'One distance per vertex');
const HikeStateSchema = z.strictObject({
  lifecycle: z.enum(['idle', 'active', 'paused', 'finished']), startedAt: num.nullable(), finishedAt: num.nullable(), activeSince: num.nullable(),
  pauses: z.array(z.strictObject({from: num, to: num.nullable()})).max(5000),
  filter: z.strictObject({last: FixSchema.nullable(), smooth: z.strictObject({recent: z.array(z.strictObject({latitude: lat, longitude: lon})).max(3), anchor: z.strictObject({latitude: lat, longitude: lon}).nullable(), lastMovedT: num.nullable()}), trackMeters: num.nonnegative(), movingSeconds: num.nonnegative(),
    gaps: z.array(GapSchema).max(10_000), jumpRun: z.array(FixSchema).max(10), staleRun: z.array(FixSchema).max(10),
    rejected: z.strictObject({invalid: int, no_accuracy: int, too_inaccurate: int, stale_time: int, jump: int, teleport: int})}),
  matcher: z.strictObject({currentAlong: num.nullable(), furthestAlong: num, anchorT: num.nullable(), relocate: z.boolean(),
    backtrack: z.strictObject({count: int, along: num}).nullable(), jump: z.strictObject({count: int, along: num}).nullable(),
    pending: z.strictObject({t: num, alongs: z.array(num).max(50), accuracyM: num}).nullable()}),
  offRoute: z.strictObject({status: z.enum(['unknown', 'near', 'uncertain', 'off', 'recovered']), offCount: int, offSince: num.nullable(), nearCount: int,
    enteredOffAt: num.nullable(), recoveredAt: num.nullable(), lastNotifiedDistanceM: num.nullable(), lastNotifiedAt: num.nullable(), acknowledgedAt: num.nullable(), lastValidFixT: num.nullable()}),
  lastUsableT: num.nullable(), lastClass: z.enum(['good', 'fair', 'poor']).nullable(),
  lastShown: z.strictObject({t: num, latitude: lat, longitude: lon, accuracyM: num, cls: z.enum(['good', 'fair', 'poor'])}).nullable(),
  lastMatchedAlong: num.nullable(),
  breadcrumbs: z.array(z.tuple([num, lat, lon, num])).max(MAX_CRUMBS + 1), lastCrumbT: num.nullable(),
  arrivalPrompted: z.boolean(), lastDistanceToLineM: num.nullable(), lastMatchStatus: z.enum(['matched', 'ambiguous', 'unmatched']).nullable(), lastSpeedMps: num.nullable(),
});
const PlanRefSchema = z.strictObject({kind: z.enum(['ors', 'catalogue-trail']), planId: z.string().max(100).nullable(), name: z.string().max(100)});
const PointSchema = z.strictObject({walkingSecondsFromPrevious: num.nonnegative(), breakMinutes: num.nonnegative(), label: z.string().max(100).nullable().optional()});
const IdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);

export const ActiveHikeSchema = z.strictObject({
  v: z.literal(HIKE_RECORD_VERSION), id: IdSchema, uid: z.string().min(1).max(128),
  savedAt: num, plan: PlanRefSchema, line: NavLineSchema, alongs: z.array(num).max(12), points: z.array(PointSchema).max(12).nullable(),
  plannedElapsedSeconds: num.nullable(), plannedWalkingSeconds: num.nullable(),
  acknowledgedSafetyAt: num.nullable(), offRouteWarnings: int.nonnegative(), engine: HikeStateSchema,
  /** F7-4: this hike was started with (experimental) background tracking, and the timestamp of the last background fix applied to `engine`. Absent in F7-3 records. */
  background: z.boolean().optional(), backgroundCursorT: num.nullable().optional(),
});
export type ActiveHike = {v: 1; id: string; uid: string; savedAt: number; plan: HikePlanRef; line: NavLine; alongs: number[];
  points: {walkingSecondsFromPrevious: number; breakMinutes: number; label?: string | null | undefined}[] | null;
  plannedElapsedSeconds: number | null; plannedWalkingSeconds: number | null; acknowledgedSafetyAt: number | null; offRouteWarnings: number; engine: HikeState;
  background?: boolean | undefined; backgroundCursorT?: number | null | undefined};

export type ParseFailure = 'too_large' | 'corrupt' | 'version';
export function parseActiveHike(text: string): {ok: true; record: ActiveHike} | {ok: false; reason: ParseFailure} {
  if (text.length > MAX_RECORD_CHARS) return {ok: false, reason: 'too_large'};
  let json: unknown;
  try { json = JSON.parse(text); } catch { return {ok: false, reason: 'corrupt'}; }
  if (json && typeof json === 'object' && 'v' in json && (json as {v: unknown}).v !== HIKE_RECORD_VERSION) return {ok: false, reason: 'version'};
  const parsed = ActiveHikeSchema.safeParse(json);
  return parsed.success ? {ok: true, record: parsed.data as unknown as ActiveHike} : {ok: false, reason: 'corrupt'};
}
export const serializeActiveHike = (record: ActiveHike) => JSON.stringify(record);

// --- finished hikes (kept on the device for F9; deletable; never uploaded) --------------------------------------------------
export type HikeSummary = {
  startedAt: number; finishedAt: number; elapsedSeconds: number; movingSeconds: number; plannedElapsedSeconds: number | null;
  /** Distance along the route (the headline figure) and the separately labelled recorded GPS track length. */
  routeWalkedMeters: number | null; routeLengthMeters: number; trackMeters: number;
  /** Ascent along the route per the elevation profile (catalogue only); ORS plans show the plan's total, never an "actual". */
  profileAscentMeters: number | null; plannedAscentMeters: number | null;
  gaps: {fromT: number; toT: number; reason: 'pause' | 'gps_lost' | 'interruption' | 'relocation'}[]; offRouteWarnings: number;
};
export function summarize(line: NavLine, state: HikeState, plannedElapsedSeconds: number | null, offRouteWarnings: number): HikeSummary | null {
  if (state.startedAt === null || state.finishedAt === null) return null;
  const paused = state.pauses.reduce((s, p) => s + Math.max(0, (p.to ?? state.finishedAt!) - p.from), 0);
  const along = state.matcher.currentAlong;
  return {startedAt: state.startedAt, finishedAt: state.finishedAt, elapsedSeconds: Math.max(0, (state.finishedAt - state.startedAt - paused) / 1000),
    movingSeconds: state.filter.movingSeconds, plannedElapsedSeconds, routeWalkedMeters: along, routeLengthMeters: line.lengthMeters, trackMeters: state.filter.trackMeters,
    profileAscentMeters: line.profile && along !== null ? climbBetween(line.profile, 0, along).ascent : null, plannedAscentMeters: line.ascentTotalMeters,
    gaps: state.filter.gaps.filter(g => g.reason !== 'pause'), offRouteWarnings};
}
const SummarySchema = z.strictObject({startedAt: num, finishedAt: num, elapsedSeconds: num.nonnegative(), movingSeconds: num.nonnegative(), plannedElapsedSeconds: num.nullable(),
  routeWalkedMeters: num.nullable(), routeLengthMeters: num.positive(), trackMeters: num.nonnegative(), profileAscentMeters: num.nullable(), plannedAscentMeters: num.nullable(),
  gaps: z.array(GapSchema).max(10_000), offRouteWarnings: int.nonnegative()});
export const FinishedHikeSchema = z.strictObject({v: z.literal(HIKE_RECORD_VERSION), id: IdSchema, uid: z.string().min(1).max(128), plan: PlanRefSchema, summary: SummarySchema,
  track: z.array(z.tuple([num, lat, lon, num])).max(MAX_CRUMBS + 1)});
export type FinishedHike = z.infer<typeof FinishedHikeSchema>;
export function parseFinishedHike(text: string): FinishedHike | null {
  if (text.length > MAX_RECORD_CHARS) return null;
  try { const r = FinishedHikeSchema.safeParse(JSON.parse(text)); return r.success ? r.data : null; } catch { return null; }
}
