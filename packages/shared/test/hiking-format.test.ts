import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber } from '../src';

test('007 device feedback: distance has exactly one Slovenian decimal in kilometers', () => {
  assert.equal(formatHikingDistance(5200), '5,2 km');
  assert.equal(formatHikingDistance(9876.543210987), '9,9 km');
  assert.equal(formatHikingDistance(1000), '1,0 km');
  assert.equal(formatHikingDistance(0), '0,0 km');
});

test('007 device feedback: durations round to minutes and carry into hours correctly', () => {
  for (const [seconds, expected] of [[0, '0 min'], [29, '0 min'], [30, '1 min'], [3599.999999, '1 h 0 min'],
    [3600, '1 h 0 min'], [6789.1234567, '1 h 53 min'], [7200, '2 h 0 min'], [86399, '24 h 0 min']] as const) {
    assert.equal(formatHikingDuration(seconds), expected);
  }
});

test('007 device feedback: meters, forecasts and coordinates have bounded Slovenian precision', () => {
  assert.equal(formatSlovenianNumber(1234.56789), '1.235');
  assert.equal(formatSlovenianNumber(8.123456789, 1), '8,1');
  assert.equal(formatSlovenianNumber(-5.6789, 1), '−5,7');
  assert.equal(formatSlovenianNumber(30.123456789), '30');
  assert.equal(formatSlovenianNumber(46.123456789, 4), '46,1235');
});
