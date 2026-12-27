/**
 * Authenticated bridge from FamilyVaultRuntime to the restartable migration
 * coordinator. Plaintext profile values and DEKs stay inside the runtime's
 * temporary administrator-authorized scope; only owner-bound ciphertext rows
 * leave this adapter.
 */
import { prepareFamilyOwnerScopedProfileRows } from "./family-vault-owner-scoped-staging.mjs";
import { prepareFamilyOwnerScopedCausalRows } from "./family-vault-owner-scoped-causal-staging.mjs";

export function createFamilyVaultRuntimeOwnerScopedMigrationSource({
  runtime,authenticatedUid,masterPin,assertAuthenticatedContext
}={}) {
  if(!runtime||typeof runtime.exportOwnerScopedMigrationSnapshot!=="function") {
    throw new TypeError("Se requiere un runtime Family Vault compatible.");
  }
  if(typeof authenticatedUid!=="string"||!authenticatedUid.trim()) {
    throw new TypeError("Se requiere el UID autenticado del propietario.");
  }
  return Object.freeze({
    async readSnapshot() {
      return runtime.exportOwnerScopedMigrationSnapshot({
        authenticatedUid,masterPin,assertAuthenticatedContext,
        transformSnapshot:async(snapshot,profileKeyResolver)=>{
          const records=[],preferences=[],outbox=[];
          for(const profile of snapshot.profiles) {
            const staged=await prepareFamilyOwnerScopedProfileRows({
              ownerUid:snapshot.ownerUid,profileId:profile.profileId,
              profileKey:await profileKeyResolver(profile.profileId),
              records:profile.records,preferences:profile.preferences.filter(item=>typeof item?.key==="string"&&item.key.startsWith(`profile:${profile.profileId}:`)&&Object.prototype.hasOwnProperty.call(item,"value")),outbox:profile.outbox
            });
            records.push(...staged.records);
            preferences.push(...staged.preferences);
            outbox.push(...staged.outbox);
          }
          const causal=await prepareFamilyOwnerScopedCausalRows({
            ownerUid:snapshot.ownerUid,snapshot:snapshot.causal,profileKeyResolver
          });
          return Object.freeze({
            records:Object.freeze(records),preferences:Object.freeze(preferences),
            outbox:Object.freeze(outbox),inbox:causal.inbox,clocks:causal.clocks,
            cursors:causal.cursors,tombstones:causal.tombstones
          });
        }
      });
    },
    async verifyRows(dataset,rows,ownerUid) {
      if(ownerUid!==authenticatedUid) throw new Error("El readback pertenece a otro UID propietario.");
      return runtime.verifyOwnerScopedMigrationRows({
        authenticatedUid,masterPin,assertAuthenticatedContext,dataset,rows
      });
    }
  });
}
export const FAMILY_VAULT_RUNTIME_OWNER_MIGRATION_SOURCE=Object.freeze({
  version:1,authenticatedRuntimeRequired:true,ownerUidBound:true,
  transformsAllSevenDatasets:true,plaintextLeavesRuntime:false,
  cutoverActivated:false
});
