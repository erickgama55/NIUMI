/**
 * Prepare per-profile envelope replacements for an atomic DEK rotation.
 *
 * This module only stages authenticated replacements in memory. It does not
 * persist anything and must be paired with the runtime's single IndexedDB
 * transaction that swaps repository rows, inbox packets and the descriptor.
 */
import {
  encryptFamilyProfileValue,
  decryptFamilyProfileValue
} from "./family-profile-crypto.mjs";

const PROFILE_ID=/^[A-Za-z0-9_-]{1,128}$/;
const MARKER="__niumiFamilyEncryptedV1";
const physicalRecordId=(profileId,id)=>`${profileId}::${encodeURIComponent(id)}`;
async function physicalOutboxId(profileId,operationId) {
  const bytes=new TextEncoder().encode(`niumi-profile-outbox/v1/${profileId}/${operationId}`);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return `outbox:${Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")}`;
}
function assertInputs(profileId,oldKey,newKey,groups) {
  if(typeof profileId!=="string"||!PROFILE_ID.test(profileId)||!oldKey||!newKey||oldKey===newKey) {
    throw new Error("Perfil o claves de rotación inválidos.");
  }
  for(const name of ["records","preferences","outbox","inbox"]) {
    if(!Array.isArray(groups[name])) throw new Error("Snapshot incompleto para rotación de perfil.");
  }
}

/**
 * Re-encrypts every inner profile envelope belonging to profileId.
 * Other profiles are deliberately omitted from the returned replacements.
 */
export async function prepareFamilyProfileRotation({profileId,oldKey,newKey,
  records=[],preferences=[],outbox=[],inbox=[]}={}) {
  const groups={records,preferences,outbox,inbox};
  assertInputs(profileId,oldKey,newKey,groups);
  const replacements={records:[],preferences:[],outbox:[],inbox:[]};

  for(const row of records) {
    if(row?.profileId!==profileId) continue;
    if(row.familyEncrypted!==true||row.kind!=="family-encrypted-v1"||
       typeof row.logicalId!=="string"||row.id!==physicalRecordId(profileId,row.logicalId)||
       !row.data?.[MARKER]) throw new Error("Registro de perfil incompleto o mal formado; rotación cancelada.");
    const value=await decryptFamilyProfileValue(profileId,"records",row.logicalId,row.data[MARKER],oldKey);
    if(!value||value.id!==row.logicalId||value.profileId!==profileId) {
      throw new Error("El contenido del registro no coincide con su perfil; rotación cancelada.");
    }
    const packet=await encryptFamilyProfileValue(profileId,"records",row.logicalId,value,newKey);
    replacements.records.push({...row,data:{...row.data,[MARKER]:packet}});
  }

  for(const row of preferences) {
    if(typeof row?.key!=="string"||!row.key.startsWith(`profile:${profileId}:`)) continue;
    if(row.value?.[MARKER]!==true||!row.value.packet) {
      throw new Error("Preferencia de perfil sin sobre cifrado; rotación cancelada.");
    }
    const value=await decryptFamilyProfileValue(profileId,"preferences",row.key,row.value.packet,oldKey);
    const packet=await encryptFamilyProfileValue(profileId,"preferences",row.key,value,newKey);
    replacements.preferences.push({...row,value:{...row.value,packet}});
  }

  for(const row of outbox) {
    if(row?.profileId!==profileId) continue;
    if(row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||
       typeof row.opId!=="string"||!row.packet||
       await physicalOutboxId(profileId,(await decryptFamilyProfileValue(profileId,"outbox",row.opId,row.packet,oldKey)).opId)!==row.opId) {
      throw new Error("Operación outbox inválida; rotación cancelada.");
    }
    const operation=await decryptFamilyProfileValue(profileId,"outbox",row.opId,row.packet,oldKey);
    if(operation?.profileId!==profileId) throw new Error("La operación outbox pertenece a otro perfil.");
    const packet=await encryptFamilyProfileValue(profileId,"outbox",row.opId,operation,newKey);
    replacements.outbox.push({...row,packet});
  }

  for(const row of inbox) {
    if(row?.profileId!==profileId) continue;
    if(row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||
       typeof row.opId!=="string"||!row.packet) throw new Error("Paquete inbox inválido; rotación cancelada.");
    const operation=await decryptFamilyProfileValue(profileId,"outbox",row.opId,row.packet,oldKey);
    if(operation?.profileId!==profileId||
       await physicalOutboxId(profileId,operation.opId)!==row.opId) {
      throw new Error("El paquete inbox no coincide con su perfil; rotación cancelada.");
    }
    const packet=await encryptFamilyProfileValue(profileId,"outbox",row.opId,operation,newKey);
    replacements.inbox.push({...row,packet});
  }

  return Object.freeze({
    records:Object.freeze(replacements.records),
    preferences:Object.freeze(replacements.preferences),
    outbox:Object.freeze(replacements.outbox),
    inbox:Object.freeze(replacements.inbox)
  });
}
