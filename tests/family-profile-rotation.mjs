import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import {
  createFamilyProfileDataKey,
  rotateFamilyProfileDataKey,
  encryptFamilyProfileValue,
  decryptFamilyProfileValue
} from "../family-profile-crypto.mjs";
import { prepareFamilyProfileRotation } from "../family-profile-rotation.mjs";

const {key:familyKey}=await createVault("family-vault-test-passphrase");
const old=await createFamilyProfileDataKey("paty",familyKey);
const other=await createFamilyProfileDataKey("erick",familyKey);
const next=await rotateFamilyProfileDataKey("paty",old.descriptor,familyKey);

const recordValue={id:"weight-1",profileId:"paty",kind:"measurement",data:{weight:72}};
const recordPacket=await encryptFamilyProfileValue("paty","records","weight-1",recordValue,old.key);
const prefPacket=await encryptFamilyProfileValue("paty","preferences","profile:paty:goal", {target:65},old.key);
const operation={opId:"mutation:11111111-1111-4111-8111-111111111111",profileId:"paty",
  entity:"record",action:"upsert",id:"weight-1",payload:recordValue,
  clock:{device_123:1},deviceId:"device_123"};
const physicalId=async id=>{
 const bytes=new TextEncoder().encode("niumi-profile-outbox/v1/paty/"+id);
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return "outbox:"+Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
};
const opId=await physicalId(operation.opId);
const outboxPacket=await encryptFamilyProfileValue("paty","outbox",opId,operation,old.key);
const inboxPacket=await encryptFamilyProfileValue("paty","outbox",opId,operation,old.key);
const records=[
 {id:"paty::weight-1",logicalId:"weight-1",profileId:"paty",kind:"family-encrypted-v1",
  familyEncrypted:true,data:{__niumiFamilyEncryptedV1:recordPacket}},
 {id:"erick::weight-2",logicalId:"weight-2",profileId:"erick",kind:"family-encrypted-v1",
  familyEncrypted:true,data:{__niumiFamilyEncryptedV1:{opaque:true}}}
];
const preferences=[
 {key:"profile:paty:goal",value:{__niumiFamilyEncryptedV1:true,packet:prefPacket}},
 {key:"profile:erick:goal",value:{__niumiFamilyEncryptedV1:true,packet:{opaque:true}}}
];
const outbox=[
 {opId,profileId:"paty",kind:"family-outbox-v1",familyEncrypted:true,packet:outboxPacket},
 {opId:"other-profile-row",profileId:"erick",kind:"family-outbox-v1",familyEncrypted:true,packet:{opaque:true}}
];
const inbox=[
 {id:"paty::"+opId,opId,profileId:"paty",kind:"family-outbox-v1",familyEncrypted:true,
  packet:inboxPacket,status:"pending"},
 {id:"erick::other",opId:"other",profileId:"erick",kind:"family-outbox-v1",familyEncrypted:true,
  packet:{opaque:true},status:"pending"}
];
const rotated=await prepareFamilyProfileRotation({
 profileId:"paty",oldKey:old.key,newKey:next.key,records,preferences,outbox,inbox
});
assert.equal(rotated.records.length,1);
assert.equal(rotated.preferences.length,1);
assert.equal(rotated.outbox.length,1);
assert.equal(rotated.inbox.length,1);
assert.deepEqual(await decryptFamilyProfileValue("paty","records","weight-1",
 rotated.records[0].data.__niumiFamilyEncryptedV1,next.key),recordValue);
assert.deepEqual(await decryptFamilyProfileValue("paty","preferences","profile:paty:goal",
 rotated.preferences[0].value.packet,next.key),{target:65});
assert.deepEqual(await decryptFamilyProfileValue("paty","outbox",opId,
 rotated.outbox[0].packet,next.key),operation);
assert.deepEqual(await decryptFamilyProfileValue("paty","outbox",opId,
 rotated.inbox[0].packet,next.key),operation);
await assert.rejects(()=>decryptFamilyProfileValue("paty","records","weight-1",
 rotated.records[0].data.__niumiFamilyEncryptedV1,old.key));
await assert.rejects(()=>decryptFamilyProfileValue("paty","preferences","profile:paty:goal",
 rotated.preferences[0].value.packet,old.key));
await assert.rejects(()=>decryptFamilyProfileValue("paty","outbox",opId,
 rotated.inbox[0].packet,old.key));
assert.equal(records[1].data.__niumiFamilyEncryptedV1.opaque,true);
assert.equal(preferences[1].value.packet.opaque,true);
assert.equal(outbox[1].packet.opaque,true);
assert.equal(inbox[1].packet.opaque,true);
await assert.rejects(()=>prepareFamilyProfileRotation({
 profileId:"paty",oldKey:old.key,newKey:next.key,
 records:[{...records[0],data:{__niumiFamilyEncryptedV1:{...recordPacket,recordId:"tampered"}}}],
 preferences:[],outbox:[],inbox:[]
}),/pertenece|cifrado/);

console.log("NIÚMI family profile rotation staging: PASS");
