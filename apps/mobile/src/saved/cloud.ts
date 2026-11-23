import { getFirestore, collection, getDocs, doc, runTransaction } from 'firebase/firestore';
import { firebaseAuth } from '../auth/firebase';
export type CloudRecord = {id: string; version: string; deleted: boolean; payload: string};
function database() {return getFirestore(firebaseAuth().app);}
export async function fetchRecords(uid: string, kind: string): Promise<CloudRecord[]> {
  const result = await getDocs(collection(database(), 'users', uid, kind));
  return result.docs.map(d => d.data() as CloudRecord);
}
// Compare-and-set prevents silent overwrites from another device. Retrying the
// same operation is idempotent even after the server acknowledged but local IO failed.
export async function pushRecord(uid: string, kind: string, record: CloudRecord, base: string | null) {
  const ref = doc(database(), 'users', uid, kind, record.id);
  await runTransaction(database(), async tx => {
    const previous = await tx.get(ref);
    const version = previous.exists() ? previous.data().version : null;
    if (version === record.version) return;
    if (kind === 'favorites' && previous.exists() && previous.data().deleted === record.deleted && previous.data().payload === record.payload) return;
    if (version !== base) throw new Error('sync/conflict');
    tx.set(ref, record);
  });
}
