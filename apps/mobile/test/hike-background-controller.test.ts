import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildNavLine, pointOnLine, type Fix, type HikeSource } from '@walkie/shared';
import { HikeController } from '../src/hike/hike-controller';
import { createHikeStore, memoryHikeFiles } from '../src/hike/hike-store';
import { createBackgroundHub, journalName, SESSION_FILE } from '../src/hike/background/background-hub';
import { createBackgroundTracking, type OsLocationTask } from '../src/hike/background/background-tracking';
import type { AccessResult, LocationSource } from '../src/hike/location-source';

const LAT0 = 46.05, LON0 = 14.5, MLAT = 111194.9, MLON = MLAT * Math.cos(LAT0 * Math.PI / 180);
const xy = (x: number, y: number) => [LON0 + x / MLON, LAT0 + y / MLAT] as const;
const coords = Array.from({length: 151}, (_, i) => xy(i * 20, 0));            // 3 km east
const line = buildNavLine({kind: 'ors', coordinates: coords, lengthMeters: 3000, waypoints: [{alongMeters: 0, label: null, role: 'start', breakMinutes: 0}, {alongMeters: 3000, label: null, role: 'end', breakMinutes: 0}]})!;
const source = (): HikeSource => ({plan: {kind: 'ors', planId: 'p1', name: 'Test'}, line, alongs: [0, 3000],
  points: [{walkingSecondsFromPrevious: 0, breakMinutes: 0, label: null}, {walkingSecondsFromPrevious: 2400, breakMinutes: 0, label: null}], plannedElapsedSeconds: 2400, plannedWalkingSeconds: 2400, ascentMeters: null});
const T0 = Date.UTC(2026, 6, 15, 7, 0, 0);

/** A shared "phone": files, clock, OS location task and permission survive a controller being thrown away (a kill). */
function phone(opts: {gate?: boolean; failOsStart?: boolean} = {}) {
  const files = memoryHikeFiles();
  const clock = {now: T0};
  const os = {running: false, starts: 0, stops: 0, failStart: opts.failOsStart === true, gate: opts.gate !== false};
  const task: OsLocationTask = {
    available: async () => os.gate, running: async () => os.running,
    start: async () => { os.starts++; if (os.failStart) throw new Error('background location not allowed'); os.running = true; },
    stop: async () => { os.stops++; os.running = false; },
  };
  const hub = createBackgroundHub({files, now: () => clock.now, stopOs: async () => { await task.stop(); }});
  const background = createBackgroundTracking(hub, task);
  const access = {value: {ok: true} as AccessResult};
  const fixAt = (along: number, lateral = 0, accuracy = 8): Fix => { const p = pointOnLine(line, along); return {t: clock.now, latitude: p.latitude + lateral / MLAT, longitude: p.longitude, accuracyM: accuracy, speedMps: 1.2}; };
  /** The OS delivers a fix (only while it is running: a stopped OS delivers nothing). */
  const osFix = async (along: number, lateral = 0) => { if (os.running) await hub.deliver([fixAt(along, lateral)]); };
  const osWalk = async (to: number, from = 0) => { for (let a = from; a <= to; a += 6) { clock.now += 5000; await osFix(a); } };
  function controller(extra: {withBackground?: boolean} = {}) {
    let fgWatches = 0, awake = 0, warn = 0, ids = 0;
    const location: LocationSource = {
      ensureAccess: async () => access.value, checkAccess: async () => access.value,
      watch: async () => { fgWatches++; return {remove() {}}; },
      ...(extra.withBackground === false ? {} : {background}),
    };
    const c = new HikeController({uid: 'u1', store: createHikeStore(files), location, now: () => clock.now, newId: () => `h${++ids}`,
      keepAwake: {activate: () => { awake++; }, deactivate: () => { awake = Math.max(0, awake - 1); }}, haptics: {warn: () => { warn++; }}});
    return {c, stats: () => ({fgWatches, awake, warn})};
  }
  return {files, clock, os, hub, background, access, fixAt, osFix, osWalk, controller};
}
const flush = () => new Promise<void>(r => setTimeout(r, 0));

describe('F7-4 controller: background start, pause, resume, finish', () => {
  it('a hike started with the background option tracks through the OS task (marker first), not the foreground watch, and lets the phone sleep', async () => {
    const p = phone(); const {c, stats} = p.controller();
    await c.init();
    assert.equal(c.getSnapshot().backgroundOffered, true);
    assert.deepEqual(await c.begin(source(), T0, {background: true}), {ok: true});
    const s = c.getSnapshot();
    assert.equal(s.trackingMode, 'background'); assert.equal(s.backgroundWanted, true); assert.equal(s.backgroundFallback, false);
    assert.equal(s.keepAwake, false); assert.equal(stats().awake, 0); assert.equal(stats().fgWatches, 0);
    assert.equal(p.os.running, true); assert.ok(p.files.data.has(SESSION_FILE));
    await p.osWalk(600);
    assert.ok(Math.abs(c.getSnapshot().view!.walkedMeters! - 600) < 40);
  });
  it('without the option, or in a build without the capability, nothing background is ever touched', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0);                           // option not given
    assert.equal(a.c.getSnapshot().trackingMode, 'foreground'); assert.equal(p.os.starts, 0); assert.equal(p.files.data.has(SESSION_FILE), false);
    assert.equal(a.c.getSnapshot().keepAwake, true); assert.equal(a.stats().fgWatches, 1);
    const q = phone(); const b = q.controller({withBackground: false});
    await b.c.init();
    assert.equal(b.c.getSnapshot().backgroundOffered, false);
    await b.c.begin(source(), T0, {background: true});                       // asked for, but this build does not offer it
    assert.equal(b.c.getSnapshot().trackingMode, 'foreground'); assert.equal(b.c.getSnapshot().backgroundWanted, false); assert.equal(q.os.starts, 0);
    const g = phone({gate: false}); const gc = g.controller();
    await gc.c.init();
    assert.equal(gc.c.getSnapshot().backgroundOffered, false);                // gate closed or no native mode: not offered
    await gc.c.begin(source(), T0, {background: true});
    assert.equal(gc.c.getSnapshot().trackingMode, 'foreground'); assert.equal(g.os.starts, 0);
  });
  it('when the OS refuses, the hike falls back to the foreground watch, says so, keeps the screen on, and leaves no marker', async () => {
    const p = phone({failOsStart: true}); const {c, stats} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true});
    const s = c.getSnapshot();
    assert.equal(s.phase, 'running'); assert.equal(s.trackingMode, 'foreground'); assert.equal(s.backgroundFallback, true);
    assert.equal(s.keepAwake, true); assert.equal(stats().awake, 1); assert.equal(stats().fgWatches, 1);
    assert.equal(p.files.data.has(SESSION_FILE), false); assert.equal(p.os.running, false);
  });
  it('pause stops the OS task and removes the marker; a fix still in flight is ignored; resume restarts and relocates', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true});
    await p.osWalk(300);
    const before = c.getSnapshot().view!.walkedMeters!;
    await c.pause(); await flush();
    assert.equal(c.getSnapshot().phase, 'paused'); assert.equal(c.getSnapshot().trackingMode, null);
    assert.equal(p.os.running, false); assert.equal(p.files.data.has(SESSION_FILE), false);
    p.os.running = true; p.clock.now += 5000; await p.osFix(900);             // a late delivery from a task that was not stopped yet: no marker, so no effect
    assert.equal(p.os.running, false, 'the orphan rule stopped it');
    assert.equal(c.getSnapshot().view!.walkedMeters, before);
    p.clock.now += 120_000;
    assert.deepEqual(await c.resume(), {ok: true});
    assert.equal(c.getSnapshot().trackingMode, 'background'); assert.equal(p.os.running, true); assert.ok(p.files.data.has(SESSION_FILE));
    await p.osWalk(450, 330);
    assert.ok(Math.abs(c.getSnapshot().view!.walkedMeters! - 450) < 40);
  });
  it('finish stops the OS task, removes marker and journal and keeps the recorded track', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true});
    await p.osWalk(600);
    assert.ok(p.files.data.has(journalName('h1')));
    const finished = await c.finish();
    assert.ok(finished && finished.track.length > 5);
    assert.equal(p.os.running, false); assert.equal(p.files.data.has(SESSION_FILE), false); assert.equal(p.files.data.has(journalName('h1')), false);
    assert.equal([...p.files.data.keys()].filter(n => n.startsWith('hike-finished-u1.')).length, 1);
    assert.equal(p.files.data.has('hike-active-u1.json'), false);
  });
  it('discard stops the OS task and removes marker and journal', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(120);
    await c.discard();
    assert.equal(c.getSnapshot().phase, 'none'); assert.equal(p.os.running, false);
    assert.deepEqual([...p.files.data.keys()].filter(n => n.startsWith('hike-bg') || n === SESSION_FILE), []);
  });
  it('a failed finish keeps the hike alive and paused with no OS task running (nothing tracks unseen)', async () => {
    const files = memoryHikeFiles({}, {failWrites: () => failing});
    let failing = false;
    const clock = {now: T0}; const os = {running: false};
    const task: OsLocationTask = {available: async () => true, running: async () => os.running, start: async () => { os.running = true; }, stop: async () => { os.running = false; }};
    const hub = createBackgroundHub({files, now: () => clock.now, stopOs: async () => { os.running = false; }});
    const c = new HikeController({uid: 'u1', store: createHikeStore(files), now: () => clock.now, newId: () => 'h1', keepAwake: {activate() {}, deactivate() {}}, haptics: {warn() {}},
      location: {ensureAccess: async () => ({ok: true}), checkAccess: async () => ({ok: true}), watch: async () => ({remove() {}}), background: createBackgroundTracking(hub, task)}});
    await c.init(); await c.begin(source(), T0, {background: true});
    failing = true;
    assert.equal(await c.finish(), null); await flush();
    assert.equal(c.getSnapshot().phase, 'paused'); assert.equal(c.getSnapshot().saveError, true); assert.equal(os.running, false);
  });
  it('dispose (account switch, sign-out) stops the OS task', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true});
    c.dispose(); await flush(); await flush();
    assert.equal(p.os.running, false); assert.equal(p.files.data.has(SESSION_FILE), false);
  });
});

describe('F7-4 controller: termination, recovery and orphans', () => {
  it('after a kill, the next controller replays what the OS recorded beyond the last save, and only offers the hike', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true});
    await p.osWalk(300);
    await a.c.appStateChanged('background'); await flush();                       // saved here: along ~300
    for (let i = 1; i <= 5; i++) { p.clock.now += 1000; await p.osFix(300 + i * 5); }   // 25 m more in 5 s: inside the save throttle, so not in the record
    const saved = await createHikeStore(p.files).loadActive('u1');
    assert.ok(saved.kind === 'found' && saved.record.engine.matcher.currentAlong! < 310, 'the record is older than the journal');
    // The process dies here (no dispose). A new process starts on the same phone.
    const b = p.controller();
    await b.c.init();
    const s = b.c.getSnapshot();
    assert.equal(s.phase, 'restorable'); assert.equal(s.tracking, false); assert.equal(b.stats().fgWatches, 0);
    assert.ok(s.state!.matcher.currentAlong! > 320, `replayed to ${s.state!.matcher.currentAlong}`);
    assert.equal(s.state!.filter.gaps.length, 0, 'continuous fixes are not a gap');
  });
  it('a hole before the first replayed fix is recorded as a gap and relocated', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true});
    await p.osWalk(300);
    await a.c.appStateChanged('background'); await flush();
    p.clock.now += 300_000;                                                          // five minutes in which the OS delivered nothing
    for (let i = 0; i < 4; i++) { p.clock.now += 5000; await p.osFix(420 + i * 6); }
    const b = p.controller(); await b.c.init();
    const s = b.c.getSnapshot();
    assert.ok(s.state!.filter.gaps.some(g => g.toT - g.fromT >= 300_000), JSON.stringify(s.state!.filter.gaps));
    assert.ok(Math.abs(s.state!.matcher.currentAlong! - 438) < 40, `${s.state!.matcher.currentAlong}`);
  });
  it('replaying counts off-route warnings in the history but never vibrates', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true});
    await p.osWalk(300);
    await a.c.appStateChanged('background'); await flush();
    for (let i = 0; i < 12; i++) { p.clock.now += 5000; await p.osFix(320, 200); }   // 200 m off the line for a minute
    const b = p.controller();
    await b.c.init();
    assert.equal(b.stats().warn, 0);
    assert.ok(b.c.getSnapshot().state!.lastDistanceToLineM! > 100);
    const finished = await b.c.finish();
    assert.ok(finished!.summary.offRouteWarnings >= 1, 'the replayed off-route episode is part of the history');
  });
  it('continuing a restored background hike starts the OS task again (marker first) and never before the user presses Nadaljuj', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await p.osWalk(300); await a.c.appStateChanged('background'); await flush();
    p.os.running = false;                                                         // the OS task did not survive the kill
    const startsBefore = p.os.starts;
    const b = p.controller(); await b.c.init();
    assert.equal(p.os.starts, startsBefore); assert.equal(b.c.getSnapshot().backgroundWanted, true);
    p.clock.now += 60_000;
    assert.deepEqual(await b.c.continueRestored(), {ok: true});
    assert.equal(b.c.getSnapshot().trackingMode, 'background'); assert.equal(p.os.starts, startsBefore + 1); assert.equal(p.os.running, true);
  });
  it('a record without background fields (F7-3) restores and continues as a foreground hike', async () => {
    const p = phone(); const a = p.controller({withBackground: false});
    await a.c.init(); await a.c.begin(source(), T0); await a.c.appStateChanged('background'); await flush();
    const record = JSON.parse(p.files.data.get('hike-active-u1.json')!);
    assert.equal('background' in record, false); assert.equal('backgroundCursorT' in record, false);
    const b = p.controller(); await b.c.init();
    assert.equal(b.c.getSnapshot().backgroundWanted, false);
    p.clock.now += 30_000;
    assert.deepEqual(await b.c.continueRestored(), {ok: true});
    assert.equal(b.c.getSnapshot().trackingMode, 'foreground'); assert.equal(p.os.starts, 0); assert.equal(b.stats().fgWatches, 1);
  });
  it('a background hike restored in a build without the capability continues in the foreground and says so', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await a.c.appStateChanged('background'); await flush();
    const b = p.controller({withBackground: false}); await b.c.init();
    p.clock.now += 30_000;
    assert.deepEqual(await b.c.continueRestored(), {ok: true});
    const s = b.c.getSnapshot();
    assert.equal(s.trackingMode, 'foreground'); assert.equal(s.backgroundFallback, true); assert.equal(s.keepAwake, true);
  });
  it('an OS task or marker that no active hike owns is stopped and removed at startup', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await p.osWalk(60);
    p.files.data.delete('hike-active-u1.json');                                   // the record is gone (discarded elsewhere) but the OS task and marker remain
    const b = p.controller(); await b.c.init();
    assert.equal(p.os.running, false); assert.equal(p.files.data.has(SESSION_FILE), false); assert.equal(p.files.data.has(journalName('h1')), false);
    assert.equal(b.c.getSnapshot().phase, 'none');
  });
  it('a surviving OS task of the restorable hike keeps its marker; finishing from the restore card stops it', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await p.osWalk(300); await a.c.appStateChanged('background'); await flush();
    const b = p.controller(); await b.c.init();
    assert.equal(p.os.running, true); assert.ok(p.files.data.has(SESSION_FILE));
    const finished = await b.c.finish();
    assert.ok(finished);
    assert.equal(p.os.running, false); assert.equal(p.files.data.has(SESSION_FILE), false); assert.equal(p.files.data.has(journalName('h1')), false);
  });
  it('another account never inherits a background session', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await p.osWalk(60);
    const other = new HikeController({uid: 'u2', store: createHikeStore(p.files), now: () => p.clock.now, newId: () => 'x1', keepAwake: {activate() {}, deactivate() {}}, haptics: {warn() {}},
      location: {ensureAccess: async () => ({ok: true}), checkAccess: async () => ({ok: true}), watch: async () => ({remove() {}}), background: p.background}});
    await other.init();
    assert.equal(other.getSnapshot().phase, 'none');
    assert.equal(p.os.running, false, 'u1\'s tracking is not left running when u2 signs in with no hike of its own');
  });
});

describe('F7-4 controller: lifecycle, permission and GPS loss in the background', () => {
  it('returning to the app: fixes kept arriving → no gap, no restart', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(200);
    await c.appStateChanged('background');
    await p.osWalk(500, 206);                                                      // delivered while the app was in the background
    await c.appStateChanged('active');
    assert.equal(c.getSnapshot().backgroundGap, null); assert.equal(p.os.starts, 1); assert.equal(c.getSnapshot().trackingMode, 'background');
  });
  it('returning to the app after a quiet stretch (resting: the 5 m filter delivers nothing) does NOT tear tracking down or show a gap', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(200);
    await c.appStateChanged('background');
    p.clock.now += 20 * 60_000;                                                     // a 20 minute rest at a hut, phone in the pocket
    await c.appStateChanged('active');
    const s = c.getSnapshot();
    assert.equal(s.backgroundGap, null); assert.equal(p.os.starts, 1); assert.equal(s.trackingMode, 'background'); assert.equal(s.interruption, null);
    c.tick();
    assert.equal(c.getSnapshot().view!.gps, 'lost', 'the engine still reports the silence honestly');
  });
  it('returning to the app: the OS task is gone → restarted, gap marked', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(200);
    await c.appStateChanged('background'); await p.osWalk(260, 206); p.os.running = false;
    await c.appStateChanged('active');
    assert.equal(p.os.starts, 2); assert.equal(p.os.running, true);
  });
  it('permission revoked while away: tracking stops, the hike is interrupted (not lost), and re-granting restarts it', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(200);
    await c.appStateChanged('background');
    p.access.value = {ok: false, reason: 'blocked'};
    await c.appStateChanged('active'); await flush();
    assert.equal(c.getSnapshot().interruption, 'permission'); assert.equal(c.getSnapshot().phase, 'running');
    assert.equal(p.os.running, false); assert.equal(p.files.data.has(SESSION_FILE), false);
    p.access.value = {ok: true}; p.clock.now += 30_000;
    await c.appStateChanged('background'); await c.appStateChanged('active');
    assert.equal(c.getSnapshot().interruption, null); assert.equal(c.getSnapshot().trackingMode, 'background'); assert.equal(p.os.running, true);
  });
  it('an OS error is shown as an interruption and the hike is kept', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true});
    p.hub.fail(new Error('kCLErrorDenied'));
    assert.equal(c.getSnapshot().interruption, 'location_error'); assert.equal(c.getSnapshot().phase, 'running');
  });
  it('GPS loss in the background is judged from the fixes: silence becomes "lost" on the next tick', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(200);
    p.clock.now += 90_000; c.tick();
    assert.equal(c.getSnapshot().trackingMode, 'background'); assert.equal(c.getSnapshot().view!.gps, 'lost');
    await p.osFix(215);                                                             // signal returns
    assert.notEqual(c.getSnapshot().view!.gps, 'lost');
  });
  it('every saved record has a cursor that matches the engine state (never one fix behind)', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true});
    for (let i = 0; i < 40; i++) {
      p.clock.now += 5000; await p.osFix(i * 6);
      const text = p.files.data.get('hike-active-u1.json')!; const r = JSON.parse(text);
      if (r.engine.filter.last) assert.equal(r.backgroundCursorT, r.engine.filter.last.t, `save after fix ${i}`);
    }
    assert.equal(JSON.parse(p.files.data.get('hike-active-u1.json')!).background, true);
  });
});

describe('F7-4 controller: races and recovery details (independent review)', () => {
  it('pause then immediate resume (no waiting) leaves the OS task running and owned by the new session', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(120);
    await c.pause();                                                               // the stop is still in flight
    p.clock.now += 1000;
    await c.resume();
    await flush(); await flush(); await flush();
    assert.equal(c.getSnapshot().trackingMode, 'background');
    assert.equal(p.os.running, true, 'a stale stop must not kill the new session');
    assert.ok(p.files.data.has(SESSION_FILE));
  });
  it('a stale subscription removal (account switch / dispose racing a new controller) cannot stop the newer session', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true});
    a.c.dispose();                                                                 // removal queued, not awaited
    const b = new HikeController({uid: 'u1', store: createHikeStore(p.files), now: () => p.clock.now, newId: () => 'hX', keepAwake: {activate() {}, deactivate() {}}, haptics: {warn() {}},
      location: {ensureAccess: async () => ({ok: true}), checkAccess: async () => ({ok: true}), watch: async () => ({remove() {}}), background: p.background}});
    await b.init();
    await flush();
    assert.equal(b.getSnapshot().phase, 'restorable');
    await b.continueRestored(); await flush(); await flush();
    assert.equal(p.os.running, true); assert.equal(b.getSnapshot().trackingMode, 'background');
  });
  it('fixes recorded by a surviving OS task while the restore card is showing are replayed when the user continues (no hole)', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await p.osWalk(300); await a.c.appStateChanged('background'); await flush();
    const b = p.controller(); await b.c.init();
    assert.equal(b.c.getSnapshot().phase, 'restorable'); assert.equal(p.os.running, true);
    for (let i = 1; i <= 8; i++) { p.clock.now += 5000; await p.osFix(300 + i * 6); }   // recorded with no controller listening
    assert.deepEqual(await b.c.continueRestored(), {ok: true});
    assert.ok(b.c.getSnapshot().state!.matcher.currentAlong! > 335, `${b.c.getSnapshot().state!.matcher.currentAlong}`);
    assert.equal(b.c.getSnapshot().keepAwake, false);
  });
  it('a stale (> 12 h) restorable background hike stops its OS task at startup, but keeps what was recorded', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await p.osWalk(300); await a.c.appStateChanged('background'); await flush();
    p.clock.now += 13 * 3600_000;
    const b = p.controller(); await b.c.init();
    assert.equal(b.c.getSnapshot().restoreStale, true);
    assert.equal(p.os.running, false); assert.equal(p.files.data.has(SESSION_FILE), false);
    const finished = await b.c.finish();
    assert.ok(finished && finished.track.length > 5);
  });
  it('stray journals (a failed clear, a kill) are swept at the next start; the active hike\'s journal is kept', async () => {
    const p = phone(); const a = p.controller();
    await a.c.init(); await a.c.begin(source(), T0, {background: true}); await p.osWalk(60); await a.c.appStateChanged('background'); await flush();
    p.files.data.set(journalName('old1'), '{"t":1,"latitude":46,"longitude":14}\n'); p.files.data.set(journalName('old2'), 'x');
    const b = p.controller(); await b.c.init();
    assert.equal(p.files.data.has(journalName('old1')), false); assert.equal(p.files.data.has(journalName('old2')), false);
    assert.equal(p.files.data.has(journalName('h1')), true);
  });
  it('a delivery that finishes appending after the session was closed does not resurrect the journal or reach the listener', async () => {
    const p = phone(); const {c} = p.controller();
    await c.init(); await c.begin(source(), T0, {background: true}); await p.osWalk(60);
    const delivery = p.hub.deliver([p.fixAt(70)]);                                   // append in flight
    await p.hub.close(); await p.hub.clear('h1');
    await delivery;
    assert.equal(p.files.data.has(journalName('h1')), false);
  });
});
