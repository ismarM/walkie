import { useEffect, useState, useRef } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRecords } from './use-records';
import { favoriteStorage, accountFavoriteStorage } from '../favorite-storage';
import { decodeFavorites, isCatalogueRouteId } from '../favorites';
import { homeRoutes } from '../home-routes';
const known = homeRoutes.map(r => r.id);
export const importConsentKey = (uid: string) => `walkie-f2-import:${encodeURIComponent(uid)}`;
export function useCloudFavorites(uid: string) {
  const store = useRecords(uid, 'favorites');
  const failed = useRef<{id:string; deleted:boolean}|null>(null);
  async function write(id:string, deleted:boolean) {
    failed.current = {id,deleted};
    try {await store.write(id,'true',deleted); failed.current = null; setError(null);}
    catch {setError('Sprememba ni bila shranjena. Poskusi znova.');}
  }
  const [error, setError] = useState<string|null>(null);
  const [importIds, setImportIds] = useState<string[]|null>(null);
  const [importing, setImporting] = useState(false);
  const ids = store.records.filter(r => (known.includes(r.id) || isCatalogueRouteId(r.id)) && r.payload === 'true').map(r => r.id);
  const consentKey = importConsentKey(uid);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (await AsyncStorage.getItem(consentKey)) return;
        const legacy = decodeFavorites(await favoriteStorage.read(), known);
        const account = decodeFavorites(await accountFavoriteStorage(uid).read(), known);
        const candidates = [...new Set([...legacy,...account])];
        if (!active || !candidates.length) return;
        Alert.alert('Prenesem lokalne priljubljene?', 'Na tej napravi so obstoječe priljubljene poti. Jih želiš kopirati v ta račun? Lokalni izvirnik ostane shranjen.', [
          {text:'Ne prenesi',onPress:() => {void AsyncStorage.setItem(consentKey,'declined').catch(() => setError('Izbire ni mogoče shraniti.'));}},
          {text:'Prenesi',onPress:() => setImportIds(candidates)},
        ]);
      } catch {if (active) setError('Lokalnih priljubljenih ni mogoče prebrati.');}
    })();
    return () => {active = false;};
  }, []);
  useEffect(() => {
    if (!importIds || !store.ready || store.busy || importing) return;
    setImporting(true);
    void (async () => {
      try {
        const next = importIds.find(id => !ids.includes(id));
        if (next) await store.write(next,'true');
        else {await AsyncStorage.setItem(consentKey,'imported'); setImportIds(null);}
      } catch {setError('Prenos priljubljenih ni uspel. Poskusi znova.'); setImportIds(null);}
      finally {setImporting(false);}
    })();
  }, [importIds, store.busy, store.ready, importing]);
  return {ids, ready:store.ready, synced:store.synced, busy:store.busy || importing, error:error ?? (store.status.startsWith('Brez povezave') || store.status.startsWith('Konflikt') || store.status.startsWith('Lokalnih') ? store.status : null),
    toggle(id:string) {if (!(known.includes(id) || isCatalogueRouteId(id))) return; void write(id, ids.includes(id));},
    retry() {setError(null); if (failed.current) void write(failed.current.id, failed.current.deleted); else void store.retry();},
  };
}
