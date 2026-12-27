// UI7 §6, AC10: the real cloud part of "Izbriši račun" under the real rules (npm run test:rules).
// CommonJS, so that this file and the application code share one copy of the Firebase SDK.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {initializeTestEnvironment, assertFails} from '@firebase/rules-unit-testing';
import {collection, doc, getDocs, setDoc, type Firestore} from 'firebase/firestore';
import {deleteRecords} from '../apps/mobile/src/account/cloud-records';

// Accounts of its own: the other file uses the same emulator at the same time.
const as = (context: {firestore(): unknown}) => context.firestore() as Firestore;
test('UI7: deleting an account removes every document of it, also deleted ones, and nothing of another account', async () => {
 const env = await initializeTestEnvironment({projectId:'demo-walkie-f2',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 try {
  const at = '2026-12-06T10:00:00.000Z';
  const profile = {schemaVersion:1,onboarding:{status:'skipped',version:1,at},homeRegion:null,preferredAreas:[],experience:null,pace:null,hikeLength:null,updatedAt:at};
  const count = 401; // more than one transaction
  for (const uid of ['cilka','drago']) {
   const db = as(env.authenticatedContext(uid));
   await setDoc(doc(db,`users/${uid}/profile/hiker`),profile);
   await setDoc(doc(db,`users/${uid}/favorites/storzic`),{id:'storzic',version:'v1',deleted:false,payload:'true'});
   await Promise.all(Array.from({length: uid === 'cilka' ? count : 2},(_,i) => setDoc(doc(db,`users/${uid}/plans/p${i}`),{id:`p${i}`,version:'v1',deleted:i % 2 === 0,payload:'{}'})));
  }
  const left = async (uid: string) => { let total = 0; await env.withSecurityRulesDisabled(async admin => { const db = as(admin);
   for (const kind of ['plans','favorites','profile']) total += (await getDocs(collection(db,`users/${uid}/${kind}`))).size; }); return total; };
  await assertFails(deleteRecords(as(env.authenticatedContext('drago')),'cilka'));
  await assertFails(deleteRecords(as(env.unauthenticatedContext()),'cilka'));
  assert.equal(await left('cilka'),count + 2);
  await deleteRecords(as(env.authenticatedContext('cilka')),'cilka');
  assert.equal(await left('cilka'),0);
  assert.equal(await left('drago'),4);
  await deleteRecords(as(env.authenticatedContext('cilka')),'cilka'); // nothing left: still fine
 } finally {await env.cleanup();}
});
