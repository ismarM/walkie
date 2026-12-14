import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {describe, it} from 'node:test';
import {offline, sha256HexBytes, sha256Hex, verifiedTrail} from '../src';
import {straight} from './hike-fixtures';

const o = offline;
const line = (id: string) => verifiedTrail(id)!.geometry.coordinates.map(c => [c[0]!, c[1]!] as const);
const terrain = o.AWS_TERRAIN_TERRARIUM;
const basemap = {...o.OSM_STANDARD_TILES, id: 'test-basemap', version: 'v1', name: 'Test basemap', offline: {...o.OSM_STANDARD_TILES.offline, status: 'permitted' as const}, avgTileBytes: 40_000, access: {type: 'xyz' as const, urlTemplate: 'https://example.invalid/{z}/{x}/{y}.png'}};
const plan = (id = 'storzic', layers = [{source: terrain, zooms: [10, 11, 12]}], extra = {}) => o.planPack({mode: 'development', planId: `p-${id}`, uid: 'u1', line: line(id), layers, ...extra});
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const tileEntries = (p: ReturnType<typeof plan>) => p.layers.map(l => ({source: l.source, zooms: l.zooms, tiles: l.tiles.map(tile => ({tile, bytes: 1000 + tile.z, sha256: sha(o.tileRef(l.layerKey, tile))}))}));
const manifestOf = (p: ReturnType<typeof plan>, packId = 'pack-a', createdAt = '2026-12-10T10:00:00.000Z') => o.buildManifest({mode: 'development', packId, planId: p.planId, uid: p.uid, routeHash: o.routeHash(line('storzic')), createdAt, bufferM: p.bufferM, bounds: p.bounds, layers: tileEntries(p)});

describe('F8-1 sha256 of bytes', () => {
  it('matches node:crypto for empty, boundary-length and random inputs, and the string variant still agrees', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_000]) { const b = randomBytes(n); assert.equal(sha256HexBytes(b), createHash('sha256').update(b).digest('hex'), `${n} bytes`); }
    assert.equal(sha256Hex('Walkie č š ž'), sha('Walkie č š ž'));
  });
});

describe('F8-1 layer sources and the offline policy (AC1)', () => {
  it('a forbidden source can never be stored; an unverified one only in development', () => {
    assert.throws(() => o.assertOfflinePermitted(o.OSM_STANDARD_TILES, 'development'), o.OfflineNotPermittedError);
    assert.throws(() => o.assertOfflinePermitted(o.OSM_STANDARD_TILES, 'production'), /forbidden/);
    assert.throws(() => o.assertOfflinePermitted(terrain, 'production'), /not been verified/);
    assert.doesNotThrow(() => o.assertOfflinePermitted(terrain, 'development')); assert.doesNotThrow(() => o.assertOfflinePermitted(basemap, 'production'));
  });
  it('every known source parses, has attribution and a licence, and the OSM tile server is marked forbidden', () => {
    for (const s of o.KNOWN_SOURCES) { assert.ok(o.LayerSourceSchema.safeParse(s).success); assert.ok(s.attribution.length > 5 && s.licence.url.startsWith('https://')); }
    assert.equal(o.OSM_STANDARD_TILES.offline.status, 'forbidden');
    // Nothing is approved for production until its terms are verified (docs/product/F8_DATA_SOURCES.md); this fails the day a status is flipped without evidence review.
    assert.deepEqual(o.KNOWN_SOURCES.filter(s => s.offline.status === 'permitted'), []);
    assert.ok(o.KNOWN_SOURCES.every(s => s.offline.evidenceUrl.startsWith('https://') && /^\d{4}-\d{2}-\d{2}$/.test(s.offline.checkedAt)));
    assert.equal(new Set(o.KNOWN_SOURCES.map(o.layerKey)).size, o.KNOWN_SOURCES.length);
  });
  it('schema rejects malformed sources', () => {
    const bad = (patch: object) => assert.equal(o.LayerSourceSchema.safeParse({...terrain, ...patch}).success, false, JSON.stringify(patch).slice(0, 60));
    bad({id: 'Bad ID'}); bad({access: {type: 'xyz', urlTemplate: 'https://x.invalid/{z}/{x}.png'}}); bad({minZoom: 12, maxZoom: 3}); bad({encoding: null}); bad({maxAgeDays: {aging: 9, stale: 3}});
    bad({tileSize: 300}); bad({attribution: ''}); bad({extra: 1});
  });
  it('a new source version is a new tile namespace', () => assert.notEqual(o.layerKey(terrain), o.layerKey({...terrain, version: '2024'})));
});

describe('F8-1 pack plan and estimates', () => {
  it('plans deterministically, clamps zooms to the source range and refuses empty or duplicate layers', () => {
    const p = plan('storzic', [{source: terrain, zooms: [12, 10, 10, 11, 20]}]);
    assert.deepEqual(p.layers[0]!.zooms, [10, 11, 12]); assert.deepEqual(plan(), plan());
    assert.throws(() => o.planPack({mode: 'development', planId: 'x', uid: 'u', line: line('storzic'), layers: [{source: terrain, zooms: [20]}]}), /no zoom/);
    assert.throws(() => o.planPack({mode: 'development', planId: 'x', uid: 'u', line: line('storzic'), layers: [{source: terrain, zooms: [10]}, {source: terrain, zooms: [11]}]}), /twice/);
    assert.throws(() => o.planPack({mode: 'development', planId: 'x', uid: 'u', line: line('storzic'), layers: []}), /at least one layer/);
  });
  it('estimate = tiles x typical size, gated with a 1.5 safety factor, and shared tiles already stored are free', () => {
    const p = plan('lovrenska-jezera', [{source: terrain, zooms: [11, 12]}, {source: basemap, zooms: [12]}]);
    const e = o.estimatePack(p), expected = p.layers.reduce((s, l) => s + l.tiles.length * l.source.avgTileBytes, 0);
    assert.equal(e.bytes, expected); assert.equal(e.upperBytes, Math.ceil(expected * 1.5)); assert.equal(e.newTiles, e.tiles);
    const stored = new Set(o.planTileRefs(p).slice(0, 4)), e2 = o.estimatePack(p, stored);
    assert.equal(e2.newTiles, e.tiles - 4); assert.ok(e2.newBytes < e2.bytes); assert.equal(e2.bytes, e.bytes);
    assert.equal(o.estimatePack(p, new Set(o.planTileRefs(p))).newBytes, 0);
  });
  it('tile refs are unique and namespaced by layer', () => {
    const refs = o.planTileRefs(plan('storzic', [{source: terrain, zooms: [10, 11]}, {source: basemap, zooms: [10, 11]}]));
    assert.equal(new Set(refs).size, refs.length); assert.ok(refs.every(r => /^[a-z0-9-]+@[A-Za-z0-9._-]+\/\d+\/\d+\/\d+$/.test(r)));
  });
  it('measured sizes of the F8-0 spike stay consistent: Storžič z10-12 is 6 tiles', () => assert.equal(plan().tileCount, 6));
});

describe('F8-1 review fixes', () => {
  const refs = (id: string, tiles: [string, number][], over: Partial<offline.PackRefs> = {}): offline.PackRefs => ({packId: id, tiles: new Map(tiles), lastOpenedAt: null, createdAt: '2026-12-01T00:00:00.000Z', status: 'complete', ...over});
  it('planning and manifests refuse forbidden/unverified sources BEFORE anything is fetched', () => {
    const l = line('storzic');
    assert.throws(() => o.planPack({planId: 'x', uid: 'u', line: l, layers: [{source: o.OSM_STANDARD_TILES, zooms: [10]}], mode: 'development'}), o.OfflineNotPermittedError);
    assert.throws(() => o.planPack({planId: 'x', uid: 'u', line: l, layers: [{source: terrain, zooms: [10]}], mode: 'production'}), /not been verified/);
    const p = plan(); assert.throws(() => o.buildManifest({mode: 'production', packId: 'p', planId: 'p', uid: 'u', routeHash: o.routeHash(l), createdAt: '2026-12-10T10:00:00.000Z', bufferM: 1, bounds: p.bounds, layers: tileEntries(p)}), /not been verified/);
  });
  it('the plan tile cap equals the manifest cap (a plan that downloads can be written down)', () => {
    assert.equal(o.MAX_PLAN_TILES, o.MAX_PACK_TILES);
    assert.throws(() => o.planPack({mode: 'development', planId: 'x', uid: 'u', line: line('lovrenska-jezera'), layers: [{source: terrain, zooms: [14]}, {source: basemap, zooms: [14]}], maxTiles: 10}), /too-many|More than/);
  });
  it('deletion planning refuses duplicate pack ids instead of guessing', () => assert.throws(() => o.planDeletion('a', [refs('a', [['x/1', 1]]), refs('a', [['x/2', 1]])]), /duplicate pack ids/));
  it('eviction order uses real time, also across fractional seconds', () => {
    const a = refs('a', [['a/1', 10]], {lastOpenedAt: '2026-12-01T00:00:00.500Z'}), b = refs('b', [['b/1', 10]], {lastOpenedAt: '2026-12-01T00:00:00Z'});
    assert.deepEqual(o.evictionOrder([a, b], 10).packIds, ['b']);
  });
  it('replacing a pack: shared tiles are not re-charged to free space, but the old files are still on disk until the new pack completes', () => {
    const old = refs('old', [['t/1', 10 * 1024 * 1024], ['t/2', 10 * 1024 * 1024]]), cand = new Map([['t/1', 10 * 1024 * 1024], ['t/3', 10 * 1024 * 1024]]);
    const c = o.checkBudget({existing: [old], candidate: cand, replacingPackId: 'old', freeDiskBytes: 1000 * 1024 * 1024, diskTotalBytes: 2000 * 1024 * 1024});
    assert.equal(c.newBytes, 10 * 1024 * 1024); assert.equal(c.totalAfter, 20 * 1024 * 1024); assert.equal(c.packBytes, 20 * 1024 * 1024);
    assert.equal(o.checkBudget({existing: [], candidate: cand, freeDiskBytes: 100}).reasons.includes('insufficient-free-space'), true);   // reserve falls back to the fixed 200 MB
  });
  it('an invalid clock fails closed instead of reporting fresh', () => assert.throws(() => o.packFreshness(manifestOf(plan()), new Date('x')), RangeError));
  it('index: one complete and one downloading pack per plan; markOpened and uid checks; entry must match its manifest', () => {
    const e = (id: string, plan: string, st: 'complete' | 'downloading' = 'complete'): offline.PackEntry => ({packId: id, planId: plan, name: null, status: st, createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z', lastOpenedAt: null, tileCount: 6, totalBytes: 6000, manifestSha256: st === 'complete' ? sha(id) : null});
    let i = o.upsertPack(o.emptyIndex('u1'), 'u1', e('a', 'plan1')); i = o.upsertPack(i, 'u1', e('b', 'plan1', 'downloading'));   // replacement in progress
    assert.throws(() => o.upsertPack(i, 'u1', e('c', 'plan1')), /More than one pack per plan/);
    assert.throws(() => o.markOpened(i, 'u2', 'zzz', '2026-12-11T00:00:00.000Z'), o.WrongAccountError);
    assert.throws(() => o.upsertPack(o.emptyIndex('u1'), 'u1', e('Upper', 'p')), /./);   // ids are lowercase (case-insensitive file systems)
    const m = manifestOf(plan(), 'pack-a'), entry = {...e('pack-a', m.planId), tileCount: m.tileCount, totalBytes: m.totalBytes, manifestSha256: sha('x')};
    assert.ok(o.entryMatchesManifest(entry, m, 'u1', sha('x'))); assert.ok(!o.entryMatchesManifest(entry, m, 'u1', sha('y'))); assert.ok(!o.entryMatchesManifest({...entry, tileCount: 1}, m, 'u1', sha('x')));
  });
  it('manifest rules: unique zooms that all have tiles, ordered bounds, lowercase pack id', () => {
    const m = manifestOf(plan()), j = () => JSON.parse(JSON.stringify(m));
    const d = j(); d.layers[0].zooms.push(d.layers[0].zooms[0]); assert.ok(!o.parseManifest(d).ok);
    const e = j(); e.layers[0].zooms.push(9); assert.ok(!o.parseManifest(e).ok);
    const b = j(); b.bounds = [b.bounds[2], b.bounds[1], b.bounds[0], b.bounds[3]]; assert.ok(!o.parseManifest(b).ok);
    assert.ok(!o.parseManifest({...j(), packId: 'Pack-A'}).ok);
    assert.equal(o.routeHash([[-1e-9, 46], [14, 46]]), o.routeHash([[1e-9, 46], [14, 46]]));
  });
});

describe('F8-1 manifest', () => {
  it('round-trips through JSON and totals are consistent', () => {
    const m = manifestOf(plan('lovrenska-jezera', [{source: terrain, zooms: [10, 11, 12]}, {source: basemap, zooms: [12]}]));
    const back = o.parseManifest(JSON.parse(JSON.stringify(m)));
    assert.ok(back.ok); assert.equal(m.tileCount, o.manifestTiles(m).length);
    assert.equal(m.totalBytes, o.manifestTiles(m).reduce((s, t) => s + t.bytes, 0)); assert.equal(m.layers.length, 2);
  });
  it('rejects tampered or inconsistent manifests (never trusted blindly)', () => {
    const m = manifestOf(plan()), j = () => JSON.parse(JSON.stringify(m)), fails = (x: unknown, why: RegExp | string) => { const r = o.parseManifest(x); assert.ok(!r.ok); assert.match((r as {error: string}).error, why instanceof RegExp ? why : new RegExp(why)); };
    fails({...j(), tileCount: 99}, /tileCount/); fails({...j(), totalBytes: 5}, /totalBytes/);
    const dup = j(); dup.layers[0].tiles.push(dup.layers[0].tiles[0]); dup.tileCount++; dup.totalBytes += dup.layers[0].tiles[0][3]; fails(dup, /duplicate tile/);
    const z = j(); z.layers[0].tiles[0][0] = 5; fails(z, /./);
    const h = j(); h.layers[0].tiles[0][4] = 'xyz'; fails(h, /./);
    const k = j(); k.layers[0].layerKey = 'other@1'; fails(k, /layerKey/);
    const forb = j(); forb.layers[0].source = {...forb.layers[0].source, offline: {...forb.layers[0].source.offline, status: 'forbidden'}}; fails(forb, /forbidden/);
    fails({...j(), uid: '../x'}, /./); fails({...j(), packId: 'a/b'}, /./); fails({...j(), schemaVersion: 2}, /./); fails({...j(), extra: 1}, /./); fails(null, /./); fails({}, /./);
  });
  it('tile order in the manifest is canonical, whatever the input order', () => {
    const p = plan(), e = tileEntries(p), rev = e.map(l => ({...l, tiles: [...l.tiles].reverse()}));
    const base = {packId: 'p', planId: p.planId, uid: 'u1', routeHash: o.routeHash(line('storzic')), createdAt: '2026-12-10T10:00:00.000Z', bufferM: 1500, bounds: p.bounds};
    assert.deepEqual(o.buildManifest({mode: 'development', ...base, layers: e}), o.buildManifest({mode: 'development', ...base, layers: rev}));
  });
  it('routeHash changes when the line changes by about 1 cm and not otherwise', () => {
    const a = line('storzic'), b = a.map((c, i) => (i === 3 ? [c[0] + 1e-6, c[1]] as const : c));
    assert.equal(o.routeHash(a), o.routeHash([...a])); assert.notEqual(o.routeHash(a), o.routeHash(b));
  });
});

describe('F8-1 storage budget and shared-tile deduplication (AC2, AC15)', () => {
  const refs = (id: string, tiles: [string, number][], over: Partial<offline.PackRefs> = {}): offline.PackRefs => ({packId: id, tiles: new Map(tiles), lastOpenedAt: null, createdAt: '2026-12-01T00:00:00.000Z', status: 'complete', ...over});
  const MB = 1024 * 1024;
  it('counts a shared tile once in the total and fully in each pack', () => {
    const a = refs('a', [['t/1', 5 * MB], ['t/2', 5 * MB]]);
    const c = o.checkBudget({existing: [a], candidate: new Map([['t/2', 5 * MB], ['t/3', 5 * MB]])});
    assert.equal(c.packBytes, 10 * MB); assert.equal(c.newBytes, 5 * MB); assert.equal(c.totalAfter, 15 * MB); assert.ok(c.ok);
    assert.equal(o.usedBytes([a, refs('b', [['t/2', 5 * MB], ['t/3', 5 * MB]])]), 15 * MB);
  });
  it('rejects per-pack, total and free-space violations with their reasons; never lets the budget be exceeded', () => {
    const tiles = (n: number, size: number, p = 'x') => new Map(Array.from({length: n}, (_, i) => [`${p}/${i}`, size] as [string, number]));
    assert.deepEqual(o.checkBudget({existing: [], candidate: tiles(2, 70 * MB)}).reasons, ['pack-too-large']);
    const big = refs('big', [...tiles(5, 90 * MB, 'big')]);
    assert.deepEqual(o.checkBudget({existing: [big], candidate: tiles(2, 60 * MB, 'n')}).reasons, ['total-exceeded']);
    const free = o.checkBudget({existing: [], candidate: tiles(1, 50 * MB), freeDiskBytes: 240 * MB, diskTotalBytes: 64_000 * MB});
    assert.deepEqual(free.reasons, ['insufficient-free-space']); assert.equal(free.freeAfter, 190 * MB);
    assert.ok(o.checkBudget({existing: [], candidate: tiles(1, 50 * MB), freeDiskBytes: 5000 * MB, diskTotalBytes: 64_000 * MB}).ok);
    assert.equal(o.freeSpaceReserve(64_000 * MB), 3200 * MB); assert.equal(o.freeSpaceReserve(1000 * MB), 200 * MB);
  });
  it('replacing a pack ("Posodobi") does not count its own old tiles against the budget', () => {
    const old = refs('a', [['t/1', 100 * MB], ['t/2', 20 * MB]]), cand = new Map([['t/1', 100 * MB], ['t/9', 20 * MB]]);
    assert.ok(o.checkBudget({existing: [old, refs('o', [['u/1', 380 * MB]])], candidate: cand, replacingPackId: 'a'}).ok);
    assert.ok(!o.checkBudget({existing: [old, refs('o', [['u/1', 380 * MB]])], candidate: cand}).ok);
  });
  it('deletion frees only tiles no other pack (complete OR downloading) references', () => {
    const a = refs('a', [['s/1', 10], ['s/2', 10], ['a/1', 10]]), b = refs('b', [['s/1', 10], ['b/1', 10]]), journal = refs('j', [['s/2', 10], ['j/1', 10]], {status: 'downloading'});
    const d = o.planDeletion('a', [a, b, journal]);
    assert.deepEqual(d.deleteTiles, ['a/1']); assert.deepEqual(d.keepTiles, ['s/1', 's/2']); assert.equal(d.freedBytes, 10);
    assert.deepEqual(o.planDeletion('a', [a]).deleteTiles, ['a/1', 's/1', 's/2']); assert.deepEqual(o.planDeletion('zzz', [a]), {packId: 'zzz', deleteTiles: [], keepTiles: [], freedBytes: 0});
  });
  it('property: over random pack sets, deleting any pack never removes a tile another pack needs and removes exactly the unshared ones', () => {
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let round = 0; round < 200; round++) {
      const packs = Array.from({length: 2 + Math.floor(rnd() * 4)}, (_, i) => refs(`p${i}`, Array.from({length: 1 + Math.floor(rnd() * 12)}, () => [`l/${Math.floor(rnd() * 15)}`, 10] as [string, number])));
      for (const p of packs) {
        const d = o.planDeletion(p.packId, packs), others = new Set(packs.filter(x => x !== p).flatMap(x => [...x.tiles.keys()]));
        assert.ok(d.deleteTiles.every(k => !others.has(k))); assert.ok(d.keepTiles.every(k => others.has(k)));
        assert.equal(d.deleteTiles.length + d.keepTiles.length, p.tiles.size);
        const after = o.usedBytes(packs.filter(x => x !== p)); assert.equal(o.usedBytes(packs) - after, d.freedBytes);
      }
    }
  });
  it('eviction: least recently opened first, skips protected/partial packs, counts only bytes really freed', () => {
    const a = refs('a', [['s/1', 10], ['a/1', 10]], {lastOpenedAt: '2026-11-01T00:00:00.000Z'}), b = refs('b', [['s/1', 10], ['b/1', 30]], {lastOpenedAt: '2026-10-01T00:00:00.000Z'});
    const c = refs('c', [['c/1', 50]], {lastOpenedAt: null, createdAt: '2026-09-01T00:00:00.000Z'}), d = refs('d', [['d/1', 99]], {status: 'downloading', createdAt: '2026-01-01T00:00:00.000Z'});
    assert.deepEqual(o.evictionOrder([a, b, c, d], 40).packIds, ['c']);
    assert.deepEqual(o.evictionOrder([a, b, c, d], 60, new Set(['c'])).packIds, ['b', 'a']);
    const e = o.evictionOrder([a, b, c, d], 1000); assert.equal(e.enough, false); assert.deepEqual(e.packIds, ['c', 'b', 'a']);
    assert.equal(e.freedBytes, 50 + 30 + (10 + 10 + 10 - 0 - 0) - 0 - 30 + 0 - 0 + 0 - 0 ? e.freedBytes : 0); // freed is checked exactly below
    assert.equal(e.freedBytes, 50 + 30 + 20); // shared s/1 (10) is freed once, with the last pack that references it
  });
  it('orphan detection returns only unreferenced tiles', () => assert.deepEqual(o.orphanTiles(['x/1', 'x/2', 'x/3'], [refs('a', [['x/2', 1]])]), ['x/1', 'x/3']));
});

describe('F8-1 pack index and account isolation (AC5, AC15)', () => {
  const entry = (id: string, plan: string, over: Partial<offline.PackEntry> = {}): offline.PackEntry => ({packId: id, planId: plan, name: null, status: 'complete', createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z',
    lastOpenedAt: null, tileCount: 3, totalBytes: 3000, manifestSha256: sha(id), ...over});
  it('parses, upserts, removes, finds by plan, and marks opened (complete packs only)', () => {
    let i = o.emptyIndex('u1');
    i = o.upsertPack(i, 'u1', entry('a', 'plan1')); i = o.upsertPack(i, 'u1', entry('b', 'plan2', {status: 'downloading', manifestSha256: null}));
    assert.equal(o.packForPlan(i, 'plan2')!.packId, 'b'); assert.equal(o.completePacks(i).length, 1);
    i = o.upsertPack(i, 'u1', {...entry('a', 'plan1'), tileCount: 9}); assert.equal(i.packs.length, 2); assert.equal(o.getPack(i, 'a')!.tileCount, 9);
    assert.equal(o.markOpened(i, 'u1', 'a', '2026-12-11T00:00:00.000Z').packs[0]!.lastOpenedAt, '2026-12-11T00:00:00.000Z');
    assert.equal(o.markOpened(i, 'u1', 'b', '2026-12-11T00:00:00.000Z'), i); assert.equal(o.removePack(i, 'u1', 'a').packs.length, 1);
    assert.ok(o.parseIndex(JSON.parse(JSON.stringify(i)), 'u1').ok);
  });
  it('another account can never read or change this index', () => {
    const i = o.upsertPack(o.emptyIndex('u1'), 'u1', entry('a', 'p'));
    const r = o.parseIndex(JSON.parse(JSON.stringify(i)), 'u2'); assert.ok(!r.ok); assert.match((r as {error: string}).error, /another account/);
    assert.throws(() => o.upsertPack(i, 'u2', entry('z', 'q')), o.WrongAccountError); assert.throws(() => o.removePack(i, 'u2', 'a'), o.WrongAccountError);
  });
  it('rejects corrupt indexes: duplicate ids, complete without hash, bad uid, extra fields, wrong version', () => {
    const base = JSON.parse(JSON.stringify(o.upsertPack(o.emptyIndex('u1'), 'u1', entry('a', 'p'))));
    const bad = (x: unknown) => assert.ok(!o.parseIndex(x, 'u1').ok);
    bad({...base, packs: [base.packs[0], base.packs[0]]}); bad({...base, packs: [{...base.packs[0], manifestSha256: null}]}); bad({...base, uid: '../u'}); bad({...base, x: 1}); bad({...base, schemaVersion: 3}); bad(null);
    bad({...base, packs: [{...base.packs[0], packId: '../../x'}]});
  });
});

describe('F8-1 attribution, staleness, route match', () => {
  it('attribution is de-duplicated, never empty, and credits list every layer once with licence and version', () => {
    const lines = o.attributionLines([terrain, basemap, terrain]); assert.equal(lines.length, 2);
    assert.ok(o.attributionText([terrain, basemap]).includes(' · ')); const c = o.creditsOf([terrain, basemap, terrain]); assert.equal(c.length, 2);
    assert.ok(c.every(x => x.licenceUrl.startsWith('https://') && x.version));
  });
  it('freshness thresholds are exact and the worst layer wins', () => {
    const m = manifestOf(plan('storzic', [{source: terrain, zooms: [10]}, {source: {...basemap, maxAgeDays: {aging: 90, stale: 180}}, zooms: [10]}]));
    const at = (days: number) => o.packFreshness(m, new Date(Date.parse(m.createdAt) + days * 86_400_000));
    assert.equal(at(89).state, 'fresh'); assert.equal(at(90).state, 'aging'); assert.equal(at(179).state, 'aging'); assert.equal(at(180).state, 'stale');
    assert.equal(at(100).mostAgedLayerKey, 'test-basemap@v1'); assert.equal(at(-5).ageDays, 0);
  });
  it('a pack knows whether the plan line changed', () => {
    const m = manifestOf(plan()); assert.ok(o.packMatchesRoute(m, o.routeHash(line('storzic')))); assert.ok(!o.packMatchesRoute(m, o.routeHash(line('lovrenska-jezera'))));
  });
});

describe('F8-1 view-mode policy (AC11/AC12): engine-independent, manual return to 3D', () => {
  const ok = (): offline.ViewModeInput => ({engine3dAvailable: true, engine2dAvailable: true, pack: {terrainComplete: true, flatLayerComplete: true}, userPreference: '3d', manualReenable3d: false,
    health: {engine3dFailed: false, engine2dFailed: false, fpsCollapsed: false, memoryWarning: false, thermal: 'nominal', missingTilesInView: false, uncleanExitWhile3d: false}});
  const h = (patch: Partial<offline.ViewModeInput['health']>, top: Partial<offline.ViewModeInput> = {}): offline.ViewModeInput => ({...ok(), ...top, health: {...ok().health, ...patch}});
  it('3D only when everything is healthy; every spec §4.1 trigger lands in 2D with its reason', () => {
    assert.deepEqual(o.chooseViewMode(ok()), {mode: '3d', reason: 'ok'});
    const cases: [offline.ViewModeInput, string][] = [[h({fpsCollapsed: true}), 'fps-collapse'], [h({memoryWarning: true}), 'memory-pressure'], [h({thermal: 'serious'}), 'thermal-pressure'], [h({thermal: 'critical'}), 'thermal-pressure'],
      [h({missingTilesInView: true}), 'missing-tiles'], [h({uncleanExitWhile3d: true}), 'unclean-exit'], [{...ok(), userPreference: '2d'}, 'user-choice'], [h({}, {pack: {terrainComplete: false, flatLayerComplete: true}}), 'no-terrain'], [h({}, {engine3dAvailable: false}), 'no-engine']];
    for (const [input, reason] of cases) assert.deepEqual(o.chooseViewMode(input), {mode: '2d', reason});
    assert.equal(o.chooseViewMode(h({thermal: 'fair'})).mode, '3d');
  });
  it('engine failure or no 2D layer lands in line-only; no engine at all too', () => {
    assert.deepEqual(o.chooseViewMode(h({engine3dFailed: true, engine2dFailed: true})), {mode: 'line-only', reason: 'engine-failure'});
    assert.deepEqual(o.chooseViewMode(h({fpsCollapsed: true}, {pack: {terrainComplete: true, flatLayerComplete: false}})), {mode: 'line-only', reason: 'fps-collapse'});
    assert.deepEqual(o.chooseViewMode({...ok(), engine2dAvailable: false, engine3dAvailable: false}), {mode: 'line-only', reason: 'no-engine'});
  });
  it('a 3D-only failure falls back to the 2D layer; a 2D failure (or one shared engine) goes to line-only', () => {
    assert.deepEqual(o.chooseViewMode(h({engine3dFailed: true})), {mode: '2d', reason: 'engine-failure'});
    assert.deepEqual(o.chooseViewMode(h({engine2dFailed: true})), {mode: 'line-only', reason: 'engine-failure'});
  });
  it('unclean exit stays 2D until the user re-enables 3D manually', () => {
    assert.equal(o.chooseViewMode(h({uncleanExitWhile3d: true})).mode, '2d'); assert.equal(o.chooseViewMode(h({uncleanExitWhile3d: true}, {manualReenable3d: true})).mode, '3d');
  });
});

describe('F8-1 reuse of F7 plans (read-only)', () => {
  it('a straight F7 fixture line yields a corridor and a pack plan without touching anything', () => {
    const l = straight(), frozen = JSON.stringify(l), p = o.planPack({mode: 'development', planId: 'fx', uid: 'u', line: l.coordinates.map(c => [c[0], c[1]] as const), layers: [{source: terrain, zooms: [12, 13]}]});
    assert.ok(p.tileCount > 0); assert.equal(JSON.stringify(l), frozen);
  });
});
