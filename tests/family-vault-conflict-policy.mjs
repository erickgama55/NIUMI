import assert from "node:assert/strict";
import {
  compareFamilyVaultVectorClocks,
  nextFamilyVaultVectorClock,
  classifyFamilyVaultMutation,
  FAMILY_VAULT_CONFLICT_POLICY
} from "../family-vault-conflict-policy.mjs";

assert.equal(compareFamilyVaultVectorClocks({a:1},{a:2}),"before");
assert.equal(compareFamilyVaultVectorClocks({a:2},{a:1}),"after");
assert.equal(compareFamilyVaultVectorClocks({a:1,b:1},{a:1,b:1}),"equal");
assert.equal(compareFamilyVaultVectorClocks({a:2,b:1},{a:1,b:2}),"concurrent");
assert.deepEqual(nextFamilyVaultVectorClock("phone_A",{phone_A:2},{tablet_B:4}),{
  phone_A:3,tablet_B:4
});
assert.deepEqual(nextFamilyVaultVectorClock("tablet_B",{phone_A:3,tablet_B:4}),{
  phone_A:3,tablet_B:5
});

const base = {
  profileId:"erick",
  entityId:"weight-entry-1",
  deviceId:"phone_A",
  action:"upsert",
  clock:{phone_A:1}
};
const current = {...base,operationId:"operation_A_0001"};
const later = {...base,operationId:"operation_A_0002",clock:{phone_A:2}};
const remote = {...base,deviceId:"tablet_B",operationId:"operation_B_0001",clock:{phone_A:1,tablet_B:1}};
const concurrentDelete = {...remote,operationId:"operation_B_0002",action:"delete",clock:{tablet_B:1}};

assert.equal(classifyFamilyVaultMutation(null,current).status,"apply");
assert.equal(classifyFamilyVaultMutation(current,{...current}).status,"duplicate");
assert.equal(classifyFamilyVaultMutation(current,later).status,"apply");
assert.equal(classifyFamilyVaultMutation(later,current).status,"ignore");
const conflict = classifyFamilyVaultMutation(current,remote);
assert.equal(conflict.status,"conflict");
assert.equal(conflict.winner,null);
assert.equal(conflict.conflicts.length,2);
assert.equal(classifyFamilyVaultMutation(current,concurrentDelete).status,"conflict");

assert.throws(()=>compareFamilyVaultVectorClocks({a:0},{}),/inválido/);
assert.throws(()=>compareFamilyVaultVectorClocks({a:Number.MAX_SAFE_INTEGER+1},{}),/inválido/);
assert.throws(()=>nextFamilyVaultVectorClock("bad device",{}),/Identificador/);
assert.throws(()=>classifyFamilyVaultMutation(current,{...later,profileId:"paty"}),/perfiles o entidades/);
assert.throws(()=>classifyFamilyVaultMutation(current,{...later,clock:{}}),/debe incluir/);
assert.equal(FAMILY_VAULT_CONFLICT_POLICY.usesWallClockForOrdering,false);
assert.equal(FAMILY_VAULT_CONFLICT_POLICY.concurrentResolution,"preserve-conflict");
assert.equal(FAMILY_VAULT_CONFLICT_POLICY.networkEnabled,false);

console.log("NIÚMI family-vault vector-clock conflict policy: PASS");
