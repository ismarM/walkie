import { getFirestore } from 'firebase/firestore';
import { firebaseAuth } from '../auth/firebase';
import { deleteRecords } from './cloud-records';

export const deleteCloudData = (uid: string): Promise<void> => deleteRecords(getFirestore(firebaseAuth().app), uid);
