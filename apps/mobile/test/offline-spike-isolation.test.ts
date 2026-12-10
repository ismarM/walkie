import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { initialHike, stepHike, type Fix } from '@walkie/shared';
import { fixtureLine, walkFixture } from '../src/offline-spike/fixture-route';
import { replayFrames } from '../src/offline-spike/replay';

const dir = join(__dirname, '..', 'src', 'offline-spike');
const sources = readdirSync(dir).filter(f => /\.tsx?$/.test(f));
const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

describe('F8-0 spike: cannot modify F7 navigation state', () => {
  it('never imports the F7 controller, provider, store, files, background task or any location/tracking module', () => {
    const forbidden = /(hike-controller|HikeProvider|hike-store|hike-files|hike\/background|location-source|start-sources|expo-location|expo-task-manager|device-location|expo-keep-awake)/;
    for (const f of sources) {
      const imports = readFileSync(join(dir, f), 'utf8').split('\n').filter(l => /^\s*(import|export)\s.*from\s|require\(/.test(l));
      for (const l of imports) assert.ok(!forbidden.test(l), `${f}: ${l}`);
    }
  });
  it('replay works on deep-frozen inputs (it can only read them) and is deterministic', () => {
    const line = deepFreeze(fixtureLine('storzic')), fixes = deepFreeze(walkFixture(line));
    const a = replayFrames(line, fixes), b = replayFrames(line, fixes);
    assert.deepEqual(a, b); assert.ok(a.length > 100);
  });
  it('replay does not touch an independent F7 engine state that the caller holds', () => {
    const line = fixtureLine('storzic'), fixes = walkFixture(line);
    let live = initialHike(); const r = stepHike(line, live, {type: 'start', t: fixes[0]!.t - 1}); live = r.state;
    const snapshot = JSON.stringify(live);
    replayFrames(line, fixes);
    assert.equal(JSON.stringify(live), snapshot);
  });
  it('the replayed route is followed: along grows monotonically to the end and the marker stays near the line', () => {
    const line = fixtureLine('storzic'), frames = replayFrames(line, walkFixture(line)), alongs = frames.map(f => f.alongMeters).filter((v): v is number => v !== null);
    assert.ok(alongs.length > frames.length * 0.9);
    for (let i = 1; i < alongs.length; i++) assert.ok(alongs[i]! >= alongs[i - 1]! - 15, `regression at ${i}`);
    assert.ok(alongs.at(-1)! > line.lengthMeters * 0.95);
    assert.ok(frames.every(f => f.offRoute !== 'off'));
  });
  it('fixtures use the real verified trail and a seeded walker (same fixes every run)', () => {
    const line = fixtureLine('storzic'); const a: Fix[] = walkFixture(line), b: Fix[] = walkFixture(line);
    assert.deepEqual(a, b); assert.equal(line.kind, 'catalogue-trail'); assert.ok(line.lengthMeters > 3000);
  });
});
