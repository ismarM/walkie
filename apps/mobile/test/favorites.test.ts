import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeFavorites, encodeFavorites } from '../src/favorites';

const ids=['lovrenska-jezera','storzic','ojstrica','piramida'];
test('Phase 1B favorites: first use is empty; restart decoding preserves stable IDs and removes stale/duplicate entries', () => {
  assert.deepEqual(decodeFavorites(null,ids),[]);
  assert.deepEqual(decodeFavorites('{"version":1,"ids":["storzic","removed","storzic","piramida"]}',ids),['storzic','piramida']);
  const raw=encodeFavorites(['piramida','storzic','storzic','not-a-route'],ids);
  assert.equal(raw,'{"version":1,"ids":["storzic","piramida"]}');
  assert.deepEqual(decodeFavorites(raw,ids),['storzic','piramida']);
});
test('Phase 1B favorites: malformed, unsupported and oversized persisted data is rejected, not silently overwritten', () => {
  for (const raw of ['not json','null','[]','{}','{"version":2,"ids":[]}','{"version":1,"ids":[4]}','{"version":1,"ids":"storzic"}',JSON.stringify({version:1,ids:Array(257).fill('storzic')}),' '.repeat(16385)]) {
    assert.throws(()=>decodeFavorites(raw,ids));
  }
});
test('F6C favorites: catalogue ids are accepted after the editorial ones, kept when the catalogue no longer lists them, and junk is dropped', () => {
  const raw = encodeFavorites(['osm-r123', 'storzic', 'osm-r123', 'osm-r99', 'bad id', '../x', 'osm-r', 'osm-rabc'], ids);
  assert.equal(raw, '{"version":1,"ids":["storzic","osm-r123","osm-r99"]}');
  assert.deepEqual(decodeFavorites(raw, ids), ['storzic', 'osm-r123', 'osm-r99']);
  assert.deepEqual(decodeFavorites('{"version":1,"ids":["osm-r5","osm-r5","gone"]}', ids), ['osm-r5']);
});
