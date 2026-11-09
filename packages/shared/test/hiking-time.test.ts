import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hikingTimeAdvice } from '../src';

const cases = [
  [70, 'Na voljo: 1 h 10 min. Predvidena hoja: 2 h 10 min. Manjka 1 h 0 min. Izberite krajšo pot ali si zagotovite več časa.'],
  [130, 'Na voljo: 2 h 10 min. Predvidena hoja: 2 h 10 min. Za odmore in morebitne zamude ni časovne rezerve. Izberite krajšo pot ali si zagotovite več časa.'],
  [160, 'Na voljo: 2 h 40 min. Predvidena hoja: 2 h 10 min. Časovna rezerva: 30 min. Upoštevajte še odmore in morebitne zamude.'],
  [null, 'Razpoložljivi čas ni določen. Predvidenemu času hoje dodajte čas za odmore.'],
] as const;
for (const [available, expected] of cases) {
  test(`007 final feedback: factual time advice for ${available ?? 'unspecified'} available minutes versus 130-minute estimate`, () => {
    assert.equal(hikingTimeAdvice(7800, available), expected);
  });
}

test('007 final feedback: display rounding cannot hide a sub-minute deficit or imply equality', () => {
  assert.equal(hikingTimeAdvice(7800.1, 130), 'Na voljo: 2 h 10 min. Predvidena hoja: 2 h 10 min. Manjka manj kot 1 min. Izberite krajšo pot ali si zagotovite več časa.');
  assert.equal(hikingTimeAdvice(7799.9, 130), 'Na voljo: 2 h 10 min. Predvidena hoja: 2 h 10 min. Časovna rezerva: manj kot 1 min. Upoštevajte še odmore in morebitne zamude.');
});
