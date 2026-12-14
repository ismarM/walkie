// Live end-to-end: the real F8-2 service + PMTiles fetcher + real archives, with an IN-MEMORY file store (no device storage touched).
//   npx tsx scripts/f8-pmtiles/e2e.ts [route-id]      -> needs network; development mode (sources are UNVERIFIED for production)
import { offline, verifiedTrail } from '@walkie/shared';
import { withJsonRecovery } from '../../apps/mobile/src/offline/files';
import { memoryFiles } from '../../apps/mobile/src/offline/memory-files';
import { SUPPORTED_ACCESS, routedTileFetcher } from '../../apps/mobile/src/offline/pmtiles/fetcher';
import { OfflinePackService } from '../../apps/mobile/src/offline/service';

async function main() {
  const id = process.argv[2] ?? 'storzic', trail = verifiedTrail(id);
  if (!trail) throw new Error(`unknown route ${id}`);
  const line = trail.geometry.coordinates.map(c => [c[0]!, c[1]!] as const);
  for (const [src, zooms] of [[offline.MAPTERHORN_TERRAIN, [13, 14]], [offline.PROTOMAPS_BASEMAP, [10, 11, 12, 13, 14, 15]]] as const) {
    const files = withJsonRecovery(memoryFiles({store: new Map(), prefix: 'u/'}));
    const service = new OfflinePackService({uid: 'u', files, fetcher: routedTileFetcher({userAgent: 'Walkie-f8-e2e (developer check)'}), supportedAccess: SUPPORTED_ACCESS, mode: 'development', concurrency: 4});
    const plan = offline.planPack({planId: `e2e-${id}`, uid: 'u', line, layers: [{source: src, zooms: [...zooms]}], mode: 'development'});
    const prep = await service.prepare(plan), t0 = Date.now();
    console.log(`\n${src.id} z${zooms[0]}-${zooms.at(-1)} route=${id}: ${plan.tileCount} tiles, estimate ~${(prep.estimate.newBytes / 1e6).toFixed(1)} MB (gate ${(prep.estimate.newUpperBytes / 1e6).toFixed(1)} MB)`);
    const m = await service.download({plan, routeHash: offline.routeHash(line), name: id}, prep, {confirmed: true});
    const v = await service.verify(m.packId, {deep: true});
    console.log(`  downloaded ${m.tileCount} tiles, ${(m.totalBytes / 1e6).toFixed(2)} MB real (avg ${(m.totalBytes / m.tileCount / 1000).toFixed(1)} kB/tile) in ${((Date.now() - t0) / 1000).toFixed(1)} s; deep verify ok=${v.ok} problems=${v.problems.length}`);
  }
}
main().catch(e => { console.error(e); process.exit(1); });
