import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { initialHike, stepHike, viewOf, buildNavLine, type HikeState } from '@walkie/shared';
import type { HikeSnapshot } from '../src/hike/hike-controller';
import { allHikeStrings, hikeStrings as t } from '../src/hike/hike-strings';
import { figuresOf, gpsChip, pickBanner } from '../src/hike/hike-view-model';

// AC-S1: the hike UI states facts and their uncertainty. It never says the user is safe, on the right trail, or what to decide.
describe('F7 safety copy (AC-S1)', () => {
  const FORBIDDEN = [/\bvarno\b/i, /\bvarna\b/i, /\bvarni\b/i, /zagotovljen/i, /prava pot/i, /pravi poti/i, /na pravi/i, /ste na poti/i, /izgubljen/i, /garantir/i, /brez skrbi/i, /gotovo/i, /obrnite se/i, /nadaljujte pot/i, /zavijte/i];
  it('no string contains a guarantee, a verdict about being on the right trail, or an instruction to decide', () => {
    const all = allHikeStrings();
    assert.ok(all.length > 60, `scanned ${all.length} strings`);
    for (const text of all) for (const pattern of FORBIDDEN) assert.ok(!pattern.test(text), `"${text}" matches ${pattern}`);
  });
  it('the only mention of safety is the explicit denial, and 112 is static text', () => {
    const safety = allHikeStrings().filter(x => /varnost/i.test(x));
    assert.equal(safety.length, 1); assert.match(safety[0]!, /ne zagotavlja varnosti/);
    assert.ok(t.before.includes('V sili pokličite 112.'));
    assert.equal(t.before.length, 4);
  });
  it('off-route copy is hedged ("morda", "približno") and says the map can be incomplete', () => {
    assert.match(t.offRoute(83), /^Morda ste zunaj načrtovane poti \(približno 80 m\)\.$/);
    assert.match(t.offRouteHint, /lahko nepopoln/);
    assert.match(t.drift(600), /Približno/); assert.match(t.ratherOn('12:30'), /približno/);
  });
  it('states the foreground limitation honestly (no background claim)', () => {
    assert.match(t.foregroundNote, /ustavi/);
    assert.ok(!allHikeStrings().some(x => /v ozadju bo|spremlja tudi v ozadju|ob ugasnjenem zaslonu deluje/i.test(x)));
  });
});

const line = buildNavLine({kind: 'ors', coordinates: Array.from({length: 51}, (_, i) => [14.5 + i * 0.0003, 46.05] as [number, number]), lengthMeters: 1000, waypoints: []})!;
function snapshot(patch: Partial<HikeSnapshot>, state: HikeState = {...initialHike(), lifecycle: 'active', startedAt: 1, activeSince: 95_000}): HikeSnapshot {
  const now = patch.now ?? 100_000;
  const phase = patch.phase ?? 'running';
  return {phase, ready: true, source: null, state, view: phase === 'none' ? null : viewOf(line, state, null, now), tracking: true, interruption: null, reducedAccuracy: false, saveError: false,
    recoveryProblem: null, restoreStale: false, keepAwake: true, backgroundOffered: false, trackingMode: 'foreground', backgroundWanted: false, backgroundFallback: false, lastNotice: null, backgroundGap: null, finished: null, now, ...patch};
}
describe('F7 banner priority: one banner at a time', () => {
  it('interruption beats everything; reduced precision next; then GPS lost; off-route; determining; arrival; gap; recovered; save error', () => {
    const off: HikeState = {...initialHike(), lifecycle: 'active', startedAt: 1, activeSince: 1, lastUsableT: 99_000, lastClass: 'good',
      offRoute: {...initialHike().offRoute, status: 'off'}, lastDistanceToLineM: 90, matcher: {...initialHike().matcher, currentAlong: 100, relocate: false}, lastShown: {t: 99_000, latitude: 46.05, longitude: 14.5, accuracyM: 8, cls: 'good'}};
    const base = (p: Partial<HikeSnapshot>) => pickBanner(snapshot({...p}, off))?.kind;
    assert.equal(base({interruption: 'permission', reducedAccuracy: true, saveError: true}), 'interrupted');
    assert.equal(base({reducedAccuracy: true, saveError: true}), 'reduced');
    assert.equal(base({now: 99_000 + 61_000}), 'gps-lost');
    assert.equal(base({saveError: true, backgroundGap: {fromT: 1, toT: 2}}), 'off-route');
    const calm = {...off, offRoute: {...off.offRoute, status: 'near' as const}};
    assert.equal(pickBanner(snapshot({backgroundGap: {fromT: 1, toT: 2}, saveError: true}, calm))?.kind, 'background-gap');
    assert.equal(pickBanner(snapshot({saveError: true}, calm))?.kind, 'save-error');
    assert.equal(pickBanner(snapshot({}, calm)), null);
    assert.equal(pickBanner(snapshot({phase: 'paused'}, calm)), null);
    const b = pickBanner(snapshot({}, off)); assert.ok(b && b.kind === 'off-route' && /približno 90 m/.test(b.text));
  });
  it('a start far from the plan is a neutral note, not an off-route verdict', () => {
    const far: HikeState = {...initialHike(), lifecycle: 'active', startedAt: 1, activeSince: 1, lastUsableT: 99_000, lastClass: 'good', lastDistanceToLineM: 2300};
    const b = pickBanner(snapshot({}, far)); assert.ok(b && b.kind === 'far'); assert.match(b.text, /2,3 km/);
  });
});
describe('F7 chips and figures never invent values', () => {
  it('GPS chip: searching with no fix, accuracy text with a fix, paused and lost states', () => {
    assert.equal(gpsChip(snapshot({})).text, t.gps.searching);
    const fixed: HikeState = {...initialHike(), lifecycle: 'active', startedAt: 1, activeSince: 1, lastUsableT: 99_000, lastClass: 'good', lastShown: {t: 99_000, latitude: 46.05, longitude: 14.5, accuracyM: 8.4, cls: 'good'}};
    assert.equal(gpsChip(snapshot({}, fixed)).text, 'GPS: dober (±8 m)');
    assert.equal(gpsChip(snapshot({phase: 'paused'}, fixed)).text, t.gps.paused);
    assert.equal(gpsChip(snapshot({now: 99_000 + 70_000}, fixed)).text, t.gps.lost);
  });
  it('no position: dashes, no ETA, no elevation; stale: the last-known note', () => {
    const f = figuresOf(snapshot({}))!;
    assert.equal(f.walked, t.noPosition); assert.equal(f.remaining, t.noPosition); assert.equal(f.arrival, null); assert.equal(f.elevation, null);
    const placed: HikeState = {...initialHike(), lifecycle: 'active', startedAt: 1, activeSince: 1, lastUsableT: 10_000, lastClass: 'good', matcher: {...initialHike().matcher, currentAlong: 400, relocate: false}};
    const stale = figuresOf(snapshot({now: 10_000 + 3 * 60_000}, placed))!;
    assert.match(stale.walked, /0,4 km/); assert.match(stale.staleNote ?? '', /Zadnja znana lokacija pred 3 min/);
  });
});
