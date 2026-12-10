import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {HIKE_RECORD_VERSION, SavedPlanSchema, SavedTrailPlanSchema, TRAIL_MODEL, hikeSourceFromStored, hikeSourceFromTrail, initialHike, parseActiveHike, parseFinishedHike, serializeActiveHike,
  summarize, timelineOfSource, plannedWalkingAt, trailCopyOf, stepHike, type ActiveHike, type CatalogueTrailCopy, type RouteDetail, FinishedHikeSchema} from '../src';
import {asEvents, lonLat, run, started, straight, walk, T0} from './hike-fixtures';

const release = join(__dirname, '../../../catalogue/v1/2026-12-06.2');
function trailCopy(): CatalogueTrailCopy {
  const coordinates = Array.from({length: 101}, (_, i) => [14, 46 + i * 0.0009, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4] as [number, number, number | null]);
  const profile: [number, number][] = Array.from({length: 101}, (_, i) => [i * 100, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4]);
  const base = JSON.parse(readFileSync(join(release, 'routes', 'osm-r16667332.json'), 'utf8')) as RouteDetail;
  return {...trailCopyOf(base, '2026-12-06.2', '2026-12-08T10:00:00.000Z'), id: 'osm-test', loop: false, distanceMeters: 10000, ascentMeters: 600, descentMeters: 200,
    geometry: {type: 'LineString', coordinates}, profile, minElevationMeters: 500, maxElevationMeters: 1100, keyPoints: [], holds: [], ...{}};
}
const start = {latitude: 46, longitude: 14}, via = {latitude: 46.005, longitude: 14.005}, end = {latitude: 46.01, longitude: 14.01};
const orsPlan = (extra: object = {}) => SavedPlanSchema.parse({id: 'plan-ors', name: 'Moj pohod', routeId: null, geometrySource: 'openrouteservice', editor: 'create', orderedWaypoints: [start, via, end],
  departureDateTime: null, plannedStops: [{id: 'stop-1', waypointIndex: 1, breakMinutes: 20, label: 'Koča', source: 'user'}], revision: 1, lastModified: '2026-11-23T10:00:00.000Z',
  request: {start, end, date: '2026-11-24', via: [via]}, waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana', 'Europe/Ljubljana'],
  results: {route: {distanceMeters: 2000, durationSeconds: 1800, elevationGainMeters: 150, geometry: {type: 'LineString', coordinates: [[14, 46], [14.005, 46.005], [14.01, 46.01]]},
    legs: [{distanceMeters: 1000, durationSeconds: 900, startIndex: 0, endIndex: 1}, {distanceMeters: 1000, durationSeconds: 900, startIndex: 1, endIndex: 2}]},
    weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []}, ...extra});
const NOW = Date.UTC(2026, 6, 15, 6, 0, 0);

describe('F7-2 hike source from a plan', () => {
  it('saved ORS plan: line, waypoint positions, planned timing with the plan pace and breaks, plan ascent only', () => {
    const s = hikeSourceFromStored({kind: 'ors', plan: orsPlan()}, NOW)!;
    assert.equal(s.plan.kind, 'ors'); assert.equal(s.plan.planId, 'plan-ors');
    assert.deepEqual(s.line.waypoints.map(w => w.role), ['start', 'stop', 'end']);
    assert.equal(s.line.profile, null); assert.equal(s.ascentMeters, 150);
    assert.equal(s.points!.length, 3);
    assert.ok(Math.abs(s.plannedElapsedSeconds! - (1800 * 1.0 + 20 * 60)) < 1, `${s.plannedElapsedSeconds}`);
    const tl = timelineOfSource(s)!;
    assert.ok(Math.abs(plannedWalkingAt(tl, s.line.lengthMeters) - 1800) < 1);
    const brisk = hikeSourceFromStored({kind: 'ors', plan: orsPlan({pace: 'relaxed'})}, NOW)!;
    assert.ok(brisk.plannedWalkingSeconds! > s.plannedWalkingSeconds!, 'the plan keeps its own pace');
  });
  it('a plan without a departure still gets timing from the actual start (departure = now)', () => {
    assert.equal(orsPlan().departureDateTime, null);
    assert.ok(hikeSourceFromStored({kind: 'ors', plan: orsPlan()}, NOW)!.points);
  });
  it('no time zone known: the route works, but there is no ETA (fail closed, nothing invented)', () => {
    const plan = orsPlan({waypointTimeZones: undefined});
    const s = hikeSourceFromStored({kind: 'ors', plan}, NOW)!;
    assert.ok(s.line.lengthMeters > 0); assert.equal(s.points, null); assert.equal(timelineOfSource(s), null);
  });
  it('catalogue trail plan: expanded return line, profile and validated timing; unvalidated timing gives no ETA', () => {
    const copy = trailCopy();
    const input = {copy, direction: 'return-same-way' as const, stops: [{id: 's', alongMeters: 4000, label: 'Postanek', breakMinutes: 10, source: 'user' as const}], includeHighest: false,
      turnAroundBreakMinutes: 15, pace: null, name: 'Pohod: test', planId: null};
    const s = hikeSourceFromTrail(input, NOW, true)!;
    assert.equal(s.line.lengthMeters, 20000); assert.ok(s.line.profile && s.points);
    assert.ok(Math.abs(plannedWalkingAt(timelineOfSource(s)!, 20000) - s.plannedWalkingSeconds!) < 1);
    assert.equal(hikeSourceFromTrail(input, NOW, false)!.points, null);
    const saved = SavedTrailPlanSchema.parse({id: 'plan-t', name: 'Pohod: test', geometrySource: 'catalogue-trail', routeId: copy.id, trail: copy, direction: 'one-way', stops: [], includeHighest: false,
      turnAroundBreakMinutes: 0, departureDateTime: null, durationModel: TRAIL_MODEL, revision: 1, lastModified: '2026-11-23T10:00:00.000Z'});
    const fromSaved = hikeSourceFromStored({kind: 'catalogue-trail', plan: saved}, NOW)!;
    assert.equal(fromSaved.line.lengthMeters, 10000); assert.equal(fromSaved.plan.planId, 'plan-t');
  });
  it('an unusable plan yields no hike (never a guess)', () => {
    const bad = orsPlan({results: {...orsPlan().results, route: {...orsPlan().results.route, distanceMeters: 0}}});
    assert.equal(hikeSourceFromStored({kind: 'ors', plan: bad}, NOW), null);
  });
});

describe('F7-3 persisted records', () => {
  const line = straight();
  const record = (state = run(line, [started(), ...asEvents(walk(line, {from: 0, to: 400, accuracy: 8, sd: 3, seed: 5}))]).state): ActiveHike => ({v: 1, id: 'hike-1', uid: 'u1', savedAt: T0, plan: {kind: 'ors', planId: null, name: 'Test'},
    line, alongs: [0, line.lengthMeters], points: [{walkingSecondsFromPrevious: 0, breakMinutes: 0, label: null}, {walkingSecondsFromPrevious: 2500, breakMinutes: 0, label: null}],
    plannedElapsedSeconds: 2500, plannedWalkingSeconds: 2500, acknowledgedSafetyAt: T0, offRouteWarnings: 2, engine: state});
  it('round trips an active hike exactly, and resumes deterministically from the restored state', () => {
    const r = record(), parsed = parseActiveHike(serializeActiveHike(r));
    assert.ok(parsed.ok); assert.deepEqual(parsed.ok && parsed.record, JSON.parse(JSON.stringify(r)));
    const more = walk(line, {from: 400, to: 800, accuracy: 8, sd: 3, seed: 6, t0: r.engine.lastUsableT! + 5000});
    const live = run(line, asEvents(more), r.engine).state, restored = run(line, asEvents(more), (parsed as any).record.engine).state;
    assert.deepEqual(restored, live);
  });
  it('refuses corrupt, oversized, unknown-version and extended records with a reason', () => {
    const text = serializeActiveHike(record());
    assert.deepEqual(parseActiveHike('{nope'), {ok: false, reason: 'corrupt'});
    assert.deepEqual(parseActiveHike(text.replace('"v":1', '"v":2')), {ok: false, reason: 'version'});
    assert.deepEqual(parseActiveHike(text + ' '.repeat(4_000_001)), {ok: false, reason: 'too_large'});
    assert.deepEqual(parseActiveHike(JSON.stringify({...JSON.parse(text), extra: 1})), {ok: false, reason: 'corrupt'});
    assert.deepEqual(parseActiveHike(JSON.stringify({...JSON.parse(text), line: {...JSON.parse(text).line, coordinates: [[14, 46]]}})), {ok: false, reason: 'corrupt'});
    const bad = JSON.parse(text); bad.engine.matcher.currentAlong = 'x';
    assert.deepEqual(parseActiveHike(JSON.stringify(bad)), {ok: false, reason: 'corrupt'});
    assert.equal(HIKE_RECORD_VERSION, 1);
  });
  it('summary: route progress and the recorded track are separate figures; ORS ascent is the plan total only', () => {
    const state = run(line, [started(), ...asEvents(walk(line, {accuracy: 8, sd: 3, seed: 5})), {type: 'finish', t: T0 + 4_000_000}]).state;
    const s = summarize(line, state, 2500, 1)!;
    assert.ok(Math.abs(s.routeWalkedMeters! - line.lengthMeters) < 50);
    assert.ok(s.trackMeters > 0 && s.trackMeters !== s.routeWalkedMeters);
    assert.equal(s.profileAscentMeters, null);
    assert.equal(summarize(line, initialHike(), null, 0), null, 'nothing to summarise before a hike');
    const rec = {v: 1, id: 'hike-1', uid: 'u1', plan: {kind: 'ors', planId: null, name: 'Test'}, summary: s, track: state.breadcrumbs};
    assert.ok(parseFinishedHike(JSON.stringify(rec)));
    assert.equal(parseFinishedHike(JSON.stringify({...rec, uid: ''})), null);
    assert.equal(parseFinishedHike('garbage'), null);
    assert.ok(FinishedHikeSchema.safeParse(rec).success);
    assert.equal(stepHike(line, state, {type: 'start', t: 1}).state.lifecycle, 'finished');
  });
});
