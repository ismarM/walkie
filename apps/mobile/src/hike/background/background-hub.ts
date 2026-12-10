import type { Fix } from '@walkie/shared';
import type { HikeFiles } from '../hike-files';

/**
 * F7-4 background fix hub (experimental, behind the development gate). The OS location task can run when no React tree exists, so
 * everything here is plain code over an injected file boundary:
 *  - a *session marker* proves that a hike the user started is still active. No marker → the task is an orphan and stops itself, so
 *    nothing ever keeps tracking in the background without an active hike (AGENTS.md: "Nothing else may track in the background");
 *  - every delivered fix is appended to a journal first (durable), then handed to the live controller if there is one. After a kill the
 *    controller replays the journal beyond its own cursor, so recorded GPS points are not lost between two saves.
 */
export const SESSION_FILE = 'hike-bgsession.json';
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const JOURNAL_PREFIX = 'hike-bgfixes-';
export const journalName = (hikeId: string) => { if (!SAFE_ID.test(hikeId)) throw new Error('Invalid hike id.'); return `${JOURNAL_PREFIX}${hikeId}.jsonl`; };
export const MAX_JOURNAL_FIXES = 30_000;

export type BackgroundSession = {v: 1; uid: string; hikeId: string; startedAt: number};
export type HubListener = {onFixes(fixes: Fix[]): void; onError(error: unknown): void};

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
export function parseSession(text: string | null): BackgroundSession | null {
  if (text === null) return null;
  try {
    const j = JSON.parse(text) as Partial<BackgroundSession>;
    return j && j.v === 1 && typeof j.uid === 'string' && typeof j.hikeId === 'string' && SAFE_ID.test(j.hikeId) && finite(j.startedAt) ? j as BackgroundSession : null;
  } catch { return null; }
}
/** Tolerant journal reader: a torn or foreign line is skipped, never fatal. Result is ordered, de-duplicated by timestamp and capped. */
export function parseJournal(text: string | null, afterT: number): Fix[] {
  if (!text) return [];
  const byT = new Map<number, Fix>();
  for (const line of text.split('\n')) {
    if (!line) continue;
    try {
      const j = JSON.parse(line) as Partial<Fix>;
      if (!finite(j.t) || !finite(j.latitude) || !finite(j.longitude) || Math.abs(j.latitude) > 90 || Math.abs(j.longitude) > 180) continue;
      if (j.t <= afterT || byT.has(j.t)) continue;
      byT.set(j.t, {t: j.t, latitude: j.latitude, longitude: j.longitude, accuracyM: finite(j.accuracyM) ? j.accuracyM : null, speedMps: finite(j.speedMps) ? j.speedMps : null});
    } catch { /* torn line */ }
  }
  return [...byT.values()].sort((a, b) => a.t - b.t).slice(-MAX_JOURNAL_FIXES);
}
const encode = (fix: Fix) => JSON.stringify({t: fix.t, latitude: fix.latitude, longitude: fix.longitude, accuracyM: fix.accuracyM, speedMps: fix.speedMps}) + '\n';

export type HubDeps = {files: HikeFiles; now(): number; /** Stops the OS location updates (the headless path needs it for orphans). */ stopOs(): Promise<void>};

export function createBackgroundHub(deps: HubDeps) {
  let listener: HubListener | null = null;
  let session: BackgroundSession | null = null;
  let sessionLoaded = false;
  // Appends are serialised so a journal line is never interleaved or reordered.
  let chain: Promise<unknown> = Promise.resolve();
  const queue = <T>(job: () => Promise<T>): Promise<T> => { const next = chain.then(job, job); chain = next.catch(() => undefined); return next; };

  async function currentSession(): Promise<BackgroundSession | null> {
    if (!sessionLoaded) { session = parseSession(await deps.files.read(SESSION_FILE).catch(() => null)); sessionLoaded = true; }
    return session;
  }
  return {
    /** The hike owner declares an active hike. Returns once the marker is durable (the OS task must not start before). */
    async open(next: {uid: string; hikeId: string}): Promise<void> {
      journalName(next.hikeId);                                   // validates the id
      const previous = await currentSession();
      if (previous && previous.hikeId !== next.hikeId) await deps.files.remove(journalName(previous.hikeId)).catch(() => undefined);
      const marker: BackgroundSession = {v: 1, uid: next.uid, hikeId: next.hikeId, startedAt: deps.now()};
      await queue(() => deps.files.write(SESSION_FILE, JSON.stringify(marker)));
      session = marker; sessionLoaded = true;
    },
    /** No active session any more: late deliveries become no-ops. The journal stays for recovery until `clear`. */
    async close(): Promise<void> {
      session = null; sessionLoaded = true; listener = null;
      await queue(() => deps.files.remove(SESSION_FILE));
    },
    setListener(next: HubListener | null) { listener = next; },
    /** Removes a hike's journal (finish, discard, orphan cleanup). */
    async clear(hikeId: string): Promise<void> { await queue(() => deps.files.remove(journalName(hikeId))); },
    /** Deletes every journal except the active hike's (they hold GPS tracks that nothing owns any more). */
    async sweep(keepHikeId: string | null): Promise<void> {
      const keep = keepHikeId && SAFE_ID.test(keepHikeId) ? journalName(keepHikeId) : null;
      for (const name of await deps.files.list()) if (name.startsWith(JOURNAL_PREFIX) && name !== keep) await queue(() => deps.files.remove(name)).catch(() => undefined);
    },
    async session(): Promise<BackgroundSession | null> { sessionLoaded = false; return currentSession(); },
    /** Fixes the OS delivered after `afterT` (for restore). */
    async recovered(hikeId: string, afterT: number): Promise<Fix[]> { await chain.catch(() => undefined); return parseJournal(await deps.files.read(journalName(hikeId)).catch(() => null), afterT); },
    /** Entry point of the OS task. */
    async deliver(fixes: Fix[]): Promise<void> {
      if (fixes.length === 0) return;
      const active = await currentSession();
      if (!active) { await deps.stopOs().catch(() => undefined); return; }       // orphan task: nobody owns it, so it must not keep tracking
      const lines = fixes.map(encode).join('');
      await queue(() => deps.files.append(journalName(active.hikeId), lines)).catch(() => undefined);   // a full disk must not stop live tracking
      // The session ended or changed while appending (finish, discard, a newer hike): do not resurrect its journal or feed the new listener.
      if (session?.hikeId !== active.hikeId) { await queue(() => deps.files.remove(journalName(active.hikeId))).catch(() => undefined); return; }
      listener?.onFixes(fixes);
    },
    fail(error: unknown) { listener?.onError(error); },
  };
}
export type BackgroundHub = ReturnType<typeof createBackgroundHub>;
