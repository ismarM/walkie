import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeRoutes } from '@walkie/shared';
import { CatalogueError, createCatalogueService } from '../src/catalogue/service';

const service = createCatalogueService();
const signal = () => new AbortController().signal;
test('catalogue domain: list/details preserve the authoritative records and unavailable facts', () => {
  assert.equal(service.listRoutes(signal()), homeRoutes);
  for (const route of homeRoutes) {
    const details = service.getRouteDetails(route.id, signal());
    assert.equal(details.route, route);
    assert.deepEqual(details.geometry, {reason: 'not-sourced'});
    assert.deepEqual(details.waypoints, {reason: 'not-sourced'});
  }
});
test('catalogue domain: IDs distinguish malformed input and unknown routes', () => {
  for (const input of [undefined, null, 1, {}, '', 'StorZic', ' storzic', 'x'.repeat(65), '../storzic', 'storžič'])
    assert.throws(() => service.getRouteDetails(input, signal()),
      (e: unknown) => e instanceof CatalogueError && e.code === 'INVALID_ARGUMENT');
  assert.throws(() => service.getRouteDetails('unknown-route', signal()),
    (e: unknown) => e instanceof CatalogueError && e.code === 'NOT_FOUND');
});
test('catalogue domain: search normalizes accents/case, uses AND terms and preserves order', () => {
  const ids = (query: unknown) => service.searchRoutes(query, signal()).map(route => route.id);
  assert.deepEqual(ids(''), homeRoutes.map(route => route.id));
  assert.deepEqual(ids(' \n\t '), homeRoutes.map(route => route.id));
  assert.deepEqual(ids('  STORZIC skarjev  '), ['storzic']);
  assert.deepEqual(ids('Pohorje lovrensKA'), ['lovrenska-jezera']);
  assert.deepEqual(ids('storzic bled'), []);
  assert.deepEqual(ids('☃'), []);
  assert.deepEqual(ids('x'.repeat(200)), []);
  assert.deepEqual(ids(' '.repeat(20) + '🙂'.repeat(200) + ' '.repeat(20)), []);
  for (const query of [undefined, null, 1, {}, 'x'.repeat(201), '🙂'.repeat(201)]) {
    assert.throws(() => service.searchRoutes(query, signal()), CatalogueError);
    assert.throws(() => [...service.streamRoutes(query, signal())], CatalogueError);
  }
});
test('catalogue domain: stream parity, sequence and cancellation between records', () => {
  for (const query of ['', 'STORZIC', 'not-a-match']) {
    const messages = [...service.streamRoutes(query, signal())];
    assert.deepEqual(messages.map(m => m.route), service.searchRoutes(query, signal()));
    assert.deepEqual(messages.map(m => m.sequence), messages.map((_, index) => index + 1));
  }
  const controller = new AbortController();
  const stream = service.streamRoutes('', controller.signal);
  assert.equal(stream.next().value?.route.id, 'lovrenska-jezera');
  controller.abort();
  assert.throws(() => stream.next(), {name: 'AbortError'});
  assert.throws(() => service.listRoutes(controller.signal), {name:'AbortError'});
  assert.throws(() => service.getRouteDetails('storzic', controller.signal), {name:'AbortError'});
  assert.throws(() => service.searchRoutes('', controller.signal), {name:'AbortError'});
});
