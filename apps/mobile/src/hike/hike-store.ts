import { FinishedHikeSchema, parseActiveHike, parseFinishedHike, serializeActiveHike, type ActiveHike, type FinishedHike, type ParseFailure } from '@walkie/shared';
import { journalName, parseSession, SESSION_FILE } from './background/background-hub';
import type { HikeFiles } from './hike-files';

// F7-3: one active hike per account, and finished hikes kept on the device for F9 history (spec §9). Account-keyed file names:
// another account never sees or restores them; sign-out leaves them for the same account only.
const SAFE_UID = /^[A-Za-z0-9_-]{1,128}$/;
const activeName = (uid: string) => { if (!SAFE_UID.test(uid)) throw new Error('Invalid account id.'); return `hike-active-${uid}.json`; };
// '.' cannot occur in an account id or a hike id, so one account's prefix can never match another's files.
const finishedPrefix = (uid: string) => { if (!SAFE_UID.test(uid)) throw new Error('Invalid account id.'); return `hike-finished-${uid}.`; };
const finishedName = (uid: string, id: string) => `${finishedPrefix(uid)}${id}.json`;

export type LoadedActive = {kind: 'none'} | {kind: 'found'; record: ActiveHike} | {kind: 'unreadable'; reason: ParseFailure};

export function createHikeStore(files: HikeFiles) {
  // Writes are serialised and coalesced: the newest record always wins and a slow write never overtakes a newer one.
  let chain: Promise<unknown> = Promise.resolve();
  const queue = <T>(job: () => Promise<T>): Promise<T> => { const next = chain.then(job, job); chain = next.catch(() => undefined); return next; };
  return {
    async loadActive(uid: string): Promise<LoadedActive> {
      const name = activeName(uid);
      const text = await files.read(name);
      if (text === null) return {kind: 'none'};
      const parsed = parseActiveHike(text);
      if (parsed.ok && parsed.record.uid === uid) return {kind: 'found', record: parsed.record};
      // Never half-loaded: the unreadable file is kept aside (renamed), the user is told.
      await files.rename(name, `hike-active-${uid}.unreadable-${Date.now()}.json`).catch(() => undefined);
      return {kind: 'unreadable', reason: parsed.ok ? 'corrupt' : parsed.reason};
    },
    saveActive: (record: ActiveHike) => queue(() => files.write(activeName(record.uid), serializeActiveHike(record))),
    clearActive: (uid: string) => queue(() => files.remove(activeName(uid))),
    /** Writes the finished hike first and only then removes the active record: finishing never loses the track. */
    finish: (record: FinishedHike) => queue(async () => {
      FinishedHikeSchema.parse(record);
      await files.write(finishedName(record.uid, record.id), JSON.stringify(record));
      await files.remove(activeName(record.uid));
    }),
    async listFinished(uid: string): Promise<FinishedHike[]> {
      const prefix = finishedPrefix(uid);
      const names = (await files.list()).filter(n => n.startsWith(prefix) && n.endsWith('.json'));
      const out: FinishedHike[] = [];
      for (const name of names) { const text = await files.read(name); const hike = text === null ? null : parseFinishedHike(text); if (hike && hike.uid === uid) out.push(hike); }
      return out.sort((a, b) => b.summary.startedAt - a.summary.startedAt);
    },
    deleteFinished: (uid: string, id: string) => queue(() => files.remove(finishedName(uid, id))),
    async deleteAllFinished(uid: string): Promise<number> {
      const prefix = finishedPrefix(uid);
      const names = (await files.list()).filter(n => n.startsWith(prefix) && n.endsWith('.json'));
      await queue(async () => { for (const name of names) await files.remove(name); });
      return names.length;
    },
    /** UI7 §6: everything of one account, also what is not listed (an unreadable record, a half-written file, the journal of a background hike). */
    async deleteAccount(uid: string): Promise<void> {
      const active = activeName(uid), finished = finishedPrefix(uid);
      const names = await files.list(), session = parseSession(await files.read(SESSION_FILE));
      const record = parseActiveHike(await files.read(active) ?? '');
      const hikes = [record.ok ? record.record.id : null, session?.uid === uid ? session.hikeId : null].filter(id => id !== null);
      const own = names.filter(name => name === active || name === `${active}.tmp` || name.startsWith(`hike-active-${uid}.unreadable-`) || name.startsWith(finished)
        || (name === SESSION_FILE && session?.uid === uid) || hikes.some(id => name === journalName(id)));
      await queue(async () => { for (const name of own) await files.remove(name); });
    },
  };
}
export type HikeStore = ReturnType<typeof createHikeStore>;

/** In-memory files for tests. */
export function memoryHikeFiles(initial: Record<string, string> = {}, options: {failWrites?: () => boolean} = {}): HikeFiles & {data: Map<string, string>} {
  const data = new Map(Object.entries(initial));
  return {data,
    read: async name => data.get(name) ?? null,
    write: async (name, text) => { if (options.failWrites?.()) throw new Error('disk full'); data.set(name, text); },
    append: async (name, text) => { data.set(name, (data.get(name) ?? '') + text); },
    remove: async name => { data.delete(name); },
    rename: async (from, to) => { const v = data.get(from); if (v !== undefined) { data.delete(from); data.set(to, v); } },
    list: async () => [...data.keys()],
  };
}
