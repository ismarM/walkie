import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {HIKE, initialMatcher, matchFix, requestRelocation, viewOf, type Fix} from '../src';
import {T0, asEvents, lonLat, figureEight, loop, outAndBack, run, shifted, started, straight, switchbacks, walk, walkXY} from './hike-fixtures';

const alongs = (line: ReturnType<typeof straight>, fixes: Fix[]) => run(line, [started(), ...asEvents(fixes)]).states.slice(1).map(s => s.matcher.currentAlong);
const monotone = (xs: (number | null)[], slack = 0) => xs.every((v, i) => i === 0 || v === null || xs[i - 1] === null || v >= xs[i - 1]! - slack);

describe('F7-1 matching: straight line and noise', () => {
  it('tracks a noisy walk within 2·accuracy of the true position and never goes backwards', () => {
    const line = straight(), fixes = walk(line, {accuracy: 12, sd: 6, seed: 7});
    const a = alongs(line, fixes);
    assert.ok(monotone(a));
    a.forEach((v, i) => { const truth = i * 1.2 * 5; assert.ok(v === null || Math.abs(v - truth) < 60, `fix ${i}: ${v} vs ${truth}`); });
    assert.ok(Math.abs(a.at(-1)! - line.lengthMeters) < 40);
  });
  it('is deterministic: same fixtures, same states (twice)', () => {
    const line = switchbacks(), fixes = walk(line, {accuracy: 8, seed: 3});
    assert.deepEqual(run(line, [started(), ...asEvents(fixes)]).states, run(line, [started(), ...asEvents(fixes)]).states);
  });
  it('does not move backwards on jitter, but accepts a real turn-back after three agreeing fixes', () => {
    const line = straight();
    const out = walk(line, {from: 0, to: 1000, accuracy: 6, sd: 2, seed: 2});
    const back = walk(line, {from: 1000, to: 700, accuracy: 6, sd: 2, seed: 5, t0: out.at(-1)!.t + 5000});
    const r = run(line, [started(), ...asEvents(out), ...asEvents(back)]);
    const afterOut = r.states[out.length]!.matcher.currentAlong!;
    assert.ok(afterOut > 950);
    const final = r.state.matcher.currentAlong!;
    assert.ok(final < 760 && final > 640, `turned back to ${final}`);
    assert.ok(r.state.matcher.furthestAlong >= afterOut - 1, 'furthest keeps the maximum');
  });
  it('a single fix 80 m behind is jitter, not a turn-back', () => {
    const line = straight(), fixes = walk(line, {from: 0, to: 600, accuracy: 6, sd: 1, seed: 2});
    const bad = [...fixes.slice(0, -1), shifted(fixes.at(-1)!, -80, 0), ...walk(line, {from: 606, to: 700, accuracy: 6, sd: 1, seed: 3, t0: fixes.at(-1)!.t + 5000})];
    const a = alongs(line, bad);
    assert.ok(monotone(a), 'never decreased');
  });
});

describe('F7-1 matching: switchbacks', () => {
  it('follows each switchback in order despite parallel legs 15 m apart', () => {
    const line = switchbacks();
    const a = alongs(line, walk(line, {accuracy: 10, sd: 4, seed: 11, speed: 1.0}));
    assert.ok(monotone(a, 0));
    a.forEach((v, i) => { const truth = i * 1.0 * 5; assert.ok(v === null || Math.abs(v - truth) < 80, `fix ${i}: ${v} vs ${truth}`); });
    assert.ok(a.at(-1)! > line.lengthMeters - 60);
  });
  it('does not skip ahead to the next leg when it happens to be closer than the real one', () => {
    const line = switchbacks();
    const fixes = walk(line, {from: 0, to: 600, accuracy: 10, sd: 0, seed: 1, speed: 1.0});
    // push every fix 9 m north, i.e. toward the next parallel leg
    const nudged = fixes.map(f => shifted(f, 0, 9));
    const a = alongs(line, nudged);
    a.forEach((v, i) => { const truth = i * 5; assert.ok(v === null || Math.abs(v - truth) <= 60, `skipped legs at fix ${i}: ${v} vs ${truth}`); });
  });
});

describe('F7-1 matching: first fix on switchbacks (review)', () => {
  it('with no prior, noisy first fixes on parallel legs 15 m apart start at the start, not 250 m up', () => {
    const line = switchbacks();
    for (const seed of [1, 2, 3, 4, 5]) {
      const fixes = walk(line, {from: 0, to: 30, accuracy: 8, sd: 8, speed: 0.5, seed});
      const a = alongs(line, fixes);
      a.forEach((v, i) => assert.ok(v === null || v < 150, `seed ${seed} fix ${i}: ${v}`));
    }
  });
  it('a stationary device does not creep forward on position noise', () => {
    const line = straight();
    const g = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({...walk(line, {from: 500, to: 500.1, accuracy: 15, sd: 0, seed: 1})[0]!, t: T0 + i * 5000, speedMps: 0}));
    const noisy = g.map((f, i) => shifted(f, (i % 2 ? 1 : -1) * 9, 0));
    const a = alongs(line, noisy);
    assert.ok(Math.max(...a.map(v => v ?? 0)) - Math.min(...a.map(v => v ?? 9999)) < 25, `${a}`);
  });
});

describe('F7-1 matching: out-and-back', () => {
  it('walks to the turn-around and back with progress continuing past the half', () => {
    const line = outAndBack(), half = line.lengthMeters / 2;
    const fixes = walk(line, {accuracy: 10, sd: 4, seed: 5, speed: 1.4});
    const a = alongs(line, fixes);
    assert.ok(monotone(a));
    const idxHalf = Math.round(half / (1.4 * 5));
    assert.ok(Math.abs(a[idxHalf]! - half) < 100, `at the turn-around: ${a[idxHalf]} vs ${half}`);
    const returning = a[idxHalf + 100]!;
    assert.ok(returning > half + 300, `return leg progresses beyond L: ${returning}`);
    assert.ok(a.at(-1)! > line.lengthMeters - 40);
  });
  it('on the return pass the walker is not pulled back onto the outbound pass (same coordinates)', () => {
    const line = outAndBack();
    const fixes = walk(line, {from: 0, to: line.lengthMeters * 0.75, accuracy: 8, sd: 3, seed: 6, speed: 1.4});
    const final = alongs(line, fixes).at(-1)!;
    assert.ok(final > line.lengthMeters * 0.7, `${final}`);
  });
  it('mid-route start on an out-and-back: ambiguous without a direction, resolved by moving, never a wrong jump', () => {
    const line = outAndBack();
    const startAlong = 1000;  // physically the same spot as 1000 on the way out and (L2 - 1000) on the way back
    const fixes = walk(line, {from: startAlong, to: startAlong + 120, accuracy: 6, sd: 0.5, seed: 8, speed: 1.0});
    const states = run(line, [started(), ...asEvents(fixes)]).states.slice(1);
    assert.equal(states[0]!.matcher.currentAlong, null, 'no progress is invented from one fix');
    assert.ok(states[0]!.matcher.pending && states[0]!.matcher.pending.alongs.length === 2);
    assert.ok(viewOf(line, states[0]!, null, T0).ambiguous);
    const last = states.at(-1)!.matcher.currentAlong;
    assert.ok(last !== null && Math.abs(last - (startAlong + 120)) < 40, `resolved forward: ${last}`);
    // and walking the other way (the return pass, backwards along the physical line)
    const reverse = walk(line, {from: line.lengthMeters - startAlong, to: line.lengthMeters - startAlong + 120, accuracy: 6, sd: 0.5, seed: 8, speed: 1.0});
    const r2 = run(line, [started(), ...asEvents(reverse)]).states.at(-1)!.matcher.currentAlong;
    assert.ok(r2 !== null && Math.abs(r2 - (line.lengthMeters - startAlong + 120)) < 40, `return pass resolved: ${r2}`);
  });
  it('a hike that starts at the trailhead of an out-and-back is on the outbound pass, not at the end', () => {
    const line = outAndBack();
    const first = run(line, [started(), ...asEvents(walk(line, {from: 0, to: 20, accuracy: 8, sd: 1, seed: 1}))]).state.matcher.currentAlong;
    assert.ok(first !== null && first < 60, `${first}`);
  });
});

describe('F7-1 matching: loops and crossings', () => {
  it('a loop walked once ends at the end of the line, not at the start that shares its position', () => {
    const line = loop();
    const a = alongs(line, walk(line, {accuracy: 8, sd: 3, seed: 21, speed: 1.4}));
    assert.ok(monotone(a));
    assert.ok(a.at(-1)! > line.lengthMeters - 40, `${a.at(-1)}`);
    const mid = a[Math.floor(a.length / 2)]!;
    assert.ok(Math.abs(mid - line.lengthMeters / 2) < 120, `${mid}`);
  });
  it('a figure-eight crossing does not switch loops: the walker passes the centre twice with different along-distances', () => {
    const line = figureEight();
    const a = alongs(line, walk(line, {accuracy: 8, sd: 3, seed: 5, speed: 1.4}));
    assert.ok(monotone(a));
    assert.ok(a.at(-1)! > line.lengthMeters - 40, `${a.at(-1)}`);
  });
  it('relocation after a pause chooses the pass consistent with the last progress (figure-eight centre)', () => {
    const line = figureEight();
    const centreSecond = line.lengthMeters / 2;     // second visit of the centre
    const before = walk(line, {from: 0, to: centreSecond - 150, accuracy: 6, sd: 1, seed: 1, speed: 1.4});
    const r1 = run(line, [started(), ...asEvents(before), {type: 'pause', t: before.at(-1)!.t + 1000}]);
    const atCentre = walk(line, {from: centreSecond, to: centreSecond + 1, accuracy: 6, sd: 0.5, seed: 2, t0: before.at(-1)!.t + 600_000})[0]!;
    const r2 = run(line, [{type: 'resume', t: atCentre.t - 1000}, {type: 'fix', fix: atCentre}], r1.state);
    const along = r2.state.matcher.currentAlong!;
    assert.ok(Math.abs(along - centreSecond) < 40, `second visit chosen: ${along} vs ${centreSecond}`);
  });
  it('a shortcut across a loop is accepted only after three consistent fixes near the other part of the line', () => {
    const line = loop();
    // Walk the first 300 m, then cut diagonally across the square to the west side (0, 700), which is along ≈ 3300 on the line.
    const first = walk(line, {from: 0, to: 300, accuracy: 6, sd: 1, seed: 2, speed: 1.4});
    const cut = walkXY([[300, 0], [60, 700]], {accuracy: 6, sd: 1, seed: 3, speed: 1.4, t0: first.at(-1)!.t + 5000});
    const arrival = walkXY([[60, 700], [0, 700], [0, 560]], {accuracy: 6, sd: 1, seed: 4, speed: 1.4, t0: cut.at(-1)!.t + 5000});
    const r = run(line, [started(), ...asEvents(first), ...asEvents(cut), ...asEvents(arrival)]);
    const afterCut = r.states[first.length + cut.length]!.matcher.currentAlong!;
    assert.ok(afterCut < 450, `progress is held while crossing the middle: ${afterCut}`);
    const accepted = r.states.findIndex((s, i) => i > first.length + cut.length && s.matcher.currentAlong! > 3000);
    assert.ok(accepted > 0, 'accepted eventually');
    // the fixes that were within the near distance of the west side before and including the accepting one
    const nearWest = arrival.slice(0, accepted - (1 + first.length + cut.length) + 1).filter(f => Math.abs((f.longitude - lonLat(0, 0)[0]) * 111194.9 * Math.cos(46.05 * Math.PI / 180)) <= HIKE.NEAR_BASE_M).length;
    assert.ok(nearWest >= 3, `${nearWest} near fixes before accepting`);
    const confirmed = r.state.matcher.currentAlong!;
    assert.ok(confirmed > 3150 && confirmed < 3450, `accepted after confirmation: ${confirmed}`);
    assert.ok(r.notices.some(n => n.kind === 'off-route'), 'the cut across the middle was off the line, as it should be');
  });
  it('relocation with no line nearby is unmatched and distance to the line is reported', () => {
    const line = straight();
    const far = walk(line, {from: 500, to: 500.1, accuracy: 8, lateral: 400, sd: 0})[0]!;
    const m = matchFix(line, requestRelocation(initialMatcher()), far);
    assert.equal(m.result.status, 'unmatched');
    assert.ok(Math.abs(m.result.distanceM! - 400) < 5);
    assert.equal(m.state.currentAlong, null);
  });
});

describe('F7-1 matching: window constants', () => {
  it('uses the specified window', () => { assert.equal(HIKE.WINDOW_BACK_M, 150); assert.equal(HIKE.WINDOW_FORWARD_M, 400); });
});
