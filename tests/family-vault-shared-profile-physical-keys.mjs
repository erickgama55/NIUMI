import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  familySharedProfilePhysicalKey,
  familySharedProfileOutboxKey,
  FAMILY_SHARED_PROFILE_PHYSICAL_KEYS
} from "../family-vault-shared-profile-physical-keys.mjs";

const ownerA="owner-account-a", ownerB="owner-account-b", profile="same-profile";
for (const store of ["records","preferences","outbox","inbox","clocks","cursors","tombstones"]) {
  const a=familySharedProfilePhysicalKey(ownerA,profile,store,"same-id");
  const b=familySharedProfilePhysicalKey(ownerB,profile,store,"same-id");
  assert.notEqual(a,b,`${store} physical keys must isolate owners`);
  assert.equal(a,familySharedProfilePhysicalKey(ownerA,profile,store,"same-id"),"Key derivation must be deterministic");
}
assert.notEqual(
  familySharedProfilePhysicalKey(ownerA,profile,"records","same-id"),
  familySharedProfilePhysicalKey(ownerA,profile,"preferences","same-id"),
  "Store namespaces must not collide"
);
assert.notEqual(
  familySharedProfilePhysicalKey(ownerA,profile,"records","a/b"),
  familySharedProfilePhysicalKey(ownerA,profile,"records","a%2Fb"),
  "Encoded logical identifiers must remain unambiguous"
);
const fitoRecord=familySharedProfilePhysicalKey(ownerA,profile,"records","fito-entry-1");
assert.equal(fitoRecord,familySharedProfilePhysicalKey(ownerA,profile,"records","fito-entry-1"),
  "Fito diary records must use the records store namespace");
assert.throws(()=>familySharedProfilePhysicalKey(ownerA,profile,"fito","fito-entry-1"),/Almacén compartido no permitido/,
  "A fictitious dedicated Fito store must not be accepted");
const outboxA=await familySharedProfileOutboxKey(ownerA,profile,"operation-1");
const outboxB=await familySharedProfileOutboxKey(ownerB,profile,"operation-1");
assert.notEqual(outboxA,outboxB,"Outbox digest must bind owner UID");
assert.match(outboxA,/^family-shared-outbox:v1:[0-9a-f]{64}$/);
await assert.rejects(()=>familySharedProfileOutboxKey("",profile,"operation-1"),/UID propietario inválido/);
assert.equal(FAMILY_SHARED_PROFILE_PHYSICAL_KEYS.ownerScoped,true);
assert.equal(FAMILY_SHARED_PROFILE_PHYSICAL_KEYS.liveIndexedDbRoutingActivated,false);
assert.deepEqual(FAMILY_SHARED_PROFILE_PHYSICAL_KEYS.physicalStores,["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
assert.equal(FAMILY_SHARED_PROFILE_PHYSICAL_KEYS.fitoStorage,"records");
console.log("NIÚMI owner-scoped physical key derivation: PASS");
