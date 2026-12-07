// GURS DMV 5 m (Digitalni model višin, 2007–2016) reader for the catalogue build: pure Node, no dependency.
// The data ships as 4 quadrant ZIPs of XYZ text sheets (D96/TM, EPSG:3794, 5 m grid, 2250 × 3000 m per sheet).
// Licence: CC BY 4.0, "Geodetska uprava RS" (GURS General Terms 2020). The ZIPs stay outside the repository.
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { inflateRawSync, constants } from 'node:zlib';

// --- WGS84 -> D96/TM (GRS80, transverse Mercator, lon0 15°E, k 0.9999, FE 500000, FN -5000000) -----------------------
const A = 6378137, F = 1 / 298.257222101, K0 = 0.9999, LON0 = 15 * Math.PI / 180, FE = 500000, FN = -5000000;
const E2 = F * (2 - F), EP2 = E2 / (1 - E2);
export function toD96(lon: number, lat: number): [number, number] {
  const phi = lat * Math.PI / 180, lambda = lon * Math.PI / 180;
  const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi);
  const N = A / Math.sqrt(1 - E2 * sin * sin), T = tan * tan, C = EP2 * cos * cos, AA = (lambda - LON0) * cos;
  const M = A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * phi - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * phi) - 35 * E2 ** 3 / 3072 * Math.sin(6 * phi));
  const x = K0 * N * (AA + (1 - T + C) * AA ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * AA ** 5 / 120) + FE;
  const y = K0 * (M + N * tan * (AA ** 2 / 2 + (5 - T + 9 * C + 4 * C * C) * AA ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * AA ** 6 / 720)) + FN;
  return [x, y];
}

// --- Minimal ZIP reader (central directory, deflate or stored, no ZIP64) ------------------------------------------
export type ZipEntry = {name: string; method: number; compressedSize: number; size: number; offset: number};
function readAt(fd: number, position: number, length: number): Buffer {
  const buffer = Buffer.alloc(length);
  const got = readSync(fd, buffer, 0, length, position);
  return got === length ? buffer : buffer.subarray(0, got);
}
export function listZip(path: string): ZipEntry[] {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const tail = readAt(fd, Math.max(0, size - 65557), Math.min(size, 65557));
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error(`${path}: not a ZIP file`);
    const count = tail.readUInt16LE(eocd + 10), cdSize = tail.readUInt32LE(eocd + 12), cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff) throw new Error(`${path}: ZIP64 is not supported`);
    const cd = readAt(fd, cdOffset, cdSize);
    const entries: ZipEntry[] = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error(`${path}: bad central directory`);
      const nameLength = cd.readUInt16LE(p + 28), extraLength = cd.readUInt16LE(p + 30), commentLength = cd.readUInt16LE(p + 32);
      entries.push({name: cd.toString('latin1', p + 46, p + 46 + nameLength), method: cd.readUInt16LE(p + 10), compressedSize: cd.readUInt32LE(p + 20),
        size: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42)});
      p += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
  } finally { closeSync(fd); }
}
function dataStart(fd: number, entry: ZipEntry): number {
  const header = readAt(fd, entry.offset, 30);
  if (header.readUInt32LE(0) !== 0x04034b50) throw new Error(`Bad local header for ${entry.name}`);
  return entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
}
export function readHead(path: string, entry: ZipEntry, bytes = 4096): string {
  const fd = openSync(path, 'r');
  try {
    const raw = readAt(fd, dataStart(fd, entry), Math.min(entry.compressedSize, bytes));
    return (entry.method === 0 ? raw : inflateRawSync(raw, {finishFlush: constants.Z_SYNC_FLUSH})).toString('latin1');
  } finally { closeSync(fd); }
}
export function readEntry(path: string, entry: ZipEntry): Buffer {
  const fd = openSync(path, 'r');
  try {
    const raw = readAt(fd, dataStart(fd, entry), entry.compressedSize);
    return entry.method === 0 ? raw : inflateRawSync(raw);
  } finally { closeSync(fd); }
}

// --- Sheets and sampling -----------------------------------------------------------------------------------------
export const DMV_STEP = 5;
type SheetRef = {zip: string; entry: ZipEntry; e0: number; n0: number};
type Sheet = {e0: number; n0: number; cols: number; rows: number; z: Float32Array};

export class Dmv {
  private sheets: SheetRef[] = [];
  private cache = new Map<SheetRef, Sheet>();
  private last: SheetRef | null = null;
  constructor(zipPaths: readonly string[], indexFile: string) {
    if (existsSync(indexFile)) this.sheets = JSON.parse(readFileSync(indexFile, 'utf8')) as SheetRef[];
    else {
      for (const zip of zipPaths) for (const entry of listZip(zip)) {
        if (!entry.name.toLowerCase().endsWith('.xyz')) continue;
        const [e0, n0] = readHead(zip, entry).split('\n')[0]!.trim().split(/\s+/).map(Number);
        if (Number.isFinite(e0) && Number.isFinite(n0)) this.sheets.push({zip, entry, e0: e0!, n0: n0!});
      }
      writeFileSync(indexFile, JSON.stringify(this.sheets));
    }
  }
  sheetCount() { return this.sheets.length; }
  private find(e: number, n: number): SheetRef | null {
    const hit = (s: SheetRef) => e >= s.e0 && e <= s.e0 + 2250 && n >= s.n0 && n <= s.n0 + 3000;
    if (this.last && hit(this.last)) return this.last;
    const found = this.sheets.find(hit) ?? null;
    if (found) this.last = found;
    return found;
  }
  private load(ref: SheetRef): Sheet {
    const cached = this.cache.get(ref);
    if (cached) return cached;
    const text = readEntry(ref.zip, ref.entry).toString('latin1');
    const cols = Math.floor(2250 / DMV_STEP) + 1, rows = Math.floor(3000 / DMV_STEP) + 1;
    const z = new Float32Array(cols * rows).fill(NaN);
    for (const line of text.split('\n')) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 3) continue;
      const i = Math.round((Number(parts[0]) - ref.e0) / DMV_STEP), j = Math.round((Number(parts[1]) - ref.n0) / DMV_STEP);
      const value = Number(parts[2]);
      if (i >= 0 && i < cols && j >= 0 && j < rows && Number.isFinite(value) && value > -100) z[j * cols + i] = value;
    }
    const sheet = {e0: ref.e0, n0: ref.n0, cols, rows, z};
    if (this.cache.size >= 6) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(ref, sheet);
    return sheet;
  }
  /** Height at a grid point (E, N multiples of 5 m from the sheet origin), or null outside the data. */
  gridValue(e: number, n: number): number | null {
    const ref = this.find(e, n);
    if (!ref) return null;
    const sheet = this.load(ref);
    const value = sheet.z[Math.round((n - sheet.n0) / DMV_STEP) * sheet.cols + Math.round((e - sheet.e0) / DMV_STEP)]!;
    return Number.isNaN(value) ? null : value;
  }
  /** Bilinear height at WGS84 lon/lat, or null when the point or a neighbour cell has no data. */
  elevationAt(lon: number, lat: number): number | null {
    const [e, n] = toD96(lon, lat);
    const e5 = Math.floor(e / DMV_STEP) * DMV_STEP, n5 = Math.floor(n / DMV_STEP) * DMV_STEP;
    const tx = (e - e5) / DMV_STEP, ty = (n - n5) / DMV_STEP;
    const v00 = this.gridValue(e5, n5), v10 = this.gridValue(e5 + DMV_STEP, n5), v01 = this.gridValue(e5, n5 + DMV_STEP), v11 = this.gridValue(e5 + DMV_STEP, n5 + DMV_STEP);
    const values = [v00, v10, v01, v11];
    if (values.some(v => v === null)) {
      const known = values.filter((v): v is number => v !== null);
      return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
    }
    return (v00! * (1 - tx) + v10! * tx) * (1 - ty) + (v01! * (1 - tx) + v11! * tx) * ty;
  }
  /** Highest grid value within `radius` metres (spot-height check, spec C8). */
  maxWithin(lon: number, lat: number, radius: number): number | null {
    const [e, n] = toD96(lon, lat);
    let best: number | null = null;
    for (let x = Math.floor((e - radius) / DMV_STEP) * DMV_STEP; x <= e + radius; x += DMV_STEP) {
      for (let y = Math.floor((n - radius) / DMV_STEP) * DMV_STEP; y <= n + radius; y += DMV_STEP) {
        if (Math.hypot(x - e, y - n) > radius) continue;
        const value = this.gridValue(x, y);
        if (value !== null && (best === null || value > best)) best = value;
      }
    }
    return best;
  }
}
