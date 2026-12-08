import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze, parseLog, report } from '../src/spike/analyze';
import type { SpikeEvent } from '../src/spike/log';

const fix = (ts: number, src: 'watch' | 'task', appState: string, launch = 'a', acc = 10): SpikeEvent => ({t: ts, launch, appState, kind: 'fix', src, ts, lat: 46, lon: 15, acc});
test('parseLog skips blank, corrupt and foreign lines', () => {
  const text = [JSON.stringify(fix(1000, 'watch', 'active')), '', '{not json', JSON.stringify({a: 1})].join('\n');
  assert.equal(parseLog(text).length, 1);
});
test('analyze reports counts per app state, intervals, accuracy and gaps with the app state at both ends', () => {
  const events = [fix(0, 'task', 'active', 'a', 5), fix(2000, 'task', 'active', 'a', 10), fix(4000, 'task', 'background', 'a', 20), fix(100_000, 'task', 'background', 'b', 30)];
  const task = analyze(events).sources.find(x => x.src === 'task')!;
  assert.equal(task.fixes, 4);
  assert.deepEqual(task.byAppState, {active: 2, background: 2});
  assert.equal(task.intervalSeconds.median, 2); assert.equal(task.intervalSeconds.max, 96);
  assert.equal(task.gaps.length, 1);
  assert.deepEqual(task.gaps[0], {fromTs: 4000, toTs: 100_000, seconds: 96, appStateAtStart: 'background', appStateAtEnd: 'background', launchChanged: true});
  assert.equal(analyze(events).launches, 2);
});
test('the text report never contains coordinates', () => {
  const text = report([fix(0, 'watch', 'active'), fix(3000, 'watch', 'active'), {t: 5, launch: 'a', appState: 'active', kind: 'mark', note: 'screen locked'}]);
  assert.match(text, /screen locked/);
  assert.doesNotMatch(text, /46|15\.\d/);
});
test('an empty log reports zero fixes without failing', () => assert.match(report([]), /0 fixes/));
