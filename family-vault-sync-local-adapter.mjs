/**
 * Bridges the encrypted profile outbox and IndexedDB inbox to the sync engine.
 * Outbox rows are removed only after the remote adapter confirms identical
 * immutable content. Inbox rows and their cursor are committed atomically.
 */
import { createIndexedDbFamilyVaultInboxAdapter } from "./indexeddb-family-vault-inbox-adapter.mjs";

const PROFILE_ID=/^[A-Za-z0-9_-]{1,128}$/;
function assertProfile(profileId){if(typeof profileId!=="string"||!PROFILE_ID.test(profileId))throw new Error("Perfil inválido.");}
export function createFamilyVaultSyncLocalAdapter({base,db}){
 if(!base||typeof base.allOutbox!=="function"||typeof base.removeOutbox!=="function")throw new TypeError("El almacenamiento cifrado no ofrece la cola de salida requerida.");
 const inbox=createIndexedDbFamilyVaultInboxAdapter(db);
 return Object.freeze({
  async listPending(profileId,limit){
   assertProfile(profileId);
   if(!Number.isInteger(limit)||limit<1||limit>100)throw new RangeError("Límite de cola inválido.");
   const rows=await base.allOutbox();
   if(!Array.isArray(rows))throw new Error("La cola cifrada devolvió un resultado inválido.");
   return rows.filter(row=>row?.profileId===profileId&&row.kind==="family-outbox-v1"&&row.familyEncrypted===true&&row.packet).slice(0,limit);
  },
  async markUploaded(profileId,opId,documentId){
   assertProfile(profileId);
   if(typeof opId!=="string"||!/^outbox:[0-9a-f]{64}$/.test(opId)||typeof documentId!=="string"||!/^op_[0-9a-f]{64}$/.test(documentId))throw new Error("Confirmación remota inválida.");
   const rows=await base.allOutbox();
   const row=rows.find(item=>item?.profileId===profileId&&item.opId===opId);
   if(!row)return;
   // Removing an acknowledged row is safe only after the sync engine compared
   // the exact immutable remote document. The remote ID is validated above.
   await base.removeOutbox(opId);
  },
  getCursor(profileId){return inbox.getInboxCursor(profileId);},
  acceptInboxAndCursor(profileId,rows,cursor,expectedCursor,activeEpoch=null){return inbox.acceptInboxAndCursor(profileId,rows,cursor,expectedCursor,activeEpoch);}
 });
}
