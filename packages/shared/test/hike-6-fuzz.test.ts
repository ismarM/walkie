import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HIKE, MAX_CRUMBS, initialHike, parseActiveHike, serializeActiveHike, stepHike, summarize, viewOf, type ActiveHike, type Fix, type HikeEvent, type HikeState, type NavLine } from '../src';
import { T0, figureEight, loop, outAndBack, rng, shifted, straight, switchbacks, walk } from './hike-fixtures';

// F7-5: seeded property/fuzz tests. Every stream is deterministic (mulberry32) so a failure is reproducible from "line + seed".
// The domain must never throw, never produce a non-finite figure, never exceed its bounds, and must survive save -> load at any point.
const LINES: [string, () => NavLine][] = [['straight', straight], ['switchbacks', switchbacks], ['loop', loop], ['outAndBack', outAndBack], ['figureEight', figureEight]];
const GARBAGE: ((f: Fix, r: ReturnType<typeof rng>) => Fix)[] = [
  f => ({...f, accuracyM: null}), f => ({...f, accuracyM: 5000}), f => ({...f, accuracyM: 0}), f => ({...f, accuracyM: -3}),
  f => ({...f, speedMps: 400}), f => ({...f, speedMps: -1}), f => ({...f, speedMps: null}),
  f => ({...f, t: f.t - 600_000}), f => ({...f, t: f.t + 86_400_000}), f => ({...f, t: f.t}),
  (f, r) => shifted(f, (r.next() - 0.5) * 20_000, (r.next() - 0.5) * 20_000), f => ({...f, latitude: 90, longitude: 180}), f => ({...f, latitude: 0, longitude: 0}),
];
const finite = (n: number | null) => n === null || Number.isFinite(n);

function stream(line: NavLine, seed: number): HikeEvent[] {
  const r = rng(seed);
  const events: HikeEvent[] = [{type: 'start', t: T0 - 1000}];
  const base = walk(line, {seed, speed: 0.8 + r.next() * 1.2, accuracy: 5 + r.next() * 30, everyS: 2 + Math.floor(r.next() * 8)});
  let paused = false;
  for (const fix of base) {
    const roll = r.next();
    if (roll < 0.05) { events.push({type: paused ? 'resume' : 'pause', t: fix.t}); paused = !paused; }
    else if (roll < 0.08) events.push({type: 'restore', t: fix.t});
    else if (roll < 0.12) events.push({type: 'tick', t: fix.t + 500});
    else if (roll < 0.14) events.push({type: 'acknowledge-off-route', t: fix.t});
    if (roll > 0.80) events.push({type: 'fix', fix: GARBAGE[Math.floor(r.next() * GARBAGE.length)]!(fix, r)});
    else if (roll > 0.74) { /* dropped fix: GPS gap */ }
    else events.push({type: 'fix', fix});
    if (r.next() < 0.03) events.push({type: 'fix', fix});    // duplicate delivery
  }
  events.push({type: 'finish', t: (base.at(-1)?.t ?? T0) + 1000});
  return events;
}
function checkInvariants(line: NavLine, state: HikeState, now: number, label: string) {
  const v = viewOf(line, state, null, now);
  for (const [name, n] of Object.entries({along: v.alongMeters, walked: v.walkedMeters, remaining: v.remainingMeters, progress: v.progress, accuracyM: v.accuracyM, offDist: v.offRouteDistanceM, elapsed: v.elapsedSeconds, moving: v.movingSeconds, track: v.trackMeters}))
    assert.ok(finite(n), `${label}: ${name} = ${n}`);
  if (v.alongMeters !== null) assert.ok(v.alongMeters >= 0 && v.alongMeters <= line.lengthMeters + 1e-6, `${label}: along ${v.alongMeters}`);
  if (v.walkedMeters !== null) assert.ok(v.walkedMeters >= 0 && v.walkedMeters <= line.lengthMeters + 1e-6, `${label}: walked ${v.walkedMeters}`);
  if (v.remainingMeters !== null) assert.ok(v.remainingMeters >= -1e-6 && v.remainingMeters <= line.lengthMeters + 1e-6, `${label}: remaining ${v.remainingMeters}`);
  assert.ok(v.trackMeters >= 0 && v.movingSeconds >= 0 && v.elapsedSeconds >= 0, label);
  assert.ok(v.movingSeconds <= v.elapsedSeconds + 1, `${label}: moving ${v.movingSeconds} > elapsed ${v.elapsedSeconds}`);
  assert.ok(state.breadcrumbs.length <= MAX_CRUMBS, label);
  for (const g of state.filter.gaps) assert.ok(g.toT >= g.fromT, `${label}: gap ${JSON.stringify(g)}`);
  return v;
}
const record = (line: NavLine, engine: HikeState): ActiveHike => ({v: 1, id: 'fuzz', uid: 'u1', savedAt: T0, plan: {kind: 'ors', planId: null, name: 'Fuzz'}, line, alongs: [0, line.lengthMeters], points: null,
  plannedElapsedSeconds: null, plannedWalkingSeconds: null, acknowledgedSafetyAt: null, offRouteWarnings: 0, engine});

describe('F7-5 fuzz: the engine survives hostile fix streams on every line shape', () => {
  for (const [name, make] of LINES) {
    it(`${name}: 40 seeded streams (garbage, jumps, duplicates, backwards time, pauses, restores) keep every invariant`, () => {
      const line = make();
      for (let seed = 1; seed <= 40; seed++) {
        let state = initialHike(); let lastTrack = 0; let n = 0; let clock = T0;   // a monotonic clock that has seen every stamp (the controller separately refuses implausible stamps, see the mobile tests)
        for (const e of stream(line, seed)) {
          const r = stepHike(line, state, e);                       // must not throw
          state = r.state; n++;
          const stamp = e.type === 'fix' ? e.fix.t : e.t;
          clock = Math.max(clock, stamp);
          const v = checkInvariants(line, state, clock, `${name}#${seed}@${n}`);
          if (e.type !== 'restore' && e.type !== 'start') assert.ok(v.trackMeters >= lastTrack - 1e-6, `${name}#${seed}@${n}: track distance went backwards ${lastTrack} -> ${v.trackMeters}`);
          lastTrack = v.trackMeters;
        }
        assert.equal(state.lifecycle, 'finished');
        const summary = summarize(line, state, null, 0);
        assert.ok(summary === null || (finite(summary.routeWalkedMeters) && Number.isFinite(summary.trackMeters) && summary.elapsedSeconds >= 0), `${name}#${seed} summary`);
      }
    });
    it(`${name}: same stream, same final state (deterministic), and a save/load at every 25th event changes nothing`, () => {
      const line = make();
      for (const seed of [3, 11, 29]) {
        const events = stream(line, seed);
        const plain = events.reduce((s, e) => stepHike(line, s, e).state, initialHike());
        const again = events.reduce((s, e) => stepHike(line, s, e).state, initialHike());
        assert.deepEqual(again, plain);
        let state = initialHike();
        events.forEach((e, i) => {
          state = stepHike(line, state, e).state;
          if (i % 25 === 0) {
            const parsed = parseActiveHike(serializeActiveHike(record(line, state)));
            assert.ok(parsed.ok, `${name}#${seed}@${i}: a state the engine produced must always load again`);
            if (parsed.ok) { assert.deepEqual(parsed.record.engine, JSON.parse(JSON.stringify(state))); state = parsed.record.engine; }
          }
        });
        assert.deepEqual(JSON.parse(JSON.stringify(state)), JSON.parse(JSON.stringify(plain)));
      }
    });
  }
  it('a 12-hour stream stays inside the breadcrumb cap and still serialises under the record size limit', () => {
    const line = straight();
    let state = stepHike(line, initialHike(), {type: 'start', t: T0}).state;
    const fixes = walk(line, {speed: 0.05, everyS: 1, accuracy: 10, seed: 5, to: line.lengthMeters, t0: T0 + 1000}).slice(0, 43_200);
    for (const fix of fixes) state = stepHike(line, state, {type: 'fix', fix}).state;
    assert.ok(state.breadcrumbs.length <= MAX_CRUMBS);
    const text = serializeActiveHike(record(line, state));
    assert.ok(text.length < 4_000_000, `${text.length}`);
    assert.ok(parseActiveHike(text).ok);
  });
  it('the constants the fuzz relies on still hold (guard against silent retuning)', () => {
    assert.equal(HIKE.ACCURACY_REJECT_M, 100); assert.equal(HIKE.GPS_LOST_S, 60);
  });
});

describe('F7-5 regressions found by the fuzz', () => {
  it('a pause right after a fix stamped in the future records a gap that does not end before it starts', () => {
    const line = straight();
    let s = stepHike(line, initialHike(), {type: 'start', t: T0}).state;
    const [a, b] = walk(line, {t0: T0 + 1000, seed: 2});
    s = stepHike(line, s, {type: 'fix', fix: a!}).state;
    s = stepHike(line, s, {type: 'fix', fix: {...b!, t: T0 + 86_400_000}}).state;     // clock glitch: a day ahead
    s = stepHike(line, s, {type: 'pause', t: T0 + 20_000}).state;
    for (const g of s.filter.gaps) assert.ok(g.toT >= g.fromT, JSON.stringify(g));
  });
  it('re-baselining after a future-stamped fix records a gap that does not end before it starts', () => {
    const line = straight();
    let s = stepHike(line, initialHike(), {type: 'start', t: T0}).state;
    const fixes = walk(line, {t0: T0 + 1000, seed: 3, everyS: 5});
    s = stepHike(line, s, {type: 'fix', fix: fixes[0]!}).state;
    s = stepHike(line, s, {type: 'fix', fix: {...fixes[1]!, t: T0 + 86_400_000}}).state;
    for (const f of fixes.slice(2, 8)) s = stepHike(line, s, {type: 'fix', fix: f}).state;   // real fixes agree among themselves and win
    assert.ok(s.filter.gaps.length >= 1);
    for (const g of s.filter.gaps) assert.ok(g.toT >= g.fromT, JSON.stringify(g));
    assert.ok(s.filter.last!.t < T0 + 86_400_000, 'the engine returned to real time');
  });
});
