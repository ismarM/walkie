import { gzipSync } from 'fflate';
import { zxyToTileId, type Entry } from '../src/offline/pmtiles/format';
import { RangeHttpError, type RangeReader } from '../src/offline/pmtiles/range';

// A deterministic PMTiles v3 WRITER, for tests only (the app only reads archives).
export const varint = (n: number): number[] => { const out: number[] = []; while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); return out; };
export function encodeDirectory(entries: readonly Entry[]): Uint8Array {
  const o: number[] = [...varint(entries.length)];
  let last = 0; for (const e of entries) { o.push(...varint(e.tileId - last)); last = e.tileId; }
  for (const e of entries) o.push(...varint(e.runLength));
  for (const e of entries) o.push(...varint(e.length));
  entries.forEach((e, i) => o.push(...varint(i > 0 && e.offset === entries[i - 1]!.offset + entries[i - 1]!.length ? 0 : e.offset + 1)));
  return Uint8Array.from(o);
}
export type BuildOpts = {internal?: 'none' | 'gzip'; tileCompression?: 'none' | 'gzip'; tileType?: number; leafSize?: number; minZoom?: number; maxZoom?: number; bounds?: [number, number, number, number]; tweak?: (h: Uint8Array) => void};
const comp = (c: 'none' | 'gzip' | undefined, d: Uint8Array) => (c === 'gzip' ? gzipSync(d) : d);
const u64w = (v: DataView, at: number, n: number) => { v.setUint32(at, n % 0x1_0000_0000, true); v.setUint32(at + 4, Math.floor(n / 0x1_0000_0000), true); };

/** `tiles`: tileId -> stored tile bytes (already in the archive's tile compression). Identical consecutive contents become one run entry. */
export function buildPmtiles(tiles: ReadonlyMap<number, Uint8Array>, o: BuildOpts = {}): Uint8Array {
  const ids = [...tiles.keys()].sort((a, b) => a - b), data: Uint8Array[] = []; let dataLen = 0;
  const entries: Entry[] = []; const seen = new Map<string, number>();
  for (const id of ids) {
    const b = tiles.get(id)!, k = Array.from(b).join(','), prev = entries[entries.length - 1];
    if (prev && prev.tileId + prev.runLength === id && prev.length === b.length && seen.get(k) === prev.offset) { prev.runLength++; continue; }
    let off = seen.get(k);
    if (off === undefined) { off = dataLen; data.push(b); dataLen += b.length; seen.set(k, off); }
    entries.push({tileId: id, offset: off, length: b.length, runLength: 1});
  }
  const leafSize = o.leafSize ?? 0, leaves: Uint8Array[] = []; let rootEntries = entries, leafLen = 0;
  if (leafSize > 0 && entries.length > leafSize) {
    rootEntries = [];
    for (let i = 0; i < entries.length; i += leafSize) {
      const chunk = comp(o.internal ?? 'gzip', encodeDirectory(entries.slice(i, i + leafSize)));
      rootEntries.push({tileId: entries[i]!.tileId, offset: leafLen, length: chunk.length, runLength: 0}); leaves.push(chunk); leafLen += chunk.length;
    }
  }
  const root = comp(o.internal ?? 'gzip', encodeDirectory(rootEntries)), meta = comp(o.internal ?? 'gzip', new TextEncoder().encode('{}'));
  const rootOff = 127, metaOff = rootOff + root.length, leafOff = metaOff + meta.length, dataOff = leafOff + leafLen, total = dataOff + dataLen;
  const out = new Uint8Array(total), v = new DataView(out.buffer);
  out.set(new TextEncoder().encode('PMTiles')); out[7] = 3;
  u64w(v, 8, rootOff); u64w(v, 16, root.length); u64w(v, 24, metaOff); u64w(v, 32, meta.length); u64w(v, 40, leafOff); u64w(v, 48, leafLen); u64w(v, 56, dataOff); u64w(v, 64, dataLen);
  u64w(v, 72, ids.length); u64w(v, 80, entries.length); u64w(v, 88, seen.size); out[96] = 1;
  const ic = o.internal ?? 'gzip', tc = o.tileCompression ?? 'none';
  out[97] = ic === 'gzip' ? 2 : 1; out[98] = tc === 'gzip' ? 2 : 1; out[99] = o.tileType ?? 2;
  out[100] = o.minZoom ?? 0; out[101] = o.maxZoom ?? 14;
  const [a, b, c, d] = o.bounds ?? [13.3, 45.4, 16.6, 46.9]; v.setInt32(102, Math.round(a * 1e7), true); v.setInt32(106, Math.round(b * 1e7), true); v.setInt32(110, Math.round(c * 1e7), true); v.setInt32(114, Math.round(d * 1e7), true);
  let at = 127; for (const part of [root, meta, ...leaves, ...data]) { out.set(part, at); at += part.length; }
  o.tweak?.(out);
  return out;
}
export const pngTile = (seed: number, size = 120): Uint8Array => {
  const b = new Uint8Array(size); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let h = (seed + 1) * 2654435761 >>> 0; for (let i = 8; i < size; i++) { h = Math.imul(h ^ i, 16777619) >>> 0; b[i] = h & 255; }
  return b;
};
export const tileId = zxyToTileId;

export type RangeLog = {requests: Array<{offset: number; length: number; etag: string | null | undefined}>; };
/** In-memory server for an archive. `script(n)` can inject a failure on the n-th request (1-based). */
export function memoryRangeReader(archive: () => Uint8Array, o: {etag?: () => string | null; script?: (n: number) => 'throw' | 'hang' | 'status-503' | 'status-429' | 'status-200' | 'short' | 'wrong-range' | 'no-content-range' | null} = {}): {read: RangeReader; log: RangeLog} {
  const log: RangeLog = {requests: []}; let n = 0;
  const read: RangeReader = async ({offset, length, signal, etag}) => {
    const mine = ++n; log.requests.push({offset, length, etag});
    const s = o.script?.(mine) ?? null, bytes = archive(), cur = o.etag ? o.etag() : '"v1"';
    if (s === 'throw') throw new Error('network down');
    if (s === 'hang') await new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
    if (s === 'status-503') throw new RangeHttpError(503);
    if (s === 'status-429') throw new RangeHttpError(429, 2);
    if (s === 'status-200') { const { RangeProtocolError } = await import('../src/offline/pmtiles/range'); throw new RangeProtocolError('no-range-support', 'ignored Range'); }
    if (etag && cur && etag !== cur) { const { RangeProtocolError } = await import('../src/offline/pmtiles/range'); throw new RangeProtocolError('archive-changed', 'changed'); }
    let out = bytes.subarray(offset, Math.min(bytes.length, offset + length));
    if (s === 'short') out = out.subarray(0, Math.max(0, out.length - 1));
    return {bytes: out.slice(), etag: cur, total: bytes.length};
  };
  return {read, log};
}
