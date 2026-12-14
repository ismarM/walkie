import { Gunzip } from 'fflate';

// F8-PMTiles: the PMTiles v3 container format (https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md), parsed defensively.
// Everything here is pure: bytes in, values out. Input comes from the network, so every length, offset and count is validated and capped.

export class PmtilesFormatError extends Error {
  constructor(readonly code: 'bad-header' | 'bad-directory' | 'unsupported' | 'too-large' | 'bad-tile', message: string) { super(message); this.name = 'PmtilesFormatError'; }
}
const bad = (code: PmtilesFormatError['code'], m: string): never => { throw new PmtilesFormatError(code, m); };

export const HEADER_BYTES = 127;
export const MAX_ZOOM = 26;                               // tile ids stay below 2^53 up to z26
export const MAX_DIR_COMPRESSED = 4 * 1024 * 1024;        // a root directory is <= 16 KiB by spec; leaves are small too
export const MAX_DIR_RAW = 16 * 1024 * 1024;
export const MAX_READ_BYTES = 8 * 1024 * 1024;           // = MAX_RANGE_BYTES of the range reader: no single directory or tile read may exceed it
export const MAX_ENTRIES = 1_000_000;
export const MAX_RAW_TILE_BYTES = 5_000_000;              // keep equal to the pack store's tile cap

export type Compression = 'none' | 'gzip' | 'brotli' | 'zstd' | 'unknown';
export type PmtilesTileType = 'unknown' | 'mvt' | 'png' | 'jpeg' | 'webp' | 'avif';
const COMPRESSION: Compression[] = ['unknown', 'none', 'gzip', 'brotli', 'zstd'];
const TILE_TYPE: PmtilesTileType[] = ['unknown', 'mvt', 'png', 'jpeg', 'webp', 'avif'];

export type Header = {
  rootOffset: number; rootLength: number; metadataOffset: number; metadataLength: number; leafOffset: number; leafLength: number; dataOffset: number; dataLength: number;
  addressedTiles: number; tileEntries: number; tileContents: number; clustered: boolean;
  internalCompression: Compression; tileCompression: Compression; tileType: PmtilesTileType; minZoom: number; maxZoom: number;
  bounds: {minLon: number; minLat: number; maxLon: number; maxLat: number};
};

const u64 = (v: DataView, at: number): number => {
  const lo = v.getUint32(at, true), hi = v.getUint32(at + 4, true);
  if (hi >= 0x200000) bad('bad-header', 'A 64-bit field exceeds the safe integer range.');
  return hi * 0x1_0000_0000 + lo;
};

/** Parses and validates the fixed 127-byte header. `totalSize` (from Content-Range) lets every region be checked against the real file. */
export function parseHeader(bytes: Uint8Array, totalSize: number | null = null): Header {
  if (bytes.length < HEADER_BYTES) bad('bad-header', 'The archive header is truncated.');
  const magic = String.fromCharCode(...bytes.subarray(0, 7));
  if (magic !== 'PMTiles') bad('bad-header', 'Not a PMTiles archive.');
  if (bytes[7] !== 3) bad('unsupported', `PMTiles version ${bytes[7]} is not supported (only 3).`);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const comp = (at: number): Compression => COMPRESSION[bytes[at]!] ?? bad('bad-header', 'Unknown compression id.');
  const h: Header = {
    rootOffset: u64(v, 8), rootLength: u64(v, 16), metadataOffset: u64(v, 24), metadataLength: u64(v, 32), leafOffset: u64(v, 40), leafLength: u64(v, 48),
    dataOffset: u64(v, 56), dataLength: u64(v, 64), addressedTiles: u64(v, 72), tileEntries: u64(v, 80), tileContents: u64(v, 88), clustered: bytes[96] === 1,
    internalCompression: comp(97), tileCompression: comp(98), tileType: TILE_TYPE[bytes[99]!] ?? bad('bad-header', 'Unknown tile type.'),
    minZoom: bytes[100]!, maxZoom: bytes[101]!,
    bounds: {minLon: v.getInt32(102, true) / 1e7, minLat: v.getInt32(106, true) / 1e7, maxLon: v.getInt32(110, true) / 1e7, maxLat: v.getInt32(114, true) / 1e7},
  };
  if (h.minZoom > h.maxZoom || h.maxZoom > MAX_ZOOM) bad('bad-header', 'Invalid zoom range.');
  if (h.rootLength === 0 || h.rootLength > MAX_DIR_COMPRESSED) bad('bad-header', 'Invalid root directory length.');
  if (h.rootOffset < HEADER_BYTES) bad('bad-header', 'The root directory overlaps the header.');
  const regions: Array<[string, number, number]> = [['root directory', h.rootOffset, h.rootLength], ['metadata', h.metadataOffset, h.metadataLength], ['leaf directories', h.leafOffset, h.leafLength], ['tile data', h.dataOffset, h.dataLength]];
  for (const [name, off, len] of regions) {
    if (!Number.isSafeInteger(off + len)) bad('bad-header', `Invalid ${name} range.`);
    if (totalSize !== null && off + len > totalSize) bad('bad-header', `The ${name} lies beyond the end of the file.`);
  }
  const b = h.bounds;
  if (!(b.minLon <= b.maxLon && b.minLat <= b.maxLat && b.minLat >= -90 && b.maxLat <= 90 && b.minLon >= -180 && b.maxLon <= 180)) bad('bad-header', 'Invalid bounds.');
  return h;
}

// ---- tile ids (Hilbert curve, zoom-major) ----
const POW4 = (z: number) => 4 ** z;
export function zxyToTileId(z: number, x: number, y: number): number {
  if (!Number.isInteger(z) || z < 0 || z > MAX_ZOOM) throw new RangeError('zoom out of range');
  const n = 2 ** z;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) throw new RangeError('tile out of range');
  let acc = (POW4(z) - 1) / 3, tx = x, ty = y, d = 0;
  for (let s = n / 2; s > 0; s /= 2) {
    const rx = (tx & s) > 0 ? 1 : 0, ry = (ty & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) { if (rx === 1) { tx = s - 1 - tx; ty = s - 1 - ty; } const t = tx; tx = ty; ty = t; }
  }
  return acc + d;
}
export function tileIdToZxy(id: number): {z: number; x: number; y: number} {
  if (!Number.isSafeInteger(id) || id < 0) throw new RangeError('tile id out of range');
  let acc = 0;
  for (let z = 0; z <= MAX_ZOOM; z++) {
    const count = POW4(z);
    if (id < acc + count) {
      let t = id - acc, x = 0, y = 0;
      for (let s = 1; s < 2 ** z; s *= 2) {
        const rx = Math.floor(t / 2) % 2, ry = (t % 2) ^ rx;
        if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const tmp = x; x = y; y = tmp; }
        x += s * rx; y += s * ry; t = Math.floor(t / 4);
      }
      return {z, x, y};
    }
    acc += count;
  }
  throw new RangeError('tile id out of range');
}

// ---- directories ----
export type Entry = {tileId: number; offset: number; length: number; runLength: number};   // runLength 0 = pointer to a leaf directory

class Reader {
  pos = 0;
  constructor(private readonly b: Uint8Array) {}
  varint(): number {
    let result = 0, mul = 1;
    for (let i = 0; i < 8; i++) {                     // 8 groups of 7 bits = 56 bits, more than the 2^53 we can represent
      if (this.pos >= this.b.length) bad('bad-directory', 'A directory ends inside a number.');
      const byte = this.b[this.pos++]!;
      result += (byte & 0x7f) * mul;
      if ((byte & 0x80) === 0) { if (!Number.isSafeInteger(result)) bad('bad-directory', 'A number is too large.'); return result; }
      mul *= 128;
    }
    return bad('bad-directory', 'A number is too long.');
  }
}

/** Decodes a (decompressed) directory. `regionLength` = size of the region its offsets point into (tile data for tiles, leaf region for pointers). */
export function parseDirectory(raw: Uint8Array, limits: {dataLength: number; leafLength: number}): Entry[] {
  const r = new Reader(raw), count = r.varint();
  if (count === 0 || count > MAX_ENTRIES || count > raw.length / 4 + 1) bad('bad-directory', 'Implausible directory entry count.');   // 4 numbers per entry, each >= 1 byte
  const entries: Entry[] = new Array(count);
  let last = 0;
  for (let i = 0; i < count; i++) {
    last += r.varint();
    if (i > 0 && last <= entries[i - 1]!.tileId) bad('bad-directory', 'Directory entries are not strictly ascending.');
    entries[i] = {tileId: last, offset: 0, length: 0, runLength: 0};
  }
  for (let i = 0; i < count; i++) entries[i]!.runLength = r.varint();
  for (let i = 0; i < count; i++) entries[i]!.length = r.varint();
  for (let i = 0; i < count; i++) {
    const v = r.varint(), e = entries[i]!;
    e.offset = v === 0 && i > 0 ? entries[i - 1]!.offset + entries[i - 1]!.length : v - 1;
    if (e.offset < 0) bad('bad-directory', 'The first entry must have an explicit offset.');
    if (e.length === 0) bad('bad-directory', 'An entry has zero length.');
    const region = e.runLength === 0 ? limits.leafLength : limits.dataLength;
    if (e.offset + e.length > region) bad('bad-directory', 'An entry points outside its region.');
    if (e.length > MAX_READ_BYTES) bad('too-large', 'An entry is larger than allowed.');
  }
  if (r.pos !== raw.length) bad('bad-directory', 'Trailing bytes after the directory.');
  return entries;
}

/** Last entry with tileId <= target. */
export function searchEntries(entries: readonly Entry[], tileId: number): Entry | null {
  let lo = 0, hi = entries.length - 1, found: Entry | null = null;
  while (lo <= hi) { const mid = (lo + hi) >> 1, e = entries[mid]!; if (e.tileId <= tileId) { found = e; lo = mid + 1; } else hi = mid - 1; }
  return found;
}

// fflate's streaming inflater does not verify the gzip trailer, so a truncated or bit-flipped stream could silently yield partial data. The trailer (CRC-32 + length) is checked here.
let CRC_TABLE: Uint32Array | null = null;
const crc32 = (b: Uint8Array): number => {
  if (!CRC_TABLE) { CRC_TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function checkGzipTrailer(compressed: Uint8Array, out: Uint8Array) {
  if (compressed.length < 18) bad('bad-tile', 'Corrupt gzip data (too short).');
  const v = new DataView(compressed.buffer, compressed.byteOffset, compressed.byteLength);
  if (v.getUint32(compressed.length - 4, true) !== out.length % 0x1_0000_0000 || v.getUint32(compressed.length - 8, true) !== crc32(out)) bad('bad-tile', 'Corrupt gzip data (checksum mismatch).');
}

// ---- decompression with an output cap (a hostile or corrupt stream must not be able to exhaust memory) ----
export function decompress(bytes: Uint8Array, how: Compression, maxOut: number): Uint8Array {
  if (how === 'none') { if (bytes.length > maxOut) bad('too-large', 'Data exceeds the allowed size.'); return bytes; }
  if (how !== 'gzip') return bad('unsupported', `Compression "${how}" is not supported by this build.`);
  const chunks: Uint8Array[] = []; let total = 0, failure: PmtilesFormatError | Error | null = null;
  try {
    const g = new Gunzip((chunk, final) => {
      total += chunk.length;
      if (total > maxOut) { failure = new PmtilesFormatError('too-large', 'Decompressed data exceeds the allowed size.'); throw failure; }
      chunks.push(chunk); void final;
    });
    // Feed small slices: the inflater emits everything a push produces at once, so one big push could allocate ~1000x its size before the cap is checked.
    const SLICE = 2048;
    for (let at = 0; at < bytes.length; at += SLICE) g.push(bytes.subarray(at, Math.min(bytes.length, at + SLICE)), at + SLICE >= bytes.length);
  } catch (e) {
    if (failure) throw failure;
    return bad('bad-tile', `Corrupt gzip data (${(e as Error)?.message ?? e}).`);
  }
  let out: Uint8Array;
  if (chunks.length === 1) out = chunks[0]!;
  else { out = new Uint8Array(total); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; } }
  checkGzipTrailer(bytes, out);
  return out;
}
