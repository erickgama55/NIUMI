/**
 * NIÚMI encrypted family-vault sync coordinator.
 *
 * Uploads opaque encrypted outbox packets and rescans remote pages from the
 * beginning on every pass. The local cursor is a compare-and-set token only;
 * it is never used as a remote high-water mark because client createdAt values
 * can arrive late and sort behind a previously persisted cursor.
 */
import { createFamilyVaultRemoteEnvelope, validateFamilyVaultRemoteEnvelope } from "./family-vault-remote-transport.mjs";

const PROFILE_ID=/^[A-Za-z0-9_-]{1,128}$/;
const MAX_BATCH=100;
const stable=value=>Array.isArray(value)?`[${value.map(stable).join(",")}]`:value&&typeof value==="object"?`{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`:JSON.stringify(value);
function assertProfileId(value){if(typeof value!=="string"||!PROFILE_ID.test(value))throw new Error("Identificador de perfil inválido.");}
function assertLimit(value){if(!Number.isInteger(value)||value<1||value>MAX_BATCH)throw new RangeError("El tamaño del lote debe estar entre 1 y 100.");}
function assertLocal(local){for(const method of ["listPending","markUploaded","getCursor","acceptInboxAndCursor"])if(typeof local?.[method]!=="function")throw new TypeError(`Falta local.${method}().`);}
function assertRemote(remote){for(const method of ["createIfAbsent","listPage"])if(typeof remote?.[method]!=="function")throw new TypeError(`Falta remote.${method}().`);}

/**
 * One complete scan. Every pass starts remote pagination at null so a newly
 * uploaded operation with an old client timestamp cannot remain behind a
 * durable high-water cursor. Duplicate inbox delivery is idempotent. The
 * local cursor remains an atomic compare-and-set token for concurrent scans.
 */
export async function syncFamilyVaultOnce({profileId,local,remote,limit=50,activeEpoch=null}){
 const epochId=activeEpoch?.manifest?.epochId??null;
 const epochSequence=activeEpoch?.manifest?.epochSequence??null;
 if(activeEpoch&&(!/^[0-9a-f]{64}$/.test(epochId||"")||!Number.isSafeInteger(epochSequence)||epochSequence<1||!activeEpoch.manifest.profileIds?.includes(profileId)))throw new Error("La época activa no incluye una secuencia válida para este perfil; sincronización bloqueada.");
 assertProfileId(profileId);assertLimit(limit);assertLocal(local);assertRemote(remote);
 const pending=await local.listPending(profileId,limit);
 if(!Array.isArray(pending)||pending.length>limit)throw new Error("La cola local devolvió un lote inválido.");
 let uploaded=0,quarantinedUploads=0,quarantinedDownloads=0;
 for(const row of pending){
  if(row?.profileId!==profileId)throw new Error("La cola contiene una operación de otro perfil.");
  // Stale-device fence: pre-restore operations are never uploaded under
  // the active epoch; they stay local in quarantine for audit.
  if(epochId&&row.epochId!==epochId){quarantinedUploads++;continue;}
  const envelope=await createFamilyVaultRemoteEnvelope(row,{epochId,epochSequence});
  const stored=await remote.createIfAbsent(profileId,envelope.documentId,envelope.data);
  if(!stored||stable(stored)!==stable(envelope.data))throw new Error("El documento remoto existente no coincide; se detuvo la sincronización para evitar sobrescritura.");
  await local.markUploaded(profileId,row.opId,envelope.documentId);uploaded++;
 }
 let expectedCursor=await local.getCursor(profileId);
 let remoteCursor=null,downloaded=0,lastDurableCursor=expectedCursor??null;
 for(;;){
  const page=await remote.listPage(profileId,remoteCursor,limit,
   epochId?{epochId,epochSequence}:null);
  if(!page||!Array.isArray(page.documents)||page.documents.length>limit||
    (page.nextCursor!==null&&page.nextCursor!==undefined&&(typeof page.nextCursor!=="string"||page.nextCursor.length>2048)))throw new Error("La página remota o su cursor no son válidos.");
  if(page.documents.length===0)break;
  if(typeof page.nextCursor!=="string"||page.nextCursor===remoteCursor)throw new Error("La página remota no avanzó su cursor; se detuvo el escaneo.");
  const rows=[];
  for(const document of page.documents){
   // Transport metadata is not cryptographic proof of an old epoch. Do not
   // silently quarantine a malformed or tampered document based only on its
   // claimed epochId: the transport codec cannot authenticate that claim.
   // Until a retained historical epoch verifier can prove staleness, every
   // validation failure stops the scan and leaves the durable cursor unchanged.
   rows.push(await validateFamilyVaultRemoteEnvelope(document?.documentId,document?.data,profileId,{epochId,epochSequence}));
  }
  await local.acceptInboxAndCursor(profileId,rows,page.nextCursor,expectedCursor??null,activeEpoch);
  expectedCursor=page.nextCursor;lastDurableCursor=page.nextCursor;
  downloaded+=rows.length;remoteCursor=page.nextCursor;
 }
 // Exhaustion means this pagination pass reached an empty page; it is not a
 // point-in-time snapshot while other devices may still be writing.
 return Object.freeze({profileId,uploaded,downloaded,quarantinedUploads,quarantinedDownloads,nextCursor:lastDurableCursor,scanExhausted:true});
}
export const FAMILY_VAULT_SYNC_ENGINE=Object.freeze({
 version:3,maxBatch:MAX_BATCH,transport:"opaque-encrypted-outbox",
 remoteWrites:"immutable-create-if-absent",cursorCommit:"atomic-with-inbox",
 remotePagination:"full-rescan-each-pass",lateArrivalSafe:true,
 cursorAdvancesAfterLocalDurability:true,networkAdapterIncluded:true,appIntegrationEnabled:false,epochFencingWhenActiveEpochSupplied:true
});
