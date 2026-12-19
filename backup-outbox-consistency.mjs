/**
 * Cross-check a backup's pending operations against its local snapshot.
 * Prevents a stale outbox entry from overriding the record/preference snapshot
 * during import, and rejects deletes for items still present in that snapshot.
 */
function sameValue(a,b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value,index) => sameValue(value,b[index]));
  }
  const ak=Object.keys(a).sort(), bk=Object.keys(b).sort();
  return ak.length===bk.length && ak.every((key,index)=>key===bk[index]&&sameValue(a[key],b[key]));
}
function recordSnapshotMatches(payload, record) {
  if(payload?.familyEncrypted===true) {
    return payload.logicalId===record?.id && payload.id===record?.id &&
      payload.profileId===(record.profileId||"owner");
  }
  return payload?.id===record?.id && payload?.kind===record?.kind &&
    sameValue(payload?.data,record?.data) &&
    (payload?.createdAt||null)===(record?.createdAt||null) &&
    (payload?.updatedAt||null)===(record?.updatedAt||null);
}
export function validateBackupOutboxConsistency({records=[],preferences=[],outbox=[]}={}) {
  if(!Array.isArray(records)||!Array.isArray(preferences)||!Array.isArray(outbox)) {
    throw new Error("El respaldo contiene conjuntos incompatibles para reconciliar la cola pendiente.");
  }
  const recordMap=new Map(), preferenceMap=new Map();
  for(const record of records) {
    if(!record||typeof record.id!=="string"||!record.id.trim()||recordMap.has(record.id)) {
      throw new Error("El respaldo contiene registros con identificadores inválidos o duplicados.");
    }
    recordMap.set(record.id,record);
  }
  for(const preference of preferences) {
    if(!preference||typeof preference.key!=="string"||!preference.key.trim()||preferenceMap.has(preference.key)) {
      throw new Error("El respaldo contiene preferencias con claves inválidas o duplicadas.");
    }
    preferenceMap.set(preference.key,preference);
  }
  const seen=new Set();
  for(const operation of outbox) {
    if(!operation||typeof operation.id!=="string"||!["record","preference"].includes(operation.entity)||
       !["upsert","delete"].includes(operation.action)) {
      throw new Error("El respaldo contiene una operación pendiente que no se puede reconciliar.");
    }
    const expectedOpId=operation.entity==="record"?`record:${operation.id}`:`preference:${operation.id}`;
    if(typeof operation.opId!=="string"||operation.opId!==expectedOpId) {
      throw new Error("El respaldo contiene una operación pendiente con identificador inconsistente.");
    }
    const key=operation.opId;
    if(seen.has(key)) throw new Error("El respaldo contiene operaciones pendientes duplicadas.");
    seen.add(key);
    const snapshot=operation.entity==="record"?recordMap.get(operation.id):preferenceMap.get(operation.id);
    if(operation.action==="delete") {
      if(snapshot) throw new Error("Una eliminación pendiente contradice un elemento que sigue presente en el respaldo.");
      continue;
    }
    if(!snapshot) throw new Error("Una actualización pendiente no tiene su registro o preferencia correspondiente en el respaldo.");
    if(operation.entity==="record"&&!recordSnapshotMatches(operation.payload,snapshot)) {
      throw new Error("La actualización pendiente de un registro no coincide con la copia incluida en el respaldo.");
    }
    if(operation.entity==="preference"&&
       (operation.payload?.key!==snapshot.key||
        operation.payload?.value?.__niumiFamilyEncryptedV1!==true&&!sameValue(operation.payload?.value,snapshot.value)||
        (operation.payload?.updatedAt||null)!==(snapshot.updatedAt||null))) {
      throw new Error("La actualización pendiente de una preferencia no coincide con la copia incluida en el respaldo.");
    }
  }
  return true;
}
