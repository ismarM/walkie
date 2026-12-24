import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { createCatalogueClient, sha256Hex, type CatalogueClient, type CatalogueErrorCode, type CatalogueState, type CatalogueStore, type CatalogueFetch,
  type RouteResult, type RouteSummary } from '@walkie/shared';
import { catalogueBaseUrl } from './catalogue-config';
import { createFileCatalogueStore } from './file-store';
import { nativeCatalogueFiles } from './native-fs';

// F6C C3: the app's single view of the static catalogue (spec §9). Cache first: Home renders from the saved index at once,
// then the manifest is checked. A failed check keeps what is on the device and says so. No component talks to the network.

export type CatalogueData = {
  /** `loading`: reading the cache or checking the server for the first time. `unconfigured`: no API URL, so nothing to fetch. */
  status: 'unconfigured' | 'loading' | 'ready' | 'unavailable';
  routes: readonly RouteSummary[];
  /** `fresh` = confirmed by the server this session; `stale` = shown from the device cache. */
  freshness: 'fresh' | 'stale' | null;
  /** When the server last confirmed this catalogue (ms), for "posodobljeno {datum}". */
  checkedAt: number | null;
  version: string | null;
  error: {code: CatalogueErrorCode; message: string} | null;
  refreshing: boolean;
  refresh(): Promise<void>;
  getRoute(id: string): Promise<RouteResult>;
  summary(id: string): RouteSummary | null;
};

export const EMPTY_CATALOGUE: CatalogueData = {
  status: 'unconfigured', routes: [], freshness: null, checkedAt: null, version: null, error: null, refreshing: false,
  async refresh() {}, async getRoute() { throw new Error('The catalogue is not available.'); }, summary: () => null,
};
const CatalogueContext = createContext<CatalogueData | null>(null);

/** Screens that also run without a catalogue (tests, no API URL) read the empty one instead of throwing. */
export const useCatalogue = (): CatalogueData => useContext(CatalogueContext) ?? EMPTY_CATALOGUE;

export function CatalogueProvider({children, apiUrl = process.env.EXPO_PUBLIC_API_URL, store, fetcher, pinned = [], client: injected}: PropsWithChildren<{
  apiUrl?: string | undefined; store?: CatalogueStore; fetcher?: CatalogueFetch; pinned?: readonly string[]; client?: CatalogueClient;
}>) {
  const baseUrl = catalogueBaseUrl(apiUrl);
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;
  const client = useMemo(() => injected ?? (baseUrl ? createCatalogueClient({
    baseUrl, sha256: sha256Hex, store: store ?? createFileCatalogueStore(nativeCatalogueFiles),
    fetch: fetcher ?? ((url, init) => fetch(url, init)), pinned: () => pinnedRef.current,
  }) : null), [baseUrl, injected, store, fetcher]);
  const [state, setState] = useState<CatalogueState | null>(null);
  const [status, setStatus] = useState<CatalogueData['status']>(client ? 'loading' : 'unconfigured');
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const refresh = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const next = await client.sync();
      if (!mounted.current) return;
      setState(next);
      setStatus(next.index ? 'ready' : 'unavailable');
    } finally { if (mounted.current) setRefreshing(false); }
  }, [client]);

  useEffect(() => {
    if (!client) { setStatus('unconfigured'); return; }
    let live = true;
    setStatus('loading');
    void (async () => {
      const cached = await client.cached();
      if (!live) return;
      if (cached.index) { setState(cached); setStatus('ready'); }   // first paint from the device, no network wait
      await refresh();
      if (live && !cached.index) setStatus(current => (current === 'loading' ? 'unavailable' : current));
    })();
    return () => { live = false; };
  }, [client, refresh]);

  const byId = useMemo(() => new Map((state?.index?.routes ?? []).map(route => [route.id, route])), [state]);
  const value = useMemo<CatalogueData>(() => ({
    status, routes: state?.index?.routes ?? [], freshness: state?.index ? (state.state === 'fresh' ? 'fresh' : 'stale') : null,
    checkedAt: state?.checkedAt ?? null, version: state?.version ?? null, error: state?.error ?? null, refreshing, refresh,
    getRoute: async id => { if (!client) throw new Error('The catalogue is not available.'); return client.getRoute(id); },
    summary: id => byId.get(id) ?? null,
  }), [status, state, refreshing, refresh, client, byId]);
  // Keep favourites and saved-plan routes on the device: warm them once the index is there.
  useEffect(() => {
    if (!client || !state?.index || state.state !== 'fresh') return;
    const wanted = pinnedRef.current.filter(id => byId.has(id));
    if (wanted.length) void client.prefetch(wanted.slice(0, 20));
  }, [client, state, byId]);
  return <CatalogueContext.Provider value={value}>{children}</CatalogueContext.Provider>;
}
