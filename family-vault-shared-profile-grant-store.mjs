/**
 * Durable, owner-scoped installation of recipient profile-key grants.
 *
 * Only the profile-key descriptor wrapped by the recipient's local family
 * vault key is persisted. Raw DEKs and CryptoKey objects are never written.
 * This is a key-installation boundary, not yet a shared-domain data namespace
 * or an activation of remote synchronization.
 */
import { unlockFamilyProfileDataKey } from "./family-profile-crypto.mjs";

const STORE = "vaultMeta";
const PREFIX = "familySharedProfileGrant:v1:";
const VERSION = 1;
const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const KEY_ID = /^[A-Za-z0-9_-]{8,128}$/;

function assertUid(value, label) {
  if (typeof value !== "string" || !value.trim() || value.length > 128) {
    throw new Error(label + " inválido.");
  }
}
function assertProfileId(value) {
  if (typeof value !== "string" || !PROFILE_ID.test(value)) throw new Error("Identificador de perfil inválido.");
}
function assertKeyId(value) {
  if (typeof value !== "string" || !KEY_ID.test(value)) throw new Error("Identificador de dispositivo inválido.");
}
function assertGrant(grant, recipientUid) {
  assertUid(grant?.ownerUid, "UID propietario");
  assertUid(grant?.recipientUid, "UID destinatario");
  assertProfileId(grant?.profileId);
  assertKeyId(grant?.keyId);
  if (grant.recipientUid !== recipientUid || grant.ownerUid === recipientUid ||
      typeof grant.inviteId !== "string" || !grant.inviteId.trim() || grant.inviteId.length > 256 ||
      !Number.isSafeInteger(grant.epoch) || grant.epoch < 1 ||
      !Number.isSafeInteger(grant.keyVersion) || grant.keyVersion < 1 ||
      grant.status !== "active" || !grant.descriptor ||
      grant.descriptor.profileId !== grant.profileId || grant.descriptor.version !== 1 ||
      grant.descriptor.cipher !== "AES-256-GCM" || !grant.descriptor.wrappedKey) {
    throw new Error("La concesión compartida no es válida para esta cuenta o dispositivo.");
  }
}
const rowId = (ownerUid, profileId) =>
  PREFIX + encodeURIComponent(ownerUid) + ":" + encodeURIComponent(profileId);
const stable = value => {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stable(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
};
const requestResult = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Error al leer la concesión local."));
});
const transactionDone = tx => new Promise((resolve, reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Transacción de concesión abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error en la transacción de concesión."));
});
function publicRecord(row) {
  if (!row) return null;
  const { id, ...value } = row;
  return Object.freeze(structuredClone(value));
}

export function createIndexedDbFamilySharedProfileGrantStore(db, {
  recipientUid, familyVaultKey
} = {}) {
  if (!db || typeof db.transaction !== "function" || !db.objectStoreNames?.contains?.(STORE)) {
    throw new Error("El almacenamiento local de la bóveda no está disponible.");
  }
  assertUid(recipientUid, "UID destinatario");
  if (!familyVaultKey) throw new TypeError("Desbloquea la bóveda familiar destinataria.");

  return Object.freeze({
    async installProfileKey(grant) {
      assertGrant(grant, recipientUid);
      // Authenticate the locally wrapped descriptor before writing any state.
      // The returned CryptoKey is deliberately discarded; only the wrapped
      // descriptor is persisted and can be re-opened after a later unlock.
      await unlockFamilyProfileDataKey(grant.profileId, grant.descriptor, familyVaultKey);
      const id = rowId(grant.ownerUid, grant.profileId);
      const tx = db.transaction(STORE, "readwrite");
      const done = transactionDone(tx);
      const store = tx.objectStore(STORE);
      try {
        const existing = await requestResult(store.get(id));
        if (existing) {
          if (existing.kind !== "family-shared-profile-grant" || existing.version !== VERSION ||
              existing.ownerUid !== grant.ownerUid || existing.recipientUid !== recipientUid ||
              existing.profileId !== grant.profileId) {
            throw new Error("El registro local compartido está dañado o tiene otra identidad.");
          }
          const same = existing.inviteId === grant.inviteId && existing.keyId === grant.keyId &&
            existing.epoch === grant.epoch && existing.keyVersion === grant.keyVersion &&
            stable(existing.descriptor) === stable(grant.descriptor);
          if (same && existing.status === "active") {
            await done;
            return Object.freeze({ installed: true, idempotent: true, ownerUid: grant.ownerUid,
              recipientUid, profileId: grant.profileId, epoch: grant.epoch, keyVersion: grant.keyVersion });
          }
          if (grant.epoch < existing.epoch || grant.keyVersion < existing.keyVersion ||
              (grant.epoch === existing.epoch && grant.keyVersion === existing.keyVersion)) {
            throw new Error("La concesión recibida es obsoleta o intenta sustituir una clave de la misma versión.");
          }
        }
        store.put({
          id, kind: "family-shared-profile-grant", version: VERSION,
          ownerUid: grant.ownerUid, recipientUid, profileId: grant.profileId,
          inviteId: grant.inviteId, keyId: grant.keyId,
          epoch: grant.epoch, keyVersion: grant.keyVersion, status: "active",
          descriptor: structuredClone(grant.descriptor),
          installedAt: new Date().toISOString()
        });
        await done;
        return Object.freeze({ installed: true, idempotent: false, ownerUid: grant.ownerUid,
          recipientUid, profileId: grant.profileId, epoch: grant.epoch, keyVersion: grant.keyVersion });
      } catch (error) {
        try { tx.abort(); } catch {}
        try { await done; } catch {}
        throw error;
      }
    },

    async get({ ownerUid, profileId } = {}) {
      assertUid(ownerUid, "UID propietario");
      assertProfileId(profileId);
      const tx = db.transaction(STORE, "readonly"), done = transactionDone(tx);
      const row = await requestResult(tx.objectStore(STORE).get(rowId(ownerUid, profileId)));
      await done;
      if (!row) return null;
      if (row.kind !== "family-shared-profile-grant" || row.version !== VERSION ||
          row.ownerUid !== ownerUid || row.recipientUid !== recipientUid || row.profileId !== profileId) {
        throw new Error("El registro local compartido no supera la validación de identidad.");
      }
      return publicRecord(row);
    },

    async list() {
      const tx = db.transaction(STORE, "readonly"), done = transactionDone(tx);
      const rows = await requestResult(tx.objectStore(STORE).getAll());
      await done;
      return (rows || [])
        .filter(row => row?.kind === "family-shared-profile-grant" && row.version === VERSION &&
          row.recipientUid === recipientUid && row.status === "active")
        .map(publicRecord)
        .sort((a, b) => a.ownerUid.localeCompare(b.ownerUid) || a.profileId.localeCompare(b.profileId));
    },

    async unlock({ ownerUid, profileId } = {}) {
      const row = await this.get({ ownerUid, profileId });
      if (!row || row.status !== "active") throw new Error("No existe una concesión compartida activa en este dispositivo.");
      const key = await unlockFamilyProfileDataKey(profileId, row.descriptor, familyVaultKey);
      return Object.freeze({ ownerUid, recipientUid, profileId, epoch: row.epoch,
        keyVersion: row.keyVersion, key });
    },

    async remove({ ownerUid, profileId } = {}) {
      assertUid(ownerUid, "UID propietario");
      assertProfileId(profileId);
      const tx = db.transaction(STORE, "readwrite"), done = transactionDone(tx);
      const store = tx.objectStore(STORE);
      try {
        const row = await requestResult(store.get(rowId(ownerUid, profileId)));
        if (row && (row.kind !== "family-shared-profile-grant" || row.recipientUid !== recipientUid ||
            row.ownerUid !== ownerUid || row.profileId !== profileId)) {
          throw new Error("No se puede retirar un registro compartido de identidad distinta.");
        }
        store.delete(rowId(ownerUid, profileId));
        await done;
      } catch (error) {
        try { tx.abort(); } catch {}
        try { await done; } catch {}
        throw error;
      }
    }
  });
}

export const FAMILY_SHARED_PROFILE_GRANT_STORE = Object.freeze({
  version: VERSION,
  ownerScoped: true,
  recipientUidScoped: true,
  persistsRawProfileKey: false,
  persistsCryptoKey: false,
  persistsWrappedDescriptorOnly: true,
  sharedDataNamespaceActivated: false,
  productionSyncActivated: false
});
