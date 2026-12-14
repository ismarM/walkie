// F8-0 spike: desktop verification of the SAME viewer page the WebView loads, with the network blocked and tiles served from a local pack
// through the walkie:// bridge. Proves (on a desktop software-GL Chromium, NOT an iPhone): offline load, DEM decoding, terrain, draped route,
// moving marker driven by replayed F7-engine frames, 3D<->2D switch, missing-tile and context-lost signals. FPS here is NOT representative.
// Usage: F8_TOOLS=/tmp/f8-tools npx tsx scripts/f8-spike/verify-viewer.ts <routeId> <packDir> <outDir>
import {createRequire} from 'node:module';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {verifiedTrail} from '@walkie/shared';
import {fixtureLine, walkFixture, type SpikeRouteId} from '../../apps/mobile/src/offline-spike/fixture-route';
import {replayFrames} from '../../apps/mobile/src/offline-spike/replay';
import {viewerHtml} from '../../apps/mobile/src/offline-spike/viewer-page';
import {lineBounds} from '../../apps/mobile/src/offline-spike/tiles';
import {parseViewerEvent, type ViewerEvent} from '../../apps/mobile/src/offline-spike/protocol';
import type {PackManifest} from '../../apps/mobile/src/offline-spike/pack';
import {maplibreCss, maplibreJs} from '../../apps/mobile/src/offline-spike/generated/maplibre-assets';

const EXAGGERATION = Number(process.env.F8_EXAGGERATION ?? 1.3);
async function main() {
  const [routeId, packDir, outDir] = process.argv.slice(2);
  if (!routeId || !packDir || !outDir) throw new Error('usage: verify-viewer.ts <routeId> <packDir> <outDir>');
  const {chromium} = createRequire(join(process.env.F8_TOOLS ?? '/tmp/f8-tools', 'x.js'))('playwright-core');
  mkdirSync(outDir, {recursive: true});
  const line = fixtureLine(routeId as SpikeRouteId);
  const manifest = JSON.parse(readFileSync(join(packDir, 'manifest.json'), 'utf8')) as PackManifest;
  const frames = replayFrames(line, walkFixture(line));
  const html = viewerHtml({maplibreJs, maplibreCss}, {route: line.coordinates.map(c => [c[0], c[1]]), cumulative: line.cumulative, bounds: lineBounds(line.coordinates),
    manifest, exaggeration: EXAGGERATION, maxZoom: Math.max(...manifest.zooms), labels: {attribution: manifest.source.attribution.slice(0, 120), limits: 'Terrain ~30 m'}});
  const page0 = resolve(outDir, 'viewer.html');
  writeFileSync(page0, html);

  const browser = await chromium.launch({executablePath: process.env.F8_CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const ctx = await browser.newContext({viewport: {width: 390, height: 780}, deviceScaleFactor: 2, offline: true});
  const page = await ctx.newPage();
  const external: string[] = [], events: ViewerEvent[] = [], tileLog: string[] = [];
  page.on('request', (r: any) => { const u = r.url(); if (!/^(file|data|blob|about):/.test(u)) external.push(u); });
  page.on('console', (m: any) => { if (process.env.F8_DEBUG) console.log('[page]', m.type(), m.text().slice(0, 300)); });
  page.on('pageerror', (e: Error) => events.push({type: 'engine-error', message: `pageerror: ${e.message}`}));
  let hidden = new Set<string>();
  await page.exposeFunction('__rn', async (raw: string) => {
    const ev = parseViewerEvent(raw);
    if (!ev) { events.push({type: 'log', message: 'REJECTED MESSAGE'}); return; }
    events.push(ev);
    if (ev.type === 'tile-request') {
      const key = `${ev.z}/${ev.x}/${ev.y}`, file = join(packDir, 'terrain', `${key}.png`);
      const ok = !hidden.has(key) && existsSync(file);
      tileLog.push(`${key} ${ok ? 'served' : 'MISSING'}`);
      await page.evaluate((m: unknown) => (window as any).__walkie.receive(m), ok ? {type: 'tile', id: ev.id, ok: true, base64: readFileSync(file).toString('base64')} : {type: 'tile', id: ev.id, ok: false});
    }
  });
  await page.addInitScript('window.__name = function (f) { return f; };'); // tsx/esbuild keepNames helper leaks into page.evaluate callbacks
  await page.addInitScript(() => { (window as any).ReactNativeWebView = {postMessage: (s: string) => (window as any).__rn(s)}; });
  await page.goto(`file://${page0}`);
  const waitFor = async (pred: () => boolean, ms: number) => { const t = Date.now(); while (!pred() && Date.now() - t < ms) await new Promise(r => setTimeout(r, 100)); return pred(); };
  const ready = await waitFor(() => events.some(e => e.type === 'ready'), 60_000);
  const idle = () => page.evaluate(() => new Promise<void>(res => { const m = (window as any).__walkieMap; const t = setTimeout(res, 20_000); const done = () => { clearTimeout(t); res(); }; if (m.loaded() && !m.isMoving()) done(); else m.once('idle', done); }));
  await idle();
  await page.screenshot({path: join(outDir, `${routeId}-3d-fit.png`)});
  // queryTerrainElevation returns the EXAGGERATED height (verified: 482 m * 1.3 = 627 m), so divide it back out.
  const probe = async (lon: number, lat: number) => (await page.evaluate(([x, y]: number[]) => (window as any).__walkieMap.queryTerrainElevation([x, y]), [lon, lat])) / EXAGGERATION;
  const first = line.coordinates[0]!, last = line.coordinates.at(-1)!;
  const result: Record<string, unknown> = {routeId, ready, externalRequests: external, tilesServed: tileLog.filter(l => l.endsWith('served')).length};
  result.terrainActive = await page.evaluate(() => !!(window as any).__walkieMap.getTerrain());
  result.elevationAtStartM = await probe(first[0], first[1]);
  result.elevationAtEndM = await probe(last[0], last[1]);
  const g = verifiedTrail(routeId)!.geometry.coordinates; // ground truth only where the repository has verified elevation (third coordinate)
  result.verifiedStartEndM = g[0]![2] === null ? null : [g[0]![2], g.at(-1)![2]];
  // Sample the DEM along the whole line and report the spread against the verified elevations where they exist.
  if (g[0]![2] !== null) { const errs: number[] = []; for (let i = 0; i < g.length; i += Math.max(1, Math.floor(g.length / 60))) errs.push((await probe(g[i]![0], g[i]![1])) - g[i]![2]!);
    result.demVsVerifiedM = {samples: errs.length, meanAbs: Math.round(errs.reduce((a, b) => a + Math.abs(b), 0) / errs.length * 10) / 10, maxAbs: Math.round(Math.max(...errs.map(Math.abs)))}; }

  // Replay the F7-engine frames through the bridge (decimated), verifying the marker follows them.
  const step = Math.max(1, Math.floor(frames.length / 40)); let sent = 0, lastFrame = frames[0]!;
  for (let i = 0; i < frames.length; i += step) {
    const f = frames[i]!; lastFrame = f;
    await page.evaluate((m: unknown) => (window as any).__walkie.receive(m), {type: 'position', lng: f.longitude, lat: f.latitude, accuracyM: f.accuracyM, headingDeg: f.headingDeg, alongMeters: f.alongMeters}); sent++;
    await new Promise(r => setTimeout(r, 40));
  }
  await idle();
  const markerAt = await page.evaluate(() => (window as any).__walkiePos);
  result.framesTotal = frames.length; result.framesSent = sent;
  result.markerMatchesLastFrame = Math.abs(markerAt[0] - lastFrame.longitude) < 1e-9 && Math.abs(markerAt[1] - lastFrame.latitude) < 1e-9;
  result.walkedFeatureVertices = await page.evaluate(() => ((window as any).__walkieMap.querySourceFeatures('walked')[0]?.geometry.coordinates.length ?? 0));
  result.routeLayerRendered = await page.evaluate(() => { const m = (window as any).__walkieMap; return m.getLayer('route') && m.queryRenderedFeatures({layers: ['route']}).length > 0; });
  await page.screenshot({path: join(outDir, `${routeId}-3d-walked.png`)});
  await page.evaluate(() => (window as any).__walkie.receive({type: 'recenter'})); await idle();
  await page.screenshot({path: join(outDir, `${routeId}-3d.png`)});
  result.pitch3d = await page.evaluate(() => (window as any).__walkieMap.getPitch());
  // 3D -> 2D
  await page.evaluate(() => (window as any).__walkie.receive({type: 'mode', mode: '2d'})); await new Promise(r => setTimeout(r, 1200)); await idle();
  result.terrainAfter2d = await page.evaluate(() => !!(window as any).__walkieMap.getTerrain());
  result.pitch2d = await page.evaluate(() => (window as any).__walkieMap.getPitch());
  await page.screenshot({path: join(outDir, `${routeId}-2d.png`)});
  await page.evaluate(() => (window as any).__walkie.receive({type: 'mode', mode: '3d'})); await new Promise(r => setTimeout(r, 1200)); await idle();
  // Forced failures: a missing tile (answered ok:false) and WebGL context loss.
  const missBefore = events.filter(e => e.type === 'tile-miss').length;
  hidden = new Set(manifest.tiles.map(t => `${t.z}/${t.x}/${t.y}`).filter(k => k.startsWith(`${manifest.zooms.at(-1)}/`)));
  await page.evaluate(() => { const m = (window as any).__walkieMap; m.jumpTo({center: [m.getCenter().lng + 0.2, m.getCenter().lat]}); m.jumpTo({zoom: 12}); });
  await new Promise(r => setTimeout(r, 2500));
  result.tileMissEvents = events.filter(e => e.type === 'tile-miss').length - missBefore;
  await page.evaluate(() => { const gl = (window as any).__walkieMap.getCanvas().getContext('webgl2') || (window as any).__walkieMap.getCanvas().getContext('webgl'); gl.getExtension('WEBGL_lose_context')?.loseContext(); });
  await new Promise(r => setTimeout(r, 800));
  result.contextLostEvent = events.some(e => e.type === 'context-lost');
  const fps = events.filter((e): e is Extract<ViewerEvent, {type: 'fps'}> => e.type === 'fps');
  result.fpsSamples = fps.map(f => `${f.mode}:${f.fps}fps/worst${f.worstFrameMs}ms`);
  result.rejectedMessages = events.filter(e => e.type === 'log' && e.message === 'REJECTED MESSAGE').length;
  result.engineErrors = events.filter(e => e.type === 'engine-error');
  await browser.close();
  writeFileSync(join(outDir, `${routeId}-result.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  const ok = result.ready && external.length === 0 && result.terrainActive && result.markerMatchesLastFrame && result.routeLayerRendered && result.terrainAfter2d === false && result.contextLostEvent && (result.tileMissEvents as number) > 0 && (result.walkedFeatureVertices as number) > 1 && result.pitch2d === 0 && (result.engineErrors as unknown[]).length === 0 && result.rejectedMessages === 0;
  process.exit(ok ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(1); });
