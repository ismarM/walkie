// Non-cryptographic identity hash (two cyrb53 lanes → 106 bits, 28 hex chars).
// It detects "is this the same value", never authenticity. No dependency.
function cyrb53(text: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
export function fingerprintOf(value: unknown): string {
  const text = JSON.stringify(value);
  return cyrb53(text, 0).toString(16).padStart(14, '0') + cyrb53(text, 7).toString(16).padStart(14, '0');
}
export const FINGERPRINT_PATTERN = /^[0-9a-f]{28}$/;
