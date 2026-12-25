/**
 * Local persistence for Family Vault recipient ECDH identities.
 *
 * CryptoKey objects are stored by IndexedDB structured clone in the existing
 * vaultMeta store. The private key is never exported, serialized, or uploaded.
 * This module stores device-local key material only; it does not authorize a
 * profile grant or publish the public key to Firestore.
 */
const STORE = "vaultMeta";
const PREFIX = "familyRecipientKey:v1:";
const VERSION = 1;

function assertDatabase(db) {
  if (!db || typeof db.transaction !== "function" ||
      !db.objectStoreNames?.contains?.(STORE)) {
    throw new Error("El almacenamiento local de la bóveda no está disponible.");
  }
}
function assertIdentity(recipientUid, keyId) {
  if (typeof recipientUid !== "string" || !recipientUid.trim() || recipientUid.length > 128 ||
      typeof keyId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(keyId)) {
    throw new Error("La identidad de la clave de destinatario no es válida.");
  }
}
function rowId(recipientUid, keyId) {
  return PREFIX + encodeURIComponent(recipientUid) + ":" + keyId;
}
function validatePair(keyPair) {
  const privateKey = keyPair?.privateKey;
  const publicKey = keyPair?.publicKey;
  if (!privateKey || privateKey.type !== "private" || privateKey.extractable !== false ||
      privateKey.algorithm?.name !== "ECDH" || privateKey.algorithm?.namedCurve !== "P-256" ||
      !privateKey.usages?.includes("deriveBits")) {
    throw new Error("La clave privada debe ser ECDH P-256 no exportable.");
  }
  if (!publicKey || publicKey.kty !== "EC" || publicKey.crv !== "P-256" ||
      typeof publicKey.x !== "string" || typeof publicKey.y !== "string" || "d" in publicKey) {
    throw new Error("La clave pública ECDH P-256 no es válida.");
  }
}
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Error al leer la clave local."));
  });
}
function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Transacción local abortada."));
    tx.onerror = () => reject(tx.error || new Error("Error en la transacción local."));
  });
}
function toPublicResult(row) {
  if (!row) return null;
  return {
    recipientUid: row.recipientUid,
    keyId: row.keyId,
    publicKey: row.publicKey,
    algorithm: row.algorithm,
    version: row.version,
    createdAt: row.createdAt
  };
}

export function createIndexedDbFamilyRecipientKeyStore(db) {
  assertDatabase(db);
  return Object.freeze({
    async save({ recipientUid, keyId, keyPair }) {
      assertIdentity(recipientUid, keyId);
      validatePair(keyPair);
      const id = rowId(recipientUid, keyId);
      const tx = db.transaction(STORE, "readwrite");
      const done = transactionDone(tx);
      const store = tx.objectStore(STORE);
      const existing = await requestResult(store.get(id));
      if (existing && (existing.recipientUid !== recipientUid || existing.keyId !== keyId)) {
        try { tx.abort(); } catch {}
        throw new Error("La identidad local de la clave no coincide.");
      }
      store.put({
        id, kind: "family-recipient-key", version: VERSION,
        recipientUid, keyId, algorithm: "ECDH-P256",
        privateKey: keyPair.privateKey,
        publicKey: { kty: keyPair.publicKey.kty, crv: keyPair.publicKey.crv,
          x: keyPair.publicKey.x, y: keyPair.publicKey.y, ext: true, key_ops: [] },
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      await done;
      return toPublicResult(await this.get({ recipientUid, keyId }));
    },
    async get({ recipientUid, keyId }) {
      assertIdentity(recipientUid, keyId);
      const tx = db.transaction(STORE, "readonly");
      const done = transactionDone(tx);
      const row = await requestResult(tx.objectStore(STORE).get(rowId(recipientUid, keyId)));
      await done;
      if (!row) return null;
      if (row.kind !== "family-recipient-key" || row.version !== VERSION ||
          row.recipientUid !== recipientUid || row.keyId !== keyId) {
        throw new Error("El registro local de clave está dañado o no coincide.");
      }
      validatePair({ privateKey: row.privateKey, publicKey: row.publicKey });
      return { ...toPublicResult(row), privateKey: row.privateKey };
    },
    async list(recipientUid) {
      if (typeof recipientUid !== "string" || !recipientUid.trim() || recipientUid.length > 128) {
        throw new Error("La cuenta destinataria no es válida.");
      }
      const tx = db.transaction(STORE, "readonly");
      const done = transactionDone(tx);
      const rows = await requestResult(tx.objectStore(STORE).getAll());
      await done;
      return rows.filter(row => row?.kind === "family-recipient-key" &&
        row.version === VERSION && row.recipientUid === recipientUid)
        .map(toPublicResult);
    },
    async remove({ recipientUid, keyId }) {
      assertIdentity(recipientUid, keyId);
      const tx = db.transaction(STORE, "readwrite");
      const done = transactionDone(tx);
      tx.objectStore(STORE).delete(rowId(recipientUid, keyId));
      await done;
    }
  });
}

export const FAMILY_RECIPIENT_KEY_STORE_INFO = Object.freeze({
  version: VERSION, store: STORE, privateKeyExported: false,
  privateKeyUploaded: false, grantsImplemented: false
});
