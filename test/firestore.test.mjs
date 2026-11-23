import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment, assertFails, assertSucceeds} from '@firebase/rules-unit-testing';
import {doc, setDoc, getDoc, getDocs, collection, deleteDoc} from 'firebase/firestore';
test('only owners can create, list, read, edit and delete plans and favorites', async () => {
 const env = await initializeTestEnvironment({projectId:'demo-walkie-f2',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 try {
  for(const kind of ['plans','favorites']) {
   const alice = env.authenticatedContext('alice').firestore(), bob = env.authenticatedContext('bob').firestore(), guest = env.unauthenticatedContext().firestore();
   const path = `users/alice/${kind}/one`, data = {id:'one',version:'v1',deleted:false,payload:'{}'};
   await assertSucceeds(setDoc(doc(alice,path),data));
   await assertSucceeds(getDoc(doc(alice,path)));
   await assertSucceeds(getDocs(collection(alice,`users/alice/${kind}`)));
   for(const db of [bob,guest]) {
    await assertFails(getDoc(doc(db,path))); await assertFails(getDocs(collection(db,`users/alice/${kind}`)));
    await assertFails(setDoc(doc(db,path),data)); await assertFails(deleteDoc(doc(db,path)));
   }
   await assertFails(setDoc(doc(alice,path),{...data,id:'wrong'}));
   await assertFails(setDoc(doc(alice,path),{...data,payload:42}));
   await assertFails(setDoc(doc(alice,path),{...data,extra:true}));
   await assertSucceeds(setDoc(doc(alice,path),{...data,version:'v2',deleted:true}));
   await assertSucceeds(deleteDoc(doc(alice,path)));
  }
  await assertFails(setDoc(doc(env.authenticatedContext('alice').firestore(),'users/alice/private/one'),{id:'one'}));
 } finally {await env.cleanup();}
});
