/**
 * Concrete owner-scoped migration wiring. This creates only an isolated
 * IndexedDB staging coordinator; it never changes active routing or sync.
 */
import { createFamilyVaultRuntimeOwnerScopedMigrationSource } from "./family-vault-owner-scoped-runtime-source.mjs";
import { createFamilyVaultOwnerScopedMigrationCoordinator } from "./family-vault-owner-scoped-migration-coordinator.mjs";
import { createIndexedDbFamilyVaultOwnerMigrationStagingAdapter } from "./indexeddb-family-vault-owner-migration-staging.mjs";

export function createFamilyVaultOwnerScopedMigration({db,runtime,authenticatedUid,masterPin,assertAuthenticatedContext,batchSize=50,now}={}) {
  if(!db||!runtime||typeof runtime.assertOwnerIdentity!=="function"||typeof runtime.listProfiles!=="function") {
    throw new TypeError("Se requieren IndexedDB y runtime familiar autenticado.");
  }
  const source=createFamilyVaultRuntimeOwnerScopedMigrationSource({
    runtime,authenticatedUid,masterPin,assertAuthenticatedContext
  });
  const staging=createIndexedDbFamilyVaultOwnerMigrationStagingAdapter(db);
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source,staging,
    transformSnapshot:snapshot=>snapshot.datasets,
    verifyRows:(dataset,rows,ownerUid)=>source.verifyRows(dataset,rows,ownerUid),
    assertIdentity:async(ownerUid,profileIds)=>{
      if(ownerUid!==authenticatedUid) throw new Error("El UID propietario cambió durante la migración.");
      if(typeof assertAuthenticatedContext==="function") assertAuthenticatedContext();
      await runtime.assertOwnerIdentity(ownerUid);
      const active=runtime.listProfiles().map(profile=>profile.id).sort();
      if(active.length!==profileIds.length||active.some((id,index)=>id!==profileIds[index])) {
        throw new Error("Los perfiles activos cambiaron durante la migración.");
      }
    },
    batchSize,
    ...(typeof now==="function"?{now}:{})
  });
  return Object.freeze({stageAndVerify:()=>coordinator.stageAndVerify()});
}
export const FAMILY_VAULT_OWNER_SCOPED_MIGRATION={
  version:1,integratedRuntimeSource:true,integratedIndexedDbStaging:true,
  cryptographicReadback:true,restartable:true,liveRoutingActivated:false,
  productionSyncActivated:false
};
