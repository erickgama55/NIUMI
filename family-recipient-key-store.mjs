/**
 * Local persistence for Family Vault recipient ECDH identities.
 * CryptoKey objects use IndexedDB structured clone; private material is never
 * exported, serialized, or uploaded. This does not authorize profile grants.
 */
const STORE = "vaultMeta";
const PREFIX = "familyRecipientKey:v1:";
const VERSION = 1;
function assertDatabase(db) {
  if (!db || typeof db.transaction !== "function" || !db.objectStoreNames?.contains?.(STORE))
    throw new Error("El almacenamiento local de la bóveda no está disponible.");
}
function assertIdentity(recipientUid, keyId) {
  if (typeof recipientUid !== "string" || !recipientUid.trim() || recipientUid.length > 128 ||
      typeof keyId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(keyId))
    throw new Error("La identidad de la clave de destinatario no es válida.");
}
const rowId = (uid, keyId) => PREFIX + encodeURIComponent(uid) + ":" + keyId;
function validatePair(pair) {
  const key = pair?.privateKey, pub = pair?.publicKey;
  if (!key || key.type !== "private" || key.extractable !== false ||
      key.algorithm?.name !== "ECDH" || key.algorithm?.namedCurve !== "P-256" ||
      !key.usages?.includes("deriveBits"))
    throw new Error("La clave privada debe ser ECDH P-256 no exportable.");
  if (!pub || pub.kty !== "EC" || pub.crv !== "P-256" ||
      typeof pub.x !== "string" || typeof pub.y !== "string" || "d" in pub)
    throw new Error("La clave pública ECDH P-256 no es válida.");
}
const requestResult = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Error al leer la clave local."));
});
const transactionDone = tx => new Promise((resolve,reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Transacción local abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error en la transacción local."));
});
const publicResult = row => row && ({
  recipientUid:row.recipientUid,keyId:row.keyId,publicKey:row.publicKey,
  algorithm:row.algorithm,version:row.version,createdAt:row.createdAt
});
export function createIndexedDbFamilyRecipientKeyStore(db) {
  assertDatabase(db);
  return Object.freeze({
    async save({recipientUid,keyId,keyPair}) {
      assertIdentity(recipientUid,keyId); validatePair(keyPair);
      const id=rowId(recipientUid,keyId),tx=db.transaction(STORE,"readwrite");
      const done=transactionDone(tx),objectStore=tx.objectStore(STORE);
      const existing=await requestResult(objectStore.get(id));
      if(existing) {
        try{tx.abort();}catch{}
        if(existing.kind==="family-recipient-key"&&existing.version===VERSION&&
            existing.recipientUid===recipientUid&&existing.keyId===keyId&&
            existing.publicKey?.kty===keyPair.publicKey.kty&&existing.publicKey?.crv===keyPair.publicKey.crv&&
            existing.publicKey?.x===keyPair.publicKey.x&&existing.publicKey?.y===keyPair.publicKey.y) {
          return publicResult(existing);
        }
        throw new Error("Esta identidad de dispositivo ya existe; no se reemplaza una clave que podría tener concesiones activas.");
      }
      objectStore.put({id,kind:"family-recipient-key",version:VERSION,recipientUid,keyId,
        algorithm:"ECDH-P256",privateKey:keyPair.privateKey,
        publicKey:{kty:keyPair.publicKey.kty,crv:keyPair.publicKey.crv,
          x:keyPair.publicKey.x,y:keyPair.publicKey.y,ext:true,key_ops:[]},
        createdAt:existing?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()});
      await done;
      return publicResult({recipientUid,keyId,publicKey:keyPair.publicKey,
        algorithm:"ECDH-P256",version:VERSION,createdAt:existing?.createdAt||new Date().toISOString()});
    },
    async get({recipientUid,keyId}) {
      assertIdentity(recipientUid,keyId);
      const tx=db.transaction(STORE,"readonly"),done=transactionDone(tx);
      const row=await requestResult(tx.objectStore(STORE).get(rowId(recipientUid,keyId)));
      await done;
      if(!row)return null;
      if(row.kind!=="family-recipient-key"||row.version!==VERSION||
          row.recipientUid!==recipientUid||row.keyId!==keyId)
        throw new Error("El registro local de clave está dañado o no coincide.");
      validatePair({privateKey:row.privateKey,publicKey:row.publicKey});
      return {...publicResult(row),privateKey:row.privateKey};
    },
    async list(recipientUid) {
      if(typeof recipientUid!=="string"||!recipientUid.trim()||recipientUid.length>128)
        throw new Error("La cuenta destinataria no es válida.");
      const tx=db.transaction(STORE,"readonly"),done=transactionDone(tx);
      const rows=await requestResult(tx.objectStore(STORE).getAll()); await done;
      return rows.filter(row=>row?.kind==="family-recipient-key"&&row.version===VERSION&&
        row.recipientUid===recipientUid).map(publicResult);
    },
    async remove({recipientUid,keyId}) {
      assertIdentity(recipientUid,keyId);
      const tx=db.transaction(STORE,"readwrite"),done=transactionDone(tx);
      tx.objectStore(STORE).delete(rowId(recipientUid,keyId)); await done;
    }
  });
}
export const FAMILY_RECIPIENT_KEY_STORE_INFO=Object.freeze({
  version:VERSION,store:STORE,privateKeyExported:false,privateKeyUploaded:false,grantsImplemented:false
});
