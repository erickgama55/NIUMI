/**
 * Firestore adapter for Family Vault recipient public keys and profile grants.
 *
 * The caller must already be authenticated as authenticatedUid. This adapter
 * transports public JWKs and recipient-bound encrypted DEK envelopes only.
 * It never receives, exports, stores, or uploads a raw profile key/private key.
 */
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
  if (typeof value !== "string" || !KEY_ID.test(value)) throw new Error("Identificador de clave inválido.");
}
function assertPublicKey(publicKey) {
  if (!publicKey || publicKey.kty !== "EC" || publicKey.crv !== "P-256" ||
      typeof publicKey.x !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(publicKey.x) ||
      typeof publicKey.y !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(publicKey.y) || "d" in publicKey) {
    throw new Error("La clave pública ECDH P-256 no es válida.");
  }
}
function assertEnvelope(envelope, context) {
  if (!envelope || envelope.application !== "NIUMI-FAMILY-PROFILE-KEY" ||
      envelope.version !== 1 ||
      envelope.algorithm !== "ECDH-P256/HKDF-SHA256/AES-256-GCM" ||
      !envelope.context || Object.keys(envelope.context).length !== 6 ||
      envelope.context.version !== 1 ||
      envelope.context.ownerUid !== context.ownerUid ||
      envelope.context.recipientUid !== context.recipientUid ||
      envelope.context.profileId !== context.profileId ||
      envelope.context.epoch !== context.epoch ||
      envelope.context.keyVersion !== context.keyVersion ||
      !envelope.ephemeralPublicKey || envelope.ephemeralPublicKey.kty !== "EC" ||
      envelope.ephemeralPublicKey.crv !== "P-256" ||
      typeof envelope.salt !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(envelope.salt) ||
      typeof envelope.iv !== "string" || !/^[A-Za-z0-9+/]{16}$/.test(envelope.iv) ||
      typeof envelope.ciphertext !== "string" || !/^[A-Za-z0-9+/]{64}$/.test(envelope.ciphertext)) {
    throw new Error("El sobre de clave no coincide con el destinatario, perfil o versión.");
  }
}
function assertSdk(sdk) {
  for (const method of ["doc", "getDoc", "setDoc", "updateDoc"]) {
    if (typeof sdk?.[method] !== "function") throw new TypeError("Falta la función Firestore " + method + "().");
  }
}
const snapshotData = snapshot => snapshot?.exists?.() ? snapshot.data() : null;

export function createFirestoreFamilyVaultRecipientAdapter({ db, authenticatedUid, sdk } = {}) {
  if (!db) throw new TypeError("Falta la instancia Firestore.");
  assertUid(authenticatedUid, "UID autenticado");
  assertSdk(sdk);

  const keyRef = (uid, keyId) => sdk.doc(db, "users", uid, "familyVaultRecipientKeys", keyId);
  const grantRef = (ownerUid, profileId, recipientUid) =>
    sdk.doc(db, "users", ownerUid, "familyVaultProfiles", profileId, "recipientGrants", recipientUid);

  return Object.freeze({
    async registerPublicKey({ keyId, publicKey } = {}) {
      assertKeyId(keyId); assertPublicKey(publicKey);
      const record = {
        recipientUid: authenticatedUid, keyId, algorithm: "ECDH-P256", version: 1,
        publicKey: { kty: "EC", crv: "P-256", x: publicKey.x, y: publicKey.y, ext: true, key_ops: [] },
        status: "active", createdAt: new Date()
      };
      await sdk.setDoc(keyRef(authenticatedUid, keyId), record);
      return Object.freeze({ recipientUid: authenticatedUid, keyId, algorithm: record.algorithm, version: 1 });
    },

    async getPublicKey({ recipientUid, keyId } = {}) {
      assertUid(recipientUid, "UID destinatario"); assertKeyId(keyId);
      const data = snapshotData(await sdk.getDoc(keyRef(recipientUid, keyId)));
      if (!data) return null;
      if (data.recipientUid !== recipientUid || data.keyId !== keyId ||
          data.algorithm !== "ECDH-P256" || data.version !== 1 || data.status !== "active") {
        throw new Error("El registro público de destinatario no es válido o está inactivo.");
      }
      assertPublicKey(data.publicKey);
      return Object.freeze({ recipientUid, keyId, publicKey: data.publicKey, algorithm: data.algorithm, version: 1 });
    },

    async getActiveRecipientMembership({ ownerUid, recipientUid, inviteId } = {}) {
      assertUid(ownerUid, "UID propietario"); assertUid(recipientUid, "UID destinatario");
      if (authenticatedUid !== ownerUid) throw new Error("Solo el propietario puede validar la membresía del destinatario.");
      if (ownerUid === recipientUid || typeof inviteId !== "string" || !inviteId.trim() || inviteId.length > 256) {
        throw new Error("La invitación o el destinatario no son válidos.");
      }
      const memberRef = sdk.doc(db, "groups", "niumioax-main", "members", recipientUid);
      const member = snapshotData(await sdk.getDoc(memberRef));
      if (!member || member.uid !== recipientUid || member.status !== "active" ||
          member.role !== "member" || member.inviteId !== inviteId) {
        throw new Error("El destinatario no tiene una membresía activa asociada a esa invitación exacta.");
      }
      return Object.freeze({ ownerUid, recipientUid, inviteId, status: "active", role: "member" });
    },

    async getCurrentEpoch({ ownerUid, profileId } = {}) {
      assertUid(ownerUid, "UID propietario"); assertProfileId(profileId);
      if (authenticatedUid !== ownerUid) throw new Error("Solo el propietario puede consultar el ancla de época para conceder acceso.");
      const anchorRef = sdk.doc(db, "users", ownerUid, "familyVaultProfiles", profileId, "epochAnchor", "current");
      const anchor = snapshotData(await sdk.getDoc(anchorRef));
      if (!anchor || anchor.status !== "active" || !Number.isSafeInteger(anchor.epoch) || anchor.epoch < 1) {
        throw new Error("El ancla de época del perfil no está activa o no es válida.");
      }
      const manifestRef = sdk.doc(db, "users", ownerUid, "familyVaultProfiles", profileId, "epochManifests", String(anchor.epoch));
      const manifest = snapshotData(await sdk.getDoc(manifestRef));
      if (!manifest || manifest.epoch !== anchor.epoch || !Number.isSafeInteger(manifest.keyVersion) || manifest.keyVersion < 1) {
        throw new Error("El manifiesto de época vigente no coincide con el ancla.");
      }
      return Object.freeze({ ownerUid, profileId, epoch: anchor.epoch, keyVersion: manifest.keyVersion });
    },

    async createGrant({ ownerUid, profileId, recipientUid, inviteId, keyId, epoch, keyVersion, envelope } = {}) {
      assertUid(ownerUid, "UID propietario"); assertUid(recipientUid, "UID destinatario");
      assertProfileId(profileId); assertKeyId(keyId);
      if (authenticatedUid !== ownerUid || ownerUid === recipientUid) throw new Error("Solo el propietario puede conceder acceso a otro UID.");
      if (typeof inviteId !== "string" || !inviteId.trim() || !Number.isSafeInteger(epoch) || epoch < 1 ||
          !Number.isSafeInteger(keyVersion) || keyVersion < 1) throw new Error("Los metadatos de la concesión no son válidos.");
      assertEnvelope(envelope, { ownerUid, recipientUid, profileId, epoch, keyVersion });
      const publicKey = await this.getPublicKey({ recipientUid, keyId });
      if (!publicKey) throw new Error("El destinatario todavía no ha registrado esa clave pública.");
      const record = {
        ownerUid, recipientUid, profileId, inviteId, keyId, epoch, keyVersion,
        status: "active", envelope, createdAt: new Date()
      };
      await sdk.setDoc(grantRef(ownerUid, profileId, recipientUid), record);
      return Object.freeze({ ownerUid, recipientUid, profileId, epoch, keyVersion, status: "active" });
    },

    async getGrant({ ownerUid, profileId } = {}) {
      assertUid(ownerUid, "UID propietario"); assertProfileId(profileId);
      const data = snapshotData(await sdk.getDoc(grantRef(ownerUid, profileId, authenticatedUid)));
      if (!data) return null;
      if (data.ownerUid !== ownerUid || data.profileId !== profileId ||
          data.recipientUid !== authenticatedUid || data.status !== "active") {
        throw new Error("La concesión no corresponde a esta cuenta o ya fue revocada.");
      }
      assertEnvelope(data.envelope, data);
      return Object.freeze(data);
    },

    async revokeGrant({ profileId, recipientUid } = {}) {
      assertProfileId(profileId); assertUid(recipientUid, "UID destinatario");
      if (recipientUid === authenticatedUid) throw new Error("El destinatario no puede revocar una concesión del propietario.");
      await sdk.updateDoc(grantRef(authenticatedUid, profileId, recipientUid), {
        status: "revoked", revokedBy: authenticatedUid, revokedAt: new Date()
      });
      return Object.freeze({ ownerUid: authenticatedUid, recipientUid, profileId, status: "revoked" });
    }
  });
}

export const FIRESTORE_FAMILY_VAULT_RECIPIENT_ADAPTER = Object.freeze({
  version: 1,
  publicKeyPath: "users/{recipientUid}/familyVaultRecipientKeys/{keyId}",
  grantPath: "users/{ownerUid}/familyVaultProfiles/{profileId}/recipientGrants/{recipientUid}",
  privateKeyUploaded: false,
  rawProfileKeyUploaded: false,
  listGrants: false,
  readsCurrentEpochBeforeGrant: true
});
