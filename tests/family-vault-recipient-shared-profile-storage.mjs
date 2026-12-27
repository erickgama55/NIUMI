import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {indexedDB} from "fake-indexeddb";
globalThis.crypto ||= webcrypto;
import {createVault} from "../vault-crypto.mjs";
import {createFamilyProfileDataKey} from "../family-profile-crypto.mjs";
import {createFamilyVaultRecipientSharedProfileStorage} from "../family-vault-recipient-shared-profile-storage.mjs";

function openDb(name) {
  const request=indexedDB.open(name,1);
  request.onupgradeneeded=()=>request.result.createObjectStore("vaultMeta",{keyPath:"id"});
  return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
}
const recipientUid="recipient-storage-user",ownerUid="owner-storage-user",profileId="shared-child";
const vault=await createVault("recipient storage test vault");
const profile=await createFamilyProfileDataKey(profileId,vault.key);
const otherVault=await createVault("other owner storage test vault");
const otherProfile=await createFamilyProfileDataKey(profileId,otherVault.key);
const db=await openDb("recipient-shared-storage-"+crypto.randomUUID());
let ready=true;
const storage=createFamilyVaultRecipientSharedProfileStorage({
  db,recipientUid,ownerUid,profileId,profileKey:profile.key,isSessionReady:()=>ready
});
const otherOwnerStorage=createFamilyVaultRecipientSharedProfileStorage({
  db,recipientUid,ownerUid:"different-owner",profileId,profileKey:otherProfile.key,isSessionReady:()=>ready
});
await storage.saveRecord({id:"same-id",kind:"note",data:{secret:"shared profile value"}});
assert.equal((await storage.getRecord("same-id")).data.secret,"shared profile value");
assert.equal((await storage.allRecords()).length,1);
await storage.setPreference("theme","dark");
assert.equal(await storage.getPreference("theme"),"dark");
assert.equal(await otherOwnerStorage.getRecord("same-id"),undefined,"same profile and record IDs must remain isolated by owner");
await otherOwnerStorage.saveRecord({id:"same-id",kind:"note",data:{secret:"other owner value"}});
assert.equal((await otherOwnerStorage.getRecord("same-id")).data.secret,"other owner value");
assert.equal((await storage.getRecord("same-id")).data.secret,"shared profile value");
const meta=await new Promise((resolve,reject)=>{
  const tx=db.transaction("vaultMeta","readonly"),r=tx.objectStore("vaultMeta").getAll();
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
});
assert.equal(JSON.stringify(meta).includes("shared profile value"),false,"vaultMeta must contain ciphertext, not plaintext");
assert.equal(meta.some(row=>row.recipientUid===recipientUid&&row.ownerUid===ownerUid),true);
ready=false;
await assert.rejects(()=>storage.getRecord("same-id"),/sesión destinataria está bloqueada/);
ready=true;
await storage.deleteRecord("same-id");
assert.equal(await storage.getRecord("same-id"),undefined);
db.close();
console.log("NIÚMI recipient shared-profile storage: encrypted recipient/owner/profile namespace, CRUD and lock PASS");
