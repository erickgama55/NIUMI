import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey, encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { authenticateFamilyVaultInboxRows } from "../family-vault-inbox-authentication.mjs";

const {key:familyKey}=await createVault("inbox-auth-test-long-passphrase");
const {key:profileKey}=await createFamilyProfileDataKey("owner",familyKey);
const mutationId="mutation:12345678-1234-4234-8234-123456789abc";
const physicalBytes=new TextEncoder().encode(`niumi-profile-outbox/v1/owner/${mutationId}`);
const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",physicalBytes));
const opId=`outbox:${Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")}`;
const innerRecord={id:"record-1",profileId:"owner",kind:"nutrition",data:{value:1}};
const innerPacket=await encryptFamilyProfileValue("owner","records","record-1",innerRecord,profileKey);
const operation={
  opId:mutationId,entity:"record",action:"upsert",id:"record-1",profileId:"owner",
  payload:{id:"owner::record-1",logicalId:"record-1",kind:"family-encrypted-v1",profileId:"owner",
    familyEncrypted:true,data:{__niumiFamilyEncryptedV1:innerPacket}},
  deviceId:"device-owner-0001",clock:{"device-owner-0001":1},
  createdAt:"2026-12-20T12:00:00.000Z"
};
const packet=await encryptFamilyProfileValue("owner","outbox",opId,operation,profileKey);
const row={opId,profileId:"owner",kind:"family-outbox-v1",familyEncrypted:true,packet,createdAt:"2026-12-20T12:00:00.000Z"};

const result=await authenticateFamilyVaultInboxRows({profileId:"owner",rows:[row],profileKey});
assert.equal(result.length,1);
assert.equal(result[0].operation.id,"record-1");
assert.equal(result[0].operation.action,"upsert");
assert.equal(Object.isFrozen(result),true);
await assert.rejects(()=>authenticateFamilyVaultInboxRows({profileId:"paty",rows:[row],profileKey}),/otro perfil|sin cifrado/);
await assert.rejects(()=>authenticateFamilyVaultInboxRows({profileId:"owner",rows:[row],profileKey:null}),/desbloqueado/);
const tampered={...row,packet:{...packet,recordId:"other"}};
await assert.rejects(()=>authenticateFamilyVaultInboxRows({profileId:"owner",rows:[tampered],profileKey}),/no pertenece|autenticar|descifrar/);
const wrongId={...row,opId:`outbox:${"0".repeat(64)}`};
await assert.rejects(()=>authenticateFamilyVaultInboxRows({profileId:"owner",rows:[wrongId],profileKey}),/identidad|no coincide|registro cifrado/);
const badOperation={...operation,profileId:"paty"};
const badPacket=await encryptFamilyProfileValue("owner","outbox",opId,badOperation,profileKey);
await assert.rejects(()=>authenticateFamilyVaultInboxRows({profileId:"owner",rows:[{...row,packet:badPacket}],profileKey}),/esquema familiar/);
const legacyOperation={...operation};delete legacyOperation.clock;delete legacyOperation.deviceId;
const legacyPacket=await encryptFamilyProfileValue("owner","outbox",opId,legacyOperation,profileKey);
await assert.rejects(()=>authenticateFamilyVaultInboxRows({profileId:"owner",rows:[{...row,packet:legacyPacket}],profileKey}),/esquema familiar/);

for (const invalidPreferenceId of [
  "profile:paty:theme",
  "profile:owner:_admin",
  "profile:owner:pendingDeletes",
  "profile:owner:fitoCloudConsent",
  "profile:owner:module:fitoCloudConsent"
]) {
  const invalidPreference={...operation,entity:"preference",action:"delete",id:invalidPreferenceId};
  delete invalidPreference.payload;
  const invalidPreferencePacket=await encryptFamilyProfileValue("owner","outbox",opId,invalidPreference,profileKey);
  await assert.rejects(
    ()=>authenticateFamilyVaultInboxRows({profileId:"owner",rows:[{...row,packet:invalidPreferencePacket}],profileKey}),
    /perfil activo|reservada/
  );
}

console.log("NIÚMI family inbox authenticated processing boundary: PASS");
