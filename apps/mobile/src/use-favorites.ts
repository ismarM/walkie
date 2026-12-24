import { useEffect, useRef, useState } from 'react';
import { decodeFavorites, encodeFavorites, isCatalogueRouteId } from './favorites';
import { favoriteStorage, accountFavoriteStorage } from './favorite-storage';
import { homeRoutes } from './home-routes';

const knownIds = homeRoutes.map(route => route.id);

export function useFavorites(accountId?: string) {
  const storage = accountId ? accountFavoriteStorage(accountId) : favoriteStorage;
  const [ids, setIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  const operation = useRef<string[] | null>(null);

  async function load() {
    if (pending.current) return;
    pending.current = true; operation.current = null;
    setBusy(true); setError(null);
    try {
      const saved = decodeFavorites(await storage.read(), knownIds);
      if (mounted.current) {setIds(saved); setReady(true);}
    } catch {
      if (mounted.current) setError('Priljubljenih poti ni mogoče prebrati. Poskusi znova.');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function save(next: string[]) {
    if (pending.current) return;
    pending.current = true; operation.current = next;
    setBusy(true); setError(null);
    try {
      await storage.write(encodeFavorites(next, knownIds));
      // A heart is marked saved only after the local write succeeds.
      if (mounted.current) setIds(next);
    } catch {
      if (mounted.current) setError('Priljubljenih poti ni mogoče shraniti. Sprememba ni bila shranjena.');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true; void load();
    return () => {mounted.current = false;};
  }, []);

  return {ids, ready, synced: ready, busy, error,
    toggle(id: string) {
      if (!ready || pending.current || !(knownIds.includes(id) || isCatalogueRouteId(id))) return;
      void save(ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
    },
    retry() { if (operation.current !== null) void save(operation.current); else void load(); },
  };
}
