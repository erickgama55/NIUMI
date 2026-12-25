/**
 * Pure staging transformer for the owner-scoped Family Vault namespace.
 *
 * It accepts already-authenticated/decrypted per-profile values and produces
 * owner-bound encrypted rows. It never writes IndexedDB or changes live
 * routing; callers must stage every store and causal dataset before cutover.
 */
import {
  encryptFamilySharedProfileValue
} from "./family-vault-shared-profile-namespace.mjs";
import {
  familySharedProfilePhysicalKey,
  familySharedProfileOutboxKey
} from "./family-vault-shared-profile-physical-keys.mjs";

function assertRows(rows,name) {
  if(!Array.isArray(rows)) throw new TypeError(`El lote de ${name} debe ser un arreglo.`);
}
function unique(value,set,name) {
  if(set.has(value)) throw new Error(`El lote contiene identificadores duplicados en ${name}.`);
  set.add(value);
}
function assertOwner(ownerUid,profileId,profileKey) {
  if(!profileKey) throw new Error("Falta la clave independiente del perfil para la migración.");
  // The crypto helper validates UID and profile ID before any envelope is made.
  familySharedProfilePhysicalKey(ownerUid,profileId,"records","migration-preflight");
}

/**
 * Converts one profile's decoded source snapshot into deterministic
 * owner-scoped encrypted rows. All three collections are validated before
 * returning; no partial output is returned on malformed input.
 */
export async function prepareFamilyOwnerScopedProfileRows({
  ownerUid,profileId,profileKey,records=[],preferences=[],outbox=[]
}={}) {
  assertOwner(ownerUid,profileId,profileKey);
  assertRows(records,"records");assertRows(preferences,"preferences");assertRows(outbox,"outbox");
  const seenRecords=new Set(),seenPreferences=new Set(),seenOutbox=new Set();
  const nextRecords=[],nextPreferences=[],nextOutbox=[];
  for(const value of records) {
    if(!value||typeof value.id!=="string"||!value.id.trim()||
       typeof value.kind!=="string"||!value.kind.trim()||
       value.profileId!==profileId||!value.data||typeof value.data!=="object"||Array.isArray(value.data)) {
      throw new Error("La migración contiene un registro inválido o de otro perfil.");
    }
    unique(value.id,seenRecords,"records");
    const id=familySharedProfilePhysicalKey(ownerUid,profileId,"records",value.id);
    const packet=await encryptFamilySharedProfileValue(ownerUid,profileId,"records",value.id,value,profileKey);
    nextRecords.push({id,logicalId:value.id,ownerUid,profileId,kind:"family-shared-record-v1",
      encrypted:true,familyEncrypted:true,envelope:packet,
      createdAt:value.createdAt||null,updatedAt:value.updatedAt||value.createdAt||null});
  }
  for(const item of preferences) {
    if(!item||typeof item.key!=="string"||!item.key.trim()||
       !item.key.startsWith(`profile:${profileId}:`)||
       !Object.prototype.hasOwnProperty.call(item,"value")) {
      throw new Error("La migración contiene una preferencia inválida o de otro perfil.");
    }
    unique(item.key,seenPreferences,"preferences");
    const id=familySharedProfilePhysicalKey(ownerUid,profileId,"preferences",item.key);
    const packet=await encryptFamilySharedProfileValue(ownerUid,profileId,"preferences",item.key,item.value,profileKey);
    nextPreferences.push({id,key:item.key,ownerUid,profileId,encrypted:true,familyEncrypted:true,
      envelope:packet,updatedAt:item.updatedAt||null});
  }
  for(const operation of outbox) {
    if(!operation||operation.profileId!==profileId||typeof operation.opId!=="string"||!operation.opId.trim()||
       !["record","preference"].includes(operation.entity)||!["upsert","delete"].includes(operation.action)||
       typeof operation.id!=="string"||!operation.id.trim()) {
      throw new Error("La migración contiene una operación outbox inválida o de otro perfil.");
    }
    unique(operation.opId,seenOutbox,"outbox");
    const id=await familySharedProfileOutboxKey(ownerUid,profileId,operation.opId);
    const packet=await encryptFamilySharedProfileValue(ownerUid,profileId,"outbox",operation.opId,operation,profileKey);
    nextOutbox.push({id,opId:operation.opId,ownerUid,profileId,kind:"family-shared-outbox-v1",
      encrypted:true,familyEncrypted:true,envelope:packet,createdAt:operation.createdAt||null});
  }
  return Object.freeze({
    ownerUid,profileId,version:1,
    records:Object.freeze(nextRecords),preferences:Object.freeze(nextPreferences),outbox:Object.freeze(nextOutbox),
    counts:Object.freeze({records:nextRecords.length,preferences:nextPreferences.length,outbox:nextOutbox.length})
  });
}

export const FAMILY_OWNER_SCOPED_STAGING = Object.freeze({
  version:1,ownerBound:true,encryptedStores:Object.freeze(["records","preferences","outbox"]),
  writesIndexedDb:false,liveRoutingActivated:false,causalMigrationIncluded:false
});
