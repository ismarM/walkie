import { offline, sha256HexBytes } from '@walkie/shared';

// F8-2: what a stored tile must look like. A response that is not a tile of the declared format (an HTML error page, a truncated body) is never stored.
export type Hasher = (bytes: Uint8Array) => string;
export const defaultHasher: Hasher = bytes => sha256HexBytes(bytes);
const startsWith = (b: Uint8Array, sig: readonly number[], at = 0) => b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);
export function looksLikeTile(format: offline.TileFormat, b: Uint8Array): boolean {
  if (b.length < 8) return false;
  switch (format) {
    case 'png': return b.length > 66 && startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'jpeg': return startsWith(b, [0xff, 0xd8, 0xff]);
    case 'webp': return startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8);
    case 'pbf': return startsWith(b, [0x1f, 0x8b]) || (b[0]! & 0x07) <= 5;   // gzip-compressed MVT, or a protobuf field key
  }
}
export const MAX_TILE_BYTES = 5_000_000;
