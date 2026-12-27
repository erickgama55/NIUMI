/**
 * Explicit, one-shot Family Vault recipient onboarding.
 *
 * This module never enables sync or schedules network work. It registers only
 * a public device key, issues recipient-bound encrypted profile-key grants,
 * and imports accepted grants through an application-owned persistence hook.
 */
import {
  createFamilyProfileKeyEnvelope,
  openFamilyProfileKeyEnvelope
} from "./family-profile-key-envelope.mjs";
import {
  exportFamilyProfileDataKeyMaterial,
  importFamilyProfileDataKeyMaterial
} from "./family-profile-crypto.mjs";

function assertRuntime(runtime, label) {
  if (!runtime || runtime.state !== "ready" || !runtime.familyVaultKey ||
      !Number.isSafeInteger(runtime.sessionGeneration)) {
    throw new Error(label + ": desbloquea Family Vault primero.");
  }
}
function assertUid(value, label) {
  if (typeof value !== "string" || !value.trim() || value.length > 128) {
    throw new Error(label + " inválido.");
  }
}
function assertProfileId(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new Error("Identificador de perfil inválido.");
  }
}
function assertKeyId(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(value)) {
    throw new Error("Identificador de dispositivo inválido.");
  }
}
function assertCurrent(runtime, generation) {
  if (runtime.state !== "ready" || runtime.sessionGeneration !== generation) {
    throw new Error("La sesión de Family Vault cambió durante el onboarding.");
  }
}

/** Creates a device identity once; an existing keyId is never silently replaced. */
export async function registerFamilyVaultRecipientDevice({
  runtime, recipientAdapter, recipientUid, keyId
} = {}) {
  assertRuntime(runtime, "Dispositivo destinatario");
  assertUid(recipientUid, "UID destinatario");
  assertKeyId(keyId);
  if (!recipientAdapter || typeof recipientAdapter.registerPublicKey !== "function") {
    throw new TypeError("Falta el adaptador autenticado de destinatario.");
  }
  const generation = runtime.sessionGeneration;
  const existing = await runtime.getRecipientKeyIdentity({ recipientUid, keyId });
  assertCurrent(runtime, generation);
  if (existing) throw new Error("Este dispositivo ya tiene una identidad; usa su clave existente o revócala explícitamente.");
  const identity = await runtime.createRecipientKeyIdentity({ recipientUid, keyId });
  assertCurrent(runtime, generation);
  try {
    const registered = await recipientAdapter.registerPublicKey({
      keyId, publicKey: identity.publicKey
    });
    assertCurrent(runtime, generation);
    return Object.freeze({ ...registered, registered: true });
  } catch (error) {
    // Roll back only the key created by this invocation; never delete an
    // identity that predated this attempt or a successfully registered key.
    if (runtime.state === "ready" && runtime.sessionGeneration === generation) {
      await runtime.removeRecipientKeyIdentity({ recipientUid, keyId });
    }
    throw error;
  }
}

/** Owner issues one grant for the currently unlocked profile and exact invite. */
export async function issueFamilyVaultRecipientGrant({
  runtime, ownerAdapter, ownerUid, recipientUid, profileId, inviteId,
  keyId, epoch, keyVersion
} = {}) {
  assertRuntime(runtime, "Dispositivo propietario");
  assertUid(ownerUid, "UID propietario");
  assertUid(recipientUid, "UID destinatario");
  assertProfileId(profileId);
  assertKeyId(keyId);
  if (ownerUid === recipientUid || typeof inviteId !== "string" || !inviteId.trim() ||
      !Number.isSafeInteger(epoch) || epoch < 1 ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1) {
    throw new Error("La invitación o los metadatos de la concesión no son válidos.");
  }
  if (runtime.activeProfileId !== profileId || !runtime.keyring ||
      typeof runtime.keyring.getKey !== "function" ||
      typeof runtime.keyring.getDescriptor !== "function") {
    throw new Error("Desbloquea exactamente el perfil que vas a compartir.");
  }
  if (!ownerAdapter || typeof ownerAdapter.getPublicKey !== "function" ||
      typeof ownerAdapter.createGrant !== "function") {
    throw new TypeError("Falta el adaptador autenticado del propietario.");
  }
  const generation = runtime.sessionGeneration;
  runtime.keyring.getKey(profileId); // Requires this profile to be unlocked.
  const descriptor = runtime.keyring.getDescriptor(profileId);
  if (!descriptor || descriptor.profileId !== profileId) {
    throw new Error("No existe un descriptor de clave válido para el perfil.");
  }
  const publicRecord = await ownerAdapter.getPublicKey({ recipientUid, keyId });
  assertCurrent(runtime, generation);
  if (!publicRecord || publicRecord.recipientUid !== recipientUid ||
      publicRecord.keyId !== keyId || publicRecord.algorithm !== "ECDH-P256" ||
      publicRecord.version !== 1 || !publicRecord.publicKey) {
    throw new Error("El destinatario no tiene una clave pública activa y verificada.");
  }
  const rawProfileKey = await exportFamilyProfileDataKeyMaterial(
    profileId, descriptor, runtime.familyVaultKey
  );
  assertCurrent(runtime, generation);
  const context = { ownerUid, recipientUid, profileId, epoch, keyVersion };
  const envelope = await createFamilyProfileKeyEnvelope({
    rawProfileKey, recipientPublicKey: publicRecord.publicKey, context
  });
  assertCurrent(runtime, generation);
  const result = await ownerAdapter.createGrant({
    ownerUid, profileId, recipientUid, inviteId, keyId, epoch, keyVersion, envelope
  });
  assertCurrent(runtime, generation);
  if (result?.status !== "active" || result.ownerUid !== ownerUid ||
      result.recipientUid !== recipientUid || result.profileId !== profileId ||
      result.epoch !== epoch || result.keyVersion !== keyVersion) {
    throw new Error("Firestore no confirmó la concesión esperada.");
  }
  return Object.freeze({ ownerUid, recipientUid, profileId, inviteId, keyId,
    epoch, keyVersion, status: "active" });
}

/**
 * Recipient opens a grant only for the authenticated UID, exact invitation,
 * profile, key identity and current local session. The caller must persist the
 * returned non-extractable key/descriptor through installProfileKey.
 */
export async function acceptFamilyVaultRecipientGrant({
  runtime, recipientAdapter, ownerUid, recipientUid, profileId, inviteId,
  keyId, installProfileKey
} = {}) {
  assertRuntime(runtime, "Dispositivo destinatario");
  assertUid(ownerUid, "UID propietario");
  assertUid(recipientUid, "UID destinatario");
  assertProfileId(profileId);
  assertKeyId(keyId);
  if (ownerUid === recipientUid || typeof inviteId !== "string" || !inviteId.trim() ||
      typeof installProfileKey !== "function") {
    throw new Error("La aceptación requiere una invitación exacta y un instalador local.");
  }
  if (!recipientAdapter || typeof recipientAdapter.getGrant !== "function") {
    throw new TypeError("Falta el adaptador autenticado del destinatario.");
  }
  const generation = runtime.sessionGeneration;
  const identity = await runtime.getRecipientKeyIdentity({ recipientUid, keyId });
  assertCurrent(runtime, generation);
  if (!identity || identity.recipientUid !== recipientUid || identity.keyId !== keyId ||
      !identity.privateKey || identity.privateKey.extractable !== false) {
    throw new Error("No existe la clave privada local no exportable de este dispositivo.");
  }
  const grant = await recipientAdapter.getGrant({ ownerUid, profileId });
  assertCurrent(runtime, generation);
  if (!grant || grant.ownerUid !== ownerUid || grant.recipientUid !== recipientUid ||
      grant.profileId !== profileId || grant.inviteId !== inviteId ||
      grant.keyId !== keyId || grant.status !== "active" ||
      !Number.isSafeInteger(grant.epoch) || grant.epoch < 1 ||
      !Number.isSafeInteger(grant.keyVersion) || grant.keyVersion < 1) {
    throw new Error("La concesión no coincide con la invitación o el dispositivo autenticado.");
  }
  const expectedContext = {
    ownerUid, recipientUid, profileId, epoch: grant.epoch, keyVersion: grant.keyVersion
  };
  const encodedKey = await openFamilyProfileKeyEnvelope({
    envelope: grant.envelope, recipientPrivateKey: identity.privateKey, expectedContext
  });
  assertCurrent(runtime, generation);
  const imported = await importFamilyProfileDataKeyMaterial(
    profileId, encodedKey, runtime.familyVaultKey
  );
  assertCurrent(runtime, generation);
  await installProfileKey(Object.freeze({
    ownerUid, recipientUid, profileId, inviteId, keyId, status: "active",
    epoch: grant.epoch, keyVersion: grant.keyVersion,
    descriptor: imported.descriptor, key: imported.key
  }));
  assertCurrent(runtime, generation);
  return Object.freeze({
    ownerUid, recipientUid, profileId, inviteId, keyId,
    epoch: grant.epoch, keyVersion: grant.keyVersion, installed: true
  });
}

export const FAMILY_VAULT_RECIPIENT_ONBOARDING = Object.freeze({
  version: 1,
  appInvitationRequired: true,
  exactRecipientUidRequired: true,
  exactInviteIdRequired: true,
  recipientPrivateKeyUploaded: false,
  rawProfileKeyUploaded: false,
  automaticSyncEnabled: false,
  productionSyncEnabled: false
});
