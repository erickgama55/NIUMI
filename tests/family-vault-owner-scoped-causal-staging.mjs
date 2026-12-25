import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
globalThis.crypto ||= webcrypto;
import {createVault} from "../vault-crypto.mjs";
import {createFamilyProfileDataKey} from "../family-profile-crypto.mjs";
import {decryptFamilySharedProfileValue} from "../family-vault-shared-profile-namespace.mjs";
import {familySharedProfilePhysicalKey} from "../family-vault-shared-profile-physical-keys.mjs";
import {prepareFamilyOwnerScopedCausalRows,FAMILY_OWNER_SCOPED_CAUSAL_STAGING} from "../family-vault-owner-scoped-causal-staging.mjs";

const vault=await createVault("causal owner staging test passphrase");
const profile="profile-erick",owner="firebase-owner-uid";
const key=(await createFamilyProfileDataKey(profile,vault.key)).key;
const snapshot={format:"NIUMI-FAMILY-CAUSAL-SNAPSHOT",version:1,profileIds:["owner",profile],
  inbox:[{profileId:profile,opId:"outbox:"+"a".repeat(64),kind:"family-outbox-v1",familyEncrypted:true,
    packet:{version:1,ciphertext:"opaque"},status:"pending",createdAt:"2026-12-25T10:00:00.000Z"}],
  clocks:[{id:"clock:"+"b".repeat(64),profileId:profile,version:1,clock:{"device-123":2},
    frontier:[{opId:"mutation:one",entity:"record",action:"upsert",clock:{"device-123":2}}]}],
  cursors:[{profileId:profile,value:null},{profileId:"owner",value:"cursor-1"}],
  tombstones:[{profileId:"deleted-profile",removedAt:"2026-12-24T10:00:00.000Z"}]};
const staged=await prepareFamilyOwnerScopedCausalRows({ownerUid:owner,snapshot,profileKeyResolver:id=>id===profile?key:key});
assert.deepEqual(staged.counts,{inbox:1,clocks:1,cursors:2,tombstones:1});
for(const dataset of ["inbox","clocks","cursors","tombstones"]) for(const row of staged[dataset]) {
  assert.equal(row.encrypted,true,`${dataset} row is encrypted`);
  assert.equal(row.familyEncrypted,true,`${dataset} row is marked family encrypted`);
  assert.equal(typeof row.ownerUid,"undefined","owner UID remains bound in the encrypted envelope context, not duplicated in plaintext row");
}
assert.equal(staged.tombstones[0].profileId,"owner","Tombstones use the surviving owner key, not the deleted profile key.");
assert.deepEqual(await decryptFamilySharedProfileValue(owner,"owner","tombstones","familyVaultProfileTombstone:deleted-profile",staged.tombstones[0].envelope,key),
  {profileId:"deleted-profile",removedAt:"2026-12-24T10:00:00.000Z"});
assert.equal(staged.inbox[0].id,familySharedProfilePhysicalKey(owner,profile,"inbox",snapshot.inbox[0].opId));
assert.deepEqual(await decryptFamilySharedProfileValue(owner,profile,"inbox",snapshot.inbox[0].opId,staged.inbox[0].envelope,key),snapshot.inbox[0]);
assert.deepEqual(await decryptFamilySharedProfileValue(owner,profile,"clocks",snapshot.clocks[0].id,staged.clocks[0].envelope,key),snapshot.clocks[0]);
assert.deepEqual(await decryptFamilySharedProfileValue(owner,profile,"cursors","familyVaultInboxCursor:"+profile,staged.cursors[0].envelope,key),
  {profileId:profile,value:null});
await assert.rejects(()=>decryptFamilySharedProfileValue("firebase-other",profile,"inbox",snapshot.inbox[0].opId,staged.inbox[0].envelope,key),/no pertenece|autenticar|descifrar|incorrecta/i);
await assert.rejects(()=>prepareFamilyOwnerScopedCausalRows({ownerUid:owner,snapshot:{...snapshot,inbox:[...snapshot.inbox,...snapshot.inbox]},profileKeyResolver:()=>key}),/duplicados/);
await assert.rejects(()=>prepareFamilyOwnerScopedCausalRows({ownerUid:owner,snapshot:{...snapshot,clocks:[{...snapshot.clocks[0],profileId:"unknown"}]},profileKeyResolver:()=>key}),/otro perfil/);
assert.equal(staged.tombstonesIncluded,true);
await assert.rejects(()=>prepareFamilyOwnerScopedCausalRows({ownerUid:owner,snapshot:{...snapshot,tombstones:[...snapshot.tombstones,...snapshot.tombstones]},profileKeyResolver:()=>key}),/duplicados/);
await assert.rejects(()=>prepareFamilyOwnerScopedCausalRows({ownerUid:owner,snapshot:{...snapshot,tombstones:[{profileId:profile,removedAt:"2026-12-24T10:00:00.000Z"}]},profileKeyResolver:()=>key}),/contradictorio/);
assert.equal(FAMILY_OWNER_SCOPED_CAUSAL_STAGING.writesIndexedDb,false);
assert.equal(FAMILY_OWNER_SCOPED_CAUSAL_STAGING.liveRoutingActivated,false);
console.log("NIÚMI owner-scoped causal staging: PASS");
