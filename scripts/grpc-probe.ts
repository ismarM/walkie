import assert from 'node:assert/strict';
import { createCatalogueClient } from '../apps/mobile/src/catalogue/client';
async function main() {
  const url = process.argv[2];
  if (!url || !/^https?:\/\//.test(url)) throw Error('Usage: npm run grpc:probe -- <API origin>');
  const events: string[] = [];
  const client = createCatalogueClient(url, fetch, event => events.push(event.type));
  const signal = new AbortController().signal;
  const routes = await client.list(signal);
  assert.equal(routes.length, 4);
  console.log(`ListRoutes: ${routes.length} sourced records`);
  const matches = await client.search('STORZIC', signal);
  assert.deepEqual(matches.map(route => route.id), ['storzic']);
  console.log(`SearchRoutes: ${matches[0]!.name}`);
  const details = await client.details('ojstrica', signal);
  assert.equal(details.route.id, 'ojstrica');
  assert.equal(details.geometry.reason, 'not-sourced');
  console.log(`GetRouteDetails: ${details.route.name}; published geometry ${details.geometry.status}`);
  const ids: string[] = [];
  for await (const route of client.stream('', signal)) {
    ids.push(route.id);
    console.log(`${Date.now()} decoded message ${ids.length}: ${route.id}`);
  }
  assert.deepEqual(ids, routes.map(route => route.id));
  assert.deepEqual(events, ['message', 'message', 'message', 'message', 'complete']);
  console.log('StreamRoutes: four protobuf messages and successful terminal status. Node fetch only; no device/frame claim.');
}
main().catch(error => {console.error(error.message); process.exitCode = 1;});
