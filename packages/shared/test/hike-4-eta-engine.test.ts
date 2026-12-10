import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {HIKE, buildCatalogueTrailRoute, buildTimeline, computeSchedule, initialHike, liveEta, navSourceFromCatalogue, navSourceFromOrs, plannedWalkingAt, stepHike,
  timelineOf, trailCopyOf, viewOf, type CatalogueTrailCopy, type RouteDetail} from '../src';
import {T0, asEvents, lonLat, loop, outAndBack, run, started, straight, walk} from './hike-fixtures';

const release = join(__dirname, '../../../catalogue/v1/2026-12-06.2');
function synthetic(overrides: Partial<CatalogueTrailCopy> = {}): CatalogueTrailCopy {
  const coordinates = Array.from({length: 101}, (_, i) => [14, 46 + i * 0.0009, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4] as [number, number, number | null]);
  const profile: [number, number][] = Array.from({length: 101}, (_, i) => [i * 100, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4]);
  const base = JSON.parse(readFileSync(join(release, 'routes', 'osm-r16667332.json'), 'utf8')) as RouteDetail;
  return {...trailCopyOf(base, '2026-12-06.2', '2026-12-08T10:00:00.000Z'), id: 'osm-test', loop: false, distanceMeters: 10000, ascentMeters: 600, descentMeters: 200,
    geometry: {type: 'LineString', coordinates}, profile, minElevationMeters: 500, maxElevationMeters: 1100, keyPoints: [], ...overrides};
}
const DEPART = '2026-07-04T08:00:00+02:00';
const planOf = (direction: 'one-way' | 'return-same-way', stops: {along: number; minutes: number}[] = []) => {
  const copy = synthetic();
  const result = buildCatalogueTrailRoute({copy, direction, includeHighest: false, validated: true,
    stops: stops.map(s => ({id: `s${s.along}`, alongMeters: s.along, label: `P${s.along}`, breakMinutes: s.minutes, source: 'user' as const}))});
  assert.ok(result.ok, JSON.stringify(result));
  const schedule = computeSchedule(result.plan.route, {departureDateTime: DEPART, pace: 'standard'});
  assert.equal(schedule.status, 'available');
  const source = navSourceFromCatalogue({copy, plan: result.plan, direction})!;
  assert.ok(source);
  return {copy, plan: result.plan, schedule: schedule as Extract<typeof schedule, {status: 'available'}>, source, timeline: timelineOf(source, (schedule as any).points)!};
};

describe('F7-1 catalogue NavLine and timeline', () => {
  it('one-way: positions of waypoints and the whole planned time agree with the schedule', () => {
    const p = planOf('one-way', [{along: 4000, minutes: 15}]);
    assert.equal(p.source.line.lengthMeters, 10000);
    assert.deepEqual(p.source.line.waypoints.map(w => w.role), ['start', 'stop', 'end']);
    assert.deepEqual(p.source.alongs, [0, 4000, 10000]);
    assert.ok(Math.abs(plannedWalkingAt(p.timeline, 10000) - p.schedule.totals.adjustedWalkingSeconds) < 1);
    assert.equal(plannedWalkingAt(p.timeline, 0), 0);
    assert.ok(p.source.line.profile && p.source.line.ascentTotalMeters === 600);
  });
  it('planned time within a leg follows the profile: the uphill half takes more than half the time', () => {
    const p = planOf('one-way');   // 500 m of climb in the first 5 km, descent after
    const half = plannedWalkingAt(p.timeline, 5000), total = plannedWalkingAt(p.timeline, 10000);
    assert.ok(half > total * 0.5, `${half} of ${total}`);
    const a = plannedWalkingAt(p.timeline, 2500), b = plannedWalkingAt(p.timeline, 7500);
    assert.ok(a < half && half < b && b < total);
  });
  it('return-same-way expands the line, positions the turn-around and keeps the total', () => {
    const p = planOf('return-same-way', [{along: 4000, minutes: 10}]);
    assert.equal(p.source.line.lengthMeters, 20000);
    assert.deepEqual(p.source.line.waypoints.map(w => w.role), ['start', 'stop', 'turnaround', 'end']);
    assert.deepEqual(p.source.alongs, [0, 4000, 10000, 20000]);
    assert.ok(Math.abs(plannedWalkingAt(p.timeline, 20000) - p.schedule.totals.adjustedWalkingSeconds) < 1);
    // the descent of the return half is faster than the ascent of the outbound half
    assert.ok(plannedWalkingAt(p.timeline, 20000) - plannedWalkingAt(p.timeline, 10000) < plannedWalkingAt(p.timeline, 10000));
  });
  it('ORS: positions from leg end indexes, no profile, total ascent only', () => {
    const coords = [lonLat(0, 0), lonLat(500, 0), lonLat(1000, 0), lonLat(2000, 0)];
    const s = navSourceFromOrs({coordinates: coords, distanceMeters: 2000, elevationGainMeters: 120, legEndIndexes: [2, 3],
      stops: [{waypointIndex: 1, label: 'Koča', breakMinutes: 20}]})!;
    assert.deepEqual(s.alongs.map(Math.round), [0, 1000, 2000]);
    assert.equal(s.line.profile, null); assert.equal(s.line.ascentTotalMeters, 120);
    const view = viewOf(s.line, {...initialHike(), lifecycle: 'active', matcher: {...initialHike().matcher, currentAlong: 500, relocate: false}}, null, T0);
    assert.equal(view.elevation, null, 'no remaining ascent without a profile');
    assert.equal(navSourceFromOrs({coordinates: [coords[0]!], distanceMeters: 10, elevationGainMeters: null, legEndIndexes: null, stops: []}), null);
  });
  it('rejects timelines whose inputs do not line up (fail closed)', () => {
    assert.equal(buildTimeline([0, 100], [{walkingSecondsFromPrevious: 0, breakMinutes: 0}], null), null);
    assert.equal(buildTimeline([0, 100, 50], [{walkingSecondsFromPrevious: 0, breakMinutes: 0}, {walkingSecondsFromPrevious: 10, breakMinutes: 0}, {walkingSecondsFromPrevious: 10, breakMinutes: 0}]), null);
    assert.equal(timelineOf(planOf('one-way').source, null), null);
    assert.equal(liveEta(null, {now: T0, along: 100, movingSeconds: 0}), null);
  });
});

describe('F7-1 live ETA = plan + accumulated delay', () => {
  const p = planOf('one-way', [{along: 4000, minutes: 15}]);
  const walking = (along: number) => plannedWalkingAt(p.timeline, along);
  it('on schedule: the ETA is the planned completion', () => {
    const along = 4000 + 500, movingSeconds = walking(along);
    // the walker took the planned 15 min break at the stop
    const now = T0 + (movingSeconds + 15 * 60) * 1000;
    const eta = liveEta(p.timeline, {now, along, movingSeconds})!;
    const planned = T0 + p.schedule.totals.elapsedSeconds * 1000;
    assert.ok(Math.abs(eta.finishAt - planned) < 1000, `${eta.finishAt - planned} ms off`);
    assert.ok(Math.abs(eta.driftSeconds) < 1);
  });
  it('behind the plan: the delay moves the ETA by exactly that much and drift shows it', () => {
    const along = 3000, planned = walking(along), delay = 600;
    const onTime = liveEta(p.timeline, {now: T0 + planned * 1000, along, movingSeconds: planned})!;
    const late = liveEta(p.timeline, {now: T0 + (planned + delay) * 1000, along, movingSeconds: planned + delay})!;
    assert.equal(Math.round((late.finishAt - onTime.finishAt) / 1000), delay);
    assert.equal(Math.round(late.driftSeconds), delay);
    assert.equal(Math.round(onTime.driftSeconds), 0);
  });
  it('a pause moves the ETA by its length (the walker still arrives later), without changing drift', () => {
    const along = 3000, planned = walking(along);
    const a = liveEta(p.timeline, {now: T0 + planned * 1000, along, movingSeconds: planned})!;
    const b = liveEta(p.timeline, {now: T0 + (planned + 1200) * 1000, along, movingSeconds: planned})!;
    assert.equal(Math.round((b.finishAt - a.finishAt) / 1000), 1200);
    assert.equal(Math.round(b.driftSeconds), 0);
  });
  it('the planned break of a stop is ahead until the walker is at it, and not added again while standing at it', () => {
    const before = liveEta(p.timeline, {now: T0, along: 3000, movingSeconds: 0})!;
    const atStop = liveEta(p.timeline, {now: T0, along: 3990, movingSeconds: 0})!;
    const after = liveEta(p.timeline, {now: T0, along: 4100, movingSeconds: 0})!;
    const walkingLeft = (a: number) => p.schedule.totals.adjustedWalkingSeconds - walking(a);
    assert.ok(Math.abs(before.remainingSeconds - (walkingLeft(3000) + 900)) < 1);
    assert.ok(Math.abs(atStop.remainingSeconds - walkingLeft(3990)) < 1, 'at the stop: break not added again');
    assert.ok(Math.abs(after.remainingSeconds - walkingLeft(4100)) < 1);
  });
  it('next stop: distance, label and arrival time; the end is the last "next"', () => {
    const e = liveEta(p.timeline, {now: T0, along: 3000, movingSeconds: 0})!;
    assert.equal(e.next?.label, 'P4000'); assert.equal(Math.round(e.next!.distanceMeters), 1000); assert.equal(e.next!.isEnd, false);
    assert.ok(Math.abs((e.next!.arriveAt - T0) / 1000 - (walking(4000) - walking(3000))) < 1);
    const last = liveEta(p.timeline, {now: T0, along: 6000, movingSeconds: 0})!;
    assert.equal(last.next!.isEnd, true);
    assert.equal(liveEta(p.timeline, {now: T0, along: null, movingSeconds: 0}), null, 'no position, no ETA');
  });
  it('engine view: no ETA when paused, finished or stale', () => {
    const line = p.source.line;
    const r = run(line, [started(), ...asEvents(walk(line, {from: 0, to: 600, accuracy: 6, sd: 1, seed: 1}))]);
    assert.ok(viewOf(line, r.state, p.timeline, r.state.lastUsableT!).eta);
    assert.equal(viewOf(line, r.state, p.timeline, r.state.lastUsableT! + 120_000).eta, null);
    const paused = stepHike(line, r.state, {type: 'pause', t: r.state.lastUsableT! + 1000}).state;
    assert.equal(viewOf(line, paused, p.timeline, r.state.lastUsableT! + 2000).eta, null);
  });
});

describe('F7-1 engine lifecycle: pause, resume, restore, finish', () => {
  it('fixes are ignored unless the hike is active (tracking is supposed to be stopped)', () => {
    const line = straight(), fixes = walk(line, {from: 0, to: 100, seed: 1});
    assert.equal(run(line, asEvents(fixes)).state.matcher.currentAlong, null, 'idle');
    const paused = run(line, [started(), ...asEvents(fixes.slice(0, 5)), {type: 'pause', t: fixes[5]!.t}, ...asEvents(fixes.slice(5))]);
    assert.equal(paused.state.lifecycle, 'paused');
    assert.equal(paused.state.filter.last?.t, fixes[4]!.t);
  });
  it('pause excludes the paused time from elapsed and does not count distance across the pause', () => {
    const line = straight();
    const a = walk(line, {from: 0, to: 300, accuracy: 6, sd: 1, seed: 1});
    const resumeT = a.at(-1)!.t + 1_800_000;
    const b = walk(line, {from: 330, to: 600, accuracy: 6, sd: 1, seed: 2, t0: resumeT + 5000});
    const r = run(line, [started(a[0]!.t - 1000), ...asEvents(a), {type: 'pause', t: a.at(-1)!.t + 2000}, {type: 'resume', t: resumeT}, ...asEvents(b)]);
    const view = viewOf(line, r.state, null, b.at(-1)!.t);
    const wall = (b.at(-1)!.t - a[0]!.t + 1000) / 1000;
    assert.ok(Math.abs(view.elapsedSeconds - (wall - 1798)) < 3, `${view.elapsedSeconds} vs ${wall - 1798}`);
    assert.ok(Math.abs(r.state.filter.trackMeters - 570) < 50, `${r.state.filter.trackMeters}`);
    assert.deepEqual(r.state.pauses.map(p => p.to !== null), [true]);
    assert.ok(r.state.filter.gaps.some(g => g.reason === 'pause'));
    assert.ok(Math.abs(r.state.matcher.currentAlong! - 600) < 30);
  });
  it('resume relocates globally: walking on while paused is picked up', () => {
    const line = straight();
    const a = walk(line, {from: 0, to: 200, seed: 1}), pausedT = a.at(-1)!.t + 1000;
    const far = walk(line, {from: 1500, to: 1500.1, seed: 2, t0: pausedT + 3_600_000})[0]!;
    const r = run(line, [started(), ...asEvents(a), {type: 'pause', t: pausedT}, {type: 'resume', t: far.t - 1000}, {type: 'fix', fix: far}]);
    assert.ok(Math.abs(r.state.matcher.currentAlong! - 1500) < 30);
    assert.ok(r.notices.some(n => n.kind === 'relocated'));
  });
  it('restore marks an interruption gap, keeps the prior and matches the next fix globally; the walker may have moved on', () => {
    const line = straight();
    const a = walk(line, {from: 0, to: 400, seed: 1});
    const before = run(line, [started(), ...asEvents(a)]).state;
    const restored = JSON.parse(JSON.stringify(before));      // survives a JSON round trip (persisted record)
    const later = walk(line, {from: 900, to: 900.1, seed: 4, t0: a.at(-1)!.t + 1_800_000})[0]!;
    const r = run(line, [{type: 'restore', t: later.t - 500}, {type: 'fix', fix: later}], restored);
    assert.ok(r.state.filter.gaps.some(g => g.reason === 'interruption'));
    assert.ok(Math.abs(r.state.matcher.currentAlong! - 900) < 30);
    assert.equal(r.state.lifecycle, 'active');
    assert.equal(stepHike(line, {...before, lifecycle: 'finished'}, {type: 'restore', t: 1}).state.lifecycle, 'finished');
  });
  it('arrival is announced once, at the end; a loop needs the progress, not just the shared start/end position', () => {
    const line = straight();
    const r = run(line, [started(), ...asEvents(walk(line, {accuracy: 6, sd: 2, seed: 3, speed: 1.4}))]);
    assert.equal(r.notices.filter(n => n.kind === 'arrival').length, 1);
    assert.equal(viewOf(line, r.state, null, T0).arrived, true);
    const lp = loop();
    const out = run(lp, [started(), ...asEvents(walk(lp, {from: 0, to: 60, accuracy: 6, sd: 1, seed: 1}))]);
    assert.equal(out.notices.filter(n => n.kind === 'arrival').length, 0, 'standing at the start of a loop is not an arrival');
    const full = run(lp, [started(), ...asEvents(walk(lp, {accuracy: 6, sd: 2, seed: 2, speed: 1.4}))]);
    assert.equal(full.notices.filter(n => n.kind === 'arrival').length, 1);
  });
  it('finish stops the engine and closes an open pause; finishing twice or before start is a no-op', () => {
    const line = straight();
    const r = run(line, [started(), {type: 'pause', t: T0}, {type: 'finish', t: T0 + 60_000}, {type: 'finish', t: T0 + 70_000}]);
    assert.equal(r.state.lifecycle, 'finished'); assert.equal(r.state.finishedAt, T0 + 60_000); assert.equal(r.state.pauses[0]!.to, T0 + 60_000);
    assert.equal(run(line, [{type: 'finish', t: 1}]).state.lifecycle, 'idle');
    assert.equal(run(line, [started(), started()]).state.startedAt, T0 - 1000, 'a second start does not restart');
  });
  it('rejected fixes are reported and leave progress alone (location jump mid-hike)', () => {
    const line = straight();
    const a = walk(line, {from: 0, to: 500, accuracy: 6, sd: 1, seed: 1});
    const bad = {...a.at(-1)!, t: a.at(-1)!.t + 1000, longitude: a.at(-1)!.longitude + 0.05};
    const r = run(line, [started(), ...asEvents(a), {type: 'fix', fix: bad}]);
    assert.ok(r.notices.some(n => n.kind === 'rejected' && n.reason === 'teleport'));
    assert.equal(r.state.matcher.currentAlong, run(line, [started(), ...asEvents(a)]).state.matcher.currentAlong);
  });
  it('breadcrumbs are thinned (every 15 m or 30 s) and capped', () => {
    const line = straight();
    const r = run(line, [started(), ...asEvents(walk(line, {accuracy: 6, sd: 1, seed: 1, everyS: 1}))]);
    assert.ok(r.state.breadcrumbs.length < 3000 / 15 * 1.4 && r.state.breadcrumbs.length > 3000 / 15 * 0.6, `${r.state.breadcrumbs.length}`);
  });
  it('state is plain JSON and the same events always give the same state (persistence contract)', () => {
    const line = outAndBack(), events = [started(), ...asEvents(walk(line, {accuracy: 8, sd: 3, seed: 12, speed: 1.6}))];
    const one = run(line, events).state;
    assert.deepEqual(JSON.parse(JSON.stringify(one)), one);
    assert.deepEqual(run(line, events).state, one);
    assert.ok(Object.values(HIKE).every(v => typeof v === 'number'));
  });
});

describe('F7-1 review regressions: engine view, ETA stops, crumbs, ORS duplicates', () => {
  it('a hike that has just started is "searching", not "lost"; GPS is lost only 60 s after tracking began without a fix', () => {
    const line = straight();
    const r = run(line, [started(T0)]);
    assert.equal(viewOf(line, r.state, null, T0 + 1000).gps, 'searching');
    assert.equal(viewOf(line, r.state, null, T0 + 59_000).gps, 'searching');
    assert.equal(viewOf(line, r.state, null, T0 + 61_000).gps, 'lost');
    assert.equal(viewOf(line, r.state, null, T0 + 1000).stale, false);
  });
  it('after pause and resume the kept position is shown (not stale) until the first new fix, and gps is "searching"', () => {
    const line = straight(), fixes = walk(line, {from: 0, to: 300, accuracy: 6, sd: 1, seed: 1});
    const t = fixes.at(-1)!.t;
    const r = run(line, [started(), ...asEvents(fixes), {type: 'pause', t: t + 1000}, {type: 'resume', t: t + 600_000}]);
    const v = viewOf(line, r.state, null, t + 605_000);
    assert.equal(v.gps, 'searching'); assert.equal(v.stale, false); assert.ok(v.walkedMeters! > 250);
  });
  it('the planned break of a stop stays ahead until the walker is within 10 m of it (25 m ahead no longer drops it)', () => {
    const p = planOf('one-way', [{along: 4000, minutes: 15}]);
    const at = (along: number) => liveEta(p.timeline, {now: T0, along, movingSeconds: 0})!;
    assert.ok(at(3975).remainingSeconds - at(3995).remainingSeconds > 14 * 60, 'the break leaves the remaining time only on reaching the stop');
    assert.equal(at(3975).next!.label, 'P4000'); assert.equal(at(3995).next!.isEnd, true);
  });
  it('breadcrumbs are decimated at the cap, never grown without bound', () => {
    const line = straight();
    const crumbs = Array.from({length: 20_000}, (_, i) => [T0 + i * 1000, 46.05, 14.5 + i * 1e-7, 8] as [number, number, number, number]);
    const state = {...run(line, [started(), ...asEvents(walk(line, {from: 0, to: 30, accuracy: 6, sd: 1, seed: 1}))]).state};
    const big = {...state, breadcrumbs: crumbs, lastCrumbT: crumbs.at(-1)![0]};
    const r = run(line, asEvents(walk(line, {from: 600, to: 640, accuracy: 6, sd: 1, seed: 2, t0: T0 + 30_000_000})), big);
    assert.ok(r.state.breadcrumbs.length < 20_000 && r.state.breadcrumbs.length > 9_000, `${r.state.breadcrumbs.length}`);
  });
  it('ORS geometry with duplicate vertices keeps leg end positions correct (indexes refer to the raw geometry)', () => {
    const raw = [lonLat(0, 0), lonLat(0, 0), lonLat(500, 0), lonLat(500, 0), lonLat(500, 0), lonLat(1000, 0)];
    const s = navSourceFromOrs({coordinates: raw, distanceMeters: 1000, elevationGainMeters: null, legEndIndexes: [4, 5], stops: []})!;
    assert.ok(Math.abs(s.alongs[1]! - 500) < 1, `${s.alongs[1]}`); assert.equal(s.line.coordinates.length, 3);
  });
});
