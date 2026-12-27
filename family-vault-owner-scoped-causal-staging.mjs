/**
 * Pure owner-scoped staging for Family Vault causal metadata.
 *
 * The source snapshot is read-only and already structurally authenticated by
 * the runtime. Every target row is additionally encrypted with owner/profile/
 * store/logical-ID context. This module never writes IndexedDB or activates
 * routing; tombstones are preserved under the owner profile key so deleted-profile keys are not required.
 */
import { encryptFamilySharedProfileValue } from "./family-vault-shared-profile-namespace.mjs";
import { familySharedProfilePhysicalKey } from "./family-vault-shared-profile-physical-keys.mjs";

const PROFILE=/^[A-Za-z0-9_-]{1,128}$/;
const OP=/^outbox:[a-f0-9]{64}$/;
const CLOCK=/^clock:[a-f0-9]{64}$/;
function assertArray(value,label){if(!Array.isArray(value))throw new TypeError(`El conjunto causal ${label} debe ser un arreglo.`);}
function unique(id,set,label){if(set.has(id))throw new Error(`El conjunto causal contiene duplicados en ${label}.`);set.add(id);}
function assertClock(clock){
  if(!clock||typeof clock!=="object"||Array.isArray(clock))throw new Error("Reloj causal inválido.");
  const entries=Object.entries(clock);
  if(!entries.length||entries.length>64)throw new Error("Reloj causal vacío o fuera de límites.");
  for(const [device,count] of entries)if(!/^[A-Za-z0-9_-]{8,128}$/.test(device)||!Number.isSafeInteger(count)||count<1)throw new Error("Contador causal inválido.");
}
function assertFrontierEntry(entry){
  if(!entry||typeof entry!=="object"||Array.isArray(entry)||typeof entry.opId!=="string"||
     !entry.opId||entry.opId.length>512||!["record","preference"].includes(entry.entity)||
     !["upsert","delete"].includes(entry.action))throw new Error("Entrada de frontera causal inválida.");
  assertClock(entry.clock);
}
export async function prepareFamilyOwnerScopedCausalRows({ownerUid,snapshot,profileKeyResolver}={}) {
  if(typeof profileKeyResolver!=="function")throw new TypeError("Falta el resolvedor de claves independientes por perfil.");
  if(!snapshot||snapshot.format!=="NIUMI-FAMILY-CAUSAL-SNAPSHOT"||snapshot.version!==1||
     !Array.isArray(snapshot.profileIds)||!snapshot.profileIds.length)throw new Error("Snapshot causal incompatible.");
  const profiles=new Set(snapshot.profileIds);
  if(profiles.size!==snapshot.profileIds.length||[...profiles].some(id=>typeof id!=="string"||!PROFILE.test(id)))throw new Error("Manifiesto causal de perfiles inválido.");
  for(const name of ["inbox","clocks","cursors","tombstones"])assertArray(snapshot[name],name);
  const seen={inbox:new Set(),clocks:new Set(),cursors:new Set(),tombstones:new Set()};
  const output={inbox:[],clocks:[],cursors:[],tombstones:[]};
  for(const row of snapshot.inbox){
    if(!row||!profiles.has(row.profileId)||typeof row.opId!=="string"||!OP.test(row.opId)||
       row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||!row.packet||
       typeof row.packet!=="object"||Array.isArray(row.packet)||
       ![undefined,"pending","applied","ignored","conflict"].includes(row.status))
      throw new Error("Fila inbox causal inválida o de otro perfil.");
    const id=familySharedProfilePhysicalKey(ownerUid,row.profileId,"inbox",row.opId);
    unique(id,seen.inbox,"inbox");
    const key=await profileKeyResolver(row.profileId);if(!key)throw new Error("Falta la clave del perfil para migrar inbox.");
    const value=structuredClone(row);
    const envelope=await encryptFamilySharedProfileValue(ownerUid,row.profileId,"inbox",row.opId,value,key);
    output.inbox.push({id,ownerUid,profileId:row.profileId,logicalId:row.opId,kind:"family-shared-inbox-v1",encrypted:true,familyEncrypted:true,envelope});
  }
  for(const row of snapshot.clocks){
    if(!row||!profiles.has(row.profileId)||typeof row.id!=="string"||!CLOCK.test(row.id)||row.version!==1)
      throw new Error("Reloj causal inválido o de otro perfil.");
    if(row.clock!==undefined)assertClock(row.clock);
    if(row.frontier!==undefined&&!Array.isArray(row.frontier))throw new Error("Frontera causal inválida.");
    const frontier=row.frontier?.length?row.frontier:(row.lastApplied?[row.lastApplied]:[]);
    if(frontier.length>256)throw new Error("Frontera causal inválida.");
    for(const entry of frontier)assertFrontierEntry(entry);
    if(row.lastApplied!==undefined)assertFrontierEntry(row.lastApplied);
    const id=familySharedProfilePhysicalKey(ownerUid,row.profileId,"clocks",row.id);
    unique(id,seen.clocks,"clocks");
    const key=await profileKeyResolver(row.profileId);if(!key)throw new Error("Falta la clave del perfil para migrar relojes.");
    const envelope=await encryptFamilySharedProfileValue(ownerUid,row.profileId,"clocks",row.id,structuredClone(row),key);
    output.clocks.push({id,ownerUid,profileId:row.profileId,logicalId:row.id,kind:"family-shared-clock-v1",encrypted:true,familyEncrypted:true,envelope});
  }
  for(const row of snapshot.cursors){
    if(!row||!profiles.has(row.profileId)||!(row.value===null||(typeof row.value==="string"&&row.value.length<=2048)))
      throw new Error("Cursor causal inválido o de otro perfil.");
    const logicalId="familyVaultInboxCursor:"+row.profileId;
    const id=familySharedProfilePhysicalKey(ownerUid,row.profileId,"cursors",logicalId);
    unique(id,seen.cursors,"cursors");
    const key=await profileKeyResolver(row.profileId);if(!key)throw new Error("Falta la clave del perfil para migrar cursores.");
    const envelope=await encryptFamilySharedProfileValue(ownerUid,row.profileId,"cursors",logicalId,{profileId:row.profileId,value:row.value},key);
    output.cursors.push({id,ownerUid,profileId:row.profileId,logicalId,kind:"family-shared-cursor-v1",encrypted:true,familyEncrypted:true,envelope});
  }
  const ownerKey=await profileKeyResolver("owner");
  if(!ownerKey)throw new Error("Falta la clave del perfil principal para migrar tombstones.");
  for(const row of snapshot.tombstones){
    if(!row||typeof row.profileId!=="string"||!PROFILE.test(row.profileId)||profiles.has(row.profileId)||
       typeof row.removedAt!=="string"||!row.removedAt||!Number.isFinite(Date.parse(row.removedAt)))
      throw new Error("Tombstone inválido, duplicado o contradictorio con perfiles activos.");
    const logicalId="familyVaultProfileTombstone:"+row.profileId;
    const id=familySharedProfilePhysicalKey(ownerUid,"owner","tombstones",logicalId);
    unique(id,seen.tombstones,"tombstones");
    const envelope=await encryptFamilySharedProfileValue(ownerUid,"owner","tombstones",logicalId,
      {profileId:row.profileId,removedAt:row.removedAt},ownerKey);
    output.tombstones.push({id,ownerUid,profileId:"owner",logicalId,kind:"family-shared-profile-tombstone-v1",encrypted:true,familyEncrypted:true,envelope});
  }
  return Object.freeze({ownerUid,version:1,inbox:Object.freeze(output.inbox),clocks:Object.freeze(output.clocks),
    cursors:Object.freeze(output.cursors),tombstones:Object.freeze(output.tombstones),
    counts:Object.freeze({inbox:output.inbox.length,clocks:output.clocks.length,cursors:output.cursors.length,tombstones:output.tombstones.length}),
    tombstonesIncluded:true});
}
export const FAMILY_OWNER_SCOPED_CAUSAL_STAGING=Object.freeze({version:1,encryptedStores:Object.freeze(["inbox","clocks","cursors","tombstones"]),
  writesIndexedDb:false,liveRoutingActivated:false,tombstonesIncluded:true});
