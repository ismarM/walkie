import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildNavLine, pointOnLine, type Fix, type HikeSource } from '@walkie/shared';
import { HikeController } from '../src/hike/hike-controller';
import { createHikeStore, memoryHikeFiles } from '../src/hike/hike-store';
import { SESSION_FILE, createBackgroundHub } from '../src/hike/background/background-hub';
import { createBackgroundTracking, type OsLocationTask } from '../src/hike/background/background-tracking';
import type { AccessResult, LocationSource } from '../src/hike/location-source';

// F7-5: randomised action sequences with fault injection against the real controller, hub and store (fake OS and files).
// Deterministic (seeded). After every action the safety invariants must hold: nothing tracks unseen, records stay readable.
const LAT0 = 46.05, LON0 = 14.5, MLAT = 111194.9, MLON = MLAT * Math.cos(LAT0 * Math.PI / 180);
const coords = Array.from({length: 151}, (_, i) => [LON0 + (i * 20) / MLON, LAT0] as [number, number]);
const line = buildNavLine({kind: 'ors', coordinates: coords, lengthMeters: 3000, waypoints: [{alongMeters: 0, label: null, role: 'start', breakMinutes: 0}, {alongMeters: 3000, label: null, role: 'end', breakMinutes: 0}]})!;
const source = (): HikeSource => ({plan: {kind: 'ors', planId: 'p1', name: 'Chaos'}, line, alongs: [0, 3000],
  points: [{walkingSecondsFromPrevious: 0, breakMinutes: 0, label: null}, {walkingSecondsFromPrevious: 2400, breakMinutes: 0, label: null}], plannedElapsedSeconds: 2400, plannedWalkingSeconds: 2400, ascentMeters: null});
const T0 = Date.UTC(2026, 6, 15, 7, 0, 0);
function prng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise<void>(r => setImmediate(r)); };

async function chaos(seed: number, withBackground: boolean) {
  const r = prng(seed);
  let failWrites = false;
  const files = memoryHikeFiles({}, {failWrites: () => failWrites});
  const clock = {now: T0};
  const os = {running: false, failStart: false};
  const task: OsLocationTask = {available: async () => true, running: async () => os.running,
    start: async () => { if (os.failStart) throw new Error('refused'); os.running = true; }, stop: async () => { os.running = false; }};
  let access: AccessResult = {ok: true};
  let fgSubs = 0; let emitFg: ((f: Fix) => void) | null = null;
  let ids = 0, controller!: HikeController, hub!: ReturnType<typeof createBackgroundHub>;
  /** One app process: its own hub (in-memory state) and controller over the phone's files and OS. A process kill discards both. */
  const boot = () => {
    hub = createBackgroundHub({files, now: () => clock.now, stopOs: async () => { os.running = false; }});
    const background = createBackgroundTracking(hub, task);
    const location: LocationSource = {ensureAccess: async () => access, checkAccess: async () => access,
      watch: async onFix => { fgSubs++; emitFg = onFix; let live = true; return {remove() { if (live) { live = false; fgSubs--; emitFg = null; } }}; },
      ...(withBackground ? {background} : {})};
    controller = new HikeController({uid: 'u1', store: createHikeStore(files), location, now: () => clock.now, newId: () => `h${++ids}`,
      keepAwake: {activate() {}, deactivate() {}}, haptics: {warn() {}}});
    return controller;
  };
  const kill = () => { fgSubs = 0; emitFg = null; };                            // the OS reclaims everything the dead process held (except its own location task)
  const rejections: unknown[] = []; const onRej = (e: unknown) => { rejections.push(e); }; process.on('unhandledRejection', onRej);
  try {
    await boot().init();
    let along = 0;
    const fix = (lateral = 0, accuracy = 8): Fix => { const p = pointOnLine(line, along); return {t: clock.now, latitude: p.latitude + lateral / MLAT, longitude: p.longitude, accuracyM: accuracy, speedMps: 1.2}; };
    for (let step = 0; step < 70; step++) {
      const pick = r(); const snap = controller.getSnapshot(); clock.now += 1000 + Math.floor(r() * 9000);
      const label = `seed ${seed} step ${step} phase ${snap.phase} pick ${pick.toFixed(3)}`;
      if (pick < 0.10) await controller.begin(source(), clock.now, {background: r() < 0.6});
      else if (pick < 0.16) await controller.pause();
      else if (pick < 0.22) await controller.resume();
      else if (pick < 0.25) await controller.finish();
      else if (pick < 0.27) await controller.discard();
      else if (pick < 0.29) controller.closeSummary();
      else if (pick < 0.35) await controller.appStateChanged(r() < 0.5 ? 'background' : 'active');
      else if (pick < 0.38) access = r() < 0.5 ? {ok: false, reason: 'blocked'} : {ok: true};
      else if (pick < 0.40) os.failStart = !os.failStart;
      else if (pick < 0.42) failWrites = !failWrites;
      else if (pick < 0.44) os.running = false;                                   // the OS ended the task by itself
      else if (pick < 0.47) { await settle(); kill(); boot(); await controller.init(); }   // the process was killed; a new one starts (no dispose)
      else if (pick < 0.49) { controller.dispose(); await settle(); boot(); await controller.init(); }   // account switch / unmount
      else if (pick < 0.52) controller.tick();
      else if (pick < 0.55) await controller.retryTracking();
      else if (pick < 0.58) await controller.continueRestored();
      else {                                                                       // GPS: foreground or OS delivery, sometimes poor or far away
        along = Math.min(3000, along + 6); const f = fix(r() < 0.1 ? 150 : 0, r() < 0.1 ? 300 : 8);
        const live = emitFg as ((x: Fix) => void) | null;
        if (live) live(f); else if (os.running) await hub.deliver([f]);
      }
      await settle();
      const s = controller.getSnapshot();
      // 1. Nothing tracks when no hike is running.
      if (s.phase !== 'running') {
        assert.equal(s.tracking, false, `${label}: tracking while ${s.phase}`);
        if (s.phase !== 'restorable') { assert.equal(os.running, false, `${label}: OS task running while ${s.phase}`); assert.equal(files.data.has(SESSION_FILE), false, `${label}: marker while ${s.phase}`); }
      }
      // 2. A running hike tracks in exactly one way, and the claim matches reality.
      if (s.phase === 'running' && s.tracking) {
        if (s.trackingMode === 'background') { assert.equal(fgSubs, 0, `${label}: both mechanisms`); assert.ok(files.data.has(SESSION_FILE), `${label}: no marker`); }
        else assert.equal(fgSubs, 1, `${label}: foreground subscriptions ${fgSubs}`);
      }
      assert.ok(fgSubs >= 0 && fgSubs <= 1, `${label}: ${fgSubs} foreground subscriptions`);
      // 3. Stored records stay readable and consistent.
      const store = createHikeStore(files);
      const active = await store.loadActive('u1');
      assert.notEqual(active.kind, 'unreadable', `${label}: unreadable active record`);
      if (s.phase === 'finished') assert.equal(active.kind, 'none', `${label}: active record left after finish`);
      for (const hike of await store.listFinished('u1')) assert.ok(hike.summary.elapsedSeconds >= 0 && Number.isFinite(hike.summary.trackMeters), `${label}: bad finished hike`);
    }
    // Teardown: finishing or discarding whatever is left leaves nothing running and no active record.
    failWrites = false; await controller.discard(); await settle();
    assert.equal(os.running, false); assert.equal(fgSubs, 0); assert.equal(files.data.has(SESSION_FILE), false);
    assert.deepEqual([...files.data.keys()].filter(n => n.startsWith('hike-bgfixes-') || n.startsWith('hike-active-')), [], `seed ${seed}: leftovers`);
    assert.deepEqual(rejections, [], `seed ${seed}: unhandled rejections`);
  } finally { process.off('unhandledRejection', onRej); }
}

describe('F7-5 chaos: random lifecycle, permission, OS and storage faults', () => {
  it('foreground-only build: 60 seeds keep every safety invariant', async () => { for (let seed = 1; seed <= 60; seed++) await chaos(seed, false); });
  it('development background build: 60 seeds keep every safety invariant', async () => { for (let seed = 101; seed <= 160; seed++) await chaos(seed, true); });
});
