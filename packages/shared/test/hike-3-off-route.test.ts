import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {HIKE, acknowledgeOffRoute, classifyDistance, initialOffRoute, stepOffRoute, tickOffRoute, viewOf, type OffRouteState} from '../src';
import {T0, asEvents, run, shifted, started, straight, walk} from './hike-fixtures';

const feed = (inputs: {s: number; d: number; a?: number; v?: number | null}[], from: OffRouteState = initialOffRoute()) => {
  let state = from; const events: (string | null)[] = []; const statuses: string[] = [];
  for (const i of inputs) { const r = stepOffRoute(state, {t: T0 + i.s * 1000, distanceM: i.d, accuracyM: i.a ?? 8, speedMps: i.v ?? 1.2}); state = r.state; events.push(r.event?.kind ?? null); statuses.push(state.status); }
  return {state, events, statuses};
};

describe('F7-1 off-route thresholds (boundaries)', () => {
  it('near ≤ max(30, a); uncertain between; off > max(50, 2a)', () => {
    assert.equal(classifyDistance(30, 8), 'near'); assert.equal(classifyDistance(30.1, 8), 'uncertain');
    assert.equal(classifyDistance(50, 8), 'uncertain'); assert.equal(classifyDistance(50.1, 8), 'off');
    // accuracy widens both limits
    assert.equal(classifyDistance(45, 45), 'near'); assert.equal(classifyDistance(90, 45), 'uncertain'); assert.equal(classifyDistance(90.1, 45), 'off');
  });
});

describe('F7-1 off-route state machine', () => {
  it('needs ≥ 4 consecutive off fixes spanning ≥ 25 s: three, or four inside 24 s, never warn', () => {
    assert.deepEqual(feed([{s: 0, d: 90}, {s: 8, d: 90}, {s: 16, d: 90}]).statuses, ['unknown', 'unknown', 'unknown']);
    const fast = feed([{s: 0, d: 90}, {s: 8, d: 90}, {s: 16, d: 90}, {s: 24, d: 90}]);
    assert.equal(fast.state.status, 'unknown', 'four fixes in 24 s');
    const ok = feed([{s: 0, d: 90}, {s: 8, d: 90}, {s: 16, d: 90}, {s: 25, d: 90}]);
    assert.equal(ok.state.status, 'off'); assert.deepEqual(ok.events.filter(Boolean), ['enter']);
  });
  it('one drifted fix in a row of near fixes never warns', () => {
    const r = feed([{s: 0, d: 5}, {s: 5, d: 5}, {s: 10, d: 200}, {s: 15, d: 5}, {s: 20, d: 5}]);
    assert.ok(r.events.every(e => e === null)); assert.equal(r.state.status, 'near');
  });
  it('an uncertain fix inside a run resets it (no warning from a borderline walk)', () => {
    const r = feed([{s: 0, d: 90}, {s: 8, d: 90}, {s: 16, d: 40}, {s: 24, d: 90}, {s: 32, d: 90}, {s: 40, d: 90}]);
    assert.ok(r.events.every(e => e === null), JSON.stringify(r.events));
  });
  it('accuracy raises the bar: 70 m away with accuracy 45 m is only uncertain', () => {
    const r = feed(Array.from({length: 10}, (_, i) => ({s: i * 8, d: 70, a: 45})));
    assert.ok(r.events.every(e => e === null));
  });
  it('warns once, stays off, and recovers after two near fixes with a calm event', () => {
    const base = Array.from({length: 6}, (_, i) => ({s: i * 8, d: 120}));
    const r = feed([...base, {s: 48, d: 10}, {s: 56, d: 10}, {s: 64, d: 10}]);
    assert.deepEqual(r.events.filter(Boolean), ['enter', 'recovered']);
    assert.equal(r.statuses[6], 'off', 'one near fix is not enough');
    assert.equal(r.statuses[7], 'recovered');
    const later = feed([{s: 72, d: 10}], r.state);   // > 5 s after recovery
    assert.equal(later.state.status, 'near');
  });
  it('renotifies only after the distance grew by 100 m, or 10 minutes after "Razumem"', () => {
    const entered = feed(Array.from({length: 5}, (_, i) => ({s: i * 8, d: 80}))).state;
    assert.equal(entered.status, 'off');
    assert.equal(feed([{s: 100, d: 150}], entered).events[0], null, '+70 m');
    assert.equal(feed([{s: 100, d: 181}], entered).events[0], 'renotify', '+101 m');
    const ack = acknowledgeOffRoute(entered, T0 + 40_000);
    assert.equal(feed([{s: 40 + 590, d: 80}], ack).events[0], null, '9 min 50 s after Razumem');
    assert.equal(feed([{s: 40 + 601, d: 80}], ack).events[0], 'renotify', '10 min after');
  });
  it('resting off the line: no repeated haptic', () => {
    const entered = feed(Array.from({length: 5}, (_, i) => ({s: i * 8, d: 80}))).state;
    const r = stepOffRoute(entered, {t: T0 + 100_000, distanceM: 200, accuracyM: 8, speedMps: 0.1});
    assert.ok(r.event && r.event.kind === 'renotify' && r.event.haptic === false);
    const walking = stepOffRoute(entered, {t: T0 + 100_000, distanceM: 200, accuracyM: 8, speedMps: 1.1});
    assert.ok(walking.event && walking.event.kind === 'renotify' && walking.event.haptic === true);
  });
  it('an unknown speed (-1 from iOS) is not resting: the renotify keeps its haptic', () => {
    const entered = feed(Array.from({length: 5}, (_, i) => ({s: i * 8, d: 80}))).state;
    const r = stepOffRoute(entered, {t: T0 + 100_000, distanceM: 200, accuracyM: 8, speedMps: -1});
    assert.ok(r.event && r.event.kind === 'renotify' && r.event.haptic === true);
  });
  it('enter carries a haptic; GPS lost (60 s without a usable fix) drops every verdict', () => {
    const entered = feed(Array.from({length: 5}, (_, i) => ({s: i * 8, d: 80}))).state;
    const t = tickOffRoute(entered, T0 + 32_000 + 59_000);
    assert.equal(t.state.status, 'off');
    const lost = tickOffRoute(entered, T0 + 32_000 + 60_000);
    assert.equal(lost.state.status, 'unknown'); assert.equal(lost.event?.kind, 'lost');
  });
});

describe('F7-1 off-route end to end (engine with noisy GPS)', () => {
  it('walking 40 m beside the path produces no warning, 100 m away produces exactly one', () => {
    const line = straight();
    const near = run(line, [started(), ...asEvents(walk(line, {from: 0, to: 800, lateral: 40, accuracy: 8, sd: 3, seed: 2}))]);
    assert.equal(near.notices.filter(n => n.kind === 'off-route').length, 0, 'beside the path');
    const base = walk(line, {from: 0, to: 300, accuracy: 8, sd: 3, seed: 3});
    const away = walk(line, {from: 300, to: 900, lateral: 100, accuracy: 8, sd: 3, seed: 4, t0: base.at(-1)!.t + 5000});
    const r = run(line, [started(), ...asEvents(base), ...asEvents(away)]);
    assert.equal(r.notices.filter(n => n.kind === 'off-route').length, 1);
    assert.equal(r.state.offRoute.status, 'off');
    const view = viewOf(line, r.state, null, away.at(-1)!.t);
    assert.ok(view.offRouteDistanceM! > 80 && view.offRouteDistanceM! < 125, `${view.offRouteDistanceM}`);
  });
  it('a stretch of poor GPS (accuracy 80 m, far from the line) causes no warning and no progress change', () => {
    const line = straight();
    const good = walk(line, {from: 0, to: 300, accuracy: 8, sd: 2, seed: 1});
    const poor = walk(line, {from: 300, to: 600, accuracy: 80, sd: 60, seed: 2, t0: good.at(-1)!.t + 5000});
    const r = run(line, [started(), ...asEvents(good), ...asEvents(poor)]);
    assert.equal(r.notices.filter(n => n.kind === 'off-route').length, 0);
    assert.equal(r.state.matcher.currentAlong, r.states[good.length]!.matcher.currentAlong, 'poor fixes never move progress');
    assert.ok(r.state.lastShown!.cls === 'poor');
  });
  it('GPS silence for 60 s ends any verdict and freezes position-dependent figures', () => {
    const line = straight();
    const fixes = walk(line, {from: 0, to: 300, accuracy: 8, sd: 2, seed: 1});
    const r = run(line, [started(), ...asEvents(fixes)]);
    const t = fixes.at(-1)!.t;
    const v1 = viewOf(line, r.state, null, t + 10_000), v2 = viewOf(line, r.state, null, t + 20_000), v3 = viewOf(line, r.state, null, t + 61_000);
    assert.deepEqual([v1.gps, v2.gps, v3.gps], ['ok', 'searching', 'lost']);
    assert.equal(v3.offRoute, 'unknown'); assert.equal(v3.stale, true); assert.equal(v3.eta, null);
    assert.ok(v3.walkedMeters !== null, 'the last known position stays, flagged stale');
  });
  it('HIKE constants are the specified proposals', () => {
    assert.deepEqual([HIKE.NEAR_BASE_M, HIKE.OFF_BASE_M, HIKE.OFF_ACCURACY_FACTOR, HIKE.OFF_MIN_FIXES, HIKE.OFF_MIN_SECONDS, HIKE.RECOVER_MIN_FIXES, HIKE.GPS_STALE_S, HIKE.GPS_LOST_S],
      [30, 50, 2, 4, 25, 2, 15, 60]);
  });
});
