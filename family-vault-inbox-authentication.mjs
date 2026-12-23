/**
 * Authenticated processing boundary for NIÚMI's encrypted family inbox.
 *
 * This stage authenticates and validates each packet with the unlocked
 * profile key. It deliberately does not mutate domain stores or acknowledge
 * inbox rows; that requires a later atomic reconciliation transaction.
 */
import { decryptFamilyProfileValue } from "./family-profile-crypto.mjs";

const PROFILE_ID=/^[A-Za-z0-9_-]{1,128}$/;
const MUTATION_ID=/^mutation:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RECORD_ID=/^[^\u0000-\u001f]{1,512}$/;
const encoder=new TextEncoder();

async function physicalOperationId(profileId,logicalId) {
  const bytes=encoder.encode(`niumi-profile-outbox/v1/${profileId}/${logicalId}`);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return `outbox:${Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")}`;
}
function assertOperation(operation,profileId) {
  if(!operation||typeof operation!=="object"||Array.isArray(operation)||
     operation.profileId!==profileId||!MUTATION_ID.test(operation.opId||"")||
     !["record","preference"].includes(operation.entity)||
     !["upsert","delete"].includes(operation.action)||
     typeof operation.id!=="string"||!RECORD_ID.test(operation.id)||
     typeof operation.deviceId!=="string"||!/^[A-Za-z0-9_-]{8,128}$/.test(operation.deviceId)||
     !operation.clock||typeof operation.clock!=="object"||Array.isArray(operation.clock)||
     Object.keys(operation.clock).length<1||Object.keys(operation.clock).length>64||
     !Number.isSafeInteger(operation.clock[operation.deviceId])||operation.clock[operation.deviceId]<1||
     Object.entries(operation.clock).some(([id,count])=>!/^[A-Za-z0-9_-]{8,128}$/.test(id)||!Number.isSafeInteger(count)||count<1)) {
    throw new Error("La operación descifrada no cumple el esquema familiar permitido.");
  }
  if(operation.entity==="preference") {
    // The preference namespace must be the authenticated profile's own:
    // accepting any profile: prefix would let one profile's device write or
    // delete another profile's preferences with its own valid key. Internal
    // suffixes mirror the backup validator and never sync.
    const prefix=`profile:${profileId}:`;
    const suffix=operation.id.startsWith(prefix)?operation.id.slice(prefix.length):"";
    if(!suffix||suffix.startsWith("_")||suffix==="pendingDeletes"||
       suffix==="fitoCloudConsent"||suffix.endsWith(":fitoCloudConsent")) {
      throw new Error("La preferencia remota no pertenece al perfil autenticado o es interna.");
    }
  }
  if(operation.entity==="preference") {
    // The preference namespace must be the authenticated profile's own:
    // accepting any profile: prefix would let one profile's device write or
    // delete another profile's preferences with its own valid key. Internal
    // suffixes mirror the backup validator and never sync.
    const prefix=`profile:${profileId}:`;
    const suffix=operation.id.startsWith(prefix)?operation.id.slice(prefix.length):"";
    if(!suffix||suffix.startsWith("_")||suffix==="pendingDeletes"||
       suffix==="fitoCloudConsent"||suffix.endsWith(":fitoCloudConsent")) {
      throw new Error("La preferencia remota no pertenece al perfil autenticado o es interna.");
    }
  }
  if(operation.action==="upsert") {
    const payload=operation.payload;
    if(!payload||typeof payload!=="object"||Array.isArray(payload)) {
      throw new Error("La operación upsert no contiene un payload válido.");
    }
    if(operation.entity==="record"&&
       (payload.profileId!==profileId||payload.familyEncrypted!==true||
        typeof payload.logicalId!=="string"||payload.logicalId!==operation.id||
        payload.kind!=="family-encrypted-v1"||!payload.data?.__niumiFamilyEncryptedV1)) {
      throw new Error("El registro remoto no coincide con el perfil o su envoltura cifrada.");
    }
    if(operation.entity==="preference"&&
       (payload.key!==operation.id||!payload.value?.__niumiFamilyEncryptedV1||
        !payload.value.packet)) {
      throw new Error("La preferencia remota no coincide con su identidad cifrada.");
    }
  } else if(Object.hasOwn(operation,"payload")) {
    throw new Error("Una operación delete no debe transportar un payload.");
  }
  return operation;
}

/**
 * Authenticates a bounded batch. No plaintext is persisted by this function.
 * The returned operations are in-memory only and must be passed directly to
 * a future atomic apply-and-ack transaction.
 */
export async function authenticateFamilyVaultInboxRows({profileId,rows,profileKey,activeEpoch=null,epochOperationVerifier=null}) {
  if(typeof profileId!=="string"||!PROFILE_ID.test(profileId)) throw new Error("Perfil inválido.");
  if(!profileKey) throw new Error("El perfil debe estar desbloqueado para autenticar el inbox.");
  if(!Array.isArray(rows)||rows.length>100) throw new Error("Lote de inbox inválido.");
  const results=[];
  const seen=new Set();
  for(const row of rows) {
    if(!row||row.profileId!==profileId||row.kind!=="family-outbox-v1"||
       row.familyEncrypted!==true||typeof row.opId!=="string"||!row.packet) {
      throw new Error("El inbox contiene un sobre de otro perfil o sin cifrado.");
    }
    if(activeEpoch) {
      if(!activeEpoch.manifest?.profileIds?.includes(profileId)) {
        throw new Error("El perfil no pertenece a la época activa; operación en cuarentena.");
      }
      if(row.epochId!==activeEpoch.manifest.epochId) {
        throw new Error("Operación de una época antigua o sin época; rechazada antes de la cola de aplicación.");
      }
      if(typeof epochOperationVerifier!=="function") {
        throw new Error("La época activa requiere verificador criptográfico de operaciones.");
      }
    }
    if(seen.has(row.opId)) throw new Error("El inbox contiene una operación repetida.");
    seen.add(row.opId);
    const operation=await decryptFamilyProfileValue(profileId,"outbox",row.opId,row.packet,profileKey);
    assertOperation(operation,profileId);
    if(operation.action==="upsert") {
      // Authenticate the inner domain packet too, not only the outbox
      // envelope: a garbage or foreign inner packet would otherwise be
      // applied and poison the profile store (every later read fails).
      if(operation.entity==="record") {
        const value=await decryptFamilyProfileValue(profileId,"records",operation.id,
          operation.payload.data.__niumiFamilyEncryptedV1,profileKey);
        if(!value||value.id!==operation.id||value.profileId!==profileId) {
          throw new Error("El registro remoto no coincide con su identidad cifrada interna.");
        }
      } else {
        await decryptFamilyProfileValue(profileId,"preferences",operation.id,
          operation.payload.value.packet,profileKey);
      }
    }
    if(activeEpoch) {
      if(operation.epochId!==activeEpoch.manifest.epochId) {
        throw new Error("La operación descifrada pertenece a una época antigua; rechazada.");
      }
      await epochOperationVerifier(operation);
    }
    if(await physicalOperationId(profileId,operation.opId)!==row.opId) {
      throw new Error("La identidad de la operación no coincide con el sobre cifrado.");
    }
    results.push(Object.freeze({inboxOpId:row.opId,operation:Object.freeze(operation)}));
  }
  return Object.freeze(results);
}

export const FAMILY_VAULT_INBOX_AUTHENTICATION=Object.freeze({
  version:1,
  authenticatesProfileEnvelope:true,
  authenticatesInnerDomainPacket:true,
  preferenceNamespaceBoundToProfile:true,
  authenticatesInnerDomainPacket:true,
  preferenceNamespaceBoundToProfile:true,
  validatesOperationIdentity:true,
  validatesCausalMetadata:true,
  persistsPlaintext:false,
  appliesDomainMutation:false,
  acknowledgesInbox:false,
  epochFencingWhenActiveEpochSupplied:true
});
