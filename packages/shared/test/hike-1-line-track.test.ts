import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {HIKE, acceptFix, buildNavLine, classifyAccuracy, initialFilter, markGap, pointOnLine, resumeFilter, type Fix} from '../src';
import {T0, lonLat, outAndBack, rng, shifted, straight, walk} from './hike-fixtures';

const fix = (t: number, x: number, y: number, accuracyM: number | null = 10): Fix => { const [lon, lat] = lonLat(x, y); return {t, latitude: lat, longitude: lon, accuracyM}; };
const feed = (fixes: Fix[]) => { let s = initialFilter(); const verdicts = fixes.map(f => { const r = acceptFix(s, f); s = r.state; return r.verdict; }); return {s, verdicts}; };

describe('F7-1 NavLine', () => {
  it('scales vertex distances to the authoritative length', () => {
    const line = buildNavLine({kind: 'ors', coordinates: [lonLat(0, 0), lonLat(500, 0), lonLat(1000, 0)], lengthMeters: 1100, waypoints: []})!;
    assert.equal(line.lengthMeters, 1100);
    assert.ok(Math.abs(line.cumulative.at(-1)! - 1100) < 1e-6);
    assert.ok(Math.abs(line.cumulative[1]! - 550) < 1);
  });
  it('expands a return-same-way plan to out and back with the turn-around in the middle', () => {
    const line = outAndBack();
    assert.ok(line.turnaroundAlongMeters !== null);
    assert.ok(Math.abs(line.lengthMeters - 2 * line.turnaroundAlongMeters!) < 1e-6);
    const a = pointOnLine(line, 700), b = pointOnLine(line, line.lengthMeters - 700);
    assert.ok(Math.abs(a.longitude - b.longitude) < 1e-6 && Math.abs(a.latitude - b.latitude) < 1e-6, 'same place on both passes');
    assert.ok(Math.abs(line.cumulative.at(-1)! - line.lengthMeters) < 1e-6);
  });
  it('refuses unusable geometry', () => {
    const ok = [lonLat(0, 0), lonLat(100, 0)];
    assert.equal(buildNavLine({kind: 'ors', coordinates: [lonLat(0, 0)], lengthMeters: 10, waypoints: []}), null);
    assert.equal(buildNavLine({kind: 'ors', coordinates: ok, lengthMeters: 0, waypoints: []}), null);
    assert.equal(buildNavLine({kind: 'ors', coordinates: [lonLat(0, 0), lonLat(0, 0)], lengthMeters: 10, waypoints: []}), null, 'zero-length line');
    assert.equal(buildNavLine({kind: 'ors', coordinates: [[Number.NaN, 46], [14, 46.1]], lengthMeters: 10, waypoints: []}), null);
  });
  it('removes consecutive duplicate vertices and clamps pointOnLine', () => {
    const line = buildNavLine({kind: 'ors', coordinates: [lonLat(0, 0), lonLat(0, 0), lonLat(100, 0)], lengthMeters: 100, waypoints: []})!;
    assert.equal(line.coordinates.length, 2);
    assert.deepEqual(pointOnLine(line, -50), pointOnLine(line, 0));
    assert.deepEqual(pointOnLine(line, 9999), pointOnLine(line, 100));
  });
});

describe('F7-1 fix pipeline: accuracy filtering', () => {
  it('classifies accuracy at the exact boundaries (20 good, 50 fair, 100 poor)', () => {
    assert.equal(classifyAccuracy(20), 'good'); assert.equal(classifyAccuracy(20.01), 'fair');
    assert.equal(classifyAccuracy(50), 'fair'); assert.equal(classifyAccuracy(50.01), 'poor');
    assert.equal(classifyAccuracy(HIKE.ACCURACY_REJECT_M), 'poor');
  });
  it('rejects missing, negative, non-finite and too inaccurate fixes with a reason', () => {
    const base = fix(T0, 0, 0);
    const reasons = [
      {...base, accuracyM: null}, {...base, accuracyM: -1}, {...base, accuracyM: 100.5}, {...base, latitude: Number.NaN}, {...base, t: Number.NaN}, {...base, latitude: 91},
    ].map(f => { const v = acceptFix(initialFilter(), f).verdict; return v.ok ? 'accepted' : v.reason; });
    assert.deepEqual(reasons, ['no_accuracy', 'no_accuracy', 'too_inaccurate', 'invalid', 'invalid', 'invalid']);
  });
  it('accepts a poor fix but never counts it as track distance', () => {
    const withPoor = feed([fix(T0, 0, 0, 5), fix(T0 + 5000, 20, 0, 80), fix(T0 + 10000, 60, 0, 5)]);
    assert.deepEqual(withPoor.verdicts.map(v => v.ok && v.cls), ['good', 'poor', 'good']);
    const without = feed([fix(T0, 0, 0, 5), fix(T0 + 10000, 60, 0, 5)]);
    assert.ok(withPoor.s.trackMeters > 0 && withPoor.s.trackMeters === without.s.trackMeters, `poor fix changed the track: ${withPoor.s.trackMeters} vs ${without.s.trackMeters}`);
  });
  it('rejects a timestamp that is not after the previous accepted fix', () => {
    const {verdicts} = feed([fix(T0, 0, 0), fix(T0, 1, 0), fix(T0 - 1000, 1, 0)]);
    assert.deepEqual(verdicts.map(v => v.ok ? 'ok' : v.reason), ['ok', 'stale_time', 'stale_time']);
  });
});

describe('F7-1 fix pipeline: location jumps', () => {
  it('rejects a teleport inside 2 s and a hiking-impossible speed, keeping the previous position', () => {
    const {s, verdicts} = feed([fix(T0, 0, 0), fix(T0 + 1000, 400, 0), fix(T0 + 6000, 5000, 0), fix(T0 + 10000, 12, 0)]);
    assert.deepEqual(verdicts.map(v => v.ok ? 'ok' : v.reason), ['ok', 'teleport', 'jump', 'ok']);
    assert.ok(s.trackMeters < 15, `the jumps added nothing: ${s.trackMeters}`);
  });
  it('re-baselines after three mutually consistent far fixes (the first position was wrong)', () => {
    const {s, verdicts} = feed([fix(T0, 0, 0), fix(T0 + 5000, 900, 0), fix(T0 + 10000, 902, 0), fix(T0 + 15000, 903, 1), fix(T0 + 20000, 905, 1)]);
    assert.deepEqual(verdicts.map(v => v.ok ? (v.rebaselined ? 'rebase' : 'ok') : v.reason), ['ok', 'jump', 'jump', 'rebase', 'ok']);
    assert.equal(s.gaps.at(-1)?.reason, 'relocation');
    assert.ok(s.trackMeters < 10, 'the 900 m leap is never counted as walked');
  });
  it('does not re-baseline on far fixes that disagree with each other', () => {
    const {verdicts} = feed([fix(T0, 0, 0), fix(T0 + 5000, 900, 0), fix(T0 + 10000, 0, 1500), fix(T0 + 15000, -1200, 0), fix(T0 + 20000, 4, 0)]);
    assert.deepEqual(verdicts.map(v => v.ok ? 'ok' : v.reason), ['ok', 'jump', 'jump', 'jump', 'ok']);
  });
  it('a long silence is a gap, not a jump, and its distance is not bridged', () => {
    const {s, verdicts} = feed([fix(T0, 0, 0, 3), fix(T0 + 5000, 20, 0, 3), fix(T0 + 5000 + 300_000, 700, 0, 3), fix(T0 + 305_000 + 5000, 720, 0, 3)]);
    assert.deepEqual(verdicts.map(v => v.ok), [true, true, true, true]);
    assert.equal(s.gaps.length, 1); assert.equal(s.gaps[0]!.reason, 'gps_lost');
    assert.ok(s.trackMeters > 5 && s.trackMeters < 45, `20 + 20 m at most, not 700: ${s.trackMeters}`);
  });
});

describe('F7-1 fix pipeline: track distance', () => {
  it('standing still with wandering fixes adds (almost) nothing', () => {
    const fixes = walk(straight(), {from: 100, to: 100.1, speed: 0.0001, everyS: 3, accuracy: 15, sd: 4, seed: 9}).slice(0, 1);
    const g = Array.from({length: 120}, (_, i) => shifted({...fixes[0]!, t: T0 + i * 3000}, Math.sin(i * 1.7) * 4, Math.cos(i * 2.3) * 4));
    const {s} = feed(g);
    assert.ok(s.trackMeters < 25, `wander counted ${s.trackMeters} m over 6 min`);
  });
  it('a noisy walk is measured within 5 % of the real distance (GPS noise only ever lengthens a track; this is why headline distance comes from the route match)', () => {
    const {s} = feed(walk(straight(), {accuracy: 6, sd: 1.5, seed: 4}));
    assert.ok(Math.abs(s.trackMeters - straight().lengthMeters) / straight().lengthMeters < 0.05, `${s.trackMeters}`);
    assert.ok(s.movingSeconds > 2000);
  });
  it('a pause is a gap and the first fix after resume starts a new segment', () => {
    let s = feed([fix(T0, 0, 0, 3), fix(T0 + 5000, 20, 0, 3), fix(T0 + 10000, 40, 0, 3)]).s;
    const before = s.trackMeters;
    s = resumeFilter(markGap(s, T0 + 11000, 'pause'), T0 + 600_000);
    const r = acceptFix(s, fix(T0 + 601_000, 2000, 0, 3));
    assert.ok(r.verdict.ok, 'far from the paused position is fine after a resume');
    assert.equal(r.state.trackMeters, before, 'the 2 km to the new place is not walked distance');
    assert.equal(r.state.gaps.at(-1)?.reason, 'pause');
  });
});

describe('F7-1 review regressions (independent review of PR #33)', () => {
  it('standing still with realistic Gaussian noise (accuracy 15, sd 10) adds almost nothing, with or without a reported speed', () => {
    for (const speedMps of [undefined, 0, -1] as const) {
      const g = rng(77);
      const fixes: Fix[] = Array.from({length: 400}, (_, i) => { const [lon, lat] = lonLat(g.gauss() * 10, g.gauss() * 10); return {t: T0 + i * 3000, latitude: lat, longitude: lon, accuracyM: 15, ...(speedMps === undefined ? {} : {speedMps})}; });
      const {s} = feed(fixes);
      assert.ok(s.trackMeters < 150, `speed ${speedMps}: wander counted ${s.trackMeters} m in 20 minutes`);
      assert.ok(s.movingSeconds < 300, `moving ${s.movingSeconds} s of 1200 s standing`);
    }
  });
  it('walking slowly at fair accuracy still counts as moving time when the device reports a speed', () => {
    const fixes = walk(straight(), {from: 0, to: 200, speed: 0.6, everyS: 3, accuracy: 45, sd: 15, seed: 5});
    const {s} = feed(fixes);
    const elapsed = (fixes.at(-1)!.t - fixes[0]!.t) / 1000;
    assert.ok(s.movingSeconds > elapsed * 0.9, `moving ${s.movingSeconds} of ${elapsed}`);
  });
  it('a reported speed of -1 (unknown) is not "standing still"', () => {
    const r = acceptFix(initialFilter(), {...fix(T0, 0, 0), speedMps: -1});
    assert.ok(r.verdict.ok && r.verdict.fix.speedMps === null);
  });
  it('one fix with a future timestamp does not lock out the fixes after it', () => {
    const fixes = walk(straight(), {from: 0, to: 300, accuracy: 6, sd: 1, seed: 3});
    const bad = {...fixes[3]!, t: fixes[3]!.t + 3_600_000};
    const {verdicts} = feed([...fixes.slice(0, 3), bad, ...fixes.slice(4)]);
    const accepted = verdicts.slice(4).filter(v => v.ok).length;
    assert.ok(accepted >= verdicts.length - 4 - 3, `only ${accepted} of ${verdicts.length - 4} later fixes accepted`);
  });
});
