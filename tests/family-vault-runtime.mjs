import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault, rotateVaultDataEncryptionKey } from "../vault-crypto.mjs";
import { createFamilyAccessWithOwner, addFamilyProfileWithDataKey, familyProfileDescriptorsFromState } from "../family-profile-keyring.mjs";
import { encryptFamilyProfileValue, decryptFamilyProfileValue as decryptProfileValue } from "../family-profile-crypto.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan } from "../family-vault-cutover-persistence.mjs";
import { createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";
import { applyFamilyVaultInbox } from "../family-vault-inbox-apply.mjs";
import { createFamilyVaultBackupEnvelope, prepareFamilyVaultBackupRestore } from "../family-vault-backup.mjs";
import { persistFamilyVaultRestorePlan, createIndexedDbFamilyVaultRestoreRepository } from "../family-vault-restore-persistence.mjs";
import { familyVaultClockKey } from "../family-vault-vector-clock-store.mjs";
import { createFamilyVaultRuntimeOwnerScopedMigrationSource } from "../family-vault-owner-scoped-runtime-source.mjs";
import { decryptFamilySharedProfileValue } from "../family-vault-shared-profile-namespace.mjs";
import { createIndexedDbFamilyOwnerVaultRepository } from "../indexeddb-family-owner-vault-repository.mjs";

class FakeRequest {}
class FakeDB {
  constructor() {
    this.stores=new Map();
    for(const name of ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox","profileVaultInbox","profileVaultClocks","familyRestoreVaultRecords","familyRestoreVaultPreferences","familyRestoreVaultOutbox","familyRestoreVaultInbox","familyRestoreVaultClocks","familyRestoreVaultCursors","familyRestoreVaultTombstones","familyOwnerVaultRecords","familyOwnerVaultPreferences","familyOwnerVaultOutbox","familyOwnerVaultInbox","familyOwnerVaultClocks","familyOwnerVaultCursors","familyOwnerVaultTombstones","familyOwnerRestoreRecords","familyOwnerRestorePreferences","familyOwnerRestoreOutbox","familyOwnerRestoreInbox","familyOwnerRestoreClocks","familyOwnerRestoreCursors","familyOwnerRestoreTombstones","familyOwnerRollbackRecords","familyOwnerRollbackPreferences","familyOwnerRollbackOutbox","familyOwnerRollbackInbox","familyOwnerRollbackClocks","familyOwnerRollbackCursors","familyOwnerRollbackTombstones","vaultMeta"]) this.stores.set(name,new Map());
    this.objectStoreNames={contains:name=>this.stores.has(name)};
    this.failNextPutStore=null;
    this.failNextTransactionStores=null;
  }
  transaction(names,mode) {
    const list=Array.isArray(names)?names:[names];
    const working=new Map(list.map(name=>[name,new Map(this.stores.get(name))]));
    let pending=0,scheduled=false,settled=false,aborted=false;
    const tx={error:null,oncomplete:null,onabort:null,onerror:null,abort:()=>{
      if(settled||aborted)return;
      aborted=true;settled=true;tx.onabort?.();
    }};
    const maybeComplete=()=>{
      if(pending===0&&!scheduled&&!settled&&!aborted) {
        scheduled=true;
        queueMicrotask(()=>{
          if(pending===0&&!settled&&!aborted) {
            if(mode==="readwrite"&&this.failNextTransactionStores&&
               this.failNextTransactionStores.every(name=>list.includes(name))) {
              this.failNextTransactionStores=null;
              tx.error=new Error("Injected IndexedDB transaction failure");
              aborted=true;settled=true;tx.onabort?.();
              return;
            }
            for(const name of list)this.stores.set(name,working.get(name));
            settled=true;tx.oncomplete?.();
          } else scheduled=false;
        });
      }
    };
    tx.objectStore=name=>{
      if(!list.includes(name)) throw new Error("store not in transaction");
      const map=working.get(name); if(!map) throw new Error("unknown store");
      const request=work=>{
        const req=new FakeRequest();pending++;scheduled=false;
        queueMicrotask(()=>{
          try{if(aborted)throw new Error("Transaction aborted");req.result=work();req.onsuccess?.();}
          catch(error){req.error=error;tx.error=error;tx.onerror?.();req.onerror?.();}
          pending--;maybeComplete();
        });
        return req;
      };
      const write=work=>{
        pending++;scheduled=false;
        queueMicrotask(()=>{
          try {
            if(aborted)throw new Error("Transaction aborted");
            if(this.failNextPutStore===name){this.failNextPutStore=null;throw new Error("Injected IndexedDB write failure");}
            work();
          } catch(error) {tx.error=error;tx.abort();}
          pending--;maybeComplete();
        });
      };
      return {
        get:key=>request(()=>map.get(key)),
        getAll:()=>request(()=>[...map.values()]),
        put:value=>write(()=>map.set(value.id??value.key,value)),
        add:value=>write(()=>{const key=value.id??value.key;if(map.has(key))throw new Error("ConstraintError: duplicate object store key");map.set(key,value);}),
        delete:key=>write(()=>map.delete(key)),
        clear:()=>write(()=>map.clear())
      };
    };
    return tx;
  }
}

const db=new FakeDB();
const family=await createVault("family-runtime-test-long-passphrase");
let {state,keyring}=await createFamilyAccessWithOwner("135790",family.key);
state=await addFamilyProfileWithDataKey(state,{name:"Paty",pin:"246810"},keyring);
keyring.lock();
const descriptors=familyProfileDescriptorsFromState(state);
const ids=Object.keys(descriptors).sort();
const adminKeyring=(await import("../family-profile-keyring.mjs")).FamilyProfileKeyring;
const accessKeyring=new adminKeyring({familyVaultKey:family.key,descriptors});
await accessKeyring.unlockAllForAdministrator();
const rows=[];
for(const profileId of ids) {
  const key=accessKeyring.getKey(profileId);
  const logicalId="same-id";
  const record={id:logicalId,profileId,kind:"nutrition",data:{privateFor:profileId}};
  const packet=await encryptFamilyProfileValue(profileId,"records",logicalId,record,key);
  rows.push({id:`${profileId}::${encodeURIComponent(logicalId)}`,logicalId,kind:"family-encrypted-v1",
    profileId,familyEncrypted:true,data:{__niumiFamilyEncryptedV1:packet},createdAt:"2026-12-16",updatedAt:"2026-12-16",source:"profile-encrypted"});
}
accessKeyring.lock();
const preferences=[{key:"_familyAccessState",value:state,updatedAt:"2026-12-16"}];
const plan={format:"NIUMI-PROFILE-VAULT-REPOSITORY-V1",sourceFingerprint:"runtime-fixture-fingerprint",
  profileIds:ids,counts:{records:rows.length,preferences:1,outbox:0},records:rows,preferences,outbox:[],
  writesNothing:true,activatesNothing:true};
const {adapter,metaAdapter}=createIndexedDbFamilyVaultCutoverAdapter(db);
const storeNames={vaultRecords:"records",vaultPreferences:"preferences",vaultOutbox:"outbox"};
const repositoryAdapter={
  get:(store,id)=>adapter.get(storeNames[store],id),
  getAll:store=>adapter.getAll(storeNames[store]),
  put:(store,row)=>adapter.put(storeNames[store],row),
  delete:(store,id)=>adapter.delete(storeNames[store],id),
  clear:store=>adapter.clear(storeNames[store])
};
const repository=new EncryptedVaultRepository({adapter:repositoryAdapter,key:family.key});
const staged=await persistFamilyVaultCutoverPlan({plan,repository,metaAdapter,batchSize:1});
assert.equal(staged.status,"verified-not-activated");
const runtime=new FamilyVaultRuntime({db,deviceId:"device-owner-0001"});
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"}),/activación íntegra/);
await assert.rejects(()=>runtime.activate({familyVaultKey:family.key,masterPin:"000000",profileId:"owner",pin:"135790"}),/PIN maestro incorrecto/);
assert.equal((await metaAdapter.readMeta("familyVaultCutover")).status,"verified-not-activated");
const activeBeforeWrongActivationPin=await metaAdapter.readMeta("familyVaultActive");
const cutoverBeforeWrongActivationPin=await metaAdapter.readMeta("familyVaultCutover");
const rowsBeforeWrongActivationPin=[...db.stores.get("profileVaultRecords").entries()];
await assert.rejects(
  ()=>runtime.activate({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
    profileId:state.profiles[0].id,pin:"000000"}),
  /PIN del perfil incorrecto; la bóveda familiar no fue activada/
);
assert.equal(await metaAdapter.readMeta("familyVaultActive"),activeBeforeWrongActivationPin,
  "A wrong destination PIN must not create the active marker.");
assert.deepEqual(await metaAdapter.readMeta("familyVaultCutover"),cutoverBeforeWrongActivationPin,
  "A wrong destination PIN must preserve verified cutover metadata.");
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],rowsBeforeWrongActivationPin,
  "A wrong destination PIN must not replace or modify staged rows.");
assert.equal(runtime.state,"locked","A failed activation must leave the runtime locked.");
const activated=await runtime.activate({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",profileId:"owner",pin:"135790"});
assert.equal(activated.state,"ready");
assert.equal(activated.profileId,"owner");
await assert.rejects(()=>runtime.assertOwnerIdentity("firebase-owner-uid-001"),/aún no tiene una identidad propietaria vinculada/);
assert.deepEqual(runtime.listProfiles().map(profile=>profile.id),["owner",state.profiles[0].id]);
let interruptedClaimChecks=0;
await assert.rejects(()=>runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-owner-uid-001",online:true,confirmed:true,masterPin:"135790",
  assertAuthenticatedContext(){
    interruptedClaimChecks++;
    if(interruptedClaimChecks===3) throw new Error("Firebase session changed during claim");
  }
}),/Firebase session changed during claim/);
assert.equal(interruptedClaimChecks,3,
  "The Firebase context must be revalidated after the asynchronous PIN authorization step.");
assert.equal((await runtime.base.getPreference("_familyAccessState")).ownerIdentity,undefined,
  "A session change after PIN authorization must not persist a new owner binding.");
const ownerClaim=await runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-owner-uid-001",online:true,confirmed:true,masterPin:"135790"
});
assert.equal(ownerClaim.status,"claimed");
assert.deepEqual(ownerClaim.binding,{
  version:1,uid:"firebase-owner-uid-001",claimedAt:ownerClaim.binding.claimedAt,
  method:"authenticated-owner-claim"
});
assert.equal((await runtime.base.getPreference("_familyAccessState")).ownerIdentity.uid,
  "firebase-owner-uid-001","Owner binding must persist inside the encrypted family access state.");
const verifiedOwnerBinding=await runtime.assertOwnerIdentity("firebase-owner-uid-001");
assert.equal(verifiedOwnerBinding.uid,"firebase-owner-uid-001");
await assert.rejects(()=>runtime.assertOwnerIdentity("firebase-other-uid"),/no coincide con el propietario/);
await runtime.lock();
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790",authenticatedUid:"firebase-other-uid"}),
  /no coincide con el propietario/);
assert.equal(runtime.state,"locked","A mismatched Firebase UID must never install the owner profile.");
await runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790",authenticatedUid:"firebase-owner-uid-001"});
let claimContextChecks=0;
const contextCheckedClaim=await runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-owner-uid-001",online:true,confirmed:true,masterPin:"135790",
  assertAuthenticatedContext(){claimContextChecks++;}
});
assert.equal(contextCheckedClaim.status,"already-claimed");
assert.ok(claimContextChecks>=3,"Firebase context must be revalidated around asynchronous claim operations.");
await assert.rejects(()=>runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-owner-uid-001",online:true,confirmed:true,masterPin:"135790",
  assertAuthenticatedContext(){throw new Error("Firebase session changed");}
}),/Firebase session changed/);
assert.equal((await runtime.base.getPreference("_familyAccessState")).ownerIdentity.uid,
  "firebase-owner-uid-001","A failed external session guard must not replace the owner binding.");
assert.equal((await runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-owner-uid-001",online:true,confirmed:true,masterPin:"135790"
})).status,"already-claimed","The same authenticated UID must be idempotent.");
await assert.rejects(()=>runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-other-uid",online:true,confirmed:true,masterPin:"135790"
}),/no coincide con el propietario ya vinculado/);
await assert.rejects(()=>runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-owner-uid-001",online:false,confirmed:true,masterPin:"135790"
}),/requiere conexión/);
await assert.rejects(()=>runtime.claimOwnerIdentity({
  authenticatedUid:"firebase-owner-uid-001",online:true,confirmed:false,masterPin:"135790"
}),/confirmación explícita/);

const added=await runtime.addProfile({name:"Monse",pin:"112233",masterPin:"135790"});
assert.equal(added.name,"Monse");
assert.equal(runtime.listProfiles().length,3);

// The owner-scoped encrypted adapter is now constructed through the live
// authenticated runtime, but remains opt-in until a verified owner marker exists.
const ownerScopedMarkerId="familyVaultOwnerActive:firebase-owner-uid-001";
const ownerScopedDatasets=["records","preferences","outbox","inbox","clocks","cursors","tombstones"];
const ownerScopedCounts=Object.fromEntries(ownerScopedDatasets.map(name=>[name,0]));
db.stores.get("vaultMeta").set(ownerScopedMarkerId,{id:ownerScopedMarkerId,value:{
  version:1,status:"active",namespace:"familyOwnerVault",ownerUid:"firebase-owner-uid-001",
  sourceFingerprint:"a".repeat(64),profileIds:["owner",state.profiles[0].id,added.id].sort(),
  counts:ownerScopedCounts,activatedAt:"2026-12-26T12:00:00.000Z"
}});
const ownerScopedRuntimeAdapter=await runtime.createOwnerScopedEncryptedAdapter({
  authenticatedUid:"firebase-owner-uid-001"
});
const ownerScopedClock=await ownerScopedRuntimeAdapter.reserveMutationClock(
  "record:runtime-owner-clock-probe","device-owner-0001"
);
assert.deepEqual(ownerScopedClock,{"device-owner-0001":1},
  "runtime owner-scoped reservations must use the encrypted owner namespace");
const ownerScopedClockRow=await ownerScopedRuntimeAdapter.get(
  "clocks","vector:record:runtime-owner-clock-probe"
);
assert.deepEqual(ownerScopedClockRow.clock,ownerScopedClock);
const ownerScopedPhysicalClock=[...db.stores.get("familyOwnerVaultClocks").values()][0];
assert.equal(ownerScopedPhysicalClock.ownerUid,"firebase-owner-uid-001");
assert.equal(ownerScopedPhysicalClock.encrypted,true);
assert.equal(ownerScopedPhysicalClock.familyEncrypted,true);
assert.ok(ownerScopedPhysicalClock.envelope,
  "owner-scoped clock payload must be stored in its authenticated encrypted envelope");
assert.equal(Object.hasOwn(ownerScopedPhysicalClock,"clock"),false,
  "causal counters must not be stored as plaintext physical-row fields");
const ownerScopedStorage=await runtime.createOwnerScopedEncryptedStorage({
  authenticatedUid:"firebase-owner-uid-001"
});
await ownerScopedStorage.saveRecord({
  id:"owner-runtime-profile-record",kind:"nutrition",profileId:"owner",
  data:{calories:365}
});
assert.deepEqual((await ownerScopedStorage.getRecord("owner-runtime-profile-record")).data,{calories:365});
await ownerScopedStorage.setPreference("profile:owner:owner-runtime-theme","dark");
assert.equal(await ownerScopedStorage.getPreference("profile:owner:owner-runtime-theme"),"dark");
assert.equal((await ownerScopedStorage.allRecords()).length,1);
assert.equal((await ownerScopedStorage.allOutbox()).length,2,
  "owner-scoped facade must expose its encrypted record and preference outbox entries");

// Exercise the live runtime routing seam, not only a detached storage facade.
// Unlocking another profile clears the previous route; explicit revalidation
// must bind the new profile key before any owner-scoped read or write.
const ownerRoute=await runtime.enableOwnerScopedRouting({authenticatedUid:"firebase-owner-uid-001"});
assert.deepEqual(ownerRoute,{enabled:true,profileId:"owner",namespace:"familyOwnerVault"});
assert.equal(runtime.getStorage(),runtime.ownerScopedStorage);
assert.deepEqual((await runtime.getStorage().getRecord("owner-runtime-profile-record")).data,{calories:365});
await runtime.unlockProfile({familyVaultKey:family.key,profileId:added.id,pin:"112233",authenticatedUid:"firebase-owner-uid-001"});
assert.equal(runtime.ownerScopedStorage,null,"profile unlock must clear the previous owner's live storage route");
assert.deepEqual(await runtime.getStorage().allRecords(),[],"unrouted child session must not inherit owner-scoped records");
const childRoute=await runtime.enableOwnerScopedRouting({authenticatedUid:"firebase-owner-uid-001"});
assert.equal(childRoute.profileId,added.id);
assert.equal(await runtime.getStorage().getRecord("owner-runtime-profile-record"),undefined,
  "child profile must not read the owner's encrypted record through the live runtime route");
await runtime.getStorage().saveRecord({id:"child-runtime-profile-record",kind:"nutrition",profileId:added.id,data:{calories:222}});
assert.deepEqual((await runtime.getStorage().getRecord("child-runtime-profile-record")).data,{calories:222});
await runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790",authenticatedUid:"firebase-owner-uid-001"});
assert.equal(runtime.ownerScopedStorage,null,"switching back must also clear the child route");
await runtime.enableOwnerScopedRouting({authenticatedUid:"firebase-owner-uid-001"});
assert.deepEqual((await runtime.getStorage().getRecord("owner-runtime-profile-record")).data,{calories:365});
assert.equal(await runtime.getStorage().getRecord("child-runtime-profile-record"),undefined,
  "owner profile must not read the child's encrypted record through the live runtime route");

// Owner-scoped restore runtime: inject a failure after the records dataset has
// committed, then recreate the encrypted plan and resume from durable cursors.
const ownerRestoreProfileIds=runtime.listProfiles().map(profile=>profile.id).sort();
const ownerRestoreDatasets={
  records:[{profileId:"owner",id:"owner-restore-resume-probe",value:{id:"owner-restore-resume-probe",kind:"test",data:{persisted:true}}}],
  preferences:[{profileId:"owner",id:"profile:owner:owner-restore-resume-probe",value:"dark"}],
  outbox:[],inbox:[],clocks:[],cursors:[],tombstones:[]
};
db.failNextPutStore="familyOwnerRestorePreferences";
await assert.rejects(()=>runtime.prepareOwnerScopedRestore({
  authenticatedUid:"firebase-owner-uid-001",masterPin:"135790",
  profileIds:ownerRestoreProfileIds,datasets:ownerRestoreDatasets,batchSize:1
}),/Transaction aborted|Injected IndexedDB write failure/,
  "restore interruption must leave earlier committed datasets resumable");
const restoreManifestId="familyVaultOwnerRestore:family-owner-restore:v1:firebase-owner-uid-001";
const interruptedOwnerRestore=(await new Promise((resolve,reject)=>{
  const tx=db.transaction("vaultMeta","readonly"),request=tx.objectStore("vaultMeta").get(restoreManifestId);
  request.onsuccess=()=>resolve(request.result?.value);request.onerror=()=>reject(request.error);
}));
assert.equal(interruptedOwnerRestore.status,"staging");
assert.equal(interruptedOwnerRestore.cursors.records,1,
  "record dataset should be durably committed before the injected preference failure");
assert.equal(interruptedOwnerRestore.cursors.preferences,0);
const resumedOwnerRestore=await runtime.resumeOwnerScopedRestore({
  authenticatedUid:"firebase-owner-uid-001",masterPin:"135790",
  profileIds:ownerRestoreProfileIds,datasets:structuredClone(ownerRestoreDatasets),batchSize:1
});
assert.equal(resumedOwnerRestore.status,"verified-not-activated");
assert.equal(resumedOwnerRestore.resumed,true,
  "runtime must report a durable resume after rebuilding randomized ciphertext");
assert.equal(resumedOwnerRestore.activatesNothing,true);
assert.equal(resumedOwnerRestore.cursors.records,1);
assert.equal(resumedOwnerRestore.cursors.preferences,1);
assert.equal((await runtime.createOwnerScopedEncryptedAdapter({
  authenticatedUid:"firebase-owner-uid-001"
})).ownerUid,"firebase-owner-uid-001");
assert.notEqual((await runtime.base.getPreference("profile:owner:owner-restore-resume-probe")),"dark",
  "restore staging must not write plaintext into the active profile namespace");
// Recipient key lifecycle is exposed by the runtime but remains local-only:
// no Firebase publication or profile grant is created by these methods.
const recipientIdentity=await runtime.createRecipientKeyIdentity({
  recipientUid:"firebase-recipient-uid",keyId:"device-key-0001"
});
assert.equal(recipientIdentity.recipientUid,"firebase-recipient-uid");
assert.equal("privateKey" in recipientIdentity,false);
const restoredRecipientIdentity=await runtime.getRecipientKeyIdentity({
  recipientUid:"firebase-recipient-uid",keyId:"device-key-0001"
});
assert.equal(restoredRecipientIdentity.privateKey.extractable,false);
assert.deepEqual(await runtime.listRecipientKeyIdentities("firebase-recipient-uid"),[recipientIdentity]);
await runtime.removeRecipientKeyIdentity({recipientUid:"firebase-recipient-uid",keyId:"device-key-0001"});
assert.equal(await runtime.getRecipientKeyIdentity({recipientUid:"firebase-recipient-uid",keyId:"device-key-0001"}),null);
assert.deepEqual((await metaAdapter.readMeta("familyVaultActive")).profileIds,["owner",state.profiles[0].id,added.id].sort());
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:added.id,pin:"000000"}),/PIN incorrecto/);
const newMember=await runtime.unlockProfile({familyVaultKey:family.key,profileId:added.id,pin:"112233"});
assert.equal(newMember.profileId,added.id);
assert.deepEqual(await runtime.getStorage().allRecords(),[]);
await runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
// A user lock must cancel an unlock already waiting on IndexedDB/authentication.
// The pending promise must not install a fresh profile session after lock().
const pendingUnlockAfterLock=runtime.unlockProfile({
  familyVaultKey:family.key,profileId:added.id,pin:"112233"
});
await runtime.lock();
await assert.rejects(()=>pendingUnlockAfterLock,/La sesión cambió durante el desbloqueo/);
assert.equal(runtime.state,"locked","A stale asynchronous unlock must not revive a locked runtime.");
await runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
// The runtime-to-staging bridge must transform all seven datasets while
// administrator keys are temporarily unlocked, then restore owner-only access.
await runtime.getStorage().saveRecord({
  id:"owner-migration-source-probe",profileId:"owner",kind:"nutrition",data:{calories:321}
});
await runtime.getStorage().setPreference("profile:owner:migrationProbe",{enabled:true});
const migrationSource=createFamilyVaultRuntimeOwnerScopedMigrationSource({
  runtime,authenticatedUid:"firebase-owner-uid-001",masterPin:"135790"
});
const migrationSnapshot=await migrationSource.readSnapshot();
assert.equal(migrationSnapshot.format,"NIUMI-FAMILY-OWNER-MIGRATION-SNAPSHOT");
assert.equal(migrationSnapshot.ownerUid,"firebase-owner-uid-001");
assert.match(migrationSnapshot.sourceFingerprint,/^[a-f0-9]{64}$/,
  "The runtime must fingerprint authenticated plaintext before randomized target encryption.");
const repeatedMigrationSnapshot=await migrationSource.readSnapshot();
assert.equal(repeatedMigrationSnapshot.sourceFingerprint,migrationSnapshot.sourceFingerprint,
  "Repeated reads of an unchanged source must have a stable fingerprint despite fresh AES-GCM nonces.");
assert.notDeepEqual(repeatedMigrationSnapshot.datasets.records[0]?.envelope,
  migrationSnapshot.datasets.records[0]?.envelope,
  "Fresh staging ciphertext may differ without changing the stable source fingerprint.");
assert.deepEqual(migrationSnapshot.profileIds,["owner",state.profiles[0].id,added.id].sort());
for(const dataset of ["records","preferences","outbox","inbox","clocks","cursors","tombstones"]) {
  assert.ok(Array.isArray(migrationSnapshot.datasets[dataset]),
    `The runtime bridge must supply the ${dataset} dataset.`);
  assert.ok(migrationSnapshot.datasets[dataset].every(row=>
    row.ownerUid==="firebase-owner-uid-001"&&row.encrypted===true&&row.envelope),
    `Every staged ${dataset} row must be owner-bound ciphertext.`);
}
for(const dataset of ["records","preferences","outbox","inbox","clocks","cursors","tombstones"]) {
  assert.equal(await migrationSource.verifyRows(dataset,migrationSnapshot.datasets[dataset],"firebase-owner-uid-001"),
    migrationSnapshot.datasets[dataset].length,
    `The runtime must cryptographically authenticate every staged ${dataset} row while keys are scoped.`);
}
assert.throws(()=>runtime.keyring.getKey(state.profiles[0].id),/no está desbloqueada/,
  "Cryptographic readback must restore owner-only key access after every dataset.");
assert.ok(migrationSnapshot.datasets.records.some(row=>row.logicalId==="owner-migration-source-probe"));
assert.ok(migrationSnapshot.datasets.preferences.some(row=>row.key==="profile:owner:migrationProbe"));
assert.ok(migrationSnapshot.datasets.preferences.every(row=>!row.key.startsWith("_")),
  "Internal family access metadata must not be copied into user preference staging.");
assert.ok(migrationSnapshot.datasets.outbox.length>0,
  "The runtime bridge must include pending mutations as encrypted outbox rows.");
assert.throws(()=>runtime.keyring.getKey(state.profiles[0].id),/no está desbloqueada/,
  "The migration bridge must not leave other profile keys unlocked.");
assert.ok(await runtime.getStorage().getRecord("owner-migration-source-probe"),
  "The owner profile must remain usable after migration snapshot transformation.");
await assert.rejects(()=>createFamilyVaultRuntimeOwnerScopedMigrationSource({
  runtime,authenticatedUid:"firebase-attacker-uid",masterPin:"135790"
}).readSnapshot(),/no coincide con el propietario/);
let migrationContextChecks=0;
await assert.rejects(()=>createFamilyVaultRuntimeOwnerScopedMigrationSource({
  runtime,authenticatedUid:"firebase-owner-uid-001",masterPin:"135790",
  assertAuthenticatedContext(){migrationContextChecks++;throw new Error("Firebase context revoked");}
}).readSnapshot(),/Firebase context revoked/);
assert.equal(migrationContextChecks,1,
  "A revoked authenticated context must stop the read-only migration snapshot.");
// Remove migration-probe writes so the pre-existing runtime suite retains its
// original empty causal baseline and independent backup/restore fixture counts.
for(const operation of await runtime.getStorage().allOutbox()) {
  if(operation.id==="owner-migration-source-probe"||
     operation.id==="profile:owner:migrationProbe") {
    await runtime.getStorage().removeOutbox(operation.opId);
  }
}
await runtime.base.deleteRecord("owner::"+encodeURIComponent("owner-migration-source-probe"),
  undefined,"owner",{enqueue:false});
db.stores.get("profileVaultPreferences").delete("profile:owner:migrationProbe");
db.stores.get("profileVaultClocks").delete(
  await familyVaultClockKey("owner","record:owner-migration-source-probe"));
db.stores.get("profileVaultClocks").delete(
  await familyVaultClockKey("owner","preference:profile:owner:migrationProbe"));
const inboxAdapter=runtime.getInboxAdapter();
await inboxAdapter.acceptInboxAndCursor("owner",[],"owner-cursor",null);
assert.equal(await inboxAdapter.getInboxCursor("owner"),"owner-cursor");
// Seed the tombstone ledger before capturing the read-only snapshot baseline.
const snapshotTombstones={version:1,profiles:[{profileId:"deleted-profile",removedAt:"2026-12-24T12:00:00.000Z"}]};
db.stores.get("vaultMeta").set("familyVaultProfileTombstones",{id:"familyVaultProfileTombstones",value:snapshotTombstones});
const causalStoresBeforeSnapshot={
  inbox:[...db.stores.get("profileVaultInbox").entries()],
  clocks:[...db.stores.get("profileVaultClocks").entries()],
  meta:[...db.stores.get("vaultMeta").entries()]
};
const initialCausalSnapshot=await runtime.exportCausalStateSnapshot();
assert.equal(initialCausalSnapshot.format,"NIUMI-FAMILY-CAUSAL-SNAPSHOT");
assert.equal(initialCausalSnapshot.version,1);
assert.deepEqual(initialCausalSnapshot.profileIds,["owner",state.profiles[0].id,added.id].sort());
assert.deepEqual(initialCausalSnapshot.inbox,[]);
assert.deepEqual(initialCausalSnapshot.clocks,[]);
assert.deepEqual(initialCausalSnapshot.cursors,[{profileId:"owner",value:"owner-cursor"}]);
// The causal snapshot must carry the anti-resurrection ledger without writing it.
const tombstoneSnapshot=await runtime.exportCausalStateSnapshot();
assert.deepEqual(tombstoneSnapshot.tombstones,snapshotTombstones.profiles);
db.stores.get("vaultMeta").set("familyVaultProfileTombstones",{id:"familyVaultProfileTombstones",value:{version:1,profiles:[{profileId:"deleted-profile",removedAt:"not-a-date"}]}});
await assert.rejects(()=>runtime.exportCausalStateSnapshot(),/perfiles eliminados inválido/);
db.stores.get("vaultMeta").set("familyVaultProfileTombstones",{id:"familyVaultProfileTombstones",value:snapshotTombstones});
assert.deepEqual([...db.stores.get("profileVaultInbox").entries()],causalStoresBeforeSnapshot.inbox,
  "Causal snapshot must not write inbox rows.");
assert.deepEqual([...db.stores.get("profileVaultClocks").entries()],causalStoresBeforeSnapshot.clocks,
  "Causal snapshot must not write clock rows.");
assert.deepEqual([...db.stores.get("vaultMeta").entries()],causalStoresBeforeSnapshot.meta,
  "Causal snapshot must not write metadata.");
// Remove the isolated fixture before later profile-removal assertions.
db.stores.get("vaultMeta").delete("familyVaultProfileTombstones");

// Non-empty causal history must round-trip without decrypting or rewriting
// opaque inbox packets, terminal statuses, vector clocks or conflict frontiers.
const snapshotOpId="outbox:"+ "a".repeat(64);
const snapshotPacket={cipher:"AES-256-GCM",version:1,nonce:"opaque",data:"opaque-ciphertext"};
const snapshotInboxId="owner::"+snapshotOpId;
db.stores.get("profileVaultInbox").set(snapshotInboxId,{
  id:snapshotInboxId,profileId:"owner",opId:snapshotOpId,kind:"family-outbox-v1",
  familyEncrypted:true,packet:snapshotPacket,status:"conflict",createdAt:"2026-12-24T12:00:00.000Z"
});
const snapshotClockId=await familyVaultClockKey("owner","record:snapshot-probe");
const snapshotFrontier=[{opId:"mutation:snapshot-probe",entity:"record",action:"upsert",
  clock:{"device-owner-0001":2,"device-peer-0001":1},appliedAt:"2026-12-24T12:00:00.000Z"}];
db.stores.get("profileVaultClocks").set(snapshotClockId,{
  id:snapshotClockId,profileId:"owner",clock:{"device-owner-0001":2,"device-peer-0001":1},
  lastApplied:snapshotFrontier[0],frontier:snapshotFrontier,version:1
});
const populatedSnapshot=await runtime.exportCausalStateSnapshot();
assert.deepEqual(populatedSnapshot.inbox[0],{
  profileId:"owner",opId:snapshotOpId,kind:"family-outbox-v1",familyEncrypted:true,
  packet:snapshotPacket,status:"conflict",createdAt:"2026-12-24T12:00:00.000Z"
});
const populatedClock=populatedSnapshot.clocks.find(row=>row.id===snapshotClockId);
assert.ok(populatedClock,"The populated causal snapshot must retain the explicitly seeded clock.");
assert.deepEqual(populatedClock.frontier,snapshotFrontier);
assert.deepEqual(populatedClock.clock,{"device-owner-0001":2,"device-peer-0001":1});
assert.deepEqual(populatedSnapshot.cursors,[{profileId:"owner",value:"owner-cursor"}]);
assert.deepEqual(db.stores.get("profileVaultInbox").get(snapshotInboxId).packet,snapshotPacket,
  "Snapshot must preserve the opaque encrypted packet unchanged.");
assert.equal(db.stores.get("profileVaultInbox").get(snapshotInboxId).status,"conflict",
  "Snapshot must preserve terminal inbox states.");
assert.deepEqual(db.stores.get("profileVaultClocks").get(snapshotClockId).frontier,snapshotFrontier,
  "Snapshot must not mutate causal frontiers.");
db.stores.get("profileVaultInbox").delete(snapshotInboxId);
db.stores.get("profileVaultClocks").delete(snapshotClockId);
db.stores.get("profileVaultInbox").set("unknown::"+snapshotOpId,{
  id:"unknown::"+snapshotOpId,profileId:"unknown",opId:snapshotOpId,kind:"family-outbox-v1",
  familyEncrypted:true,packet:snapshotPacket,status:"pending"
});
await assert.rejects(()=>runtime.exportCausalStateSnapshot(),/perfil desconocido/);
db.stores.get("profileVaultInbox").delete("unknown::"+snapshotOpId);
await assert.rejects(()=>inboxAdapter.listInbox("paty"),/otro perfil/);
await runtime.getStorage().saveRecord({id:"inbox-auth-runtime-record",profileId:"owner",kind:"nutrition",data:{value:42}});
await runtime.getStorage().saveRecord({id:"inbox-auth-runtime-record",profileId:"owner",kind:"nutrition",data:{value:43}});
const encryptedOutboxRows=await runtime.base.allOutbox();
const authenticated=await runtime.authenticateInboxRows(encryptedOutboxRows);
const runtimeMutations=authenticated.filter(item=>item.operation.id==="inbox-auth-runtime-record");
assert.equal(runtimeMutations.length,2,"Both immutable mutations must remain authenticatable.");
assert.ok(runtimeMutations.every(item=>item.operation.deviceId==="device-owner-0001"));
assert.deepEqual(runtimeMutations.map(item=>item.operation.clock["device-owner-0001"]),[1,2],
  "Repeated edits must reserve strictly increasing persistent causal clocks.");
const runtimeMutationClockId=await familyVaultClockKey("owner","record:inbox-auth-runtime-record");
assert.ok(db.stores.get("profileVaultClocks").has(runtimeMutationClockId),
  "Repeated edits must retain their own profile/entity clock.");
assert.ok([...db.stores.get("profileVaultClocks").values()].every(row=>row.profileId==="owner"),
  "Clock state must remain isolated by profile.");

// The domain row and terminal inbox status must commit in the same IndexedDB transaction.
const inboundMutationId="mutation:11111111-1111-4111-8111-111111111111";
const inboundOpId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+inboundMutationId))),
  value=>value.toString(16).padStart(2,"0")).join("");
const ownerKey=runtime.keyring.getKey("owner");
const inboundRecord={id:"inbox-atomic-record",profileId:"owner",kind:"nutrition",data:{value:99}};
const inboundPacket=await encryptFamilyProfileValue("owner","records",inboundRecord.id,inboundRecord,ownerKey);
const inboundStored={id:"owner::inbox-atomic-record",logicalId:inboundRecord.id,kind:"family-encrypted-v1",
  profileId:"owner",familyEncrypted:true,data:{__niumiFamilyEncryptedV1:inboundPacket},
  createdAt:"2026-12-20T12:00:00.000Z",updatedAt:"2026-12-20T12:00:00.000Z",source:"profile-encrypted"};
const inboundOperation={opId:inboundMutationId,entity:"record",action:"upsert",id:inboundRecord.id,
  profileId:"owner",payload:inboundStored,deviceId:"device-peer-0001",
  clock:JSON.parse('{"device-peer-0001":1,"__proto__":7}')};
const inboxPacket=await encryptFamilyProfileValue("owner","outbox",inboundOpId,inboundOperation,ownerKey);
await inboxAdapter.acceptInboxAndCursor("owner",[{opId:inboundOpId,profileId:"owner",kind:"family-outbox-v1",
  familyEncrypted:true,packet:inboxPacket}],"owner-cursor-2","owner-cursor");
const authenticatedInbound=await runtime.authenticateInboxRows(await inboxAdapter.listInbox("owner"));
assert.equal(authenticatedInbound[0].inboxOpId,inboundOpId);
await assert.rejects(()=>inboxAdapter.commitInboxMutation("owner",{
  puts:[{kind:"records",item:{...inboundStored,logicalId:"forged-record"}}],opId:inboundOpId,status:"applied"
}),/no coincide exactamente/,"Authenticated inbox capabilities must reject caller-substituted payloads.");
const applyResult=await applyFamilyVaultInbox({runtime});
assert.equal(applyResult.applied,1,"The apply stage must use the real profile runtime and atomic inbox adapter.");
assert.equal(applyResult.processed,1);
const specialClockKey=await familyVaultClockKey("owner","record:"+inboundRecord.id);
const specialClock=db.stores.get("profileVaultClocks").get(specialClockKey).clock;
assert.equal(Object.hasOwn(specialClock,"__proto__"),true,
  "A valid special device ID must remain an own causal-clock entry.");
assert.equal(specialClock["__proto__"],7,
  "Causal clock merging must preserve the counter for the __proto__ device ID.");
assert.deepEqual((await runtime.getStorage().getRecord("inbox-atomic-record")).data,{value:99});
const inboxAfterCommit=await inboxAdapter.listInbox("owner");
assert.equal(inboxAfterCommit.find(row=>row.opId===inboundOpId).status,"applied");
const repeatedCommit=await inboxAdapter.commitInboxMutation("owner",{
  puts:[{kind:"records",item:inboundStored}],opId:inboundOpId,status:"applied"
});
assert.equal(repeatedCommit.idempotent,true,"A replay of the same terminal status must be harmless.");

// Causal reconciliation must keep domain state, the last-applied clock and
// the inbox terminal status aligned for stale, concurrent and delete/upsert cases.
async function deliverCausalMutation({mutationId,clock,action="upsert",value=100,failStore=null}) {
  const opId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+mutationId))),
    byte=>byte.toString(16).padStart(2,"0")).join("");
  const nextRecord={...inboundRecord,data:{value}};
  const nextPacket=action==="upsert"
    ? await encryptFamilyProfileValue("owner","records",inboundRecord.id,nextRecord,ownerKey)
    : null;
  const stored={...inboundStored,data:{__niumiFamilyEncryptedV1:nextPacket}};
  const operation={opId:mutationId,entity:"record",action,id:inboundRecord.id,profileId:"owner",
    payload:action==="upsert"?stored:undefined,deviceId:"device-peer-0001",clock};
  const packet=await encryptFamilyProfileValue("owner","outbox",opId,operation,ownerKey);
  const expectedCursor=await inboxAdapter.getInboxCursor("owner");
  await inboxAdapter.acceptInboxAndCursor("owner",[{opId,profileId:"owner",kind:"family-outbox-v1",
    familyEncrypted:true,packet}],"causal-"+mutationId,expectedCursor);
  if(failStore) db.failNextPutStore=failStore;
  let result;
  try {
    const applied=await applyFamilyVaultInbox({runtime});
    result={status:applied.applied===1?"applied":applied.ignored===1?"ignored":applied.conflicts===1?"conflict":undefined};
  } catch(error) {
    result={error};
  }
  return {opId,stored,result};
}
const partialSpecialAdvance=await deliverCausalMutation({
  mutationId:"mutation:12121212-1212-4121-8121-121212121212",
  clock:{"device-peer-0001":2},value:150
});
assert.equal(partialSpecialAdvance.result.status,"conflict",
  "Advancing only one device must not dominate a retained __proto__ causal branch.");
assert.equal((await runtime.getStorage().getRecord("inbox-atomic-record")).data.value,99);
const newerUpsert=await deliverCausalMutation({
  mutationId:"mutation:33333333-3333-4333-8333-333333333333",
  clock:JSON.parse('{"device-peer-0001":2,"__proto__":7}'),value:100
});
assert.equal(newerUpsert.result.status,"applied");
assert.equal((await runtime.getStorage().getRecord("inbox-atomic-record")).data.value,100);
const staleUpsert=await deliverCausalMutation({
  mutationId:"mutation:44444444-4444-4444-8444-444444444444",
  clock:{"device-peer-0001":1},value:1
});
assert.equal(staleUpsert.result.status,"ignored","A stale upsert must not overwrite a newer row.");
assert.equal((await runtime.getStorage().getRecord("inbox-atomic-record")).data.value,100);
const replayedStale=await inboxAdapter.commitInboxMutation("owner",{
  puts:[{kind:"records",item:staleUpsert.stored}],opId:staleUpsert.opId,status:"applied"
});
assert.equal(replayedStale.status,"ignored");
assert.equal(replayedStale.idempotent,true,"A replay of a previously ignored operation must preserve its terminal status.");
const concurrentEdit=await deliverCausalMutation({
  mutationId:"mutation:55555555-5555-4555-8555-555555555555",
  clock:{"device-peer-0001":1,"device-peer-0002":1},value:200
});
assert.equal(concurrentEdit.result.status,"conflict","Concurrent distinct edits must be surfaced, not ordered by wall clock.");
assert.equal((await runtime.getStorage().getRecord("inbox-atomic-record")).data.value,100);
const clockKeyAfterConcurrent=await familyVaultClockKey("owner","record:"+inboundRecord.id);
const frontierBeforeReservation=structuredClone(db.stores.get("profileVaultClocks").get(clockKeyAfterConcurrent).frontier);
const reservedAfterConflict=await runtime.reserveMutationClock("owner","record:"+inboundRecord.id,"device-owner-0001");
assert.ok(reservedAfterConflict["device-owner-0001"]>0);
assert.equal(reservedAfterConflict["device-peer-0001"],2,
  "A local reservation must inherit the already-applied remote causal counter.");
assert.equal(reservedAfterConflict["device-peer-0002"],1,
  "A local reservation must inherit every unresolved conflict branch without a caller-supplied clock.");
assert.deepEqual(db.stores.get("profileVaultClocks").get(clockKeyAfterConcurrent).frontier,frontierBeforeReservation,
  "A new local vector-clock reservation must preserve unresolved causal frontier entries.");
const postConflictAdvance=await deliverCausalMutation({
  mutationId:"mutation:66666666-6666-4666-8666-666666666666",
  clock:{"device-peer-0001":3},value:250
});
assert.equal(postConflictAdvance.result.status,"conflict",
  "Advancing only one branch must not erase a previously retained concurrent operation.");
assert.equal((await runtime.getStorage().getRecord("inbox-atomic-record")).data.value,100);
const newerDelete=await deliverCausalMutation({
  mutationId:"mutation:77777777-7777-4777-8777-777777777777",
  clock:JSON.parse('{"device-peer-0001":4,"device-peer-0002":1,"__proto__":7}'),action:"delete"
});
assert.equal(newerDelete.result.status,"applied");
assert.equal(await runtime.getStorage().getRecord("inbox-atomic-record"),undefined);
const staleResurrection=await deliverCausalMutation({
  mutationId:"mutation:88888888-8888-4888-8888-888888888888",
  clock:{"device-peer-0001":3,"device-peer-0002":1},value:300
});
assert.equal(staleResurrection.result.status,"ignored","A stale upsert must not resurrect a causally deleted row.");
assert.equal(await runtime.getStorage().getRecord("inbox-atomic-record"),undefined);
const rollbackClockKey=await familyVaultClockKey("owner","record:"+inboundRecord.id);
const causalClockBeforeRollback=db.stores.get("profileVaultClocks").get(rollbackClockKey);
const rollbackMutation=await deliverCausalMutation({
  mutationId:"mutation:99999999-9999-4999-8999-999999999999",
  clock:JSON.parse('{"device-peer-0001":5,"device-peer-0002":1,"__proto__":7}'),value:500,failStore:"profileVaultRecords"
});
assert.match(rollbackMutation.result.error?.message||"",/Injected IndexedDB write failure/);
assert.deepEqual(db.stores.get("profileVaultClocks").get(rollbackClockKey),causalClockBeforeRollback,
  "A failed domain write must also roll back the causal frontier and last-applied clock.");
assert.equal(await runtime.getStorage().getRecord("inbox-atomic-record"),undefined,
  "A failed domain write must not partially apply the record.");
const rollbackInbox=(await inboxAdapter.listInbox("owner")).find(row=>row.opId===rollbackMutation.opId);
assert.equal(rollbackInbox.status??"pending","pending","A failed transaction must leave the inbox row pending.");
const retriedRollback=await inboxAdapter.commitInboxMutation("owner",{
  puts:[{kind:"records",item:rollbackMutation.stored}],opId:rollbackMutation.opId,status:"applied"
});
assert.equal(retriedRollback.status,"applied","The same operation must be safely retryable after transaction rollback.");
assert.equal((await runtime.getStorage().getRecord("inbox-atomic-record")).data.value,500);
// A persisted 64-device clock must not grow beyond the supported limit when
// an authenticated inbox operation introduces a new device during reconciliation.
const overflowClockKey=await familyVaultClockKey("owner","record:"+inboundRecord.id);
const overflowClock=Object.fromEntries([
  ["device-peer-0001",1],
  ...Array.from({length:63},(_,index)=>["stored-device-"+String(index+1).padStart(4,"0"),1])
]);
db.stores.get("profileVaultClocks").set(overflowClockKey,{
  id:overflowClockKey,version:1,clock:overflowClock,frontier:[]
});
const domainBeforeOverflow=await runtime.getStorage().getRecord("inbox-atomic-record");
const overflowMutation=await deliverCausalMutation({
  mutationId:"mutation:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  clock:{"device-peer-0001":1,"device-incoming-0001":1},value:600
});
assert.match(overflowMutation.result.error?.message||"",/unión de relojes causales excede el límite/);
assert.deepEqual(await runtime.getStorage().getRecord("inbox-atomic-record"),domainBeforeOverflow,
  "An oversized causal union must not mutate the domain row.");
const overflowInbox=(await inboxAdapter.listInbox("owner")).find(row=>row.opId===overflowMutation.opId);
assert.equal(overflowInbox.status??"pending","pending",
  "An oversized causal union must roll back the inbox acknowledgement.");

// Preference mutations use the same per-entity causal frontier and atomic inbox path.
const causalPreferenceKey="profile:owner:causal-theme";
async function deliverCausalPreference({mutationId,clock,value,deviceId="device-peer-0001"}) {
  const opId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+mutationId))),
    byte=>byte.toString(16).padStart(2,"0")).join("");
  const valuePacket=await encryptFamilyProfileValue("owner","preferences",causalPreferenceKey,value,ownerKey);
  const preferenceRow={key:causalPreferenceKey,value:{__niumiFamilyEncryptedV1:true,packet:valuePacket},
    updatedAt:"2026-12-21T12:00:00.000Z"};
  const operation={opId:mutationId,entity:"preference",action:"upsert",id:causalPreferenceKey,
    profileId:"owner",payload:preferenceRow,deviceId,clock};
  const packet=await encryptFamilyProfileValue("owner","outbox",opId,operation,ownerKey);
  const expectedCursor=await inboxAdapter.getInboxCursor("owner");
  await inboxAdapter.acceptInboxAndCursor("owner",[{opId,profileId:"owner",kind:"family-outbox-v1",
    familyEncrypted:true,packet}],"preference-"+mutationId,expectedCursor);
  await runtime.authenticateInboxRows(await inboxAdapter.listInbox("owner"));
  const result=await inboxAdapter.commitInboxMutation("owner",{
    puts:[{kind:"preferences",item:preferenceRow}],opId,status:"applied"
  });
  return result;
}
assert.equal((await deliverCausalPreference({
  mutationId:"mutation:eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  clock:{"device-peer-0001":1},value:"blue"
})).status,"applied");
assert.equal(await runtime.getStorage().getPreference(causalPreferenceKey),"blue");
assert.equal((await deliverCausalPreference({
  mutationId:"mutation:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  clock:{"device-peer-0002":1},deviceId:"device-peer-0002",value:"red"
})).status,"conflict");
assert.equal(await runtime.getStorage().getPreference(causalPreferenceKey),"blue",
  "A concurrent preference update must not overwrite the active value.");
assert.equal((await deliverCausalPreference({
  mutationId:"mutation:cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  clock:{"device-peer-0001":2},value:"amber"
})).status,"conflict",
  "A partial preference advance must not silently clear a retained conflict.");
assert.equal((await deliverCausalPreference({
  mutationId:"mutation:dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  clock:{"device-peer-0001":3,"device-peer-0002":1},value:"green"
})).status,"applied");
assert.equal(await runtime.getStorage().getPreference(causalPreferenceKey),"green",
  "A preference operation that dominates the complete frontier must resolve it.");
assert.equal((await deliverCausalPreference({
  mutationId:"mutation:abababab-abab-4aba-8aba-abababababab",
  clock:{"device-peer-0001":4,"device-peer-0002":1,"constructor":3,"toString":2},value:"violet"
})).status,"applied");
assert.equal((await deliverCausalPreference({
  mutationId:"mutation:cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd",
  clock:{"device-peer-0001":5,"device-peer-0002":1},value:"orange"
})).status,"conflict",
  "Inherited Object.prototype names must not masquerade as causal counters.");
assert.equal(await runtime.getStorage().getPreference(causalPreferenceKey),"violet");
assert.equal((await deliverCausalPreference({
  mutationId:"mutation:efefefef-efef-4efe-8efe-efefefefefef",
  clock:{"device-peer-0001":5,"device-peer-0002":1,"constructor":3,"toString":2},value:"pink"
})).status,"applied");

// A local edit must join the causal frontier atomically with its domain row
// and outbox entry: a remote operation concurrent with it is a conflict in
// either arrival order, never a silent overwrite.
async function deliverRemoteRecord({recordId,mutationId,clock,value,deviceId="device-peer-0001",status="applied"}) {
  const opId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+mutationId))),
    byte=>byte.toString(16).padStart(2,"0")).join("");
  const record={id:recordId,profileId:"owner",kind:"nutrition",data:{value}};
  const packet=await encryptFamilyProfileValue("owner","records",recordId,record,ownerKey);
  const stored={id:"owner::"+encodeURIComponent(recordId),logicalId:recordId,kind:"family-encrypted-v1",
    profileId:"owner",familyEncrypted:true,data:{__niumiFamilyEncryptedV1:packet},
    createdAt:"2026-12-22T12:00:00.000Z",updatedAt:"2026-12-22T12:00:00.000Z",source:"profile-encrypted"};
  const operation={opId:mutationId,entity:"record",action:"upsert",id:recordId,profileId:"owner",
    payload:stored,deviceId,clock};
  const inboxPacket=await encryptFamilyProfileValue("owner","outbox",opId,operation,ownerKey);
  await inboxAdapter.acceptInboxAndCursor("owner",[{opId,profileId:"owner",kind:"family-outbox-v1",
    familyEncrypted:true,packet:inboxPacket}],"local-remote-"+mutationId,
    await inboxAdapter.getInboxCursor("owner"));
  await runtime.authenticateInboxRows(await inboxAdapter.listInbox("owner"));
  return inboxAdapter.commitInboxMutation("owner",status==="applied"
    ? {puts:[{kind:"records",item:stored}],opId,status}
    : {opId,status});
}
// Order 1: local edit first, then a concurrent remote edit.
await runtime.getStorage().saveRecord({id:"local-first-record",profileId:"owner",kind:"nutrition",data:{value:1}});
const localFirstKey=await familyVaultClockKey("owner","record:local-first-record");
assert.equal(db.stores.get("profileVaultClocks").get(localFirstKey).frontier.length,1,
  "A local edit must be recorded in the causal frontier.");
assert.equal(db.stores.get("profileVaultClocks").get(localFirstKey).frontier[0].clock["device-owner-0001"],1);
assert.equal((await deliverRemoteRecord({recordId:"local-first-record",
  mutationId:"mutation:10101010-1010-4101-8101-101010101010",
  clock:{"device-peer-0001":1},value:2})).status,"conflict",
  "A remote edit concurrent with a local edit must not overwrite it silently.");
assert.equal((await runtime.getStorage().getRecord("local-first-record")).data.value,1);
assert.equal((await deliverRemoteRecord({recordId:"local-first-record",
  mutationId:"mutation:20202020-2020-4202-8202-202020202020",
  clock:{"device-peer-0001":1,"device-owner-0001":1},value:3})).status,"applied",
  "A remote edit that causally includes the local edit must apply.");
assert.equal((await runtime.getStorage().getRecord("local-first-record")).data.value,3);
// Order 2: remote edit first, local edit on top, then a concurrent branch.
assert.equal((await deliverRemoteRecord({recordId:"remote-first-record",
  mutationId:"mutation:30303030-3030-4303-8303-303030303030",
  clock:{"device-peer-0001":1},value:10})).status,"applied");
await runtime.getStorage().saveRecord({id:"remote-first-record",profileId:"owner",kind:"nutrition",data:{value:11}});
assert.equal((await deliverRemoteRecord({recordId:"remote-first-record",
  mutationId:"mutation:40404040-4040-4404-8404-404040404040",
  clock:{"device-peer-0001":2},value:12})).status,"conflict",
  "A remote branch concurrent with the later local edit must be retained as conflict.");
assert.equal((await runtime.getStorage().getRecord("remote-first-record")).data.value,11);
assert.equal((await deliverRemoteRecord({recordId:"remote-first-record",
  mutationId:"mutation:50505050-5050-4505-8505-505050505050",
  clock:{"device-peer-0001":2,"device-owner-0001":1},value:13})).status,"applied");
assert.equal((await runtime.getStorage().getRecord("remote-first-record")).data.value,13);

// Imported rows are local mutations: they join the frontier atomically, so a
// remote edit concurrent with the import conflicts instead of overwriting it.
await runtime.getStorage().importBatch({
  records:[{id:"imported-record",profileId:"owner",kind:"nutrition",data:{value:111}}],
  preferences:[{key:"profile:owner:imported-theme",value:"imported"}],
  outbox:[{opId:"record:imported-delete",entity:"record",action:"delete",
    id:"imported-delete",profileId:"owner"}]
});
assert.equal((await deliverRemoteRecord({recordId:"imported-record",
  mutationId:"mutation:60606060-6060-4606-8606-606060606060",
  clock:{"device-peer-0001":1},value:222})).status,"conflict",
  "A remote edit concurrent with an imported record must not overwrite it silently.");
assert.equal((await runtime.getStorage().getRecord("imported-record")).data.value,111);
assert.equal((await deliverRemoteRecord({recordId:"imported-delete",
  mutationId:"mutation:70707070-7070-4707-8707-707070707070",
  clock:{"device-peer-0001":1},value:5})).status,"conflict",
  "A remote upsert concurrent with an imported pending delete must not resurrect it silently.");
assert.equal(await runtime.getStorage().getRecord("imported-delete"),undefined);

// The terminal inbox status is derived from the frontier, not trusted from
// the caller: "ignored" cannot drop a dominating operation (it fails closed
// and stays retryable), and "conflict" cannot retain a stale branch.
await assert.rejects(()=>deliverRemoteRecord({recordId:"caller-status-record",
  mutationId:"mutation:80808080-8080-4808-8808-808080808080",
  clock:{"device-peer-0001":1},value:1,status:"ignored"}),/debe aplicarse/,
  "A dominating operation marked ignored by the caller must not be lost terminally.");
assert.equal((await deliverRemoteRecord({recordId:"caller-status-record",
  mutationId:"mutation:90909090-9090-4909-8909-909090909090",
  clock:{"device-peer-0001":2},value:2})).status,"applied");
const staleAsConflict=await deliverRemoteRecord({recordId:"caller-status-record",
  mutationId:"mutation:a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0",
  clock:{"device-peer-0001":1},value:99,status:"conflict"});
assert.equal(staleAsConflict.status,"ignored",
  "A stale operation marked conflict by the caller must be ignored, not retained.");
const callerStatusKey=await familyVaultClockKey("owner","record:caller-status-record");
assert.equal(db.stores.get("profileVaultClocks").get(callerStatusKey).frontier.length,1,
  "A stale caller-marked conflict must not pollute the frontier.");
assert.equal((await runtime.getStorage().getRecord("caller-status-record")).data.value,2);
const concurrentAsIgnored=await deliverRemoteRecord({recordId:"caller-status-record",
  mutationId:"mutation:b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0",
  clock:{"device-peer-0002":1},value:3,deviceId:"device-peer-0002",status:"ignored"});
assert.equal(concurrentAsIgnored.status,"conflict",
  "A concurrent operation marked ignored by the caller must be retained as conflict.");
assert.equal((await runtime.getStorage().getRecord("caller-status-record")).data.value,2);

// A plain local edit after a conflict is not a resolution: the user never
// saw the conflict branch value, so both branches stay until an operation
// that dominates the whole frontier resolves them.
assert.equal((await deliverRemoteRecord({recordId:"local-after-conflict",
  mutationId:"mutation:d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0",
  clock:{"device-peer-0001":1},value:1})).status,"applied");
assert.equal((await deliverRemoteRecord({recordId:"local-after-conflict",
  mutationId:"mutation:e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0",
  clock:{"device-peer-0002":1},value:2,deviceId:"device-peer-0002"})).status,"conflict");
await runtime.getStorage().saveRecord({id:"local-after-conflict",profileId:"owner",kind:"nutrition",data:{value:3}});
const localAfterConflictKey=await familyVaultClockKey("owner","record:local-after-conflict");
const frontierAfterLocalEdit=db.stores.get("profileVaultClocks").get(localAfterConflictKey).frontier;
assert.equal(frontierAfterLocalEdit.length,2,
  "A local edit must retain the unresolved conflict branch alongside its own.");
assert.ok(frontierAfterLocalEdit.some(entry=>entry.clock["device-peer-0002"]===1),
  "The retained branch must be the unseen concurrent remote edit.");
assert.equal((await deliverRemoteRecord({recordId:"local-after-conflict",
  mutationId:"mutation:c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0",
  clock:{"device-peer-0001":3,"device-peer-0002":1,"device-owner-0001":1},value:9})).status,"applied",
  "An operation dominating both retained branches resolves the conflict.");
assert.equal((await runtime.getStorage().getRecord("local-after-conflict")).data.value,9);
assert.equal(db.stores.get("profileVaultClocks").get(localAfterConflictKey).frontier.length,1);
// Remove these fixture rows physically (not as synchronized deletes) so the
// backup/restore counts below keep their original meaning.
for(const fixtureId of ["imported-record","caller-status-record","local-after-conflict"]) {
  await runtime.base.deleteRecord("owner::"+encodeURIComponent(fixtureId),undefined,"owner",{enqueue:false});
}
for(const operation of await runtime.getStorage().allOutbox()) {
  if(["imported-record","imported-delete","caller-status-record","local-after-conflict"].includes(operation.id)) {
    await runtime.getStorage().removeOutbox(operation.opId);
  }
}


const missingMutationId="mutation:22222222-2222-4222-8222-222222222222";
const missingOpId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+missingMutationId))),
  value=>value.toString(16).padStart(2,"0")).join("");
const missingOperation={...inboundOperation,opId:missingMutationId,clock:{"device-peer-0001":2}};
const missingPacket=await encryptFamilyProfileValue("owner","outbox",missingOpId,missingOperation,ownerKey);
await inboxAdapter.acceptInboxAndCursor("owner",[{opId:missingOpId,profileId:"owner",kind:"family-outbox-v1",
  familyEncrypted:true,packet:missingPacket}],"owner-cursor-3",await inboxAdapter.getInboxCursor("owner"));
await runtime.authenticateInboxRows(await inboxAdapter.listInbox("owner"));
db.stores.get("profileVaultInbox").delete("owner::"+missingOpId);
const beforeRejectedCommit=await runtime.getStorage().getRecord("inbox-atomic-record");
await assert.rejects(()=>inboxAdapter.commitInboxMutation("owner",{
  puts:[{kind:"records",item:inboundStored}],
  opId:missingOpId,status:"applied"
}),/no existe o cambió/);
assert.deepEqual(await runtime.getStorage().getRecord("inbox-atomic-record"),beforeRejectedCommit,
  "A missing inbox identity must prevent domain writes.");
// Remove test-only rows and their pending upsert operations together. A normal
// profile deletion intentionally creates a tombstone, which would be invalid
// here because this fixture is being removed rather than synchronized.
for (const item of runtimeMutations) await runtime.base.removeOutbox(item.inboxOpId);
await runtime.base.deleteRecord("owner::"+encodeURIComponent("inbox-atomic-record"),undefined,"owner",{enqueue:false});
await runtime.base.deleteRecord("owner::"+encodeURIComponent("inbox-auth-runtime-record"),undefined,"owner",{enqueue:false});

await assert.rejects(()=>runtime.authenticateInboxRows([{...encryptedOutboxRows[0],profileId:"paty"}]),/otro perfil|sin cifrado/);

// Adapters and authenticated capabilities are bound to one unlock session,
// not merely to a profile ID. Re-unlocking the same profile must invalidate
// every adapter captured before the lock boundary.
const staleSessionAdapter=runtime.getInboxAdapter();
await runtime.lock();
await runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
await assert.rejects(
  ()=>staleSessionAdapter.listInbox("owner",10),
  /sesión del perfil cambió/,
  "A stale owner adapter must remain invalid after the same profile is unlocked again."
);
await assert.rejects(
  ()=>inboxAdapter.getInboxCursor("owner"),
  /sesión del perfil cambió/,
  "Previously issued adapters must not revive when profile IDs match again."
);

assert.equal(activated.counts.records,2);
assert.deepEqual((await runtime.getStorage().allRecords()).filter(x=>x.logicalId!=="inbox-atomic-record" && x.data?.privateFor !== undefined).map(x=>x.data.privateFor),["owner"]);
assert.ok(await runtime.getStorage().getPreference("_familyAccessState"),"Owner admin must read family access metadata.");
assert.equal((await metaAdapter.readMeta("familyVaultCutover")).status,"active");
const marker=await metaAdapter.readMeta("familyVaultActive");
assert.equal(marker.status,"active");
assert.equal(marker.namespace,"profileVault");
// The legacy migration assertions above intentionally run on the legacy route.
// Re-enable the owner route explicitly before owner restore/rollback assertions.
await runtime.enableOwnerScopedRouting({authenticatedUid:"firebase-owner-uid-001"});

// Export and restore the complete family through encrypted staging, then
// atomically promote the verified restore namespace over the active stores.
const backupState=await runtime.base.getPreference("_familyAccessState");
await runtime.keyring.unlockAllForAdministrator();
const [backupRecords,backupPreferences,backupOutbox]=await Promise.all([
  runtime.base.allRecords(),runtime.base.allPreferences(),runtime.base.allOutbox()
]);
const restoreMutationId="mutation:abababab-abab-4aba-8aba-abababababab";
const restoreInboxOpId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+restoreMutationId))),
  value=>value.toString(16).padStart(2,"0")).join("");
const restoreInboxOperation={opId:restoreMutationId,entity:"record",action:"delete",id:"restore-causal-probe",
  profileId:"owner",deviceId:"device-owner-0001",clock:{"device-owner-0001":3}};
const restoreInboxPacket=await encryptFamilyProfileValue("owner","outbox",restoreInboxOpId,restoreInboxOperation,
  runtime.keyring.getKey("owner"));
const restoreInboxFixture={profileId:"owner",opId:restoreInboxOpId,kind:"family-outbox-v1",
  familyEncrypted:true,packet:restoreInboxPacket,status:"conflict",createdAt:"2026-12-24T12:00:00.000Z"};
const restoreClockId=await familyVaultClockKey("owner","record:restore-causal-probe");
const restoreClockFixture={id:restoreClockId,profileId:"owner",version:1,
  clock:{"device-owner-0001":3},frontier:[{opId:restoreMutationId,entity:"record",action:"delete",
    clock:{"device-owner-0001":3},appliedAt:"2026-12-24T12:00:00.000Z"}]};
const restoreCursorFixture={id:"familyVaultInboxCursor:owner",profileId:"owner",value:"restore-cursor-3"};
const restoreCausalState={version:1,inbox:[restoreInboxFixture],clocks:[restoreClockFixture],
  cursors:[{profileId:"owner",value:"restore-cursor-3"}],
  tombstones:[{profileId:"former-member",removedAt:"2026-12-10T10:00:00.000Z"}]};
const familyEnvelope=await createFamilyVaultBackupEnvelope({
  familyAccessState:backupState,records:backupRecords,
  preferences:backupPreferences.filter(item=>!item.key.startsWith("_")&&item.key!=="pendingDeletes"),
  outbox:backupOutbox,causalState:restoreCausalState,familyVaultKey:family.key,keyResolver:id=>runtime.keyring.getKey(id),
  passphrase:"family-restore-test-passphrase"
});
runtime.keyring.lock();
await runtime.keyring.unlockProfile("owner");
const restorePlan=await prepareFamilyVaultBackupRestore(
  familyEnvelope,"family-restore-test-passphrase",family.key
);
// Rotate the live destination owner's data key after the backup was created.
// This makes source and destination keys genuinely different and ensures the
// restore bridge cannot pass by verifying ciphertext with the backup keyring.
db.stores.get("vaultMeta").set("descriptor",{id:"descriptor",value:family.vault});
const destinationKeyRotation=await runtime.rotateProfileDataEncryptionKey({
  profileId:"owner",masterPin:"135790"
});
assert.equal(destinationKeyRotation.rotated,true);
assert.equal(destinationKeyRotation.profileId,"owner");
// The portable family plan must be decrypted with its imported profile keys,
 // then re-encrypted and durably staged under the authenticated owner namespace.
for(const name of ["familyOwnerRestoreRecords","familyOwnerRestorePreferences","familyOwnerRestoreOutbox",
  "familyOwnerRestoreInbox","familyOwnerRestoreClocks","familyOwnerRestoreCursors","familyOwnerRestoreTombstones"]) {
  db.stores.get(name).clear();
}
db.stores.get("vaultMeta").delete("familyVaultOwnerRestore:family-owner-restore:v1:firebase-owner-uid-001");
const ownerScopedRestoreStage=await runtime.prepareOwnerScopedRestoreFromBackupPlan({
  authenticatedUid:"firebase-owner-uid-001",masterPin:"135790",familyPlan:restorePlan,batchSize:1
});
assert.equal(ownerScopedRestoreStage.status,"verified-not-activated");
assert.equal(ownerScopedRestoreStage.ownerScopedRestore,true);
assert.equal(ownerScopedRestoreStage.activatesNothing,true);
assert.deepEqual(ownerScopedRestoreStage.counts,{
  records:backupRecords.length,
  preferences:backupPreferences.filter(item=>!item.key.startsWith("_")&&item.key!=="pendingDeletes").length,
  outbox:backupOutbox.length,
  inbox:1,clocks:1,cursors:1,tombstones:1
},"owner-scoped restore counts must cover the complete exported family, not only the synthetic fixture rows");
assert.equal((await runtime.createOwnerScopedEncryptedAdapter({
  authenticatedUid:"firebase-owner-uid-001"
})).ownerUid,"firebase-owner-uid-001",
  "restore staging must not activate or replace the current owner namespace");

// Exercise the complete authenticated restore promotion through the runtime,
// then prove durable rollback restores the exact prior owner namespace marker
// and records without changing another profile's data.
const ownerMarkerBeforeRestore=structuredClone(db.stores.get("vaultMeta").get(ownerScopedMarkerId).value);
const ownerRecordsBeforeRestore=await runtime.getStorage().allRecords();
await assert.rejects(()=>runtime.activateOwnerScopedRestore({
  authenticatedUid:"firebase-owner-uid-001",masterPin:"000000"
}),/PIN maestro incorrecto|PIN/);
assert.deepEqual(db.stores.get("vaultMeta").get(ownerScopedMarkerId).value,ownerMarkerBeforeRestore,
  "failed restore authorization must not alter the active owner marker");
const activatedOwnerRestore=await runtime.activateOwnerScopedRestore({
  authenticatedUid:"firebase-owner-uid-001",masterPin:"135790"
});
assert.equal(activatedOwnerRestore.status,"active");
assert.equal(activatedOwnerRestore.restoreCutover,true);
const postActivationAdapter=await runtime.createOwnerScopedEncryptedAdapter({
  authenticatedUid:"firebase-owner-uid-001"
});
const postActivationOwnerRows=await postActivationAdapter.list("records");
for(const stored of postActivationOwnerRows){
  const decoded=await decryptProfileValue("owner","records",stored.logicalId,
    stored.data.__niumiFamilyEncryptedV1,runtime.keyring.getKey("owner"));
  assert.equal(decoded.id,stored.logicalId,
    "promoted owner record must retain a valid destination-key envelope");
}
// Re-read through the same adapter, then through a fresh storage facade. This
// distinguishes repository/keyring instability from facade construction.
const repeatedOwnerRows=await postActivationAdapter.list("records");
assert.deepEqual(repeatedOwnerRows,postActivationOwnerRows,
  "owner-scoped adapter reads must be repeatable without mutating encrypted rows");
const preflightOwnerStorage=await runtime.createOwnerScopedEncryptedStorage({
  authenticatedUid:"firebase-owner-uid-001"
});
assert.equal((await preflightOwnerStorage.allRecords()).length,postActivationOwnerRows.length,
  "a fresh owner-scoped storage facade must authenticate the same promoted rows");
const ownerKeyBeforeRepeatedFacadeRead=runtime.keyring.getKey("owner");
assert.equal((await preflightOwnerStorage.allRecords()).length,postActivationOwnerRows.length,
  "repeated reads through one fresh facade must remain decryptable");
assert.strictEqual(runtime.keyring.getKey("owner"),ownerKeyBeforeRepeatedFacadeRead,
  "read-only routing preflight must not replace the active profile key");
const secondPreflightAdapter=await runtime.createOwnerScopedEncryptedAdapter({
  authenticatedUid:"firebase-owner-uid-001"
});
assert.equal((await secondPreflightAdapter.list("records")).length,postActivationOwnerRows.length,
  "a second adapter instance must decrypt the same promoted rows");
const routedRestoredOwner=await runtime.enableOwnerScopedRouting({
  authenticatedUid:"firebase-owner-uid-001"
});
assert.equal(routedRestoredOwner.enabled,true);
assert.deepEqual((await runtime.getStorage().allRecords()).map(row=>row.id).sort(),
  backupRecords.filter(row=>row.profileId==="owner").map(row=>row.logicalId).sort(),
  "runtime route must read the restored owner profile after atomic promotion");
runtime.disableOwnerScopedRouting();
const rolledBackOwnerRestore=await runtime.rollbackOwnerScopedRestore({
  authenticatedUid:"firebase-owner-uid-001",masterPin:"135790",
  expectedFingerprint:ownerScopedRestoreStage.sourceFingerprint
});
assert.equal(rolledBackOwnerRestore.status,"rolled-back");
assert.deepEqual(db.stores.get("vaultMeta").get(ownerScopedMarkerId).value,ownerMarkerBeforeRestore,
  "rollback must restore the exact prior active marker");
const routedPreviousOwner=await runtime.enableOwnerScopedRouting({
  authenticatedUid:"firebase-owner-uid-001"
});
assert.equal(routedPreviousOwner.enabled,true);
assert.deepEqual((await runtime.getStorage().allRecords()).map(row=>row.id).sort(),
  ownerRecordsBeforeRestore.map(row=>row.id).sort(),
  "rollback must restore the previous owner records through the live runtime route");
const rollbackMeta=db.stores.get("vaultMeta").get("familyVaultOwnerRestoreRollback:firebase-owner-uid-001").value;
assert.equal(rollbackMeta.status,"rolled-back");
const mismatchedOwnerRestorePlan={
  ...restorePlan,
  profileIds:[...restorePlan.profileIds,"backup-only-profile"]
};
await assert.rejects(()=>runtime.prepareOwnerScopedRestoreFromBackupPlan({
  authenticatedUid:"firebase-owner-uid-001",masterPin:"135790",
  familyPlan:mismatchedOwnerRestorePlan,batchSize:1
}),/Los perfiles del respaldo no coinciden con los perfiles actuales/,
  "owner-scoped restore must reject an unreconciled backup profile manifest before staging");
const restoreTarget=createIndexedDbFamilyVaultRestoreRepository(db,family.key);
const causalStageFixture={id:"clock:owner:restore-stage",profileId:"owner",version:1,clock:{"device-owner-0001":1},frontier:[]};
await restoreTarget.causalRepository.put("clocks",causalStageFixture);
const encryptedCausalStage=db.stores.get("familyRestoreVaultClocks").get(causalStageFixture.id);
assert.equal(encryptedCausalStage.encrypted,true);
assert.ok(encryptedCausalStage.envelope);
assert.ok(!JSON.stringify(encryptedCausalStage).includes("device-owner-0001"));
assert.deepEqual(await restoreTarget.causalRepository.getAll("clocks"),[causalStageFixture]);
await restoreTarget.causalRepository.clear("clocks");
const stagedRestore=await persistFamilyVaultRestorePlan({
  plan:restorePlan,repository:restoreTarget.repository,causalRepository:restoreTarget.causalRepository,metaAdapter:restoreTarget.metaAdapter,batchSize:1
});
assert.equal(stagedRestore.status,"verified-not-activated");
assert.equal((await metaAdapter.readMeta("familyVaultActive")).status,"active");
const rowsBeforeForeignOwnerRestore=[...db.stores.get("profileVaultRecords").entries()];
await assert.rejects(()=>runtime.activateRestore({
  familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",profileId:"owner",pin:"135790",
  authenticatedUid:"firebase-other-uid"
}),/no coincide con el propietario/);
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],rowsBeforeForeignOwnerRestore,
  "A backup restore from another Firebase owner must not replace the active namespace.");

// Isolate this staging-tamper assertion from causal history created by earlier
// fixtures. Restore the exact local state after the rejected activation.
const savedLocalInbox=[...db.stores.get("profileVaultInbox").entries()];
const savedLocalClocks=[...db.stores.get("profileVaultClocks").entries()];
const metaStore=db.stores.get("vaultMeta");
const savedLocalCursors=[...metaStore.entries()].filter(([id])=>
  typeof id==="string"&&id.startsWith("familyVaultInboxCursor:"));
for(const storeName of ["profileVaultInbox","profileVaultClocks"]) db.stores.get(storeName).clear();
for(const [id] of savedLocalCursors) metaStore.delete(id);
// A causal staging row added after verification must invalidate activation,
// even if the metadata still claims the previously verified zero-row count.
const causalTamperFixture={id:"clock:owner:late-stage",profileId:"owner",version:1,
  clock:{"device-owner-0002":1},frontier:[]};
await restoreTarget.causalRepository.put("clocks",causalTamperFixture);
const activeRowsBeforeCausalStageTamper=[...db.stores.get("profileVaultRecords").entries()];
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
    profileId:"owner",pin:"135790"}),
  /conteo de clocks en staging causal cambió/
);
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],activeRowsBeforeCausalStageTamper,
  "Causal staging changed after verification must never replace active records.");
await restoreTarget.causalRepository.clear("clocks");
// Restore the original verified clock fixture after removing the injected tamper row.
await restoreTarget.causalRepository.put("clocks",restoreClockFixture);
for(const [id,row] of savedLocalInbox) db.stores.get("profileVaultInbox").set(id,row);
for(const [id,row] of savedLocalClocks) db.stores.get("profileVaultClocks").set(id,row);
for(const [id,row] of savedLocalCursors) metaStore.set(id,row);

// Locking while restore authorization is awaiting storage must invalidate the
// pending operation before it can authenticate or promote the staged backup.
const restoreReadBase=runtime.base;
let releaseRestoreRead;
let markRestoreReadEntered;
const restoreReadGate=new Promise(resolve=>{releaseRestoreRead=resolve;});
const restoreReadEntered=new Promise(resolve=>{markRestoreReadEntered=resolve;});
const originalRestoreGetPreference=restoreReadBase.getPreference.bind(restoreReadBase);
restoreReadBase.getPreference=async key=>{
  if(key==="_familyAccessState") {
    markRestoreReadEntered();
    await restoreReadGate;
    return backupState;
  }
  return originalRestoreGetPreference(key);
};
const pendingRestoreAfterLock=runtime.activateRestore({
  familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",profileId:"owner",pin:"135790"
});
await restoreReadEntered;
await runtime.lock();
releaseRestoreRead();
await assert.rejects(()=>pendingRestoreAfterLock,/La sesión cambió durante la restauración/);
assert.equal(runtime.state,"locked","A restore already waiting on storage must not revive a locked runtime.");
restoreReadBase.getPreference=originalRestoreGetPreference;
await runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});

await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"000000",profileId:"owner",pin:"000000"}),
  /PIN maestro incorrecto/
);
assert.equal(runtime.state,"ready","A rejected restore must leave the active vault usable.");
assert.equal((await runtime.getStorage().allRecords()).length,3);
const activeBeforeWrongProfilePin=await metaAdapter.readMeta("familyVaultActive");
const cutoverBeforeWrongProfilePin=await metaAdapter.readMeta("familyVaultCutover");
const activeRowsBeforeWrongProfilePin=[...db.stores.get("profileVaultRecords").entries()];
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
    profileId:state.profiles[0].id,pin:"000000"}),
  /PIN del perfil restaurado incorrecto/
);
assert.deepEqual(await metaAdapter.readMeta("familyVaultActive"),activeBeforeWrongProfilePin,
  "A wrong destination profile PIN must not change the active marker.");
assert.deepEqual(await metaAdapter.readMeta("familyVaultCutover"),cutoverBeforeWrongProfilePin,
  "A wrong destination profile PIN must not change cutover metadata.");
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],activeRowsBeforeWrongProfilePin,
  "A wrong destination profile PIN must not replace active records.");
assert.equal(runtime.state,"ready","A wrong destination profile PIN must preserve the currently unlocked vault.");
assert.deepEqual((await runtime.getStorage().allRecords()).map(x=>x.data.privateFor).filter(Boolean),["owner"]);

// Corrupted encrypted staging must fail closed without replacing active family data.
const restoreRows=db.stores.get("familyRestoreVaultRecords");
const stagedOwnerRow=[...restoreRows.values()][0];
const stagedOwnerSnapshot=structuredClone(stagedOwnerRow);
restoreRows.set(stagedOwnerRow.id,{...stagedOwnerRow,envelope:null});
const activeRowsBeforeCorruptRestore=[...db.stores.get("profileVaultRecords").entries()];
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
    profileId:"owner",pin:"135790"}),
  /no cifrado|descifrar|autenticar|integridad|dañado|inválid/i
);
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],activeRowsBeforeCorruptRestore,
  "Corrupted restore staging must never replace active family records.");
assert.equal(runtime.state,"ready","A corrupted restore staging must leave the current vault unlocked.");
db.stores.get("familyRestoreVaultRecords").set(stagedOwnerSnapshot.id,stagedOwnerSnapshot);

// A restore must fail closed when local causal history exists: the portable
// backup does not contain inbox/frontier state and cannot safely replace it.
db.stores.get("profileVaultClocks").set("clock:restore-guard",{
  id:"clock:restore-guard",clock:{"device-owner-0001":7},version:1
});
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
    profileId:"owner",pin:"135790"}),
  /historial causal local/
);
assert.equal(runtime.state,"ready","A causal-history restore refusal must preserve the active vault.");
assert.equal(db.stores.get("profileVaultRecords").size,4,
  "A restore refused for causal history must not replace active records.");
db.stores.get("profileVaultClocks").clear();
db.stores.get("profileVaultInbox").clear();

// A persisted remote cursor is causal history even if inbox and clocks are empty.
db.stores.get("vaultMeta").set("familyVaultInboxCursor:owner",{
  id:"familyVaultInboxCursor:owner",value:"remote-cursor-after-restore"
});
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
    profileId:"owner",pin:"135790"}),
  /historial causal local/
);
assert.equal(runtime.state,"ready","A cursor-only causal-history restore refusal must preserve the active vault.");
assert.equal(db.stores.get("profileVaultRecords").size,4,
  "A cursor-only restore refusal must not replace active records.");
db.stores.get("vaultMeta").delete("familyVaultInboxCursor:owner");

// Inject a write failure inside the final multi-store promotion transaction.
// Every active store and its activation metadata must remain byte-for-byte intact.
const promotionStoreNames=["profileVaultRecords","profileVaultPreferences","profileVaultOutbox",
  "profileVaultInbox","profileVaultClocks","vaultMeta"];
const promotionSnapshot=new Map(promotionStoreNames.map(name=>
  [name,structuredClone([...db.stores.get(name).entries()])]));
db.failNextTransactionStores=["profileVaultRecords","profileVaultInbox","profileVaultClocks","familyRestoreVaultInbox"];
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
    profileId:"owner",pin:"135790"}),
  /Injected IndexedDB transaction failure|Transaction aborted/
);
for(const name of promotionStoreNames) {
  assert.deepEqual([...db.stores.get(name).entries()],promotionSnapshot.get(name),
    `A failed promotion must leave ${name} unchanged.`);
}
assert.equal(runtime.state,"ready","A rolled-back promotion must preserve the currently active vault.");

const restored=await runtime.activateRestore({
  familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",profileId:"owner",pin:"135790",
  authenticatedUid:"firebase-owner-uid-001"
});
assert.equal(restored.restored,true);
assert.equal(runtime.listProfiles().length,3);
assert.equal((await restoreTarget.metaAdapter.readMeta("familyVaultRestore")).status,"active");
assert.deepEqual(db.stores.get("profileVaultInbox").get("owner::"+restoreInboxOpId),{
  id:"owner::"+restoreInboxOpId,...restoreInboxFixture
},"A non-empty encrypted inbox row must be restored byte-for-byte with its terminal state.");
assert.deepEqual(db.stores.get("profileVaultClocks").get(restoreClockId),restoreClockFixture,
  "A non-empty vector clock and causal frontier must survive restore.");
assert.deepEqual(db.stores.get("vaultMeta").get("familyVaultInboxCursor:owner"),restoreCursorFixture,
  "A non-empty synchronization cursor must survive restore.");
assert.deepEqual((await metaAdapter.readMeta("familyVaultActive")).causalCounts,
  {inbox:1,clocks:1,cursors:1,tombstones:1},"The active marker must report the promoted causal counts.");
assert.deepEqual((await metaAdapter.readMeta("familyVaultProfileTombstones")).profiles,
  [{profileId:"former-member",removedAt:"2026-12-10T10:00:00.000Z"}],
  "A restored profile tombstone must be promoted into the active anti-resurrection metadata.");
// Clear restored causal history only after asserting the positive round-trip;
// subsequent tests deliberately exercise the local-history refusal path.
db.stores.get("profileVaultInbox").clear();
db.stores.get("profileVaultClocks").clear();
db.stores.get("vaultMeta").delete("familyVaultInboxCursor:owner");

// A real DEK rotation re-encrypts all outer repository envelopes, re-wraps
// every profile data key, and atomically replaces the descriptor/device unlock.
db.stores.get("vaultMeta").set("descriptor",{id:"descriptor",value:family.vault});
db.stores.get("vaultMeta").set("deviceUnlock",{id:"deviceUnlock",value:{stale:true}});
const oldRepositoryEnvelopes=[...db.stores.get("profileVaultRecords").values()].map(row=>structuredClone(row));
const rotatedFamily=await rotateVaultDataEncryptionKey(family.vault,"family-runtime-test-long-passphrase");
assert.notEqual(rotatedFamily.key,family.key,"A DEK rotation must produce a distinct WebCrypto key object.");
const {encryptVaultValue,decryptVaultValue}=await import("../vault-crypto.mjs");
const rotationKeyProbe=await encryptVaultValue(rotatedFamily.key,{probe:"new-dek"},"rotation-key-probe");
await assert.rejects(()=>decryptVaultValue(family.key,rotationKeyProbe,"rotation-key-probe"),
  /No se pudo autenticar|autenticar o descifrar/,"The generated DEK must be cryptographically distinct from the previous DEK.");
const rotationResult=await runtime.rotateDataEncryptionKey({
  newFamilyVaultKey:rotatedFamily.key,newVaultDescriptor:rotatedFamily.vault
});
assert.equal(rotationResult.rotated,true);
assert.ok(rotationResult.counts.records>=1);
assert.equal(db.stores.get("vaultMeta").has("deviceUnlock"),false,
  "A successful DEK rotation must invalidate remembered-device unlock.");
assert.ok((await runtime.getStorage().allRecords()).every(row=>row.profileId==="owner"),
  "Owner-scoped storage must expose only owner records after rotation; other profiles are verified through their own unlock path.");
const rotatedAccessState=await runtime.base.getPreference("_familyAccessState");
const rotatedDescriptors=familyProfileDescriptorsFromState(rotatedAccessState);
for(const profileId of Object.keys(rotatedDescriptors)) {
  const probeKeyring=new adminKeyring({familyVaultKey:rotatedFamily.key,descriptors:rotatedDescriptors});
  assert.ok(await probeKeyring.unlockProfile(profileId),"Every profile DEK must unwrap under the new family DEK.");
  probeKeyring.lock();
}
const rotatedRowsById=new Map([...db.stores.get("profileVaultRecords").values()].map(row=>[row.id,row]));
assert.equal(rotatedRowsById.size,oldRepositoryEnvelopes.length,
  "Rotation must preserve every repository row.");
for(const oldRow of oldRepositoryEnvelopes) {
  const rotatedRow=rotatedRowsById.get(oldRow.id);
  assert.ok(rotatedRow,"Every previous row must have a rotated replacement.");
  assert.notDeepEqual(rotatedRow.envelope,oldRow.envelope,
    `Every repository envelope must be freshly encrypted during DEK rotation: ${oldRow.id}`);
  await assert.rejects(
    ()=>decryptVaultValue(family.key,rotatedRow.envelope,
      "repository/vaultRecords/"+encodeURIComponent(rotatedRow.id)),
    /No se pudo autenticar|autenticar o descifrar/,
    "Old family DEK must not decrypt any re-encrypted repository row.");
}

// A profile-only DEK rotation re-encrypts its records, preferences,
// outbox and inbox while preserving other profiles and causal metadata.
const rotatingProfileId=state.profiles[0].id;
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:rotatingProfileId,pin:"246810"});
await runtime.getStorage().saveRecord({
  id:"profile-rotation-record",profileId:rotatingProfileId,kind:"measurement",
  data:{weight:71},createdAt:"2026-12-24T12:00:00.000Z"
});
await runtime.getStorage().setPreference(`profile:${rotatingProfileId}:rotationGoal`,{target:65},
  "2026-12-24T12:00:00.000Z");
const storedOutbox=(await runtime.base.allOutbox()).find(row=>row.profileId===rotatingProfileId);
assert.ok(storedOutbox,"The profile fixture must have an encrypted outbox packet.");
const profileInboxRow={id:`${rotatingProfileId}::${storedOutbox.opId}`,...storedOutbox,status:"applied"};
db.stores.get("profileVaultInbox").set(profileInboxRow.id,structuredClone(profileInboxRow));
db.stores.get("vaultMeta").set(`familyVaultInboxCursor:${rotatingProfileId}`,{
  id:`familyVaultInboxCursor:${rotatingProfileId}`,value:"profile-cursor-preserved"
});
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});
const beforeProfileRotation={
  inbox:structuredClone([...db.stores.get("profileVaultInbox").entries()]),
  clocks:structuredClone([...db.stores.get("profileVaultClocks").entries()]),
  cursor:structuredClone(db.stores.get("vaultMeta").get(`familyVaultInboxCursor:${rotatingProfileId}`)),
  otherRecords:structuredClone([...db.stores.get("profileVaultRecords").values()].filter(row=>!row.id.startsWith(rotatingProfileId+"::")))
};
const beforeProfileState=await runtime.base.getPreference("_familyAccessState");
const beforeProfileDescriptors=familyProfileDescriptorsFromState(beforeProfileState);
const oldProfileProbeKeyring=new adminKeyring({familyVaultKey:rotatedFamily.key,descriptors:beforeProfileDescriptors});
const oldRotatingProfileKey=await oldProfileProbeKeyring.unlockProfile(rotatingProfileId);
// Seed every owner-scoped dataset for this profile so rotation coverage checks
// both encryption layers, not only the legacy profileVault namespace.
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:rotatingProfileId,pin:"246810"});
const ownerRotationDatasets=["records","preferences","outbox","inbox","clocks","cursors","tombstones"];
const ownerRotationFixtures=Object.fromEntries(ownerRotationDatasets.map(dataset=>[
  dataset,{profileId:rotatingProfileId,dataset,rotationProbe:"owner-scoped-"+dataset}
]));
for(const dataset of ownerRotationDatasets) {
  const logicalId="rotation-probe:"+dataset;
  if(dataset==="records") {
    const record={id:logicalId,profileId:rotatingProfileId,kind:"measurement",data:{weight:73}};
    const packet=await encryptFamilyProfileValue(rotatingProfileId,"records",logicalId,record,oldRotatingProfileKey);
    ownerRotationFixtures.records={
      id:rotatingProfileId+"::"+encodeURIComponent(logicalId),logicalId,profileId:rotatingProfileId,
      kind:"family-encrypted-v1",familyEncrypted:true,data:{__niumiFamilyEncryptedV1:packet}
    };
    await ownerScopedRuntimeAdapter.put(dataset,logicalId,ownerRotationFixtures.records);
  } else {
    await ownerScopedRuntimeAdapter.put(dataset,logicalId,ownerRotationFixtures[dataset]);
  }
}
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});
const ownerRowsBeforeRotation=await createIndexedDbFamilyOwnerVaultRepository(db,{ownerUid:"firebase-owner-uid-001"}).snapshot();
const ownerRotationEnvelopesBefore=Object.fromEntries(ownerRotationDatasets.map(dataset=>[
  dataset,ownerRowsBeforeRotation.datasets[dataset].find(row=>row.profileId===rotatingProfileId&&row.logicalId==="rotation-probe:"+dataset)?.envelope
]));
assert.ok(ownerRotationDatasets.every(dataset=>ownerRotationEnvelopesBefore[dataset]),
  "Every owner-scoped dataset must have a profile-specific encrypted rotation fixture.");
const profileRotation=await runtime.rotateProfileDataEncryptionKey({
  profileId:rotatingProfileId,masterPin:"135790"
});
assert.equal(profileRotation.rotated,true);
assert.equal(profileRotation.profileId,rotatingProfileId);
// The seven owner-scoped envelopes must change, reject the previous profile
// DEK, and remain readable with the newly installed profile DEK.
const ownerRowsAfterRotation=await createIndexedDbFamilyOwnerVaultRepository(db,{ownerUid:"firebase-owner-uid-001"}).snapshot();
for(const dataset of ownerRotationDatasets) {
  const row=ownerRowsAfterRotation.datasets[dataset].find(item=>
    item.profileId===rotatingProfileId&&item.logicalId==="rotation-probe:"+dataset);
  assert.ok(row,"Rotated owner-scoped row must remain present: "+dataset);
  assert.notDeepEqual(row.envelope,ownerRotationEnvelopesBefore[dataset],
    "Owner-scoped envelope must be freshly encrypted: "+dataset);
  await assert.rejects(
    ()=>decryptFamilySharedProfileValue("firebase-owner-uid-001",rotatingProfileId,dataset,
      row.logicalId,row.envelope,oldRotatingProfileKey),
    /No se pudo autenticar|autenticar o descifrar/,
    "Previous profile DEK must not decrypt owner-scoped "+dataset+".");
}
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:rotatingProfileId,pin:"246810"});
const afterProfileState=await runtime.base.getPreference("_familyAccessState");
const afterProfileDescriptors=familyProfileDescriptorsFromState(afterProfileState);
const newProfileProbeKeyring=new adminKeyring({familyVaultKey:rotatedFamily.key,descriptors:afterProfileDescriptors});
const newRotatingProfileKey=await newProfileProbeKeyring.unlockProfile(rotatingProfileId);
assert.notDeepEqual(afterProfileDescriptors[rotatingProfileId].wrappedKey,
  beforeProfileDescriptors[rotatingProfileId].wrappedKey,"The selected profile must receive a genuinely new DEK.");
const {decryptFamilyProfileValue:decryptOwnerRotationRecord}=await import("../family-profile-crypto.mjs");
for(const dataset of ownerRotationDatasets) {
  const actual=await ownerScopedRuntimeAdapter.get(dataset,"rotation-probe:"+dataset);
  if(dataset==="records") {
    assert.deepEqual(
      await decryptOwnerRotationRecord(rotatingProfileId,"records","rotation-probe:records",
        actual.data.__niumiFamilyEncryptedV1,newRotatingProfileKey),
      {id:"rotation-probe:records",profileId:rotatingProfileId,kind:"measurement",data:{weight:73}},
      "New profile DEK must decrypt the actual owner-scoped record payload."
    );
  } else {
    assert.deepEqual(actual,ownerRotationFixtures[dataset],
      "New profile DEK must decrypt owner-scoped "+dataset+".");
  }
}
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});
assert.deepEqual([...db.stores.get("profileVaultClocks").entries()],beforeProfileRotation.clocks,
  "Profile DEK rotation must not rewrite vector clocks or frontiers.");
assert.deepEqual(db.stores.get("vaultMeta").get(`familyVaultInboxCursor:${rotatingProfileId}`),
  beforeProfileRotation.cursor,"Profile DEK rotation must preserve the inbox cursor exactly.");
assert.deepEqual([...db.stores.get("profileVaultRecords").values()].filter(row=>!row.id.startsWith(rotatingProfileId+"::")),
  beforeProfileRotation.otherRecords,"Rows belonging to other profiles must remain byte-for-byte unchanged.");
const rotatedProfileRecord=(await runtime.base.allRecords()).find(row=>row.logicalId==="profile-rotation-record");
assert.ok(rotatedProfileRecord);
const {decryptFamilyProfileValue}=await import("../family-profile-crypto.mjs");
await assert.rejects(()=>decryptFamilyProfileValue(rotatingProfileId,"records","profile-rotation-record",
  rotatedProfileRecord.data.__niumiFamilyEncryptedV1,oldRotatingProfileKey),
  /No se pudo autenticar|autenticar o descifrar/,"The previous profile DEK must not decrypt rotated profile records.");
assert.deepEqual(await decryptFamilyProfileValue(rotatingProfileId,"records","profile-rotation-record",
  rotatedProfileRecord.data.__niumiFamilyEncryptedV1,newRotatingProfileKey),
  {id:"profile-rotation-record",profileId:rotatingProfileId,kind:"measurement",
    data:{weight:71},createdAt:"2026-12-24T12:00:00.000Z"});
const rotatedInboxRow=db.stores.get("profileVaultInbox").get(profileInboxRow.id);
assert.notDeepEqual(rotatedInboxRow.packet,profileInboxRow.packet,
  "The terminal inbox packet must be re-encrypted along with profile data.");
assert.equal(rotatedInboxRow.status,"applied","Inbox terminal status must survive profile rotation.");
assert.deepEqual(await decryptFamilyProfileValue(rotatingProfileId,"outbox",storedOutbox.opId,
  rotatedInboxRow.packet,newRotatingProfileKey),
  await decryptFamilyProfileValue(rotatingProfileId,"outbox",storedOutbox.opId,
    profileInboxRow.packet,oldRotatingProfileKey));
oldProfileProbeKeyring.dispose();
newProfileProbeKeyring.dispose();
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});

// A concurrent inbox write between staging and the final transaction must
// abort profile-key rotation without replacing any encrypted repository row,
// descriptor, or inbox packet. The concurrent write itself remains intact.
const beforeConcurrentProfileRotation={
  records:structuredClone([...db.stores.get("profileVaultRecords").entries()]),
  preferences:structuredClone([...db.stores.get("profileVaultPreferences").entries()]),
  outbox:structuredClone([...db.stores.get("profileVaultOutbox").entries()]),
  descriptor:structuredClone(db.stores.get("vaultMeta").get("descriptor")),
  inbox:structuredClone([...db.stores.get("profileVaultInbox").entries()])
};
const concurrentInboxId=rotatingProfileId+"::"+"outbox:"+"c".repeat(64);
const concurrentInboxRow={
  id:concurrentInboxId,profileId:rotatingProfileId,opId:"outbox:"+"c".repeat(64),
  kind:"family-outbox-v1",familyEncrypted:true,packet:{ciphertext:"concurrent-inbox-packet"},
  status:"pending"
};
const rotateAllBeforeInboxRace=runtime.repository.rotateAll.bind(runtime.repository);
runtime.repository.rotateAll=async args=>{
  db.stores.get("profileVaultInbox").set(concurrentInboxId,structuredClone(concurrentInboxRow));
  return rotateAllBeforeInboxRace(args);
};
await assert.rejects(()=>runtime.rotateProfileDataEncryptionKey({
  profileId:rotatingProfileId,masterPin:"135790"
}),/inbox o el estado causal cambió durante la rotación/);
runtime.repository.rotateAll=rotateAllBeforeInboxRace;
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],beforeConcurrentProfileRotation.records,
  "A concurrent inbox change must not partially rotate profile records.");
assert.deepEqual([...db.stores.get("profileVaultPreferences").entries()],beforeConcurrentProfileRotation.preferences,
  "A concurrent inbox change must not partially rotate profile preferences.");
assert.deepEqual([...db.stores.get("profileVaultOutbox").entries()],beforeConcurrentProfileRotation.outbox,
  "A concurrent inbox change must not partially rotate profile outbox.");
assert.deepEqual(db.stores.get("vaultMeta").get("descriptor"),beforeConcurrentProfileRotation.descriptor,
  "A concurrent inbox change must not replace the family descriptor.");
assert.deepEqual([...db.stores.get("profileVaultInbox").entries()],
  [...beforeConcurrentProfileRotation.inbox,[concurrentInboxId,concurrentInboxRow]],
  "The concurrently accepted inbox packet must remain intact after rotation aborts.");
const stateAfterInboxRace=await runtime.base.getPreference("_familyAccessState");
assert.deepEqual(familyProfileDescriptorsFromState(stateAfterInboxRace)[rotatingProfileId],
  afterProfileDescriptors[rotatingProfileId],
  "A failed profile rotation must preserve the current profile DEK descriptor.");
assert.equal(runtime.state,"ready","A rejected concurrent rotation must leave the existing session usable.");
assert.equal(runtime.activeProfileId,"owner");
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});

// If the atomic DEK replacement finishes after an explicit lock, the new
// descriptor may be durable but the old runtime session must stay locked.
const secondRotation=await rotateVaultDataEncryptionKey(rotatedFamily.vault,"family-runtime-test-long-passphrase");
// Preserve the first successful rotation fixture so later profile-switch tests
// remain independent of the deliberately interrupted second rotation.
const preInterruptedRotationStores=new Map(
  ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox","vaultMeta"]
    .map(name=>[name,new Map([...db.stores.get(name).entries()].map(([id,row])=>[id,structuredClone(row)]))])
);
const rotateAll=runtime.repository.rotateAll.bind(runtime.repository);
let rotationCommittedResolve,releaseRotationResolve;
const rotationCommitted=new Promise(resolve=>{rotationCommittedResolve=resolve;});
const releaseRotation=new Promise(resolve=>{releaseRotationResolve=resolve;});
runtime.repository.rotateAll=async args=>{
  const result=await rotateAll(args);
  rotationCommittedResolve();
  await releaseRotation;
  return result;
};
const pendingRotation=runtime.rotateDataEncryptionKey({
  newFamilyVaultKey:secondRotation.key,newVaultDescriptor:secondRotation.vault
});
await rotationCommitted;
runtime.lock();
releaseRotationResolve();
await assert.rejects(()=>pendingRotation,/La sesión cambió durante la rotación/);
assert.equal(runtime.state,"locked","A DEK rotation finishing after lock must not revive the runtime.");
assert.equal(runtime.keyring,null,"A DEK rotation finishing after lock must not reinstall profile keys.");
// Restore only this in-memory test fixture; production never rolls back the
// committed rotation. The normal successful-rotation path was verified above.
for(const [name,rows] of preInterruptedRotationStores) db.stores.set(name,rows);
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});
await runtime.lock();
await assert.rejects(()=>runtime.unlockProfile({
  familyVaultKey:family.key,profileId:"owner",pin:"135790"
}),/autenticar|descifrar|integridad/,"The old family DEK must no longer unlock the rotated vault.");
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});

const ownerProfileId=runtime.activeProfileId;
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:state.profiles[0].id,pin:"000000"}),/PIN incorrecto/);
assert.equal(runtime.activeProfileId,ownerProfileId,"A failed profile switch must preserve the currently unlocked profile.");
assert.deepEqual((await runtime.getStorage().allRecords()).map(x=>x.data.privateFor).filter(Boolean),["owner"]);
runtime.lock();
assert.throws(()=>runtime.getStorage(),/bloqueada/);
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:state.profiles[0].id,pin:"000000"}),/PIN incorrecto/);
const paty=await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:state.profiles[0].id,pin:"246810"});
assert.equal(paty.profileId,state.profiles[0].id);
assert.equal(runtime.activeProfileId,state.profiles[0].id);
assert.deepEqual((await runtime.getStorage().allRecords()).map(x=>x.data.privateFor).filter(Boolean),[state.profiles[0].id],
  "Profile unlock must expose only records tagged for the active profile.");
await assert.rejects(()=>runtime.getStorage().getPreference("_familyAccessState"),/reservada al perfil propietario/);
assert.equal(db.stores.get("profileVaultRecords").size,5,"Activation and unlock must not move or rewrite staged rows, including the profile-rotation fixture.");
// A family-profile purge is scoped to the selected profile and is atomic
// across active rows, inbox packets, causal clocks and the inbox cursor.
const purgeProfileId=state.profiles[0].id;
const purgeOpId="outbox:"+"a".repeat(64);
const ownerKeepOpId="outbox:"+"b".repeat(64);
db.stores.get("profileVaultInbox").set(purgeProfileId+"::"+purgeOpId,{
  id:purgeProfileId+"::"+purgeOpId,profileId:purgeProfileId,opId:purgeOpId,
  kind:"family-outbox-v1",familyEncrypted:true,packet:{ciphertext:"opaque"}
});
db.stores.get("profileVaultInbox").set("owner::"+ownerKeepOpId,{
  id:"owner::"+ownerKeepOpId,profileId:"owner",opId:ownerKeepOpId,
  kind:"family-outbox-v1",familyEncrypted:true,packet:{ciphertext:"opaque"}
});
const purgeClockId=await familyVaultClockKey(purgeProfileId,"record:purge-probe");
const ownerKeepClockId=await familyVaultClockKey("owner","record:keep-probe");
db.stores.get("profileVaultClocks").set(purgeClockId,{
  id:purgeClockId,profileId:purgeProfileId,clock:{"device-peer-0001":1},version:1
});
db.stores.get("profileVaultClocks").set(ownerKeepClockId,{
  id:ownerKeepClockId,profileId:"owner",clock:{"device-owner-0001":1},version:1
});
db.stores.get("vaultMeta").set("familyVaultInboxCursor:"+purgeProfileId,{
  id:"familyVaultInboxCursor:"+purgeProfileId,value:"purge-cursor"
});
db.stores.get("vaultMeta").set("familyVaultInboxCursor:owner",{
  id:"familyVaultInboxCursor:owner",value:"owner-cursor"
});
await runtime.unlockProfile({familyVaultKey:rotatedFamily.key,profileId:"owner",pin:"135790"});
// An injected metadata write failure must roll back every purge mutation.
const beforeFailedPurge={
  records:[...db.stores.get("profileVaultRecords").entries()],
  preferences:[...db.stores.get("profileVaultPreferences").entries()],
  outbox:[...db.stores.get("profileVaultOutbox").entries()],
  inbox:[...db.stores.get("profileVaultInbox").entries()],
  clocks:[...db.stores.get("profileVaultClocks").entries()],
  active:await metaAdapter.readMeta("familyVaultActive"),
  cutover:await metaAdapter.readMeta("familyVaultCutover"),
  tombstones:db.stores.get("vaultMeta").get("familyVaultProfileTombstones")?.value||null
};
db.failNextPutStore="vaultMeta";
await assert.rejects(()=>runtime.removeProfile({profileId:purgeProfileId,masterPin:"135790"}),/Injected IndexedDB write failure|Transaction aborted/);
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],beforeFailedPurge.records);
assert.deepEqual([...db.stores.get("profileVaultPreferences").entries()],beforeFailedPurge.preferences);
assert.deepEqual([...db.stores.get("profileVaultOutbox").entries()],beforeFailedPurge.outbox);
assert.deepEqual([...db.stores.get("profileVaultInbox").entries()],beforeFailedPurge.inbox);
assert.deepEqual([...db.stores.get("profileVaultClocks").entries()],beforeFailedPurge.clocks);
assert.deepEqual(await metaAdapter.readMeta("familyVaultActive"),beforeFailedPurge.active);
assert.deepEqual(await metaAdapter.readMeta("familyVaultCutover"),beforeFailedPurge.cutover);
assert.deepEqual(db.stores.get("vaultMeta").get("familyVaultProfileTombstones")?.value||null,beforeFailedPurge.tombstones);
assert.ok(runtime.listProfiles().some(profile=>profile.id===purgeProfileId),
  "A failed atomic purge must leave the profile accessible.");
const purgeResult=await runtime.removeProfile({profileId:purgeProfileId,masterPin:"135790"});
assert.equal(purgeResult.removed,true);
assert.ok(!runtime.listProfiles().some(profile=>profile.id===purgeProfileId));
assert.ok([...db.stores.get("profileVaultRecords").values()].every(row=>row.profileId!==purgeProfileId));
assert.ok(!db.stores.get("profileVaultInbox").has(purgeProfileId+"::"+purgeOpId),
  "Profile purge must remove that profile's pending inbox packets.");
assert.ok(db.stores.get("profileVaultInbox").has("owner::"+ownerKeepOpId),
  "Profile purge must preserve another profile's inbox packets.");
assert.ok(!db.stores.get("profileVaultClocks").has(purgeClockId),
  "Profile purge must remove tagged causal clocks for the deleted profile.");
assert.ok(db.stores.get("profileVaultClocks").has(ownerKeepClockId),
  "Profile purge must preserve another profile's causal clocks.");
assert.ok(!db.stores.get("vaultMeta").has("familyVaultInboxCursor:"+purgeProfileId));
assert.ok(db.stores.get("vaultMeta").has("familyVaultInboxCursor:owner"));
const tombstones=db.stores.get("vaultMeta").get("familyVaultProfileTombstones")?.value||null;
assert.deepEqual(tombstones.profiles.map(item=>item.profileId).sort(),["former-member",purgeProfileId].sort(),
  "A successful purge must preserve restored anti-resurrection tombstones and add the newly purged profile.");
assert.ok(tombstones.profiles[0].removedAt);
// A malformed local anti-resurrection ledger must fail closed before a
// second profile purge can mutate any active data or metadata.
db.stores.get("vaultMeta").set("familyVaultProfileTombstones",{
  id:"familyVaultProfileTombstones",value:{version:1,profiles:"corrupt"}
});
await assert.rejects(
  ()=>runtime.removeProfile({profileId:added.id,masterPin:"135790"}),
  /Registro local de perfiles eliminados inválido/
);
assert.ok(runtime.listProfiles().some(profile=>profile.id===added.id),
  "A malformed tombstone ledger must not permit another profile purge.");
db.stores.get("vaultMeta").set("familyVaultProfileTombstones",{
  id:"familyVaultProfileTombstones",value:tombstones
});
db.stores.get("vaultMeta").set("familyVaultRestore",{id:"familyVaultRestore",value:{
  status:"verified-not-activated",version:1,sourceFingerprint:"old-backup-containing-deleted-profile",
  profileIds:["owner",purgeProfileId],counts:{records:0,preferences:0,outbox:0},total:0
}});
await assert.rejects(()=>runtime.activateRestore({
  familyVaultKey:rotatedFamily.key,authorizationPin:"135790",masterPin:"135790",profileId:"owner",pin:"135790"
}),/perfiles eliminados en este dispositivo/);
assert.ok(!runtime.listProfiles().some(profile=>profile.id===purgeProfileId),
  "A stale portable backup must not silently reactivate a locally purged profile.");
assert.deepEqual((await metaAdapter.readMeta("familyVaultActive")).profileIds,["owner",added.id].sort());
assert.deepEqual((await metaAdapter.readMeta("familyVaultCutover")).profileIds,["owner",added.id].sort());

const rollback=await runtime.rollbackActivation();
assert.equal(rollback.status,"rolled-back");
assert.equal((await metaAdapter.readMeta("familyVaultCutover")).status,"verified-not-activated");
assert.equal((await metaAdapter.readMeta("familyVaultActive")).status,"rolled-back");
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"}),/activación íntegra/);
console.log("NIÚMI family vault runtime activation, rollback and profile routing: PASS");
