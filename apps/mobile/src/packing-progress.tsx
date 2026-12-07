import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { parsePackingMap, prunePackingMap, setPackingEntry, type ChecklistItemId, type PackingMap } from '@walkie/shared';

// F5R: packing checklist progress of SAVED plans, per account, on this device only. It is stored next to (not inside)
// the saved plan, so ticking never bumps a plan revision or conflicts with editing and sync. Unsaved plans keep their
// ticks in the session; saving binds them to the new plan ID.

export const packingStorageKey = (uid: string) => `walkie-packing-v1:${encodeURIComponent(uid)}`;

export type PackingProgress = {
  loaded: boolean;
  get(planId: string): ChecklistItemId[] | undefined;
  set(planId: string, items: ChecklistItemId[]): void;
  remove(planId: string): void;
};
const PackingProgressContext = createContext<PackingProgress | null>(null);

export function PackingProgressProvider({uid, children, now = () => new Date()}: {uid: string; children: ReactNode; now?: () => Date}) {
  const key = packingStorageKey(uid);
  const map = useRef<PackingMap>({});
  const touched = useRef(new Set<string>());   // changed before the stored map arrived: the local change wins
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    // Tolerates a failing or unavailable storage: progress then simply starts empty.
    void Promise.resolve().then(() => AsyncStorage.getItem(key)).then(raw => parsePackingMap(raw ?? null), () => ({} as PackingMap)).then(stored => {
      if (!active) return;
      for (const [id, entry] of Object.entries(stored)) if (!touched.current.has(id) && !(id in map.current)) map.current[id] = entry;
      setLoaded(true); setVersion(value => value + 1);
    });
    return () => { active = false; };
  }, [key]);
  const value = useMemo<PackingProgress>(() => {
    // Writes are serialised so an older snapshot can never overwrite a newer one.
    const persist = () => {
      const snapshot = JSON.stringify(prunePackingMap(map.current));
      queue.current = queue.current.then(() => AsyncStorage.setItem(key, snapshot)).catch(() => {});
    };
    return {
      loaded,
      get: id => map.current[id]?.items,
      set(id, items) {
        const next = setPackingEntry(map.current, id, items, now());
        if (next === map.current) return;
        touched.current.add(id); map.current = next;
        persist(); setVersion(v => v + 1);
      },
      remove(id) {
        touched.current.add(id);
        if (!(id in map.current)) return;
        const {[id]: _removed, ...rest} = map.current; map.current = rest;
        persist(); setVersion(v => v + 1);
      },
    };
  }, [key, loaded, version]);
  return <PackingProgressContext.Provider value={value}>{children}</PackingProgressContext.Provider>;
}
/** Null outside an account (tests, previews): progress then lives only in the session. */
export const usePackingProgress = () => useContext(PackingProgressContext);
