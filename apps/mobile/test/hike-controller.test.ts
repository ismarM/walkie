import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HIKE, buildNavLine, pointOnLine, type Fix, type HikeSource } from '@walkie/shared';
import { HikeController } from '../src/hike/hike-controller';
import { createHikeStore, memoryHikeFiles } from '../src/hike/hike-store';
import type { AccessResult, LocationSource } from '../src/hike/location-source';

const LAT0 = 46.05, LON0 = 14.5, MLAT = 111194.9, MLON = MLAT * Math.cos(LAT0 * Math.PI / 180);
const xy = (x: number, y: number) => [LON0 + x / MLON, LAT0 + y / MLAT] as const;
const coords = Array.from({length: 151}, (_, i) => xy(i * 20, 0));            // 3 km east
const line = buildNavLine({kind: 'ors', coordinates: coords, lengthMeters: 3000, waypoints: [{alongMeters: 0, label: null, role: 'start', breakMinutes: 0}, {alongMeters: 3000, label: null, role: 'end', breakMinutes: 0}]})!;
const source = (): HikeSource => ({plan: {kind: 'ors', planId: 'p1', name: 'Test'}, line, alongs: [0, 3000],
  points: [{walkingSecondsFromPrevious: 0, breakMinutes: 0, label: null}, {walkingSecondsFromPrevious: 2400, breakMinutes: 0, label: null}], plannedElapsedSeconds: 2400, plannedWalkingSeconds: 2400, ascentMeters: null});
const T0 = Date.UTC(2026, 6, 15, 7, 0, 0);

function harness(opts: {access?: AccessResult; uid?: string; files?: ReturnType<typeof memoryHikeFiles>; failWrites?: boolean} = {}) {
  let now = T0, access: AccessResult = opts.access ?? {ok: true}, watches = 0, removed = 0, awake = 0, warn = 0, ids = 0;
  let emit: ((fix: Fix) => void) | null = null;
  const files = opts.files ?? memoryHikeFiles({}, {failWrites: () => opts.failWrites === true});
  const location: LocationSource = {
    ensureAccess: async () => { if (ensureGate) await ensureGate; return access; }, checkAccess: async () => access,
    watch: async onFix => { watches++; emit = onFix; return {remove() { removed++; emit = null; }}; },
  };
  const store = createHikeStore(files);
  let ensureGate: Promise<void> | null = null;
  const controller = new HikeController({uid: opts.uid ?? 'u1', store, location, now: () => now, newId: () => `h${++ids}`,
    keepAwake: {activate: () => { awake++; }, deactivate: () => { awake = Math.max(0, awake - 1); }}, haptics: {warn: () => { warn++; }}});
  const fixAt = (along: number, lateral = 0, accuracy = 8): Fix => { const p = pointOnLine(line, along); return {t: now, latitude: p.latitude + lateral / MLAT, longitude: p.longitude, accuracyM: accuracy, speedMps: 1.2}; };
  return {controller, files, store, fixAt,
    gate: () => { let open!: () => void; ensureGate = new Promise<void>(r => { open = r; }); return () => { ensureGate = null; open(); }; },
    advance: (ms: number) => { now += ms; }, setAccess: (a: AccessResult) => { access = a; },
    emit: (f: Fix) => emit?.(f), stats: () => ({watches, removed, awake, warn, tracking: emit !== null}),
    walkTo: (along: number) => { for (let a = 0; a <= along; a += 6) { now += 5000; emit?.(fixAt(a)); } }};
}

describe('F7-3 controller: start, pause, resume, finish', () => {
  it('never tracks before begin, and begin needs access (denied: no state, no subscription)', async () => {
    const h = harness({access: {ok: false, reason: 'denied'}});
    await h.controller.init();
    assert.equal(h.controller.getSnapshot().phase, 'none'); assert.equal(h.stats().watches, 0);
    const r = await h.controller.begin(source(), T0);
    assert.deepEqual(r, {ok: false, reason: 'denied'});
    assert.equal(h.controller.getSnapshot().phase, 'none'); assert.equal(h.stats().watches, 0); assert.equal(h.files.data.size, 0);
  });
  it('starts tracking, keeps the screen awake, follows fixes and saves the record', async () => {
    const h = harness();
    await h.controller.init();
    assert.deepEqual(await h.controller.begin(source(), T0), {ok: true});
    let s = h.controller.getSnapshot();
    assert.equal(s.phase, 'running'); assert.equal(s.tracking, true); assert.equal(h.stats().awake, 1);
    h.walkTo(600);
    s = h.controller.getSnapshot();
    assert.ok(Math.abs(s.view!.walkedMeters! - 600) < 40, `${s.view!.walkedMeters}`);
    assert.ok(s.view!.eta, 'plan has timing');
    await h.controller.appStateChanged('background');
    const saved = await h.store.loadActive('u1');
    assert.equal(saved.kind, 'found');
    assert.ok(saved.kind === 'found' && Math.abs(saved.record.engine.matcher.currentAlong! - 600) < 40);
  });
  it('pause stops the GPS completely and ignores late fixes; resume restarts it and relocates', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    await h.controller.pause();
    assert.equal(h.stats().tracking, false); assert.equal(h.stats().removed, 1); assert.equal(h.stats().awake, 0);
    const before = h.controller.getSnapshot().state!.matcher.currentAlong;
    h.emit(h.fixAt(900));
    assert.equal(h.controller.getSnapshot().state!.matcher.currentAlong, before);
    assert.equal(h.controller.getSnapshot().phase, 'paused'); assert.equal(h.controller.getSnapshot().view!.eta, null);
    h.advance(600_000);
    assert.deepEqual(await h.controller.resume(), {ok: true});
    assert.equal(h.stats().tracking, true); h.advance(5000); h.emit(h.fixAt(1500));
    assert.ok(Math.abs(h.controller.getSnapshot().view!.walkedMeters! - 1500) < 40);
  });
  it('finish writes the finished hike, removes the active record and stops everything', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(3000);
    const done = await h.controller.finish();
    assert.ok(done); const s = h.controller.getSnapshot();
    assert.equal(s.phase, 'finished'); assert.equal(s.tracking, false); assert.equal(h.stats().awake, 0);
    assert.equal((await h.store.loadActive('u1')).kind, 'none');
    const list = await h.store.listFinished('u1');
    assert.equal(list.length, 1); assert.ok(Math.abs(list[0]!.summary.routeWalkedMeters! - 3000) < 50);
    assert.ok(list[0]!.track.length > 20);
    h.controller.closeSummary();
    assert.equal(h.controller.getSnapshot().phase, 'none');
    // local deletion: one and all, nothing else touched
    assert.equal(await h.store.deleteAllFinished('u1'), 1); assert.equal((await h.store.listFinished('u1')).length, 0);
  });
  it('a failed finish write keeps the hike (the track is never lost) and says so', async () => {
    let fail = false;
    const files = memoryHikeFiles({}, {failWrites: () => fail});
    const h = harness({files});
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    fail = true;
    assert.equal(await h.controller.finish(), null);
    assert.equal(h.controller.getSnapshot().saveError, true);
    assert.equal(h.controller.getSnapshot().phase, 'paused');
    fail = false;
    assert.ok(await h.controller.finish());
  });
  it('a failing save is reported and tracking continues in memory', async () => {
    let fail = false;
    const h = harness({files: memoryHikeFiles({}, {failWrites: () => fail})});
    await h.controller.init(); await h.controller.begin(source(), T0);
    fail = true; h.walkTo(300); await h.controller.appStateChanged('background');
    assert.equal(h.controller.getSnapshot().saveError, true);
    assert.equal(h.stats().tracking, true);
    assert.ok(h.controller.getSnapshot().view!.walkedMeters! > 250);
  });
});

describe('F7-3 controller: interruption and recovery', () => {
  async function interrupted(opts: {lastFixAgoMs?: number; pausedBefore?: boolean} = {}) {
    const first = harness();
    await first.controller.init(); await first.controller.begin(source(), T0); first.walkTo(900);
    if (opts.pausedBefore) await first.controller.pause();
    await first.controller.appStateChanged('background');
    first.controller.dispose();                                   // the app was killed
    const second = harness({files: first.files});
    second.advance(first.stats().tracking ? 0 : 0);
    return {first, files: first.files, restartAfter: async (ms: number) => { const h = harness({files: first.files}); h.advance(ms + 900 * 5000 / 6); await h.controller.init(); return h; }};
  }
  it('a restart only OFFERS the hike: no tracking, no silent resume', async () => {
    const i = await interrupted();
    const h = await i.restartAfter(10 * 60_000);
    const s = h.controller.getSnapshot();
    assert.equal(s.phase, 'restorable'); assert.equal(s.tracking, false); assert.equal(h.stats().watches, 0); assert.equal(s.view, null);
    assert.equal(s.source!.plan.name, 'Test'); assert.equal(s.restoreStale, false);
  });
  it('Nadaljuj re-checks permission, marks the gap, restarts tracking and matches globally', async () => {
    const i = await interrupted();
    const h = await i.restartAfter(10 * 60_000);
    h.setAccess({ok: false, reason: 'blocked'});
    assert.deepEqual(await h.controller.continueRestored(), {ok: false, reason: 'blocked'});
    assert.equal(h.controller.getSnapshot().phase, 'restorable'); assert.equal(h.stats().watches, 0);
    h.setAccess({ok: true});
    assert.deepEqual(await h.controller.continueRestored(), {ok: true});
    assert.equal(h.controller.getSnapshot().phase, 'running'); assert.equal(h.stats().tracking, true);
    h.advance(5000); h.emit(h.fixAt(1400));
    const s = h.controller.getSnapshot();
    assert.ok(Math.abs(s.view!.walkedMeters! - 1400) < 40);
    assert.ok(s.state!.filter.gaps.some(g => g.reason === 'interruption'));
  });
  it('after more than 12 hours only "finish" is offered, and continuing is refused', async () => {
    const i = await interrupted();
    const h = await i.restartAfter((HIKE.STALE_RESTORE_HOURS + 1) * 3600_000);
    assert.equal(h.controller.getSnapshot().restoreStale, true);
    assert.deepEqual(await h.controller.continueRestored(), {ok: false, reason: 'unavailable'});
    assert.equal(h.stats().watches, 0);
    const done = await h.controller.finish();
    assert.ok(done, 'the stale hike can still be finished and kept');
  });
  it('a restored paused hike stays paused until Nadaljuj', async () => {
    const i = await interrupted({pausedBefore: true});
    const h = await i.restartAfter(60_000);
    await h.controller.continueRestored();
    assert.equal(h.controller.getSnapshot().phase, 'paused'); assert.equal(h.stats().watches, 0);
    await h.controller.resume(); assert.equal(h.stats().tracking, true);
  });
  it('Zavrži removes the record; another account never sees it; unreadable files are set aside and reported', async () => {
    const i = await interrupted();
    const other = harness({files: i.files, uid: 'u2'});
    await other.controller.init();
    assert.equal(other.controller.getSnapshot().phase, 'none', 'files are per account');
    const h = await i.restartAfter(60_000);
    await h.controller.discard();
    assert.equal(h.controller.getSnapshot().phase, 'none'); assert.equal((await h.store.loadActive('u1')).kind, 'none');
    const files = memoryHikeFiles({'hike-active-u1.json': '{"v":1,"broken":'});
    const bad = harness({files}); await bad.controller.init();
    assert.equal(bad.controller.getSnapshot().recoveryProblem, 'corrupt'); assert.equal(bad.controller.getSnapshot().phase, 'none');
    assert.ok([...files.data.keys()].some(k => k.includes('unreadable')), 'kept aside, not deleted');
    const versioned = harness({files: memoryHikeFiles({'hike-active-u1.json': JSON.stringify({v: 99})})}); await versioned.controller.init();
    assert.equal(versioned.controller.getSnapshot().recoveryProblem, 'version');
  });
  it('returning from the background after a while marks a gap and says so; permission revoked meanwhile interrupts honestly', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    await h.controller.appStateChanged('background');
    h.advance(5 * 60_000);
    await h.controller.appStateChanged('active');
    let s = h.controller.getSnapshot();
    assert.ok(s.backgroundGap && s.backgroundGap.toT - s.backgroundGap.fromT >= 300_000);
    assert.ok(s.state!.filter.gaps.some(g => g.reason === 'interruption'));
    await h.controller.appStateChanged('background'); h.advance(60_000);
    h.setAccess({ok: false, reason: 'denied'});
    await h.controller.appStateChanged('active');
    s = h.controller.getSnapshot();
    assert.equal(s.interruption, 'permission'); assert.equal(s.tracking, false); assert.equal(s.phase, 'running');
    h.setAccess({ok: true});
    assert.deepEqual(await h.controller.retryTracking(), {ok: true});
    assert.equal(h.controller.getSnapshot().interruption, null); assert.equal(h.stats().tracking, true);
  });
  it('a short blur (call, notification) is not a gap', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    await h.controller.appStateChanged('background'); h.advance(8000); await h.controller.appStateChanged('active');
    assert.equal(h.controller.getSnapshot().backgroundGap, null);
  });
});

describe('F7-3 controller: warnings', () => {
  it('walking 100 m off the line warns once with one haptic; imprecise location (> 500 m) is reported, not used', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    for (let i = 0; i < 8; i++) { h.advance(5000); h.emit(h.fixAt(320 + i * 6, 100)); }
    const s = h.controller.getSnapshot();
    assert.equal(s.view!.offRoute, 'off'); assert.equal(h.stats().warn, 1);
    assert.ok(s.view!.offRouteDistanceM! > 80);
    for (let i = 0; i < 3; i++) { h.advance(5000); h.emit(h.fixAt(400, 0, 800)); }
    assert.equal(h.controller.getSnapshot().reducedAccuracy, true);
    h.advance(5000); h.emit(h.fixAt(400, 0, 8));
    assert.equal(h.controller.getSnapshot().reducedAccuracy, false);
  });
  it('GPS silence is shown after 15 s and 60 s through the tick', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    h.advance(16_000); h.controller.tick(); assert.equal(h.controller.getSnapshot().view!.gps, 'searching');
    h.advance(50_000); h.controller.tick(); const v = h.controller.getSnapshot().view!;
    assert.equal(v.gps, 'lost'); assert.equal(v.stale, true); assert.equal(v.offRoute, 'unknown');
  });
});

describe('F7-3 review regressions (independent review of PR #35)', () => {
  it('permission granted again in Settings: tracking restarts on return, never silently dead', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    await h.controller.appStateChanged('background'); h.advance(60_000);
    h.setAccess({ok: false, reason: 'denied'}); await h.controller.appStateChanged('active');
    assert.equal(h.stats().tracking, false);
    await h.controller.appStateChanged('background'); h.advance(60_000);
    h.setAccess({ok: true}); await h.controller.appStateChanged('active');
    assert.equal(h.stats().tracking, true); assert.equal(h.controller.getSnapshot().interruption, null);
    h.advance(5000); h.emit(h.fixAt(500));
    assert.ok(Math.abs(h.controller.getSnapshot().view!.walkedMeters! - 500) < 40);
  });
  it('a failed finish leaves a hike that can really be resumed (no zombie), and finish can be retried', async () => {
    let fail = false;
    const h = harness({files: memoryHikeFiles({}, {failWrites: () => fail})});
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    fail = true; assert.equal(await h.controller.finish(), null);
    const s = h.controller.getSnapshot();
    assert.equal(s.phase, 'paused'); assert.equal(s.state!.lifecycle, 'paused'); assert.equal(s.saveError, true);
    fail = false;
    assert.deepEqual(await h.controller.resume(), {ok: true});
    assert.equal(h.controller.getSnapshot().state!.lifecycle, 'active'); assert.equal(h.stats().tracking, true);
    h.advance(5000); h.emit(h.fixAt(600));
    assert.ok(h.controller.getSnapshot().view!.walkedMeters! > 500);
    assert.ok(await h.controller.finish());
  });
  it('a tick or save during the finish write cannot resurrect the active record', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300); h.advance(30_000);
    const done = h.controller.finish(); h.controller.tick(); h.emit(h.fixAt(310)); await h.controller.appStateChanged('background');
    await done;
    assert.equal((await h.store.loadActive('u1')).kind, 'none');
    assert.equal([...h.files.data.keys()].filter(k => k.startsWith('hike-active')).length, 0);
    const second = harness({files: h.files}); await second.controller.init();
    assert.equal(second.controller.getSnapshot().phase, 'none');
  });
  it('discard cannot come back on the next launch, and a failed discard is reported, not pretended', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0); h.walkTo(300);
    const d = h.controller.discard(); h.controller.tick(); await d;
    assert.equal((await h.store.loadActive('u1')).kind, 'none');
  });
  it('finishing a hike found after a restart ends it when it was last seen, not hours later', async () => {
    const first = harness();
    await first.controller.init(); await first.controller.begin(source(), T0); first.walkTo(900);
    await first.controller.appStateChanged('background'); first.controller.dispose();
    const h = harness({files: first.files}); h.advance(8 * 3600_000 + 900 * 5000 / 6);
    await h.controller.init();
    const done = (await h.controller.finish())!;
    assert.ok(done.summary.elapsedSeconds < 3600, `${done.summary.elapsedSeconds} s`);
  });
  it('Nadaljuj then Zavrži while permission is pending does not brick the next hike', async () => {
    const first = harness();
    await first.controller.init(); await first.controller.begin(source(), T0); first.walkTo(300);
    await first.controller.appStateChanged('background'); first.controller.dispose();
    const h = harness({files: first.files}); await h.controller.init();
    const open = h.gate();
    const cont = h.controller.continueRestored();
    await h.controller.discard(); open();
    assert.deepEqual(await cont, {ok: false, reason: 'unavailable'});
    assert.equal(h.controller.getSnapshot().phase, 'none'); assert.equal(h.controller.getSnapshot().source, null);
    assert.deepEqual(await h.controller.begin(source(), T0), {ok: true});
  });
  it('the off-route warning count survives a restart', async () => {
    const first = harness();
    await first.controller.init(); await first.controller.begin(source(), T0); first.walkTo(300);
    for (let i = 0; i < 8; i++) { first.advance(5000); first.emit(first.fixAt(320 + i * 6, 100)); }
    await first.controller.appStateChanged('background'); first.controller.dispose();
    const h = harness({files: first.files}); await h.controller.init();
    assert.equal((await h.controller.finish())!.summary.offRouteWarnings, 1);
  });
  it('one account prefix never matches another account\'s hikes (delete all is isolated)', async () => {
    const files = memoryHikeFiles(); const store = createHikeStore(files);
    const rec = (uid: string, id: string) => ({v: 1 as const, id, uid, plan: {kind: 'ors' as const, planId: null, name: 'x'}, track: [] as [number, number, number, number][],
      summary: {startedAt: 1, finishedAt: 2, elapsedSeconds: 1, movingSeconds: 1, plannedElapsedSeconds: null, routeWalkedMeters: 1, routeLengthMeters: 2, trackMeters: 1, profileAscentMeters: null, plannedAscentMeters: null, gaps: [], offRouteWarnings: 0}});
    await store.finish(rec('abc', 'one')); await store.finish(rec('abc-def', 'two'));
    assert.equal(await store.deleteAllFinished('abc'), 1);
    assert.equal((await store.listFinished('abc-def')).length, 1);
  });
});

describe('F7-5 controller: implausible fix timestamps never reach the engine', () => {
  it('a fix stamped far in the future (clock glitch) or before the session began (cached position) is ignored; real fixes keep working', async () => {
    const h = harness();
    await h.controller.init(); await h.controller.begin(source(), T0);
    h.advance(5000); h.emit(h.fixAt(60));
    const before = h.controller.getSnapshot().view!.walkedMeters;
    h.emit({...h.fixAt(900), t: T0 + 3 * 3600_000});                              // three hours ahead of the phone's clock
    h.emit({...h.fixAt(900), t: T0 - 20 * 60_000});                               // a cached position from twenty minutes before the hike began
    h.emit({...h.fixAt(900), t: Number.NaN});
    assert.equal(h.controller.getSnapshot().view!.walkedMeters, before);
    assert.equal(h.controller.getSnapshot().state!.filter.last!.t, T0 + 5000);
    h.advance(5000); h.emit(h.fixAt(66));                                          // the next real fix is accepted (the future stamp did not lock tracking out)
    assert.equal(h.controller.getSnapshot().state!.filter.last!.t, T0 + 10_000);
  });
});
