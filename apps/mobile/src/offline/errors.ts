export type DownloadErrorCode = 'busy' | 'not-confirmed' | 'offline-not-permitted' | 'unsupported-source' | 'budget' | 'disk-full' | 'network' | 'http' | 'invalid-tile' | 'cancelled' | 'plan-mismatch' | 'integrity';
/** Typed failure of a pack operation. `resumable` = the journal is kept and a retry continues where this stopped. */
export class PackError extends Error {
  constructor(readonly code: DownloadErrorCode, message: string, readonly resumable = false, readonly detail?: unknown) { super(message); this.name = 'PackError'; }
}
