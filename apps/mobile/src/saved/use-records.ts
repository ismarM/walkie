import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { acknowledge, emptyState, enqueue, mergeRemote, validRecord, type State } from './store';
import { fetchRecords, pushRecord, type CloudRecord } from './cloud';
async function deadline<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {return await Promise.race([operation, new Promise<never>((_, reject) => {timer = setTimeout(() => reject(new Error('sync/timeout')), 12000);})]);}
  finally {clearTimeout(timer);}
}
/** What needs the user's attention; null while everything is stored or simply waiting to sync. */
export type RecordsProblem = 'offline' | 'conflict' | 'unreadable';
export function useRecords(uid: string, kind: 'plans'|'favorites') {
  const key = `walkie-f2:${encodeURIComponent(uid)}:${kind}`;
  const state = useRef<State>(emptyState());
  const alive = useRef(true), lock = useRef(false), loaded = useRef(false);
  const [records, setRecords] = useState<CloudRecord[]>([]);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Nalaganje …');
  const [problem, setProblem] = useState<RecordsProblem | null>(null);
  // False until the account's records were read once in this session: an empty local list alone does not mean "none".
  const [synced, setSynced] = useState(false);
  async function persist(next: State) {
    if (!alive.current) return;
    await AsyncStorage.setItem(key, JSON.stringify(next)); state.current = next;
    if (alive.current) setRecords(Object.values(next.records).filter(r => !r.deleted));
  }
  async function sync() {
    if (lock.current || !loaded.current || !alive.current) return;
    lock.current = true;
    if (alive.current) setBusy(true);
    try {
      let failure: unknown;
      for (const {record, base} of Object.values(state.current.pending)) {
        if (!alive.current) return;
        try {
          await deadline(pushRecord(uid, kind, record, base));
          await persist(acknowledge(state.current, record));
        } catch (e) {failure = e;}
      }
      const remote = await deadline(fetchRecords(uid, kind));
      if (!remote.every(validRecord)) throw new Error('Invalid cloud data');
      await persist(mergeRemote(state.current, remote));
      if (alive.current) setSynced(true);
      if (failure) throw failure;
      if (alive.current) {setStatus('Sinhronizirano'); setProblem(null);}
    } catch (e) {
      if (!alive.current) return;
      const conflict = e instanceof Error && e.message === 'sync/conflict';
      setProblem(conflict ? 'conflict' : 'offline');
      setStatus(conflict ? 'Konflikt z drugo napravo. Lokalna različica je ohranjena. Shrani kopijo načrta.'
        : 'Brez povezave ali napaka sinhronizacije. Lokalni podatki so ohranjeni. Poskusi znova.');
    } finally {lock.current = false; if (alive.current) setBusy(false);}
  }
  async function load() {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const next = JSON.parse(raw) as State;
        if (!next.records || !next.pending || !Object.values(next.records).every(validRecord) ||
            !Object.values(next.pending).every(p => validRecord(p.record) && (p.base === null || typeof p.base === 'string'))) throw new Error();
        state.current = next;
      }
      if (!alive.current) return;
      setRecords(Object.values(state.current.records).filter(r => !r.deleted)); loaded.current = true; setReady(true); setProblem(null);
      void sync();
    } catch {if (alive.current) {setStatus('Lokalnih podatkov ni mogoče prebrati. Ponovno odpri aplikacijo.'); setProblem('unreadable');}}
  }
  useEffect(() => {
    alive.current = true;
    void load();
    const sub = AppState.addEventListener('change', s => {if (s === 'active') void sync();});
    const timer = setInterval(() => {void sync();}, 30000);
    return () => {alive.current = false; sub.remove(); clearInterval(timer);};
  }, []);
  return {records, ready, busy, status, problem, synced, sync,
    /** Reads the local copy again if that failed; otherwise syncs now. */
    async retry() {if (loaded.current) await sync(); else await load();},
    async write(id: string, payload: string, deleted = false) {
      if (!ready || lock.current) throw new Error('busy');
      const record = {id, payload, deleted, version:`${Date.now()}-${Math.random().toString(36).slice(2)}`};
      if (!validRecord(record)) throw new Error('invalid');
      lock.current = true; setBusy(true);
      try {await persist(enqueue(state.current, record)); setStatus('Shranjeno na napravi; čaka na sinhronizacijo.');}
      finally {lock.current = false; setBusy(false);}
      void sync();
    },
  };
}
