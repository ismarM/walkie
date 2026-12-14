import { HEADER_BYTES, MAX_DIR_COMPRESSED, MAX_DIR_RAW, MAX_RAW_TILE_BYTES, PmtilesFormatError, decompress, parseDirectory, parseHeader, searchEntries, zxyToTileId, type Entry, type Header } from './format';
import { RangeProtocolError, type RangeReader } from './range';

// F8-PMTiles: one remote archive. Reads the header and directories lazily (cached), then single tiles by range request.
const FIRST_READ = 16 * 1024;           // header (127 B) + root directory (<= 16 KiB - 127 by spec) in one request
const MAX_DIR_CACHE = 128;
const MAX_LEAF_DEPTH = 3;

export class PmtilesArchive {
  private header: Header | null = null;
  private etag: string | null;
  private readonly dirs = new Map<string, Entry[]>();
  private opening: Promise<Header> | null = null;
  /** `pinnedEtag`: the registry's expected archive version. Without it the first response's ETag is pinned for this object's lifetime. */
  constructor(private readonly url: string, private readonly read: RangeReader, pinnedEtag: string | null = null) { this.etag = pinnedEtag; this.pinned = pinnedEtag !== null; }
  private readonly pinned: boolean;
  rangeRequests = 0;
  private total: number | null = null;
  private readonly inflight = new Map<string, Promise<Entry[]>>();

  private async range(offset: number, length: number, signal: AbortSignal) {
    this.rangeRequests++;
    const r = await this.read({url: this.url, offset, length, signal, etag: this.etag});
    const norm = (t: string | null) => (t === null ? null : t.replace(/^W\//, ''));
    if (this.pinned && r.etag === null) throw new RangeProtocolError('archive-changed', 'The server sent no ETag, so the pinned archive version cannot be confirmed.');
    if (this.etag === null) this.etag = r.etag;
    else if (norm(r.etag) !== norm(this.etag)) throw new RangeProtocolError('archive-changed', this.pinned ? 'The archive is not the version this app expects.' : 'The archive changed on the server during the download.');
    // Without any ETag the total size is the only change signal left.
    if (r.total !== null) { if (this.total !== null && this.total !== r.total) throw new RangeProtocolError('archive-changed', 'The archive size changed during the download.'); this.total = r.total; }
    return r;
  }

  open(signal: AbortSignal): Promise<Header> {
    if (this.header) return Promise.resolve(this.header);
    // A failed or aborted open must not poison later calls.
    this.opening ??= (async () => {
      const first = await this.range(0, FIRST_READ, signal);
      const h = parseHeader(first.bytes, first.total);
      this.header = h;
      if (h.rootOffset + h.rootLength <= first.bytes.length) this.dirs.set(this.key(h.rootOffset, h.rootLength), this.decode(first.bytes.subarray(h.rootOffset, h.rootOffset + h.rootLength), h));
      return h;
    })().catch(e => { this.opening = null; throw e; });
    return this.opening;
  }
  private key(offset: number, length: number) { return `${offset}:${length}`; }
  private decode(compressed: Uint8Array, h: Header): Entry[] {
    return parseDirectory(decompress(compressed, h.internalCompression, MAX_DIR_RAW), {dataLength: h.dataLength, leafLength: h.leafLength});
  }
  private async directory(h: Header, offset: number, length: number, signal: AbortSignal): Promise<Entry[]> {
    const k = this.key(offset, length), hit = this.dirs.get(k);
    if (hit) { this.dirs.delete(k); this.dirs.set(k, hit); return hit; }       // refresh LRU position
    const pending = this.inflight.get(k); if (pending) return pending;     // concurrent workers share one request per directory
    const p = this.loadDirectory(h, k, offset, length, signal).finally(() => this.inflight.delete(k));
    this.inflight.set(k, p);
    return p;
  }
  private async loadDirectory(h: Header, k: string, offset: number, length: number, signal: AbortSignal): Promise<Entry[]> {
    if (length > MAX_DIR_COMPRESSED) throw new PmtilesFormatError('too-large', 'A directory is larger than allowed.');
    const r = await this.range(offset, length, signal);
    if (r.bytes.length !== length) throw new PmtilesFormatError('bad-directory', 'A directory read came back short.');
    const entries = this.decode(r.bytes, h);
    this.dirs.set(k, entries);
    if (this.dirs.size > MAX_DIR_CACHE) this.dirs.delete(this.dirs.keys().next().value as string);
    return entries;
  }

  /** The tile's stored bytes (after tile decompression), or null when the archive has no such tile. */
  async getTile(z: number, x: number, y: number, signal: AbortSignal): Promise<Uint8Array | null> {
    const h = await this.open(signal);
    if (z < h.minZoom || z > h.maxZoom) return null;
    const id = zxyToTileId(z, x, y);
    let dirOffset = h.rootOffset, dirLength = h.rootLength;
    for (let depth = 0; depth <= MAX_LEAF_DEPTH; depth++) {
      const entry = searchEntries(await this.directory(h, dirOffset, dirLength, signal), id);
      if (!entry) return null;
      if (entry.runLength > 0) {
        if (id - entry.tileId >= entry.runLength) return null;
        const r = await this.range(h.dataOffset + entry.offset, entry.length, signal);
        if (r.bytes.length !== entry.length) throw new PmtilesFormatError('bad-tile', 'A tile read came back short.');
        return decompress(r.bytes, h.tileCompression, MAX_RAW_TILE_BYTES);
      }
      dirOffset = h.leafOffset + entry.offset; dirLength = entry.length;
    }
    throw new PmtilesFormatError('bad-directory', 'Leaf directories are nested too deeply.');
  }
}
export {HEADER_BYTES};
