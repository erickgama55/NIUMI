import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyAccessWithOwner, addFamilyProfileWithDataKey, familyProfileDescriptorsFromState } from "../family-profile-keyring.mjs";
import { encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan } from "../family-vault-cutover-persistence.mjs";
import { createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";
import { createFamilyVaultBackupEnvelope, prepareFamilyVaultBackupRestore } from "../family-vault-backup.mjs";
import { persistFamilyVaultRestorePlan, createIndexedDbFamilyVaultRestoreRepository } from "../family-vault-restore-persistence.mjs";

class FakeRequest {}
class FakeDB {
  constructor() {
    this.stores=new Map();
    for(const name of ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox","familyRestoreVaultRecords","familyRestoreVaultPreferences","familyRestoreVaultOutbox","vaultMeta"]) this.stores.set(name,new Map());
    this.objectStoreNames={contains:name=>this.stores.has(name)};
  }
  transaction(names,mode) {
    const list=Array.isArray(names)?names:[names];
    let pending=0,scheduled=false,settled=false;
    const tx={error:null,oncomplete:null,onabort:null,onerror:null};
    const maybeComplete=()=>{
      if(pending===0&&!scheduled&&!settled) {
        scheduled=true;
        queueMicrotask(()=>{if(pending===0&&!settled){settled=true;tx.oncomplete?.();}else scheduled=false;});
      }
    };
    tx.objectStore=name=>{
      if(!list.includes(name)) throw new Error("store not in transaction");
      const map=this.stores.get(name); if(!map) throw new Error("unknown store");
      const request=(work)=>{
        const req=new FakeRequest();pending++;scheduled=false;
        queueMicrotask(()=>{
          try{req.result=work();req.onsuccess?.();}catch(error){req.error=error;req.onerror?.();tx.error=error;tx.onerror?.();}
          pending--;maybeComplete();
        });
        return req;
      };
      return {
        get:key=>request(()=>map.get(key)),
        getAll:()=>request(()=>[...map.values()]),
        put:value=>{pending++;scheduled=false;queueMicrotask(()=>{map.set(value.id??value.key,value);pending--;maybeComplete();});},
        delete:key=>{pending++;scheduled=false;queueMicrotask(()=>{map.delete(key);pending--;maybeComplete();});},
        clear:()=>{pending++;scheduled=false;queueMicrotask(()=>{map.clear();pending--;maybeComplete();});}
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
const runtime=new FamilyVaultRuntime({db});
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
assert.deepEqual(runtime.listProfiles().map(profile=>profile.id),["owner",state.profiles[0].id]);
const added=await runtime.addProfile({name:"Monse",pin:"112233",masterPin:"135790"});
assert.equal(added.name,"Monse");
assert.equal(runtime.listProfiles().length,3);
assert.deepEqual((await metaAdapter.readMeta("familyVaultActive")).profileIds,["owner",state.profiles[0].id,added.id].sort());
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:added.id,pin:"000000"}),/PIN incorrecto/);
const newMember=await runtime.unlockProfile({familyVaultKey:family.key,profileId:added.id,pin:"112233"});
assert.equal(newMember.profileId,added.id);
assert.deepEqual(await runtime.getStorage().allRecords(),[]);
await runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
assert.equal(activated.counts.records,2);
assert.deepEqual((await runtime.getStorage().allRecords()).map(x=>x.data.privateFor),["owner"]);
assert.ok(await runtime.getStorage().getPreference("_familyAccessState"),"Owner admin must read family access metadata.");
assert.equal((await metaAdapter.readMeta("familyVaultCutover")).status,"active");
const marker=await metaAdapter.readMeta("familyVaultActive");
assert.equal(marker.status,"active");
assert.equal(marker.namespace,"profileVault");

// Export and restore the complete family through encrypted staging, then
// atomically promote the verified restore namespace over the active stores.
const backupState=await runtime.base.getPreference("_familyAccessState");
await runtime.keyring.unlockAllForAdministrator();
const [backupRecords,backupPreferences,backupOutbox]=await Promise.all([
  runtime.base.allRecords(),runtime.base.allPreferences(),runtime.base.allOutbox()
]);
const familyEnvelope=await createFamilyVaultBackupEnvelope({
  familyAccessState:backupState,records:backupRecords,
  preferences:backupPreferences.filter(item=>!item.key.startsWith("_")&&item.key!=="pendingDeletes"),
  outbox:backupOutbox,familyVaultKey:family.key,keyResolver:id=>runtime.keyring.getKey(id),
  passphrase:"family-restore-test-passphrase"
});
runtime.keyring.lock();
await runtime.keyring.unlockProfile("owner");
const restorePlan=await prepareFamilyVaultBackupRestore(
  familyEnvelope,"family-restore-test-passphrase",family.key
);
const restoreTarget=createIndexedDbFamilyVaultRestoreRepository(db,family.key);
const stagedRestore=await persistFamilyVaultRestorePlan({
  plan:restorePlan,repository:restoreTarget.repository,metaAdapter:restoreTarget.metaAdapter,batchSize:1
});
assert.equal(stagedRestore.status,"verified-not-activated");
assert.equal((await metaAdapter.readMeta("familyVaultActive")).status,"active");
const restoreMetaBeforeWrongMasterPin = await restoreTarget.metaAdapter.readMeta("familyVaultRestore");
const restorePreferencesBeforeWrongMasterPin = await restoreTarget.repository.getAll("preferences");
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"000000",profileId:"owner",pin:"000000"}),
  /PIN maestro incorrecto/
);
assert.deepEqual(await restoreTarget.metaAdapter.readMeta("familyVaultRestore"),restoreMetaBeforeWrongMasterPin,
  "A failed master PIN must not change verified restore metadata.");
assert.deepEqual(await restoreTarget.repository.getAll("preferences"),restorePreferencesBeforeWrongMasterPin,
  "A failed master PIN must not mutate the verified restore payload.");
assert.equal(runtime.state,"ready","A rejected restore must leave the active vault usable.");
assert.equal((await runtime.getStorage().allRecords()).length,1);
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
assert.deepEqual((await runtime.getStorage().allRecords()).map(x=>x.data.privateFor),["owner"]);

// Authenticated but changed staging content must fail the verified fingerprint check.
const originalRestoreRecord = structuredClone(restorePlan.records[0]);
const alteredRestoreRecord = structuredClone(originalRestoreRecord);
alteredRestoreRecord.data = { ...alteredRestoreRecord.data, integrityProbe: "changed-after-verification" };
await restoreTarget.repository.put("records", alteredRestoreRecord);
const activeBeforeChangedRestore = [...db.stores.get("profileVaultRecords").entries()];
await assert.rejects(
  ()=>runtime.activateRestore({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",profileId:"owner",pin:"135790"}),
  /huella verificada/
);
assert.deepEqual([...db.stores.get("profileVaultRecords").entries()],activeBeforeChangedRestore,
  "Authenticated staging changes must not replace active family records.");
assert.equal(runtime.state,"ready","A fingerprint mismatch must leave the active vault usable.");
await restoreTarget.repository.put("records", originalRestoreRecord);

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
restoreRows.set(stagedOwnerSnapshot.id,stagedOwnerSnapshot);
assert.deepEqual(await restoreTarget.repository.getAll("records"), restorePlan.records,
  "Restored staging records must match the preflight plan before activation.");
assert.deepEqual(await restoreTarget.repository.getAll("outbox"), restorePlan.outbox,
  "Restored staging outbox must match the preflight plan before activation.");

const restored=await runtime.activateRestore({
  familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",profileId:"owner",pin:"135790"
});
assert.equal(restored.restored,true);
assert.equal(runtime.listProfiles().length,3);
assert.equal((await restoreTarget.metaAdapter.readMeta("familyVaultRestore")).status,"active");

const ownerProfileId=runtime.activeProfileId;
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:state.profiles[0].id,pin:"000000"}),/PIN incorrecto/);
assert.equal(runtime.activeProfileId,ownerProfileId,"A failed profile switch must preserve the currently unlocked profile.");
assert.deepEqual((await runtime.getStorage().allRecords()).map(x=>x.data.privateFor),["owner"]);
runtime.lock();
assert.throws(()=>runtime.getStorage(),/bloqueada/);
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:state.profiles[0].id,pin:"000000"}),/PIN incorrecto/);
const paty=await runtime.unlockProfile({familyVaultKey:family.key,profileId:state.profiles[0].id,pin:"246810"});
assert.equal(paty.profileId,state.profiles[0].id);
assert.equal(runtime.activeProfileId,state.profiles[0].id);
assert.deepEqual((await runtime.getStorage().allRecords()).map(x=>x.data.privateFor),[state.profiles[0].id]);
await assert.rejects(()=>runtime.getStorage().getPreference("_familyAccessState"),/reservada al perfil propietario/);
assert.equal(db.stores.get("profileVaultRecords").size,2,"Activation and unlock must not move or rewrite staged rows.");
const rollback=await runtime.rollbackActivation();
assert.equal(rollback.status,"rolled-back");
assert.equal((await metaAdapter.readMeta("familyVaultCutover")).status,"verified-not-activated");
assert.equal((await metaAdapter.readMeta("familyVaultActive")).status,"rolled-back");
await assert.rejects(()=>runtime.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"}),/activación íntegra/);
console.log("NIÚMI family vault runtime activation, rollback and profile routing: PASS");
