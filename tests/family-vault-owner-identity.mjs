import assert from "node:assert/strict";
import {
  createFamilyVaultOwnerBinding,
  assertFamilyVaultOwnerBinding
} from "../family-vault-owner-identity.mjs";

const claimedAt="2026-12-25T18:00:00.000Z";
const binding=createFamilyVaultOwnerBinding("firebase-owner-uid-001",claimedAt);
assert.deepEqual(binding,{
  version:1,
  uid:"firebase-owner-uid-001",
  claimedAt,
  method:"authenticated-owner-claim"
});
assert.equal(assertFamilyVaultOwnerBinding(binding,"firebase-owner-uid-001"),binding);
assert.throws(()=>assertFamilyVaultOwnerBinding(binding,"firebase-other-uid"),/no coincide/);
assert.throws(()=>createFamilyVaultOwnerBinding(""),/UID autenticado/);
assert.throws(()=>createFamilyVaultOwnerBinding("firebase-owner-uid-001","not-a-date"),/Fecha de claim/);
assert.throws(()=>createFamilyVaultOwnerBinding("firebase-owner-uid-001","2026-02-30T12:00:00.000Z"),/Fecha de claim/);
assert.throws(()=>assertFamilyVaultOwnerBinding({...binding,version:2},"firebase-owner-uid-001"),/dañado/);
assert.throws(()=>assertFamilyVaultOwnerBinding({...binding,method:"local-profile"},"firebase-owner-uid-001"),/dañado/);
assert.throws(()=>assertFamilyVaultOwnerBinding({...binding,claimedAt:"2026-99-99T99:99:99.000Z"},"firebase-owner-uid-001"),/dañado/);

console.log("Family Vault owner identity binding tests passed.");
