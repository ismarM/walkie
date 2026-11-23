import { createContext, useContext, type ReactNode } from 'react';
import { useRecords } from './use-records';

// One durable plans store per account. Two useRecords('plans') instances would each
// keep their own in-memory copy and could overwrite each other's AsyncStorage outbox.
export type PlansStore = ReturnType<typeof useRecords>;
const PlansStoreContext = createContext<PlansStore | null>(null);

export function PlansStoreProvider({uid, children}: {uid: string; children: ReactNode}) {
  const store = useRecords(uid, 'plans');
  return <PlansStoreContext.Provider value={store}>{children}</PlansStoreContext.Provider>;
}
export function usePlansStore(): PlansStore {
  const store = useContext(PlansStoreContext);
  if (!store) throw new Error('usePlansStore requires PlansStoreProvider.');
  return store;
}
