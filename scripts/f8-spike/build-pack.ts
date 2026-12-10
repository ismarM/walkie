// F8-0 spike (Node): builds the same terrain pack the phone downloads, into a local directory, and prints measured sizes.
// Usage: npx tsx scripts/f8-spike/build-pack.ts <routeId> <outDir> [bufferM] [zMin-zMax] | --estimate
import {mkdirSync, existsSync, writeFileSync, renameSync, statSync, writeFileSync as wf} from 'node:fs';
import {dirname, join} from 'node:path';
import {fixtureLine, SPIKE_ROUTE_IDS, type SpikeRouteId} from '../../apps/mobile/src/offline-spike/fixture-route';
import {downloadPack, type PackFiles} from '../../apps/mobile/src/offline-spike/pack-downloader';
import {estimateTerrain, planPack} from '../../apps/mobile/src/offline-spike/pack';
import {lineLengthMeters} from '../../apps/mobile/src/offline-spike/tiles';

const [routeId, outDir, buf = '1500', zr = '8-12'] = process.argv.slice(2);
const custom = routeId?.startsWith('custom:'); // measurement-only straight line between real coordinates: custom:lon,lat;lon,lat (NOT a route)
if (!custom && !SPIKE_ROUTE_IDS.includes(routeId as SpikeRouteId) || !outDir) { console.error(`usage: build-pack.ts <${SPIKE_ROUTE_IDS.join('|')}> <outDir|--estimate> [bufferM] [zMin-zMax]`); process.exit(2); }
const [z0, z1] = zr.split('-').map(Number) as [number, number];
const zooms = Array.from({length: z1! - z0! + 1}, (_, i) => z0! + i);
const line = custom ? {coordinates: routeId!.slice(7).split(';').map(p => p.split(',').map(Number) as [number, number])} : fixtureLine(routeId as SpikeRouteId);
const plan = planPack(custom ? 'measure' : routeId!, line.coordinates, {bufferM: Number(buf), zooms});
console.log(`${routeId}: ${(lineLengthMeters(line.coordinates) / 1000).toFixed(1)} km, ${plan.tiles.length} tiles`, JSON.stringify(estimateTerrain(plan).perZoom));
if (outDir === '--estimate') process.exit(0);
const files: PackFiles = {
  async exists(p) { return existsSync(join(outDir, p)); },
  async size(p) { return statSync(join(outDir, p)).size; },
  async write(p, b) { mkdirSync(dirname(join(outDir, p)), {recursive: true}); wf(join(outDir, p), b); },
  async writeTextAtomic(p, t) { mkdirSync(dirname(join(outDir, p)), {recursive: true}); writeFileSync(join(outDir, `${p}.tmp`), t); renameSync(join(outDir, `${p}.tmp`), join(outDir, p)); },
};
async function main() {
  const started = Date.now();
  const manifest = await downloadPack(plan, {
    files, now: () => new Date(), sleep: ms => new Promise(r => setTimeout(r, ms)), concurrency: 6,
    async fetchTile(url) {
      const res = await fetch(url, {headers: {'User-Agent': 'walkie-f8-0-spike/0 (feasibility measurement)'}});
      return {status: res.status, bytes: new Uint8Array(await res.arrayBuffer()), retryAfterS: Number(res.headers.get('retry-after')) || undefined};
    },
  });
  const perZoom: Record<number, {n: number; bytes: number}> = {};
  for (const t of manifest.tiles) { const e = (perZoom[t.z] ??= {n: 0, bytes: 0}); e.n++; e.bytes += t.bytes; }
  console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s: ${manifest.tiles.length} tiles, ${(manifest.totalBytes / 1e6).toFixed(2)} MB (avg ${(manifest.totalBytes / manifest.tiles.length / 1024).toFixed(1)} KiB/tile)`);
  console.log(JSON.stringify(perZoom));
}
main().catch(e => { console.error(e); process.exit(1); });
