import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, type Firestore } from 'firebase/firestore';
import { deadline } from '../deadline';

const KINDS = ['plans', 'favorites'] as const;
const BATCH = 400, ROUNDS = 5; // Firestore allows 500 writes in one transaction

/**
 * Deletes every document of one account, also those already marked as deleted (UI7 §6). It reads from the server and repeats until
 * nothing is left, because a write that was already on its way can arrive in between. Transactions, unlike `deleteDoc`, are never
 * kept for later without a connection: after a failure nothing more is deleted behind the user's back.
 */
export async function deleteRecords(db: Firestore, uid: string): Promise<void> {
  for (let round = 0; round < ROUNDS; round++) {
    const [profile, ...lists] = await Promise.all([deadline(getDocFromServer(doc(db, 'users', uid, 'profile', 'hiker'))),
      ...KINDS.map(kind => deadline(getDocsFromServer(collection(db, 'users', uid, kind))))]);
    const refs = [...lists.flatMap(list => list.docs.map(item => item.ref)), ...(profile.exists() ? [profile.ref] : [])];
    if (!refs.length) return;
    for (let i = 0; i < refs.length; i += BATCH) await deadline(runTransaction(db, async tx => { for (const ref of refs.slice(i, i + BATCH)) tx.delete(ref); }));
  }
  throw new Error('account/not-empty');
}
