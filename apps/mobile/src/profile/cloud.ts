import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import { HikerProfileSchema, type HikerProfile } from '@walkie/shared';
import { firebaseAuth } from '../auth/firebase';

// F5P Firestore boundary: one typed document per account, users/{uid}/profile/hiker.
// "missing" is a definitive answer from the server; any failure is thrown instead.
export type ProfileFetch = {kind: 'found'; data: unknown} | {kind: 'missing'};
const ref = (uid: string) => doc(getFirestore(firebaseAuth().app), 'users', uid, 'profile', 'hiker');

export async function fetchProfile(uid: string): Promise<ProfileFetch> {
  const snapshot = await getDoc(ref(uid));
  return snapshot.exists() ? {kind: 'found', data: snapshot.data()} : {kind: 'missing'};
}
/** Last write wins per document; the strict schema guarantees only valid data is ever written. */
export async function saveProfile(uid: string, profile: HikerProfile): Promise<void> {
  await setDoc(ref(uid), HikerProfileSchema.parse(profile));
}
