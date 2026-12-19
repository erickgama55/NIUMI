
/**
 * Cloud transport for the profile-encrypted storage facade.
 * The transport receives only opaque AES-GCM envelopes, never decrypted
 * clinical records or preference values.
 */
const recordDocumentId=(profileId,id)=>`profile:${profileId}:record:${encodeURIComponent(id)}`;
const preferenceDocumentId=(key)=>key;

function assertTransport(transport) {
  for(const method of ["mergeRecord","mergePreference"]) {
    if(typeof transport?.[method]!=="function") throw new TypeError(`Falta transporte.${method}().`);
  }
}
function assertEncryptedRecord(row,profileId,id,{allowLogicalId=false}={}) {
  if(!row||row.profileId!==profileId||row.logicalId!==id||
     (row.id!==`${profileId}::${encodeURIComponent(id)}`&&!(allowLogicalId&&row.id===id))||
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
      if(op.entity==="record"&&(op.action==="upsert"||op.action==="delete")) {
        const documentId=recordDocumentId(profileId,op.id);
        if(op.action==="upsert") assertEncryptedRecord(op.payload,profileId,op.id,{allowLogicalId:true});
        result=await transport.mergeRecord(documentId,{...op,profileId,documentId});
        if(result?.remote&&!result.remote._deleted) assertEncryptedRecord(result.remote,profileId,op.id);
        if(result?.outcome==="remote-wins"||result?.outcome==="already-deleted") summary.remoteWins++;
      } else if(op.entity==="preference"&&op.action==="upsert") {
        assertEncryptedPreference(op.payload,profileId,op.id);
        result=await transport.mergePreference(preferenceDocumentId(op.id),{...op,profileId});
        if(result?.remote) assertEncryptedPreference(result.remote,profileId,op.id);
        if(result?.outcome==="remote-wins") summary.remoteWins++;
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
