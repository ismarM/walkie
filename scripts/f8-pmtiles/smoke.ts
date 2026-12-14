// Live check of the PMTiles reader against the REAL candidate archives (not part of CI: needs network).
//   npx tsx scripts/f8-pmtiles/smoke.ts            -> reads headers + a few tiles over Slovenia; writes nothing outside /tmp
import { offline } from '@walkie/shared';
import { PmtilesArchive } from '../../apps/mobile/src/offline/pmtiles/archive';
import { httpRangeReader } from '../../apps/mobile/src/offline/pmtiles/range';
import { looksLikeTile } from '../../apps/mobile/src/offline/integrity';

const reader = httpRangeReader({userAgent: 'Walkie-f8-smoke (developer check)'});
const sig = AbortSignal.timeout(120_000);
async function main() {
  const lon = 14.2, lat = 46.3;   // Storžič area
  for (const s of [offline.MAPTERHORN_TERRAIN, offline.PROTOMAPS_BASEMAP]) {
    if (s.access.type !== 'pmtiles-range') continue;
    const arc = new PmtilesArchive(s.access.url, reader), t0 = Date.now();
    const h = await arc.open(sig);
    console.log(`\n${s.id}: ${s.access.url}\n  type=${h.tileType} tileCompression=${h.tileCompression} internal=${h.internalCompression} z${h.minZoom}-${h.maxZoom} tiles=${h.addressedTiles} bounds=${JSON.stringify(h.bounds)}`);
    for (const z of [6, 10, 12, 14]) {
      if (z > h.maxZoom) continue;
      const x = offline.lonToTileX(lon, z), y = offline.latToTileY(lat, z), t1 = Date.now();
      const tile = await arc.getTile(z, x, y, sig);
      console.log(`  z${z}/${x}/${y}: ${tile ? `${tile.length} B, valid=${looksLikeTile(s.format, tile)}` : 'ABSENT'} (${Date.now() - t1} ms, ${arc.rangeRequests} requests so far)`);
    }
    console.log(`  total ${Date.now() - t0} ms`);
  }
}
main().catch(e => { console.error(e); process.exit(1); });
