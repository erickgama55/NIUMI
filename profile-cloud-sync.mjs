import { compareUpdatedAt, makeDeleteTombstone } from "./sync-core.mjs";

/**
 * Cloud transport for the profile-encrypted storage facade.
 * The transport receives only opaque AES-GCM envelopes, never decrypted
 * clinical records or preference values.
 */
const recordDocumentId=(profileId,id)=>`profile:${profileId}:record:${encodeURIComponent(id)}`;
const preferenceDocumentId=(key)=>key;

function assertTransport(transport) {
  for(const method of ["getRecord","putRecord","getPreference","putPreference"]) {
    if(typeof transport?.[method]!=="function") throw new TypeError(`Falta transporte.${method}().`);
  }
}
function assertEncryptedRecord(row,profileId,id,{allowLogicalId=false}={}) {
  if(!row||row.profileId!==profileId||row.logicalId!==id||\n     (row.id!==`${profileId}::${encodeURIComponent(id)}`&&!(allowLogicalId&&row.id===id))||
     row.familyEncrypted!==true||row.kind!=="family-encrypted-v1"||
     !row.data?.__niumiFamilyEncryptedV1?.envelope) {
    throw new Error("Se rechazó un registro remoto que no es un sobre cifrado del perfil activo.");
  }
}
function assertEncryptedPreference(row,profileId,key) {
  if(!row||row.key!==key||!key.startsWith(`profile:${profileId}:`)||
     row.value?.__niumiFamilyEncryptedV1!==true||!row.value.packet) {
    throw new Error("Se rechazó una preferencia remota que no es un sobre cifrado del perfil activo.");
  }
}

/** Upload pending operations and settle only the exact operation snapshot sent. */
export async function flushProfileEncryptedOutbox({storage,profileId,transport}) {
  if(!storage||typeof storage.allOutbox!=="function"||typeof storage.settleOutboxResult!=="function") {
    throw new TypeError("Se requiere almacenamiento cifrado por perfil.");
  }
  if(typeof profileId!=="string"||!profileId) throw new TypeError("Perfil activo inválido.");
  assertTransport(transport);
  const queued=(await storage.allOutbox()).filter(op=>op.profileId===profileId);
  const summary={sent:0,settled:0,remoteWins:0,staleLocal:0,failed:0};
  for(const op of queued) {
    try {
      let result;
      if(op.entity==="record") {
        const documentId=recordDocumentId(profileId,op.id);
        const remote=await transport.getRecord(documentId);
        if(op.action==="delete") {
          if(!remote||remote._deleted===true||compareUpdatedAt(op,remote)>=0) {
            const tombstone={...makeDeleteTombstone(op.id,op.updatedAt),id:op.id,logicalId:op.id,
              profileId,documentId,updatedAt:op.updatedAt};
            await transport.putRecord(documentId,tombstone);
            result={outcome:"deleted",remote:tombstone};
          } else {
            assertEncryptedRecord(remote,profileId,op.id);
            result={outcome:"remote-wins",remote};
            summary.remoteWins++;
          }
        } else if(op.action==="upsert") {
          assertEncryptedRecord(op.payload,profileId,op.id);
          if(!remote||compareUpdatedAt(op.payload,remote)>0) {
            await transport.putRecord(documentId,{...op.payload,documentId});
            result={outcome:"local-wins",remote:{...op.payload,documentId}};
          } else {
            assertEncryptedRecord(remote,profileId,op.id);
            result={outcome:remote._deleted?"already-deleted":"remote-wins",remote};
            summary.remoteWins++;
          }
        } else throw new Error("Acción de registro no admitida.");
      } else if(op.entity==="preference"&&op.action==="upsert") {
        assertEncryptedPreference(op.payload,profileId,op.id);
        const remote=await transport.getPreference(preferenceDocumentId(op.id));
        if(!remote||compareUpdatedAt(op.payload,remote)>0) {
          await transport.putPreference(preferenceDocumentId(op.id),op.payload);
          result={outcome:"local-wins",remote:op.payload};
        } else {
          assertEncryptedPreference(remote,profileId,op.id);
          result={outcome:"remote-wins",remote};
          summary.remoteWins++;
        }
      } else {
        throw new Error("Operación pendiente no admitida por la sincronización familiar.");
      }
      summary.sent++;
      const settled=await storage.settleOutboxResult(op,result);
      if(settled?.applied) summary.settled++;
      else summary.staleLocal++;
    } catch(error) {
      summary.failed++;
      summary.lastError=String(error?.message||error);
      break;
    }
  }
  return summary;
}

/** Apply snapshot documents through the facade; it authenticates envelopes before storage. */
export async function reconcileProfileEncryptedSnapshot({storage,profileId,records=[],preferences=[]}) {
  if(!storage||typeof storage.applyRemoteRecord!=="function"||typeof storage.applyRemotePreference!=="function") {
    throw new TypeError("Se requiere almacenamiento cifrado por perfil.");
  }
  const summary={recordsApplied:0,recordsSkipped:0,preferencesApplied:0,preferencesSkipped:0};
  for(const remote of records) {
    if(remote?.profileId!==profileId) {summary.recordsSkipped++;continue;}
    const result=await storage.applyRemoteRecord(remote);
    if(result?.applied) summary.recordsApplied++; else summary.recordsSkipped++;
  }
  for(const remote of preferences) {
    if(typeof remote?.key!=="string"||!remote.key.startsWith(`profile:${profileId}:`)) {
      summary.preferencesSkipped++;continue;
    }
    if(await storage.applyRemotePreference(remote)) summary.preferencesApplied++;
    else summary.preferencesSkipped++;
  }
  return summary;
}

export { recordDocumentId as profileRecordDocumentId };
