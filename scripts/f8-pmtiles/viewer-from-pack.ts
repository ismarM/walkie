// Integration probe: F8 pack (real Mapterhorn archives -> PMTiles reader -> F8-2 service -> F8 store) rendered by the F8-0 viewer page in desktop Chromium, network OFF.
// Answers "can the F8-0 prototype consume downloaded PMTiles data?" (desktop software GL: NOT an iPhone measurement).
//   F8_TOOLS=/tmp/f8-tools F8_CHROME=<chrome> npx tsx scripts/f8-pmtiles/viewer-from-pack.ts storzic /tmp/f8-out
import {createRequire} from 'node:module';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {offline, verifiedTrail} from '@walkie/shared';
import {withJsonRecovery} from '../../apps/mobile/src/offline/files';
import {memoryFiles} from '../../apps/mobile/src/offline/memory-files';
import {SUPPORTED_ACCESS, routedTileFetcher} from '../../apps/mobile/src/offline/pmtiles/fetcher';
import {OfflinePackService} from '../../apps/mobile/src/offline/service';
import {demSourceFromPack, viewerManifestFor} from '../../apps/mobile/src/offline-spike/f8-pack-source';
import {viewerHtml} from '../../apps/mobile/src/offline-spike/viewer-page';
import {lineBounds} from '../../apps/mobile/src/offline-spike/tiles';
import {parseViewerEvent, type ViewerEvent} from '../../apps/mobile/src/offline-spike/protocol';
import {maplibreCss, maplibreJs} from '../../apps/mobile/src/offline-spike/generated/maplibre-assets';

async function main() {
  const [routeId = 'storzic', outDir = '/tmp/f8-out'] = process.argv.slice(2);
  mkdirSync(outDir, {recursive: true});
  const trail = verifiedTrail(routeId)!, route = trail.geometry.coordinates.map(c => [c[0]!, c[1]!] as [number, number]);
  // 1. Download a real pack (development mode: sources are unverified for production). z8-12 from planet.pmtiles + z13-14 from 6-34-22.pmtiles.
  const raw = memoryFiles({store: new Map(), prefix: 'u/'}), files = withJsonRecovery(raw);
  const service = new OfflinePackService({uid: 'u', files, fetcher: routedTileFetcher({userAgent: 'Walkie-f8-probe (developer check)'}), supportedAccess: SUPPORTED_ACCESS, mode: 'development', concurrency: 4});
  const plan = offline.planPack({planId: `probe-${routeId}`, uid: 'u', line: route, mode: 'development', bufferM: 1500,
    layers: [{source: offline.MAPTERHORN_TERRAIN_PLANET, zooms: [8, 9, 10, 11, 12]}, {source: offline.MAPTERHORN_TERRAIN, zooms: [13, 14]}]});
  const t0 = Date.now(), m = await service.download({plan, routeHash: offline.routeHash(route), name: routeId}, await service.prepare(plan), {confirmed: true});
  console.log(`pack: ${m.tileCount} tiles, ${(m.totalBytes / 1e6).toFixed(2)} MB in ${((Date.now() - t0) / 1000).toFixed(1)} s; deep verify ok=${(await service.verify(m.packId, {deep: true})).ok}`);
  // 2. Viewer fed from the F8 store through the same walkie:// bridge.
  const dem = demSourceFromPack(m, files);
  const html = viewerHtml({maplibreJs, maplibreCss}, {route, cumulative: route.map((_, i) => i), bounds: lineBounds(route), manifest: viewerManifestFor(dem), exaggeration: 1.3, maxZoom: 14,
    tileSize: dem.tileSize, labels: {attribution: dem.attribution.slice(0, 120), limits: 'Terrain 1 m lidar (ARSO)'}});
  const page0 = resolve(outDir, 'viewer.html'); writeFileSync(page0, html);
  const {chromium} = createRequire(join(process.env.F8_TOOLS ?? '/tmp/f8-tools', 'x.js'))('playwright-core');
  const browser = await chromium.launch({executablePath: process.env.F8_CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await (await browser.newContext({viewport: {width: 390, height: 780}, deviceScaleFactor: 2, offline: true})).newPage();
  const events: ViewerEvent[] = [], external: string[] = [], served: string[] = [], missing: string[] = [], formats = new Set<string>();
  page.on('request', (r: any) => { const u = r.url(); if (!/^(file|data|blob|about):/.test(u)) external.push(u); });
  page.on('pageerror', (e: Error) => events.push({type: 'engine-error', message: `pageerror: ${e.message}`}));
  await page.exposeFunction('__rn', async (rawMsg: string) => {
    const ev = parseViewerEvent(rawMsg); if (!ev) return; events.push(ev);
    if (ev.type !== 'tile-request') return;
    const t = await dem.read(ev.z, ev.x, ev.y);
    if (t) { served.push(`${ev.z}/${ev.x}/${ev.y}`); formats.add(t.format); } else missing.push(`${ev.z}/${ev.x}/${ev.y}`);
    await page.evaluate((msg: unknown) => (window as any).__walkie.receive(msg), t ? {type: 'tile', id: ev.id, ok: true, base64: Buffer.from(t.bytes).toString('base64')} : {type: 'tile', id: ev.id, ok: false});
  });
  await page.addInitScript('window.__name = function (f) { return f; };');
  await page.addInitScript(() => { (window as any).ReactNativeWebView = {postMessage: (s: string) => (window as any).__rn(s)}; });
  await page.goto(`file://${page0}`);
  const waitFor = async (pred: () => boolean, ms: number) => { const t = Date.now(); while (!pred() && Date.now() - t < ms) await new Promise(r => setTimeout(r, 100)); return pred(); };
  const ready = await waitFor(() => events.some(e => e.type === 'ready'), 60_000);
  await page.evaluate(() => new Promise<void>(res => { const mp = (window as any).__walkieMap, t = setTimeout(res, 25_000); const d = () => { clearTimeout(t); res(); }; if (mp.loaded() && !mp.isMoving()) d(); else mp.once('idle', d); }));
  await page.screenshot({path: join(outDir, `${routeId}-f8pack-3d.png`)});
  const probe = async (lon: number, lat: number) => (await page.evaluate(([x, y]: number[]) => (window as any).__walkieMap.queryTerrainElevation([x, y]), [lon, lat])) / 1.3;
  const g = trail.geometry.coordinates, errs: number[] = [];
  if (g[0]![2] !== null) for (let i = 0; i < g.length; i += Math.max(1, Math.floor(g.length / 40))) errs.push((await probe(g[i]![0]!, g[i]![1]!)) - g[i]![2]!);
  // Which tiles were asked for but absent? Split into "under the route" (must be present) and the rest (viewport edges / parents outside the corridor).
  const underRoute = (key: string) => { const [z, x, y] = key.split('/').map(Number) as [number, number, number]; return route.some(([lo, la]) => offline.lonToTileX(lo, z) === x && offline.latToTileY(la, z) === y); };
  const missingUnderRoute = missing.filter(underRoute);
  const result = {ready, missingUnderRoute: missingUnderRoute.length, externalRequests: external, tilesServedFromF8Store: served.length, tilesMissing: missing.length, missingSample: missing.slice(0, 8), missingZooms: [...new Set(missing.map(k => k.split('/')[0]))], formats: [...formats], tileSize: dem.tileSize, zooms: dem.zooms,
    terrainActive: await page.evaluate(() => !!(window as any).__walkieMap.getTerrain()), demVsVerifiedM: errs.length ? {samples: errs.length, meanAbs: +(errs.reduce((a, b) => a + Math.abs(b), 0) / errs.length).toFixed(1), maxAbs: Math.round(Math.max(...errs.map(Math.abs)))} : null,
    engineErrors: events.filter(e => e.type === 'engine-error')};
  await browser.close(); writeFileSync(join(outDir, `${routeId}-f8pack-result.json`), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2));
  // Pass = offline, terrain active, tiles really came from the F8 store, and every tile UNDER the route was present. Edge/parent misses are reported, not failed: they are the coverage gap.
  process.exit(result.ready && !external.length && result.terrainActive && served.length > 0 && !missingUnderRoute.length ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(1); });
