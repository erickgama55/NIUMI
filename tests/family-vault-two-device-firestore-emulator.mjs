import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, runTransaction, query, where, orderBy, startAfter, limit, documentId } from "firebase/firestore";
import { createFirestoreFamilyVaultRemoteAdapter } from "../firestore-family-vault-remote-adapter.mjs";
import { createFamilyVaultEpochManifest } from "../family-vault-epoch-manifest.mjs";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyAccessWithOwner } from "../family-profile-keyring.mjs";
import { encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan, createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";
import { syncFamilyVaultOnce } from "../family-vault-sync-engine.mjs";
import { applyFamilyVaultInbox } from "../family-vault-inbox-apply.mjs";
import { familyVaultClockKey } from "../family-vault-vector-clock-store.mjs";

class Request {}
class FakeDB {
  constructor(source) {
    this.stores = source ? new Map([...source.stores].map(([name, rows]) => [name,new Map(rows)])) : new Map();
    for (const name of ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox",
      "profileVaultInbox","profileVaultClocks","familyRestoreVaultRecords",
      "familyRestoreVaultPreferences","familyRestoreVaultOutbox","vaultMeta"]) {
      if (!this.stores.has(name)) this.stores.set(name,new Map());
    }
    this.objectStoreNames = {contains:name=>this.stores.has(name)};
  }
  transaction(names) {
    const list=Array.isArray(names)?names:[names];
    const working=new Map(list.map(name=>[name,new Map(this.stores.get(name))]));
    let pending=0,scheduled=false,settled=false,aborted=false;
    const tx={error:null,oncomplete:null,onabort:null,onerror:null,abort:()=>{
      if(settled||aborted)return;aborted=true;settled=true;tx.onabort?.();
    }};
    const complete=()=>{
      if(pending||scheduled||settled||aborted)return;
      scheduled=true;
      queueMicrotask(()=>{
        if(pending||settled||aborted){scheduled=false;return;}
        for(const name of list)this.stores.set(name,working.get(name));
        settled=true;tx.oncomplete?.();
      });
    };
    tx.objectStore=name=>{
      if(!list.includes(name))throw new Error("store not in transaction");
      const map=working.get(name);
      const request=work=>{
        const req=new Request();pending++;scheduled=false;
        queueMicrotask(()=>{
          try{if(aborted)throw new Error("aborted");req.result=work();req.onsuccess?.();}
          catch(error){req.error=error;tx.error=error;req.onerror?.();tx.onerror?.();}
          pending--;complete();
        });
        return req;
      };
      const write=work=>{
        pending++;scheduled=false;
        queueMicrotask(()=>{
          try{if(aborted)throw new Error("aborted");work();}
          catch(error){tx.error=error;tx.abort();}
          pending--;complete();
        });
      };
      return {get:key=>request(()=>map.get(key)),getAll:()=>request(()=>[...map.values()]),
        put:value=>write(()=>map.set(value.id??value.key,value)),
        delete:key=>write(()=>map.delete(key)),clear:()=>write(()=>map.clear())};
    };
    return tx;
  }
}

const family=await createVault("two-device-family-test-passphrase");
const {state,keyring}=await createFamilyAccessWithOwner("135790",family.key);
keyring.lock();
const dbA=new FakeDB();
const {adapter,metaAdapter}=createIndexedDbFamilyVaultCutoverAdapter(dbA);
const storeNames={vaultRecords:"records",vaultPreferences:"preferences",vaultOutbox:"outbox"};
const repositoryAdapter={
  get:(store,id)=>adapter.get(storeNames[store],id),
  getAll:store=>adapter.getAll(storeNames[store]),
  put:(store,row)=>adapter.put(storeNames[store],row),
  delete:(store,id)=>adapter.delete(storeNames[store],id),
  clear:store=>adapter.clear(storeNames[store])
};
const repository=new EncryptedVaultRepository({adapter:repositoryAdapter,key:family.key});
const plan={format:"NIUMI-PROFILE-VAULT-REPOSITORY-V1",sourceFingerprint:"two-device-test-fingerprint",
  profileIds:["owner"],counts:{records:0,preferences:1,outbox:0},records:[],
  preferences:[{key:"_familyAccessState",value:state,updatedAt:"2026-12-24T12:00:00.000Z"}],
  outbox:[],writesNothing:true,activatesNothing:true};
await persistFamilyVaultCutoverPlan({plan,repository,metaAdapter,batchSize:10});
const deviceA=new FamilyVaultRuntime({db:dbA,deviceId:"device-test-A0001"});
await deviceA.activate({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
  profileId:"owner",pin:"135790"});
const dbB=new FakeDB(dbA);
const deviceB=new FamilyVaultRuntime({db:dbB,deviceId:"device-test-B0002"});
await deviceB.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});

const projectId="demo-niumi-family-vault";
const rules=await readFile(new URL("../firebase/firestore.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const ownerUid="vault-two-device-owner";
const recipientUid="vault-two-device-recipient";
const recipientInviteId="accepted-two-device-invite";
const recipientKeyId="recipient-device-two-device-0001";
const profileId="owner";
const profilePath="users/"+ownerUid+"/familyVaultProfiles/"+profileId;
const manifest=await createFamilyVaultEpochManifest({
  epoch:1,prevEpoch:0,prevManifestHash:"genesis",keyVersion:1,
  createdAt:"2026-12-25T12:00:00.000Z"
});
await env.clearFirestore();
await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  const {setDoc}=await import("firebase/firestore");
  await setDoc(doc(db,"groups/niumioax-main/members/"+ownerUid),
    {uid:ownerUid,role:"member",status:"active"});
  await setDoc(doc(db,"groups/niumioax-main/members/"+recipientUid),
    {uid:recipientUid,role:"member",status:"active",inviteId:recipientInviteId});
  await setDoc(doc(db,"users/"+recipientUid+"/familyVaultRecipientKeys/"+recipientKeyId),{
    recipientUid,keyId:recipientKeyId,algorithm:"ECDH-P256",version:1,
    publicKey:{kty:"EC",crv:"P-256",x:"A".repeat(43),y:"B".repeat(43),ext:true,key_ops:[]},
    status:"active",createdAt:new Date("2026-12-25T12:00:00.000Z")
  });
  await setDoc(doc(db,profilePath+"/recipientGrants/"+recipientUid),{
    ownerUid,recipientUid,profileId,inviteId:recipientInviteId,keyId:recipientKeyId,
    epoch:1,keyVersion:1,status:"active",
    envelope:{
      application:"NIUMI-FAMILY-PROFILE-KEY",version:1,
      algorithm:"ECDH-P256/HKDF-SHA256/AES-256-GCM",
      context:{version:1,ownerUid,recipientUid,profileId,epoch:1,keyVersion:1},
      ephemeralPublicKey:{kty:"EC",crv:"P-256",x:"C".repeat(43),y:"D".repeat(43)},
      salt:"A".repeat(43)+"=",iv:"A".repeat(16),ciphertext:"A".repeat(64)
    },
    createdAt:new Date("2026-12-25T12:00:00.000Z")
  });
  await setDoc(doc(db,profilePath+"/epochManifests/1"),manifest);
  await setDoc(doc(db,profilePath+"/epochAnchor/current"),{
    epoch:1,status:"active",manifestHash:manifest.manifestHash,
    prevManifestHash:"genesis",updatedAt:"2026-12-25T12:00:00.000Z"
  });
});
const sdk={collection,doc,getDoc,getDocs,runTransaction,query,where,orderBy,startAfter,limit,documentId};
const firestoreA=env.authenticatedContext(ownerUid,{email:"owner@example.test",email_verified:true}).firestore();
const firestoreB=env.authenticatedContext(recipientUid,{email:"recipient@example.test",email_verified:true}).firestore();
const remoteA=createFirestoreFamilyVaultRemoteAdapter({db:firestoreA,uid:ownerUid,sdk});
const remoteB=createFirestoreFamilyVaultRemoteAdapter({db:firestoreB,uid:recipientUid,ownerUid,sdk});

// Negative authorization checks: active group membership alone must not grant
// access to an owner's vault. A revoked or stale grant must also fail closed.
const outsiderUid="vault-two-device-outsider";
await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  const {setDoc,updateDoc}=await import("firebase/firestore");
  await setDoc(doc(db,"groups/niumioax-main/members/"+outsiderUid),{
    uid:outsiderUid,role:"member",status:"active",inviteId:"outsider-invite"
  });
});
const outsiderDb=env.authenticatedContext(outsiderUid,{email:"outsider@example.test",email_verified:true}).firestore();
const anchorRef=doc(firestoreA,profilePath+"/epochAnchor/current");
await assert.rejects(()=>getDoc(doc(outsiderDb,profilePath+"/epochAnchor/current")),
  /permission-denied|Missing or insufficient permissions/i,
  "An active group member without a profile grant must not read the owner epoch anchor.");
await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  const {updateDoc}=await import("firebase/firestore");
  await updateDoc(doc(db,profilePath+"/recipientGrants/"+recipientUid),{status:"revoked"});
});
await assert.rejects(()=>getDoc(doc(firestoreB,profilePath+"/epochAnchor/current")),
  /permission-denied|Missing or insufficient permissions/i,
  "A revoked recipient grant must immediately deny epoch-anchor reads.");
await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  const {updateDoc}=await import("firebase/firestore");
  await updateDoc(doc(db,profilePath+"/recipientGrants/"+recipientUid),{status:"active",keyVersion:2});
});
await assert.rejects(()=>getDoc(doc(firestoreB,profilePath+"/epochAnchor/current")),
  /permission-denied|Missing or insufficient permissions/i,
  "A grant bound to a different key version must not authorize access.");
await assert.rejects(
  () => getDoc(doc(firestoreB, profilePath + "/recipientGrants/" + recipientUid)),
  /permission-denied|Missing or insufficient permissions/i,
  "A recipient must not read a grant with a key version that differs from the active manifest."
);
await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  const {updateDoc}=await import("firebase/firestore");
  await updateDoc(doc(db,profilePath+"/recipientGrants/"+recipientUid),{keyVersion:1});
});
assert.deepEqual(await remoteA.readEpochAnchor(profileId),{
  epoch:1,status:"active",manifestHash:manifest.manifestHash,prevManifestHash:"genesis"
});

function localFor(runtime) {
  const inbox=runtime.getInboxAdapter(),uploaded=new Set();
  return {
    async listPending(profileId,limit) {
      return (await runtime.base.allOutbox())
        .filter(row=>row.profileId===profileId&&!uploaded.has(profileId+"::"+row.opId)).slice(0,limit);
    },
    async markUploaded(profileId,opId) {uploaded.add(profileId+"::"+opId);},
    async getCursor(profileId) {return inbox.getInboxCursor(profileId);},
    async acceptInboxAndCursor(profileId,rows,cursor,expected) {
      // Do not put a device's own immutable outbox operation into its inbox.
      const ownIds=new Set((await runtime.base.allOutbox())
        .filter(row=>row.profileId===profileId).map(row=>row.opId));
      return inbox.acceptInboxAndCursor(profileId,rows.filter(row=>!ownIds.has(row.opId)),cursor,expected);
    }
  };
}
const localA=localFor(deviceA),localB=localFor(deviceB);
assert.ok(remoteB,"Device B must use its own authenticated Firestore client.");
await deviceA.getStorage().saveRecord({id:"device-a-record",profileId:"owner",
  kind:"nutrition",data:{origin:"A",value:41}});
const uploadA=await syncFamilyVaultOnce({profileId:"owner",local:localA,remote:remoteA,limit:10,epoch:1});
assert.equal(uploadA.uploaded,1,"Device A must upload its encrypted outbox operation.");
const receiveA=await syncFamilyVaultOnce({profileId:"owner",local:localB,remote:remoteB,limit:10,epoch:1});
assert.equal(receiveA.downloaded,1,"Device B must receive A's remote envelope.");
const applyA=await applyFamilyVaultInbox({runtime:deviceB});
assert.equal(applyA.applied,1,"Device B must authenticate and apply A's operation.");
assert.deepEqual((await deviceB.getStorage().getRecord("device-a-record")).data,{origin:"A",value:41});

await deviceB.getStorage().saveRecord({id:"device-b-record",profileId:"owner",
  kind:"nutrition",data:{origin:"B",value:73}});
const uploadB=await syncFamilyVaultOnce({profileId:"owner",local:localB,remote:remoteB,limit:10,epoch:1});
assert.equal(uploadB.uploaded,1,"Device B must publish its independent operation.");
const receiveB=await syncFamilyVaultOnce({profileId:"owner",local:localA,remote:remoteA,limit:10,epoch:1});
assert.ok(receiveB.downloaded>=1,"Device A must rescan and receive B's operation.");
const applyB=await applyFamilyVaultInbox({runtime:deviceA});
assert.equal(applyB.applied,1,"Device A must authenticate and apply B's operation.");
assert.deepEqual((await deviceA.getStorage().getRecord("device-b-record")).data,{origin:"B",value:73});

const repeated=await syncFamilyVaultOnce({profileId:"owner",local:localA,remote:remoteA,limit:10,epoch:1});
assert.equal(repeated.uploaded,0,"A repeated scan must not re-upload an acknowledged local operation.");
assert.equal((await deviceA.getStorage().getRecord("device-b-record")).data.value,73);
assert.equal((await deviceB.getStorage().getRecord("device-a-record")).data.value,41);
// Exercise a real concurrent edit through the two-device transport. Both
// devices start from the same record, edit it independently, and must retain
// their local value while recording the remote branch as a conflict.
await deviceA.getStorage().saveRecord({id:"shared-conflict-record",profileId:"owner",
  kind:"nutrition",data:{origin:"baseline",value:1}});
await syncFamilyVaultOnce({profileId:"owner",local:localA,remote:remoteA,limit:10,epoch:1});
await syncFamilyVaultOnce({profileId:"owner",local:localB,remote:remoteB,limit:10,epoch:1});
const baselineApply=await applyFamilyVaultInbox({runtime:deviceB});
assert.equal(baselineApply.applied,1,"Device B must apply the shared baseline before concurrent edits.");
await deviceA.getStorage().saveRecord({id:"shared-conflict-record",profileId:"owner",
  kind:"nutrition",data:{origin:"A",value:2}});
await deviceB.getStorage().saveRecord({id:"shared-conflict-record",profileId:"owner",
  kind:"nutrition",data:{origin:"B",value:3}});
await syncFamilyVaultOnce({profileId:"owner",local:localA,remote:remoteA,limit:10,epoch:1});
await syncFamilyVaultOnce({profileId:"owner",local:localB,remote:remoteB,limit:10,epoch:1});
await syncFamilyVaultOnce({profileId:"owner",local:localA,remote:remoteA,limit:10,epoch:1});
await syncFamilyVaultOnce({profileId:"owner",local:localB,remote:remoteB,limit:10,epoch:1});
const conflictOnA=await applyFamilyVaultInbox({runtime:deviceA});
const conflictOnB=await applyFamilyVaultInbox({runtime:deviceB});
assert.equal(conflictOnA.conflicts,1,"Device A must retain B's concurrent branch as a conflict.");
assert.equal(conflictOnB.conflicts,1,"Device B must retain A's concurrent branch as a conflict.");
assert.deepEqual((await deviceA.getStorage().getRecord("shared-conflict-record")).data,
  {origin:"A",value:2},"A concurrent remote edit must not silently overwrite device A's local value.");
assert.deepEqual((await deviceB.getStorage().getRecord("shared-conflict-record")).data,
  {origin:"B",value:3},"A concurrent remote edit must not silently overwrite device B's local value.");

const conflictClockKey=await familyVaultClockKey("owner","record:shared-conflict-record");
assert.equal(dbA.stores.get("profileVaultClocks").get(conflictClockKey).frontier.length,2,
  "Device A must persist both causal branches before restart.");
assert.equal(dbB.stores.get("profileVaultClocks").get(conflictClockKey).frontier.length,2,
  "Device B must persist both causal branches before restart.");
await deviceA.lock();
await deviceB.lock();

const reopenedDbA=new FakeDB(dbA);
const reopenedDbB=new FakeDB(dbB);
const reopenedA=new FamilyVaultRuntime({db:reopenedDbA,deviceId:"device-test-A0001"});
const reopenedB=new FamilyVaultRuntime({db:reopenedDbB,deviceId:"device-test-B0002"});
await reopenedA.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
await reopenedB.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
assert.deepEqual((await reopenedA.getStorage().getRecord("shared-conflict-record")).data,
  {origin:"A",value:2},"Device A must retain its local branch after restart.");
assert.deepEqual((await reopenedB.getStorage().getRecord("shared-conflict-record")).data,
  {origin:"B",value:3},"Device B must retain its local branch after restart.");
assert.equal(reopenedDbA.stores.get("profileVaultClocks").get(conflictClockKey).frontier.length,2,
  "Device A must restore both unresolved branches after restart.");
assert.equal(reopenedDbB.stores.get("profileVaultClocks").get(conflictClockKey).frontier.length,2,
  "Device B must restore both unresolved branches after restart.");

// Persist a still-pending encrypted inbox row, lock the runtime, and make a
// second fresh runtime authenticate and apply it after reopening the database.
const pendingMutationId="mutation:abababab-abab-4aba-8aba-abababababab";
const pendingOpId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+pendingMutationId))),
  byte=>byte.toString(16).padStart(2,"0")).join("");
const pendingRecord={id:"restart-pending-record",profileId:"owner",kind:"nutrition",data:{value:88}};
const pendingStoredPacket=await encryptFamilyProfileValue("owner","records",pendingRecord.id,pendingRecord,
  reopenedA.keyring.getKey("owner"));
const pendingStored={id:"owner::restart-pending-record",logicalId:pendingRecord.id,
  kind:"family-encrypted-v1",profileId:"owner",familyEncrypted:true,
  data:{__niumiFamilyEncryptedV1:pendingStoredPacket},
  createdAt:"2026-12-24T12:00:00.000Z",updatedAt:"2026-12-24T12:00:00.000Z",source:"profile-encrypted"};
const pendingOperation={opId:pendingMutationId,entity:"record",action:"upsert",id:pendingRecord.id,
  profileId:"owner",payload:pendingStored,deviceId:"device-peer-0001",clock:{"device-peer-0001":1}};
const pendingPacket=await encryptFamilyProfileValue("owner","outbox",pendingOpId,pendingOperation,
  reopenedA.keyring.getKey("owner"));
const pendingAdapter=reopenedA.getInboxAdapter();
await pendingAdapter.acceptInboxAndCursor("owner",[{opId:pendingOpId,profileId:"owner",
  kind:"family-outbox-v1",familyEncrypted:true,packet:pendingPacket}],
  "restart-pending-cursor",await pendingAdapter.getInboxCursor("owner"));
await reopenedA.lock();
await reopenedB.lock();

const afterRestartDbA=new FakeDB(reopenedDbA);
const afterRestartA=new FamilyVaultRuntime({db:afterRestartDbA,deviceId:"device-test-A0001"});
await afterRestartA.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
const pendingAfterRestart=await applyFamilyVaultInbox({runtime:afterRestartA});
assert.equal(pendingAfterRestart.applied,1,
  "A pending authenticated inbox operation must remain retryable after restart.");
assert.deepEqual((await afterRestartA.getStorage().getRecord("restart-pending-record")).data,{value:88});
assert.equal((await applyFamilyVaultInbox({runtime:afterRestartA})).processed,0,
  "A completed pending operation must not be replayed after restart.");
await afterRestartA.lock();
console.log("NIÚMI family vault two-device Firestore Emulator encrypted sync/apply/conflict/restart roundtrip: PASS");
await env.cleanup();
