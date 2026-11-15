import { shutdownServer } from '../src/shutdown';
import { createCatalogueService } from '../src/catalogue/service';
import { createCatalogueClient } from '../../mobile/src/catalogue/client';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { Code, ConnectError, createClient } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import { homeRoutes } from '@walkie/shared';
import { encodeCatalogueRoute, decodeCatalogueRoute } from '@walkie/shared/src/catalogue-wire';
import { CatalogueSpikeService } from '@walkie/shared/src/gen/walkie/spike/v1/catalogue_pb';
import { catalogueSpikeTransport, type SpikeEvent } from '../src/catalogue/transport';

async function setup(options: Parameters<typeof catalogueSpikeTransport>[0] = {}) {
  const server = express().use(catalogueSpikeTransport(options)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const types: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    types.push(new Headers(init?.headers).get('content-type') ?? '');
    return fetch(input, init);
  };
  return {server, baseUrl, types, client: createClient(CatalogueSpikeService, createGrpcWebTransport({baseUrl, fetch: fetcher})),
    close: () => new Promise<void>(resolve => {server.close(() => resolve()); server.closeAllConnections();})};
}
test('spike: real binary unary and four distinct protobuf stream messages preserve all facts', async () => {
  const events: SpikeEvent[] = [];
  const s = await setup({observe: e => events.push(e)});
  try {
    const adapter = createCatalogueClient(s.baseUrl, fetch);
    assert.deepEqual(await adapter.list(new AbortController().signal), homeRoutes);
    const adapted = [];
    for await (const route of adapter.stream('', new AbortController().signal)) adapted.push(route);
    assert.deepEqual(adapted, homeRoutes);
    events.length = 0;
    const unary = await s.client.listRoutes({});
    assert.deepEqual(unary.routes.map(decodeCatalogueRoute), homeRoutes);
    assert.equal(unary.routes[2].distanceMeters, undefined);
    assert.equal(unary.routes[2].preset, undefined);
    const messages = [];
    for await (const message of s.client.streamRoutes({query: ''})) messages.push(message);
    assert.deepEqual(messages.map(m => m.sequence), [1, 2, 3, 4]);
    assert.deepEqual(messages.map(m => decodeCatalogueRoute(m.route)), homeRoutes);
    assert.ok(s.types.every(type => type === 'application/grpc-web+proto'));
    assert.deepEqual(events.map(e => e.event), ['write', 'write', 'write', 'write', 'complete']);
    const empty = [];
    for await (const m of s.client.streamRoutes({query: 'no such route'})) empty.push(m);
    assert.deepEqual(empty, []);
    const matches = [];
    for await (const m of s.client.streamRoutes({query: 'storZIC'})) matches.push(m.route?.id);
    assert.deepEqual(matches, ['storzic']);
    await assert.rejects(async () => {for await (const _ of s.client.streamRoutes({query: 'x'.repeat(201)})) {}},
      (e: unknown) => ConnectError.from(e).code === Code.InvalidArgument);
  } finally {await s.close();}
});

test('spike: consumer receives a record before server completion and cancellation reaches handler', async () => {
  let cancelled!: () => void;
  const stopped = new Promise<void>(resolve => {cancelled = resolve;});
  const s = await setup({beforeWrite: async (sequence, context) => {
    if (sequence !== 2) return;
    await new Promise<void>(resolve => {
      if (context.signal.aborted) resolve();
      else context.signal.addEventListener('abort', () => resolve(), {once: true});
    });
  }, observe: e => {if (e.event === 'cancel') cancelled();}});
  try {
    const controller = new AbortController();
    const stream = s.client.streamRoutes({query: ''}, {signal: controller.signal})[Symbol.asyncIterator]();
    assert.equal((await stream.next()).value?.route?.id, 'lovrenska-jezera');
    controller.abort();
    await assert.rejects(stream.next(), (e: unknown) => ConnectError.from(e).code === Code.Canceled);
    await Promise.race([stopped, new Promise((_, reject) => setTimeout(() => reject(Error('Server did not observe cancellation')), 1000))]);
  } finally {await s.close();}
});

test('spike: partial stream error and deadline remain errors', async () => {
  const s = await setup({beforeWrite: async sequence => {
    if (sequence === 2) throw new ConnectError('Test failure', Code.Unavailable);
  }});
  try {
    const ids: string[] = [];
    await assert.rejects(async () => {for await (const m of s.client.streamRoutes({query: ''})) ids.push(m.route!.id);},
      (e: unknown) => ConnectError.from(e).code === Code.Unavailable);
    assert.deepEqual(ids, ['lovrenska-jezera']);
  } finally {await s.close();}
  const blocked = await setup({beforeWrite: async (_sequence, context) => {
    await new Promise<void>(resolve => context.signal.addEventListener('abort', () => resolve(), {once:true}));
  }});
  try {
    await assert.rejects(async () => {for await (const _ of blocked.client.streamRoutes({query:''}, {timeoutMs: 50})) {}},
      (e: unknown) => ConnectError.from(e).code === Code.DeadlineExceeded);
  } finally {await blocked.close();}
});

test('spike: wire validation rejects unknown or changed data', () => {
  const wire = encodeCatalogueRoute(homeRoutes[0]!);
  wire.source!.url = 'https://invalid.example';
  assert.throws(() => decodeCatalogueRoute(wire));
  assert.throws(() => decodeCatalogueRoute(undefined));
});

test('catalogue RPC: GetRouteDetails returns sourced records, presence and explicit unavailable data', async () => {
  const s = await setup();
  try {
    for (const route of homeRoutes) {
      const result = await s.client.getRouteDetails({routeId: route.id});
      assert.deepEqual(decodeCatalogueRoute(result.route), route);
      assert.equal(result.geometry?.reason, 'not-sourced');
      assert.equal(result.waypoints?.reason, 'not-sourced');
    }
    for (const routeId of ['', 'STORZIC', ' storzic ', '../storzic', 'x'.repeat(65)]) {
      await assert.rejects(s.client.getRouteDetails({routeId}),
        (e: unknown) => ConnectError.from(e).code === Code.InvalidArgument);
    }
    await assert.rejects(s.client.getRouteDetails({}),
      (e: unknown) => ConnectError.from(e).code === Code.InvalidArgument);
    await assert.rejects(s.client.getRouteDetails({routeId:'unknown-route'}),
      (e: unknown) => ConnectError.from(e).code === Code.NotFound);
  } finally {await s.close();}
});

test('catalogue RPC: SearchRoutes and StreamRoutes share bounded Unicode query semantics', async () => {
  const s = await setup();
  try {
    for (const [query, expected] of [
      ['', ['lovrenska-jezera', 'storzic', 'ojstrica', 'piramida']],
      [' \n ', ['lovrenska-jezera', 'storzic', 'ojstrica', 'piramida']],
      [' STORZIC skarjev ', ['storzic']], ['blejski Ojstrica', ['ojstrica']],
      ['storzic bled', []], ['🙂'.repeat(200), []], [' '.repeat(10) + 'x'.repeat(200) + ' '.repeat(10), []],
    ] as const) {
      const result = await s.client.searchRoutes({query});
      assert.deepEqual(result.routes.map(route => route.id), expected);
      result.routes.forEach(decodeCatalogueRoute);
      const streamed = [];
      for await (const message of s.client.streamRoutes({query})) streamed.push(message);
      assert.deepEqual(streamed.map(m => m.route?.id), expected);
      assert.deepEqual(streamed.map(m => m.sequence), expected.map((_, i) => i + 1));
    }
    for (const query of ['x'.repeat(201), '🙂'.repeat(201)]) {
      await assert.rejects(s.client.searchRoutes({query}),
        (e: unknown) => ConnectError.from(e).code === Code.InvalidArgument);
      await assert.rejects(async () => {for await (const _ of s.client.streamRoutes({query})) {}},
        (e: unknown) => ConnectError.from(e).code === Code.InvalidArgument);
    }
  } finally {await s.close();}
});

test('catalogue RPC: malformed protobuf and oversized binary inputs fail for every method', async () => {
  const s = await setup();
  try {
    for (const [body, expectedCode] of [
      [new Uint8Array([0, 0, 0, 0, 1, 255]), Code.Internal],
      [new Uint8Array(2054).map((_, index) => index === 3 ? 8 : index === 4 ? 1 : 0), Code.ResourceExhausted],
    ] as const) {
      // A real HTTP request with a deliberately invalid/oversized envelope.
      const client = createClient(CatalogueSpikeService, createGrpcWebTransport({baseUrl:s.baseUrl,
        fetch: (input, init) => fetch(input, {...init, body}),
      }));
      const calls = [() => client.listRoutes({}), () => client.getRouteDetails({routeId:'storzic'}),
        () => client.searchRoutes({query:''}), async () => {for await (const _ of client.streamRoutes({query:''})) {}}];
      for (const call of calls) await assert.rejects(call, (e: unknown) => ConnectError.from(e).code === expectedCode);
    }
  } finally {await s.close();}
});

test('catalogue RPC: all unary failures and partial stream internal errors are sanitized', async () => {
  const fail = () => {throw new Error('private-server-diagnostic');};
  const s = await setup({service: {...createCatalogueService(), listRoutes:fail, getRouteDetails:fail, searchRoutes:fail},
    beforeWrite: async sequence => {if (sequence === 2) fail();}});
  const safe = (e: unknown) => {
    const error = ConnectError.from(e);
    assert.equal(error.code, Code.Internal);
    assert.equal(error.rawMessage, 'Catalogue request failed.');
    assert.ok(!error.message.includes('private-server-diagnostic'));
    return true;
  };
  try {
    await assert.rejects(s.client.listRoutes({}), safe);
    await assert.rejects(s.client.getRouteDetails({routeId:'storzic'}), safe);
    await assert.rejects(s.client.searchRoutes({query:''}), safe);
    const ids: string[] = [];
    await assert.rejects(async () => {for await (const m of s.client.streamRoutes({query:''})) ids.push(m.route!.id);}, safe);
    assert.deepEqual(ids, ['lovrenska-jezera']);
  } finally {await s.close();}
});

test('catalogue RPC: bounded shutdown closes active stream and cancels the handler', async () => {
  let cancelled!: () => void;
  const stopped = new Promise<void>(resolve => {cancelled = resolve;});
  const s = await setup({beforeWrite: async (sequence, context) => {
    if (sequence !== 2) return;
    await new Promise<void>(resolve => {
      if (context.signal.aborted) resolve();
      else context.signal.addEventListener('abort', () => resolve(), {once:true});
    });
  }, observe: event => {if (event.event === 'cancel') cancelled();}});
  try {
    const stream = s.client.streamRoutes({query:''})[Symbol.asyncIterator]();
    assert.equal((await stream.next()).value?.route?.id, 'lovrenska-jezera');
    const shutdown = shutdownServer(s.server, 25);
    await assert.rejects(stream.next()); // A truncated stream must never become OK.
    await shutdown;
    await Promise.race([stopped, new Promise((_, reject) => setTimeout(() => reject(Error('Handler was not cancelled')), 1000))]);
    await assert.rejects(s.client.listRoutes({}));
    assert.equal(s.server.listening, false);
  } finally {await s.close();}
});

test('M3C mobile adapter invokes all four real RPCs and validates IDs and unavailable facts', async () => {
  const s = await setup(); const paths: string[] = [];
  const events: string[] = [];
  const client = createCatalogueClient(s.baseUrl, (input, init) => {paths.push(String(input)); return fetch(input,init);}, event => events.push(event.type));
  const signal=new AbortController().signal;
  try {
    assert.deepEqual(await client.list(signal), homeRoutes);
    assert.deepEqual((await client.search('STORZIC',signal)).map(route => route.id), ['storzic']);
    const result=await client.details('ojstrica',signal);
    assert.equal(result.route.id,'ojstrica'); assert.equal(result.route.distanceMeters,undefined);
    assert.equal(result.route.preset,null);
    assert.deepEqual(result.geometry,{status:'unavailable',reason:'not-sourced'});
    assert.deepEqual(result.waypoints,{status:'unavailable',reason:'not-sourced'});
    const ids=[];
    for await (const route of client.stream('',signal)) ids.push(route.id);
    assert.deepEqual(ids,['lovrenska-jezera','storzic','ojstrica','piramida']);
    assert.deepEqual(events,['message','message','message','message','complete']);
    assert.deepEqual(paths.map(path => path.split('/').at(-1)),['ListRoutes','SearchRoutes','GetRouteDetails','StreamRoutes']);
    await assert.rejects(client.details('unknown-route',signal),(e:unknown)=>ConnectError.from(e).code===Code.NotFound);
    const sent=paths.length;
    for (const id of ['', '../storzic', 'x'.repeat(65)])
      await assert.rejects(client.details(id,signal),(e:unknown)=>ConnectError.from(e).code===Code.InvalidArgument);
    await assert.rejects(client.search('x'.repeat(201),signal));
    assert.equal(paths.length,sent); // Invalid input makes no request.
  } finally {await s.close();}
});

test('M3C mobile adapter rejects duplicate lists and mismatched details instead of substituting local data', async () => {
  const domain=createCatalogueService();
  const s=await setup({service:{...domain,
    listRoutes:()=>[homeRoutes[0]!,homeRoutes[0]!],
    getRouteDetails:(_id,signal)=>domain.getRouteDetails('storzic',signal),
  }});
  const client=createCatalogueClient(s.baseUrl,fetch); const signal=new AbortController().signal;
  try {
    await assert.rejects(client.list(signal),/Duplicate catalogue record/);
    await assert.rejects(client.details('ojstrica',signal),/Invalid route details/);
  } finally {await s.close();}
  const invalid=await setup({service:{...domain,getRouteDetails:(id,signal)=>({...domain.getRouteDetails(id,signal), geometry:{reason:'invented'}})}});
  try {await assert.rejects(createCatalogueClient(invalid.baseUrl,fetch).details('storzic',signal),/Invalid route details/);}
  finally {await invalid.close();}
  await assert.rejects(createCatalogueClient('https://example.invalid',async()=>{throw new TypeError('offline');}).list(signal));
});
