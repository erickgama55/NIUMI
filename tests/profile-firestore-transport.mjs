import assert from "node:assert/strict";
import { createProfileFirestoreTransport } from "../profile-firestore-transport.mjs";

const rows=new Map();
const cloud={};
const doc=(_cloud,...segments)=>segments.join("/");
const runTransaction=async(_cloud,callback)=>callback({
  async get(reference){const row=rows.get(reference);return {exists:()=>rows.has(reference),data:()=>row};},
  set(reference,value){rows.set(reference,value);}
});
const transport=createProfileFirestoreTransport({cloud,uid:"uid-1",doc,runTransaction});
const recordId="r/1",documentId=`profile:owner:record:${encodeURIComponent(recordId)}`;
const recordRef=`users/uid-1/records/${documentId}`;
const local={id:"owner::r%2F1",logicalId:recordId,profileId:"owner",kind:"family-encrypted-v1",
  familyEncrypted:true,data:{__niumiFamilyEncryptedV1:{envelope:{ciphertext:"opaque"}}},updatedAt:"2026-12-19T12:00:00.000Z"};
const first=await transport.mergeRecord(documentId,{entity:"record",action:"upsert",id:recordId,profileId:"owner",payload:local,updatedAt:local.updatedAt});
assert.equal(first.outcome,"local-wins");
assert.equal(rows.get(recordRef).id,local.id);
const newer={...local,updatedAt:"2026-12-19T13:00:00.000Z"};
rows.set(recordRef,newer);
const older=await transport.mergeRecord(documentId,{entity:"record",action:"upsert",id:recordId,profileId:"owner",payload:local,updatedAt:local.updatedAt});
assert.equal(older.outcome,"remote-wins");
assert.equal(rows.get(recordRef).updatedAt,newer.updatedAt,"Older local data must not overwrite a newer remote envelope.");
const deleted=await transport.mergeRecord(documentId,{entity:"record",action:"delete",id:recordId,profileId:"owner",updatedAt:"2026-12-19T14:00:00.000Z"});
assert.equal(deleted.outcome,"deleted");
assert.equal(rows.get(recordRef)._deleted,true);
const tombstone=rows.get(recordRef);
const staleResurrection={...local,updatedAt:"2026-12-19T15:00:00.000Z"};
const resurrection=await transport.mergeRecord(documentId,{entity:"record",action:"upsert",id:recordId,profileId:"owner",payload:staleResurrection,updatedAt:staleResurrection.updatedAt});
assert.equal(resurrection.outcome,"already-deleted","An ordinary upsert must never resurrect a tombstoned record.");
assert.equal(rows.get(recordRef)._deleted,true,"A tombstone must remain authoritative against stale devices.");
const olderDelete=await transport.mergeRecord(documentId,{entity:"record",action:"delete",id:recordId,profileId:"owner",updatedAt:"2026-12-19T13:30:00.000Z"});
assert.equal(olderDelete.outcome,"already-deleted","Repeated older deletes must preserve the existing tombstone.");
assert.equal(rows.get(recordRef).updatedAt,tombstone.updatedAt,"An older delete must not regress the tombstone timestamp.");
const prefKey="profile:owner:settings";
const prefRef=`users/uid-1/preferences/${prefKey}`;
const pref={key:prefKey,value:{__niumiFamilyEncryptedV1:true,packet:{envelope:{ciphertext:"opaque"}}},updatedAt:"2026-12-19T12:00:00.000Z"};
assert.equal((await transport.mergePreference(prefKey,{entity:"preference",action:"upsert",id:prefKey,profileId:"owner",payload:pref})).outcome,"local-wins");
assert.equal(rows.get(prefRef).key,prefKey);
const remotePref={...pref,updatedAt:"2026-12-19T13:00:00.000Z",value:{__niumiFamilyEncryptedV1:true,packet:{envelope:{ciphertext:"remote-newer"}}}};
rows.set(prefRef,remotePref);
const stalePref={...pref,updatedAt:"2026-12-19T12:30:00.000Z"};
const prefConflict=await transport.mergePreference(prefKey,{entity:"preference",action:"upsert",id:prefKey,profileId:"owner",payload:stalePref});
assert.equal(prefConflict.outcome,"remote-wins","A stale device must not overwrite a newer encrypted preference.");
assert.equal(rows.get(prefRef).updatedAt,remotePref.updatedAt,"The newer remote preference must remain authoritative.");
await assert.rejects(()=>transport.mergeRecord("profile:other:record:r1",{profileId:"owner",id:"r1",action:"delete"}));
await assert.rejects(()=>transport.mergePreference("profile:other:settings",{profileId:"owner",id:"profile:other:settings"}));
console.log("NIÚMI atomic profile Firestore transport: PASS");
