import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { accountFavoriteFile } from '../favorite-storage';
import { nativeHikeFiles } from '../hike/hike-files';
import { createHikeStore } from '../hike/hike-store';
import { packingStorageKey } from '../packing-progress';
import { cacheKey } from '../profile/HikerProfileProvider';
import { importConsentKey } from '../saved/use-cloud-favorites';
import { recordsKey } from '../saved/use-records';

/** The account whose data on this phone still has to go. Written before the account is deleted, so that closing the app cannot leave data behind. */
const PENDING = 'walkie-delete-local';

/** Everything this phone keeps for one account, and nothing of another one. The old favourites from before accounts belong to nobody and stay. */
async function deleteLocalData(uid: string): Promise<void> {
  const results = await Promise.allSettled([
    AsyncStorage.multiRemove([recordsKey(uid, 'plans'), recordsKey(uid, 'favorites'), importConsentKey(uid), packingStorageKey(uid), cacheKey(uid)]),
    createHikeStore(nativeHikeFiles).deleteAccount(uid),
    Promise.resolve().then(() => { const file = new File(Paths.document, accountFavoriteFile(uid)); if (file.exists) file.delete(); }),
    Promise.resolve().then(() => { const folder = new Directory(Paths.cache, 'walkie-export'); if (folder.exists) folder.delete(); }),
  ]);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
}
export async function planLocalDeletion(uid: string): Promise<void> { await AsyncStorage.setItem(PENDING, uid).catch(() => undefined); }
export async function forgetLocalDeletion(): Promise<void> { await AsyncStorage.removeItem(PENDING).catch(() => undefined); }
/** Never throws: what cannot be deleted now is tried again at the next start. */
export async function finishLocalDeletion(uid: string): Promise<void> {
  try { await deleteLocalData(uid); await forgetLocalDeletion(); } catch { /* the mark stays */ }
}
/** Once it is known who is signed in: an account that is signed in was not deleted, so its mark goes and its data stays. */
export async function settleLocalDeletion(signedIn: string | null): Promise<void> {
  const uid = await AsyncStorage.getItem(PENDING).catch(() => null);
  if (uid === null) return;
  if (uid === signedIn) await forgetLocalDeletion(); else await finishLocalDeletion(uid);
}
