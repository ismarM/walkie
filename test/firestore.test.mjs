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
test('F5P: only the owner can read and write a valid hiker profile', async () => {
 const env = await initializeTestEnvironment({projectId:'demo-walkie-f2',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 try {
  const alice = env.authenticatedContext('alice').firestore(), bob = env.authenticatedContext('bob').firestore(), guest = env.unauthenticatedContext().firestore();
  const path = 'users/alice/profile/hiker', at = '2026-12-06T10:00:00.000Z';
  const data = {schemaVersion:1,onboarding:{status:'completed',version:1,at},homeRegion:'gorenjska',preferredAreas:['julijske-alpe','karavanke'],
   experience:'regular',pace:'brisk',hikeLength:'half-day',updatedAt:at};
  const empty = {...data,onboarding:{status:'skipped',version:1,at},homeRegion:null,preferredAreas:[],experience:null,pace:null,hikeLength:null};
  await assertSucceeds(setDoc(doc(alice,path),empty));
  await assertSucceeds(setDoc(doc(alice,path),data));
  await assertSucceeds(setDoc(doc(alice,path),{...data,homeRegion:'outside-slovenia'}));
  await assertSucceeds(getDoc(doc(alice,path)));
  for (const db of [bob,guest]) {
   await assertFails(getDoc(doc(db,path))); await assertFails(setDoc(doc(db,path),data)); await assertFails(deleteDoc(doc(db,path)));
   await assertFails(getDocs(collection(db,'users/alice/profile')));
  }
  await assertFails(setDoc(doc(bob,'users/bob/profile/other'),data));
  const {updatedAt: _u, ...missing} = data;
  for (const bad of [
   {...data,extra:true}, missing, {...data,schemaVersion:2}, {...data,homeRegion:'ljubljana'}, {...data,preferredAreas:['karavanke','x']},
   {...data,preferredAreas:['karavanke','julijske-alpe','severovzhod','pohorje-kozjak']}, {...data,preferredAreas:'karavanke'},
   {...data,experience:'guru'}, {...data,pace:'fast'}, {...data,hikeLength:'week'}, {...data,onboarding:{status:'started',version:1,at}},
   {...data,onboarding:{status:'completed',version:1,at,extra:1}}, {...data,onboarding:'completed'}, {...data,updatedAt:42},
   {...data,email:'alice@example.org'},
  ]) await assertFails(setDoc(doc(alice,path),bad));
  await assertSucceeds(deleteDoc(doc(alice,path)));
  // The F2 envelope still cannot be written under the profile path, and plans stay protected.
  await assertFails(setDoc(doc(alice,'users/alice/profile/hiker'),{id:'hiker',version:'v1',deleted:false,payload:'{}'}));
 } finally {await env.cleanup();}
});
