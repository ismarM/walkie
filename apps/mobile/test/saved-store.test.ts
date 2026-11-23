import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,enqueue,mergeRemote,acknowledge,validRecord} from '../src/saved/store';
const record = (version:string) => ({id:'p1',version,deleted:false,payload:'{}'});
test('durable outbox survives restart, merges without losing edits, acknowledges idempotently',()=>{
 const first = enqueue(emptyState(),record('v1'));
 const restored = JSON.parse(JSON.stringify(first));
 const next = enqueue(restored,record('v2'));
 assert.equal(next.pending.p1.base,null);
 assert.equal(mergeRemote(next,[record('remote')]).records.p1.version,'v2');
 assert.ok(acknowledge(next,record('v1')).pending.p1);
 assert.deepEqual(acknowledge(next,record('v2')).pending,{});
 assert.equal(Object.keys(next.records).length,1);
});
test('existing cloud revision retained for compare-and-set and deletions survive restart',()=>{
 const state = mergeRemote(emptyState(),[record('remote')]);
 const next = enqueue(state,{...record('v2'),deleted:true});
 assert.equal(next.pending.p1.base,'remote');
 assert.equal(JSON.parse(JSON.stringify(next)).records.p1.deleted,true);
 assert.equal(validRecord({...record('v1'),payload:'a'.repeat(350000)}),false);
 assert.equal(validRecord({...record('v1'),id:'../bad'}),false);
});
