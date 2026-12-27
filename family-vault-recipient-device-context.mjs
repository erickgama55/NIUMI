/**
 * Recipient-side device context for Family Vault invitations.
 *
 * A recipient can register and accept a profile grant on a fresh device
 * without first activating the owner's FamilyVaultRuntime. The context is
 * bound to the recipient's own unlocked local vault credential and IndexedDB.
 * It never enables sync or grants access by itself.
 */
import { createFamilyRecipientKeyPair } from "./family-profile-key-envelope.mjs";
import { createIndexedDbFamilyRecipientKeyStore } from "./family-recipient-key-store.mjs";

function assertUid(uid) {
  if (typeof uid !== "string" || !uid.trim() || uid.length > 128) {
    throw new Error("La cuenta destinataria no es válida.");
  }
}

export class FamilyVaultRecipientDeviceContext {
  constructor({ db, recipientUid, familyVaultKey } = {}) {
    if (!db || typeof db.transaction !== "function") {
      throw new TypeError("Se requiere la base local de NIÚMI.");
    }
    assertUid(recipientUid);
    if (!familyVaultKey) throw new TypeError("Desbloquea primero la bóveda local de este dispositivo.");
    this.db = db;
    this.recipientUid = recipientUid;
    this.familyVaultKey = familyVaultKey;
    this.sessionGeneration = 1;
    this.state = "ready";
    this.keyStore = createIndexedDbFamilyRecipientKeyStore(db);
  }

  #assertReady() {
    if (this.state !== "ready" || !this.familyVaultKey) {
      throw new Error("La sesión destinataria está bloqueada; desbloquea la bóveda local.");
    }
  }

  lock() {
    this.sessionGeneration++;
    this.state = "locked";
    this.familyVaultKey = null;
  }

  async createRecipientKeyIdentity({ recipientUid, keyId } = {}) {
    this.#assertReady();
    if (recipientUid !== this.recipientUid) throw new Error("La identidad no pertenece a la cuenta autenticada.");
    const generation = this.sessionGeneration;
    const existing = await this.keyStore.get({ recipientUid, keyId });
    this.#assertReady();
    if (this.sessionGeneration !== generation) throw new Error("La sesión cambió durante el registro del dispositivo.");
    if (existing) throw new Error("Esta identidad de dispositivo ya existe; no se reemplaza una clave que podría tener concesiones activas.");
    const keyPair = await createFamilyRecipientKeyPair();
    this.#assertReady();
    if (this.sessionGeneration !== generation) throw new Error("La sesión cambió durante la creación de la clave.");
    return this.keyStore.save({ recipientUid, keyId, keyPair });
  }

  async getRecipientKeyIdentity({ recipientUid, keyId } = {}) {
    this.#assertReady();
    if (recipientUid !== this.recipientUid) throw new Error("La identidad no pertenece a la cuenta autenticada.");
    const generation = this.sessionGeneration;
    const identity = await this.keyStore.get({ recipientUid, keyId });
    this.#assertReady();
    if (this.sessionGeneration !== generation) throw new Error("La sesión cambió durante la lectura de la identidad.");
    return identity;
  }

  async listRecipientKeyIdentities(recipientUid = this.recipientUid) {
    this.#assertReady();
    if (recipientUid !== this.recipientUid) throw new Error("No se pueden enumerar claves de otra cuenta.");
    return this.keyStore.list(recipientUid);
  }

  async removeRecipientKeyIdentity({ recipientUid, keyId } = {}) {
    this.#assertReady();
    if (recipientUid !== this.recipientUid) throw new Error("La identidad no pertenece a la cuenta autenticada.");
    return this.keyStore.remove({ recipientUid, keyId });
  }
}

export const FAMILY_VAULT_RECIPIENT_DEVICE_CONTEXT = Object.freeze({
  version: 1,
  requiresRecipientLocalVaultUnlock: true,
  requiresOwnerRuntimeActivation: false,
  privateKeyStoredLocally: true,
  automaticSyncEnabled: false,
  productionSyncEnabled: false
});
