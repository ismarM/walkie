import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHECKLIST_DISCLAIMER, CHECKLIST_GUIDANCE, CHECKLIST_ITEM_IDS, MAX_PACKING_PLANS, parsePackingMap, prunePackingMap, setPackingEntry,
  type PackingMap} from '../src';

const at = (minute: number) => new Date(Date.UTC(2027, 6, 1, 8, minute)).toISOString();

test('F5R-P1 stored progress parses per plan; damaged entries, unknown items and bad plan IDs are dropped, never fatal', () => {
  assert.deepEqual(parsePackingMap(null), {});
  assert.deepEqual(parsePackingMap('{'), {});
  assert.deepEqual(parsePackingMap('[]'), {});
  const raw = JSON.stringify({
    'plan-a': {items: ['water', 'phone', 'water'], updatedAt: at(1)},
    'plan-b': {items: ['water', 'jetpack'], updatedAt: at(2)},       // unknown rule ID → whole entry dropped
    'bad id!': {items: ['water'], updatedAt: at(3)},
    'plan-c': {items: ['water'], updatedAt: 'yesterday'},
    'plan-d': {items: [], updatedAt: at(4), extra: true},
  });
  assert.deepEqual(parsePackingMap(raw), {'plan-a': {items: ['water', 'phone'], updatedAt: at(1)}});
});
test('F5R-P2 plans never share progress; setting one plan leaves the others untouched; invalid IDs are ignored', () => {
  let map: PackingMap = {};
  map = setPackingEntry(map, 'plan-a', ['water'], new Date(at(1)));
  map = setPackingEntry(map, 'plan-b', ['phone', 'footwear'], new Date(at(2)));
  map = setPackingEntry(map, 'plan-a', ['water', 'shell'], new Date(at(3)));
  assert.deepEqual(map['plan-a']!.items, ['water', 'shell']);
  assert.deepEqual(map['plan-b']!.items, ['phone', 'footwear']);
  assert.equal(setPackingEntry(map, '../etc', ['water'], new Date()), map);
  assert.deepEqual(parsePackingMap(JSON.stringify(map)), map); // round trip
});
test('F5R-P3 storage is bounded: the most recently used plans are kept', () => {
  let map: PackingMap = {};
  for (let i = 0; i < MAX_PACKING_PLANS + 5; i++) map[`plan-${i}`] = {items: ['water'], updatedAt: new Date(Date.UTC(2027, 0, 1, 0, i)).toISOString()};
  const pruned = prunePackingMap(map);
  assert.equal(Object.keys(pruned).length, MAX_PACKING_PLANS);
  assert.ok(!('plan-0' in pruned) && 'plan-204' in pruned);
});
test('F5R-P4 every checklist rule has a stable ID; guidance says the thresholds are conservative guidance, not guarantees', () => {
  assert.equal(new Set(CHECKLIST_ITEM_IDS).size, CHECKLIST_ITEM_IDS.length);
  assert.match(CHECKLIST_GUIDANCE, /smernice, ne zagotovilo varnosti/);
  assert.match(CHECKLIST_DISCLAIMER, /smernice, ne varnostne zahteve ali zagotovilo/);
  assert.match(CHECKLIST_DISCLAIMER, /12 °C/); assert.match(CHECKLIST_DISCLAIMER, /30 %/); assert.match(CHECKLIST_DISCLAIMER, /0,5 L/);
});
