/**
 * NIÚMI encrypted family-vault sync coordinator.
 *
 * Sends opaque encrypted outbox packets and atomically accepts remote inbox
 * pages together with their cursor. Domain decryption/application is separate.
 */
import { createFamilyVaultRemoteEnvelope, validateFamilyVaultRemoteEnvelope } from "./family-vault-remote-transport.mjs";

const PROFILE_ID=/^[A-Za-z0-9_-]{1,128}$/;
const MAX_BATCH=100;
const stable=value=>Array.isArray(value)?`[${value.map(stable).join(",")}]`:value&&typeof value==="object"?`{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`:JSON.stringify(value);
function assertProfileId(value){if(typeof value!=="string"||!PROFILE_ID.test(value))throw new Error("Identificador de perfil inválido.");}
function assertLimit(value){if(!Number.isInteger(value)||value<1||value>MAX_BATCH)throw new RangeError("El tamaño del lote debe estar entre 1 y 100.");}
function assertLocal(local){
 for(const method of ["listPending","markUploaded","getCursor","acceptInboxAndCursor"])if(typeof local?.[method]!=="function")throw new TypeError(`Falta local.${method}().`);
}
function assertRemote(remote){for(const method of ["createIfAbsent","listPage"])if(typeof remote?.[method]!=="function")throw new TypeError(`Falta remote.${method}().`);}

/**
 * One bounded pass. Upload acknowledgement follows byte-for-byte-equivalent
 * remote confirmation. Download cursor and inbox insertion commit atomically.
 */
export async function syncFamilyVaultOnce({profileId,local,remote,limit=50}){
 assertProfileId(profileId);assertLimit(limit);assertLocal(local);assertRemote(remote);
 const pending=await local.listPending(profileId,limit);
 if(!Array.isArray(pending)||pending.length>limit)throw new Error("La cola local devolvió un lote inválido.");
 let uploaded=0;
 for(const row of pending){
  if(row?.profileId!==profileId)throw new Error("La cola contiene una operación de otro perfil.");
  const envelope=await createFamilyVaultRemoteEnvelope(row);
  const stored=await remote.createIfAbsent(profileId,envelope.documentId,envelope.data);
  if(!stored||stable(stored)!==stable(envelope.data))throw new Error("El documento remoto existente no coincide; se detuvo la sincronización para evitar sobrescritura.");
  await local.markUploaded(profileId,row.opId,envelope.documentId);
  uploaded++;
 }
 const cursor=await local.getCursor(profileId);
 const page=await remote.listPage(profileId,cursor??null,limit);
 if(!page||!Array.isArray(page.documents)||page.documents.length>limit||
   (page.nextCursor!==null&&page.nextCursor!==undefined&&(typeof page.nextCursor!=="string"||page.nextCursor.length>2048)))throw new Error("La página remota o su cursor no son válidos.");
 const rows=[];
 for(const document of page.documents)rows.push(await validateFamilyVaultRemoteEnvelope(document?.documentId,document?.data,profileId));
 await local.acceptInboxAndCursor(profileId,rows,page.nextCursor??cursor??null,cursor??null);
 return Object.freeze({profileId,uploaded,downloaded:rows.length,nextCursor:page.nextCursor??cursor??null});
}
export const FAMILY_VAULT_SYNC_ENGINE=Object.freeze({
 version:2,maxBatch:MAX_BATCH,transport:"opaque-encrypted-outbox",
 remoteWrites:"immutable-create-if-absent",cursorCommit:"atomic-with-inbox",
 cursorAdvancesAfterLocalDurability:true,networkAdapterIncluded:true,appIntegrationEnabled:false
});
