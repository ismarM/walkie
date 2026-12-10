// F8-2: the device-file boundary of the offline packs (injected, so everything above it is testable with fakes, fault injection and no device).
// Paths are RELATIVE to one account's root (`walkie-maps/<uid>/`); an instance can never address another account's files.
export interface OfflineFiles {
  read(path: string): Promise<Uint8Array | null>;
  readText(path: string): Promise<string | null>;
  /** Atomic: written to a temporary file and moved into place, so a crash never leaves a half-written target. Parent directories are created. */
  writeAtomic(path: string, data: Uint8Array | string): Promise<void>;
  exists(path: string): Promise<boolean>;
  size(path: string): Promise<number | null>;
  /** Deletes one file; a missing file is not an error (deletes are idempotent). */
  remove(path: string): Promise<void>;
  /** Deletes a directory tree; missing is not an error. */
  removeTree(path: string): Promise<void>;
  /** All files below `dir`, recursively, as paths relative to the account root. */
  listFiles(dir: string): Promise<string[]>;
  diskSpace(): {availableBytes: number; totalBytes: number};
}
export const TMP_SUFFIX = '.tmp';
