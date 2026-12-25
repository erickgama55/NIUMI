import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
globalThis.crypto ||= webcrypto;
import {createVault} from "../vault-crypto.mjs";
import {createFamilyProfileDataKey} from "../family-profile-crypto.mjs";
import {decryptFamilySharedProfileValue} from "../family-vault-shared-profile-namespace.mjs";
import {transformFamilyVaultOwnerMigrationSnapshot,FAMILY_OWNER_SCOPED_SNAPSHOT_TRANSFORM} from "../family-vault-owner-scoped-snapshot-transform.mjs";

const vault=await createVault("full owner migration transform test");
const owner="firebase-owner-uid",profile="profile-erick";
const ownerKey=(await createFamilyProfileDataKey("owner",vault.key)).key;
const profileKey=(await createFamilyProfileDataKey(profile,vault.key)).key;
const causal={format:"NIUMI-FAMILY-CAUSAL-SNAPSHOT",version:1,profileIds:["owner",profile],
  inbox:[{profileId:profile,opId:"outbox:"+"a".repeat(64),kind:"family-outbox-v1",familyEncrypted:true,packet:{ciphertext:"opaque"}}],
  clocks:[{id:"clock:"+"b".repeat(64),profileId:profile,version:1,clock:{"device-123":1},frontier:[]}],
  cursors:[{profileId:"owner",value:null},{profileId:profile,value:"cursor-1"}],
  tombstones:[{profileId:"deleted-profile",removedAt:"2026-12-24T10:00:00.000Z"}]};
const snapshot={format:"NIUMI-FAMILY-OWNER-MIGRATION-SNAPSHOT",version:1,ownerUid:owner,
  profileIds:["owner",profile],profiles:[
    {profileId:"owner",records:[{id:"owner-record",kind:"fitoDiario",profileId:"owner",data:{text:"private"}}],
      preferences:[{key:"profile:owner:settings",value:{theme:"dark"}}],outbox:[]},
    {profileId:profile,records:[{id:"profile-record",kind:"fitoDiario",profileId:profile,data:{text:"family"}}],
      preferences:[{key:`profile:${profile}:settings`,value:{theme:"light"}}],outbox:[]}
  ],causal};
const resolve=id=>id==="owner"?ownerKey:id===profile?profileKey:null;
const datasets=await transformFamilyVaultOwnerMigrationSnapshot(snapshot,{profileKeyResolver:resolve});
assert.deepEqual(Object.fromEntries(Object.entries(datasets).map(([name,rows])=>[name,rows.length])),
  {records:2,preferences:2,outbox:0,inbox:1,clocks:1,cursors:2,tombstones:1});
const ownerRecord=datasets.records.find(row=>row.profileId==="owner");
assert.deepEqual(await decryptFamilySharedProfileValue(owner,"owner","records","owner-record",ownerRecord.envelope,ownerKey),
  snapshot.profiles[0].records[0]);
const familyRecord=datasets.records.find(row=>row.profileId===profile);
assert.deepEqual(await decryptFamilySharedProfileValue(owner,profile,"records","profile-record",familyRecord.envelope,profileKey),
  snapshot.profiles[1].records[0]);
await assert.rejects(()=>transformFamilyVaultOwnerMigrationSnapshot({...snapshot,ownerUid:"invalid/owner"},{profileKeyResolver:resolve}),/UID propietario inválido|propietario/);
await assert.rejects(()=>transformFamilyVaultOwnerMigrationSnapshot({...snapshot,profiles:snapshot.profiles.slice(0,1)},{profileKeyResolver:resolve}),/manifiesto integral/);
await assert.rejects(()=>transformFamilyVaultOwnerMigrationSnapshot(snapshot,{profileKeyResolver:()=>null}),/Falta la clave/);
assert.equal(FAMILY_OWNER_SCOPED_SNAPSHOT_TRANSFORM.complete,true);
assert.equal(FAMILY_OWNER_SCOPED_SNAPSHOT_TRANSFORM.writesIndexedDb,false);
assert.equal(FAMILY_OWNER_SCOPED_SNAPSHOT_TRANSFORM.liveRoutingActivated,false);
console.log("NIÚMI complete owner-scoped snapshot transform: PASS");
