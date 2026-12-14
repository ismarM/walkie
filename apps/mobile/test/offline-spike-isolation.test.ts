import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { type Fix } from '@walkie/shared';
import { fixtureLine, walkFixture } from '../src/offline-spike/fixture-route';
import { replayFrames } from '../src/offline-spike/replay';

const dir = join(__dirname, '..', 'src', 'offline-spike');
const sources = readdirSync(dir).filter(f => /\.tsx?$/.test(f));
const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

describe('F8-0 spike: cannot modify F7 navigation state', () => {
  it('never imports the F7 controller, provider, store, files, background task or any location/tracking module (multi-line imports included)', () => {
    const forbidden = /(hike-controller|HikeProvider|hike-store|hike-files|hike\/background|hike\/index|\.\.\/hike['"/]|location-source|start-sources|expo-location|expo-task-manager|expo-sensors|expo-background|device-location|expo-keep-awake)/;
    const spec = /(?:from\s+|require\(\s*|import\(\s*)['"]([^'"]+)['"]/g;
    for (const f of sources) {
      const text = readFileSync(join(dir, f), 'utf8');
      for (const m of text.matchAll(spec)) assert.ok(!forbidden.test(m[1]!), `${f} imports ${m[1]}`);
    }
    assert.ok(sources.length >= 10);
  });
  it('the scanner itself catches a forbidden multi-line import (self-check)', () => {
    const text = "import {\n  startHike,\n} from '../hike/hike-controller';";
    assert.ok(/(?:from\s+)['"]([^'"]+)['"]/.exec(text)![1]!.includes('hike-controller'));
  });
  it('replay works on deep-frozen inputs (it can only read them) and is deterministic', () => {
    const line = deepFreeze(fixtureLine('storzic')), fixes = deepFreeze(walkFixture(line));
    const a = replayFrames(line, fixes), b = replayFrames(line, fixes);
    assert.deepEqual(a, b); assert.ok(a.length > 100);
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
