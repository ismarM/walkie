import { offline } from '@walkie/shared';
import { PackError } from '../errors';
import { httpTileFetcher, type TileFetcher, type TileResponse } from '../fetcher';
import { PmtilesArchive } from './archive';
import { PmtilesFormatError, type PmtilesTileType } from './format';
import { RangeHttpError, RangeProtocolError, httpRangeReader, type RangeReader } from './range';

// F8-PMTiles: a TileFetcher for `pmtiles-range` sources. The service stays tile-based, so resume, cancel, integrity and deletion work exactly as for XYZ sources.
// Stored tiles are the archive's tiles after tile decompression (raw MVT / PNG / WebP), so a pack does not depend on how the archive was compressed.
const FORMAT_OF: Partial<Record<PmtilesTileType, offline.TileFormat>> = {mvt: 'pbf', png: 'png', jpeg: 'jpeg', webp: 'webp'};

export function pmtilesTileFetcher(deps: {reader: RangeReader}): TileFetcher & {archiveFor: (source: offline.LayerSource) => PmtilesArchive} {
  const archives = new Map<string, PmtilesArchive>();
  const archiveFor = (source: offline.LayerSource): PmtilesArchive => {
    if (source.access.type !== 'pmtiles-range') throw new PackError('unsupported-source', `Source ${source.id} is not a PMTiles source.`);
    const key = `${source.access.url}|${source.access.etag ?? ''}`;
    let a = archives.get(key);
    if (!a) { a = new PmtilesArchive(source.access.url, deps.reader, source.access.etag ?? null); archives.set(key, a); }
    return a;
  };
  const fetcher: TileFetcher = async ({source, tile, signal}): Promise<TileResponse> => {
    const archive = archiveFor(source);
    try {
      const header = await archive.open(signal);
      const stored = FORMAT_OF[header.tileType];
      if (stored !== source.format) throw new PackError('unsupported-source', `The archive holds "${header.tileType}" tiles but source ${source.id} expects ${source.format}.`);
      const bytes = await archive.getTile(tile.z, tile.x, tile.y, signal);
      return bytes ? {status: 200, bytes} : {status: 404, bytes: new Uint8Array(0)};      // 404 = not retried; a corridor tile missing from the archive stops the pack with a clear error
    } catch (e) {
      if (e instanceof RangeHttpError) return {status: e.status, bytes: new Uint8Array(0), retryAfterS: e.retryAfterS};   // lets the service apply its 429/5xx retry rules
      if (e instanceof RangeProtocolError && e.kind === 'bad-response') return {status: 502, bytes: new Uint8Array(0)};   // flaky CDN answer: let the service retry
      if (e instanceof RangeProtocolError) throw new PackError(e.kind === 'archive-changed' ? 'integrity' : 'unsupported-source', e.message, false);
      if (e instanceof PmtilesFormatError) throw new PackError(e.code === 'unsupported' ? 'unsupported-source' : 'invalid-tile', e.message, false);
      throw e;
    }
  };
  return Object.assign(fetcher, {archiveFor});
}

/** Routes by access type, so one downloader serves XYZ and PMTiles sources. */
export function routedTileFetcher(deps: {userAgent: string; fetch?: typeof fetch; xyz?: TileFetcher; reader?: RangeReader}): TileFetcher {
  const xyz = deps.xyz ?? httpTileFetcher({userAgent: deps.userAgent, fetch: deps.fetch});
  const pm = pmtilesTileFetcher({reader: deps.reader ?? httpRangeReader({userAgent: deps.userAgent, fetch: deps.fetch})});
  return req => req.source.access.type === 'pmtiles-range' ? pm(req) : xyz(req);
}
export const SUPPORTED_ACCESS = ['xyz', 'pmtiles-range'] as const;
