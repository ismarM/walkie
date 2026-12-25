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
  /** Moves a file to a path that does not exist yet (one atomic step on the file system). */
  rename(from: string, to: string): Promise<void>;
  diskSpace(): {availableBytes: number; totalBytes: number};
}
export const TMP_SUFFIX = '.tmp';

/**
 * iOS `move(overwrite)` removes the target and then moves: a kill between the two leaves a complete `<name>.tmp` and NO `<name>`. For the small JSON control files
 * (index, manifest, journal) that window would lose a pack or a download's progress, so a read that finds "tmp present, target absent" promotes the tmp, provided it is
 * valid JSON (a half-written first-time tmp is not). Tiles are not covered: they are validated by size and hash and simply fetched again.
 */
export function withJsonRecovery<T extends OfflineFiles>(inner: T): T {
  const recover = async (p: string) => {
    if (!p.endsWith('.json') || (await inner.exists(p)) || !(await inner.exists(p + TMP_SUFFIX))) return;
    const text = await inner.readText(p + TMP_SUFFIX);
    try { JSON.parse(text ?? ''); } catch { return; }
    await inner.rename(p + TMP_SUFFIX, p);
  };
  return {...inner,
    async read(p: string) { await recover(p); return inner.read(p); }, async readText(p: string) { await recover(p); return inner.readText(p); },
    async exists(p: string) { await recover(p); return inner.exists(p); }, async size(p: string) { await recover(p); return inner.size(p); }};
}
