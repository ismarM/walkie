import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Fix } from '@walkie/shared';
import { MAX_JOURNAL_FIXES, SESSION_FILE, createBackgroundHub, journalName, parseJournal, parseSession } from '../src/hike/background/background-hub';
import { isBackgroundGateOpen } from '../src/hike/background/background-gate';
import { memoryHikeFiles } from '../src/hike/hike-store';

const fix = (t: number, lat = 46.05, lon = 14.5): Fix => ({t, latitude: lat, longitude: lon, accuracyM: 8, speedMps: 1.1});
function make(initial: Record<string, string> = {}, options: {failAppend?: boolean} = {}) {
  const base = memoryHikeFiles(initial);
  const files = {...base, append: async (name: string, text: string) => { if (options.failAppend) throw new Error('disk full'); await base.append(name, text); }};
  let stops = 0;
  const hub = createBackgroundHub({files, now: () => 5_000, stopOs: async () => { stops++; }});
  return {hub, files, data: base.data, stops: () => stops};
}

describe('F7-4/F7-6 JS gate', () => {
  it('is open only for the exact flag "1"', () => {
    assert.equal(isBackgroundGateOpen('1'), true);
    assert.equal(isBackgroundGateOpen(undefined), false);
    for (const flag of ['0', 'true', '', ' 1', 'yes']) assert.equal(isBackgroundGateOpen(flag), false, flag);
  });
  it('reads EXPO_PUBLIC_F7_BACKGROUND (and no other variable) by default', () => {
    const before = {a: process.env.EXPO_PUBLIC_F7_BACKGROUND, b: process.env.WALKIE_F7_BACKGROUND};
    try {
      delete process.env.EXPO_PUBLIC_F7_BACKGROUND; process.env.WALKIE_F7_BACKGROUND = '1';
      assert.equal(isBackgroundGateOpen(), false);
      process.env.EXPO_PUBLIC_F7_BACKGROUND = '1';
      assert.equal(isBackgroundGateOpen(), true);
    } finally { for (const [k, v] of [['EXPO_PUBLIC_F7_BACKGROUND', before.a], ['WALKIE_F7_BACKGROUND', before.b]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
  });
});

describe('F7-4 hub: session marker and journal', () => {
  it('an orphan task (no marker) records nothing, notifies nobody and stops the OS tracking', async () => {
    const t = make();
    let got = 0; t.hub.setListener({onFixes: () => { got++; }, onError: () => {}});
    await t.hub.deliver([fix(1000)]);
    assert.equal(t.stops(), 1); assert.equal(got, 0); assert.equal(t.data.size, 0);
  });
  it('with a marker: journals first, then notifies the live listener', async () => {
    const t = make();
    await t.hub.open({uid: 'u1', hikeId: 'h1'});
    const seen: number[][] = [];
    t.hub.setListener({onFixes: f => seen.push(f.map(x => x.t)), onError: () => {}});
    await t.hub.deliver([fix(1000), fix(2000)]);
    assert.deepEqual(seen, [[1000, 2000]]);
    assert.equal(t.stops(), 0);
    assert.deepEqual((await t.hub.recovered('h1', 0)).map(f => f.t), [1000, 2000]);
    assert.deepEqual((await t.hub.recovered('h1', 1000)).map(f => f.t), [2000]);
  });
  it('a headless relaunch (fresh hub, only files) still journals for the marked hike', async () => {
    const first = make();
    await first.hub.open({uid: 'u1', hikeId: 'h1'});
    const headless = make({[SESSION_FILE]: first.data.get(SESSION_FILE)!});
    await headless.hub.deliver([fix(3000)]);
    assert.equal(headless.stops(), 0);
    assert.deepEqual((await headless.hub.recovered('h1', 0)).map(f => f.t), [3000]);
  });
  it('close() makes late deliveries no-ops (and stops an OS task that is still running)', async () => {
    const t = make();
    await t.hub.open({uid: 'u1', hikeId: 'h1'});
    let got = 0; t.hub.setListener({onFixes: () => { got++; }, onError: () => {}});
    await t.hub.close();
    assert.equal(t.data.has(SESSION_FILE), false);
    await t.hub.deliver([fix(1000)]);
    assert.equal(got, 0); assert.equal(t.stops(), 1); assert.deepEqual(await t.hub.recovered('h1', 0), []);
  });
  it('a full disk never stops live tracking: the listener still gets the fixes', async () => {
    const t = make({}, {failAppend: true});
    await t.hub.open({uid: 'u1', hikeId: 'h1'});
    const seen: number[] = [];
    t.hub.setListener({onFixes: f => seen.push(...f.map(x => x.t)), onError: () => {}});
    await t.hub.deliver([fix(1000)]);
    assert.deepEqual(seen, [1000]);
  });
  it('starting another hike removes the previous hike\'s journal', async () => {
    const t = make();
    await t.hub.open({uid: 'u1', hikeId: 'h1'});
    await t.hub.deliver([fix(1000)]);
    assert.ok(t.data.has(journalName('h1')));
    await t.hub.open({uid: 'u1', hikeId: 'h2'});
    assert.equal(t.data.has(journalName('h1')), false);
  });
  it('errors from the OS are forwarded to the listener', async () => {
    const t = make(); let err: unknown = null;
    t.hub.setListener({onFixes: () => {}, onError: e => { err = e; }});
    t.hub.fail(new Error('boom'));
    assert.equal((err as Error).message, 'boom');
  });
  it('rejects unsafe hike ids (no path tricks in file names)', async () => {
    const t = make();
    await assert.rejects(t.hub.open({uid: 'u', hikeId: '../x'}));
    assert.throws(() => journalName('a/b'));
  });
});

describe('F7-4 journal and marker parsing are tolerant', () => {
  const line = (f: Partial<Fix> | Record<string, unknown>) => JSON.stringify(f) + '\n';
  it('skips torn, foreign, non-finite and out-of-range lines; orders, de-duplicates and filters by cursor', () => {
    const text = line(fix(3000)) + line(fix(1000)) + '{"t":2000,"latitude":46.1,"long' + '\n' + line({t: 'x', latitude: 1, longitude: 1}) + line(fix(1000))
      + line({t: 4000, latitude: 99, longitude: 14}) + line({t: 5000, latitude: 46, longitude: 200}) + line({t: 6000, latitude: null, longitude: 14}) + '\n' + line(fix(7000));
    assert.deepEqual(parseJournal(text, 0).map(f => f.t), [1000, 3000, 7000]);
    assert.deepEqual(parseJournal(text, 3000).map(f => f.t), [7000]);
    assert.deepEqual(parseJournal(null, 0), []); assert.deepEqual(parseJournal('', 0), []);
  });
  it('keeps at most the newest MAX_JOURNAL_FIXES fixes', () => {
    const text = Array.from({length: MAX_JOURNAL_FIXES + 5}, (_, i) => line(fix(1000 + i))).join('');
    const got = parseJournal(text, 0);
    assert.equal(got.length, MAX_JOURNAL_FIXES); assert.equal(got[got.length - 1]!.t, 1000 + MAX_JOURNAL_FIXES + 4);
  });
  it('rejects a damaged session marker', () => {
    assert.equal(parseSession(null), null); assert.equal(parseSession('nope'), null); assert.equal(parseSession('{"v":2}'), null);
    assert.equal(parseSession(JSON.stringify({v: 1, uid: 'u', hikeId: '../x', startedAt: 1})), null);
    assert.deepEqual(parseSession(JSON.stringify({v: 1, uid: 'u', hikeId: 'h1', startedAt: 1})), {v: 1, uid: 'u', hikeId: 'h1', startedAt: 1});
  });
});

describe('F7-4 tracking lifecycle: stale removals', () => {
  it('a late remove() of an older session cannot close the marker or stop the OS task of a newer session', async () => {
    const { createBackgroundTracking } = await import('../src/hike/background/background-tracking');
    const t = make(); let running = false, stops = 0;
    const tracking = createBackgroundTracking(t.hub, {available: async () => true, running: async () => running, start: async () => { running = true; }, stop: async () => { stops++; running = false; }});
    const first = await tracking.start({uid: 'u1', hikeId: 'h1'}, () => {}, () => {});
    const second = await tracking.start({uid: 'u1', hikeId: 'h1'}, () => {}, () => {});
    await first.remove();
    assert.equal(running, true); assert.equal(stops, 0); assert.ok(t.data.has(SESSION_FILE));
    await second.remove();
    assert.equal(running, false); assert.equal(t.data.has(SESSION_FILE), false);
  });
  it('sweep removes every journal except the kept one', async () => {
    const t = make({[journalName('a')]: '1', [journalName('b')]: '2', 'hike-active-u1.json': '{}'});
    await t.hub.sweep('a');
    assert.deepEqual([...t.data.keys()].sort(), [journalName('a'), 'hike-active-u1.json'].sort());
    await t.hub.sweep(null);
    assert.deepEqual([...t.data.keys()], ['hike-active-u1.json']);
  });
});
