import assert from "node:assert/strict";
import { flushProfileEncryptedOutbox, reconcileProfileEncryptedSnapshot, profileRecordDocumentId } from "../profile-cloud-sync.mjs";
import { compareUpdatedAt, makeDeleteTombstone } from "../sync-core.mjs";

const profileId="owner";
const encryptedRecord=(id,updatedAt)=>({id:`owner::${encodeURIComponent(id)}`,logicalId:id,profileId,
  kind:"family-encrypted-v1",familyEncrypted:true,data:{__niumiFamilyEncryptedV1:{envelope:{ciphertext:"opaque"}}},updatedAt});
const encryptedPreference=(key,updatedAt)=>({key,value:{__niumiFamilyEncryptedV1:true,packet:{ciphertext:"opaque"}},updatedAt});
const record={...encryptedRecord("r1","2026-12-19T10:00:00.000Z"),id:"r1"};
const preference=encryptedPreference("profile:owner:settings","2026-12-19T10:00:00.000Z");
const operations=[
 {opId:"record:r1",entity:"record",action:"upsert",id:"r1",profileId,payload:record,updatedAt:record.updatedAt},
 {opId:"preference:profile:owner:settings",entity:"preference",action:"upsert",id:preference.key,profileId,payload:preference,updatedAt:preference.updatedAt}
];
const pending=operations.slice(),settled=[];
const remoteRecords=new Map(),remotePreferences=new Map();
const storage={
 async allOutbox(){return pending.slice();},
 async settleOutboxResult(op,result){settled.push({op,result});pending.splice(pending.findIndex(x=>x.opId===op.opId),1);return {applied:true};},
 async applyRemoteRecord(row){return row.updatedAt==="2026-12-19T11:00:00.000Z"?{applied:true}:{applied:false,reason:"stale"};},
 async applyRemotePreference(row){return row.updatedAt==="2026-12-19T11:00:00.000Z";}
};
const transport={
 async mergeRecord(id,op){
   const remote=remoteRecords.get(id)||null;
   if(op.action==="delete"){
     if(!remote||remote._deleted||compareUpdatedAt(op,remote)>=0){
       const tombstone={...makeDeleteTombstone(op.id,op.updatedAt),id:op.id,logicalId:op.id,profileId,documentId:id};
       remoteRecords.set(id,tombstone);return {outcome:"deleted",remote:tombstone};
     }
     return {outcome:"remote-wins",remote};
   }
   if(!remote||compareUpdatedAt(op.payload,remote)>0){
     const wire={...op.payload,id:`owner::${encodeURIComponent(op.id)}`,documentId:id};remoteRecords.set(id,wire);return {outcome:"local-wins",remote:wire};
   }
   return {outcome:remote._deleted?"already-deleted":"remote-wins",remote};
 },
 async mergePreference(id,op){
   const remote=remotePreferences.get(id)||null;
   if(!remote||compareUpdatedAt(op.payload,remote)>0){
     remotePreferences.set(id,op.payload);return {outcome:"local-wins",remote:op.payload};
   }
   return {outcome:"remote-wins",remote};
 }
};
assert.equal(profileRecordDocumentId("owner","r1"),"profile:owner:record:r1");
const summary=await flushProfileEncryptedOutbox({storage,profileId,transport});
assert.deepEqual(summary,{sent:2,settled:2,remoteWins:0,staleLocal:0,failed:0});
assert.equal(remoteRecords.get("profile:owner:record:r1").familyEncrypted,true);
assert.equal(remotePreferences.get("profile:owner:settings").value.__niumiFamilyEncryptedV1,true);
assert.equal(pending.length,0);
const remoteWins={...encryptedRecord("r2","2026-12-19T10:00:00.000Z"),id:"r2"};
remoteRecords.set(profileRecordDocumentId(profileId,"r2"),encryptedRecord("r2","2026-12-19T11:00:00.000Z"));
pending.push({opId:"record:r2",entity:"record",action:"upsert",id:"r2",profileId,payload:remoteWins,updatedAt:remoteWins.updatedAt});
const second=await flushProfileEncryptedOutbox({storage,profileId,transport});
assert.equal(second.remoteWins,1,"A newer remote encrypted row must win.");
assert.equal(settled.at(-1).result.outcome,"remote-wins");
const foreign={...encryptedRecord("r3","2026-12-19T10:00:00.000Z"),id:"r3",profileId:"other"};
pending.push({opId:"record:r3",entity:"record",action:"upsert",id:"r3",profileId,payload:foreign,updatedAt:foreign.updatedAt});
const rejected=await flushProfileEncryptedOutbox({storage,profileId,transport});
assert.equal(rejected.failed,1,"A foreign profile envelope must fail closed.");
pending.splice(pending.findIndex(op=>op.id==="r3"),1);
pending.push({opId:"record:r5",entity:"record",action:"delete",id:"r5",profileId,updatedAt:"2026-12-19T12:00:00.000Z"});
const deletion=await flushProfileEncryptedOutbox({storage,profileId,transport});
assert.equal(deletion.settled,1,"A profile-scoped delete tombstone should settle atomically.");
assert.equal(remoteRecords.get(profileRecordDocumentId(profileId,"r5"))._deleted,true,"Remote deletion must be represented by a tombstone.");

const snapshot=await reconcileProfileEncryptedSnapshot({storage,profileId,
 records:[encryptedRecord("r4","2026-12-19T11:00:00.000Z"),{...encryptedRecord("x","2026-12-19T11:00:00.000Z"),profileId:"other"}],
 preferences:[encryptedPreference("profile:owner:settings","2026-12-19T11:00:00.000Z"),encryptedPreference("profile:other:settings","2026-12-19T11:00:00.000Z")]});
assert.deepEqual(snapshot,{recordsApplied:1,recordsSkipped:1,preferencesApplied:1,preferencesSkipped:1});
console.log("NIÚMI profile cloud encrypted transport: PASS");
