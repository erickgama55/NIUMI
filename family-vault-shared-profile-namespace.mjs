/**
 * Owner-scoped cryptographic context for shared Family Vault profile data.
 *
 * Existing per-profile envelopes bind profile/store/record but not the
 * profile owner. This boundary adds the authenticated owner UID to the
 * record context before encryption/decryption, preventing identical profile
 * and record IDs from being interchangeable across owners.
 *
 * This is a tested crypto boundary only; it does not activate application
 * routing, IndexedDB namespace migration, or production synchronization.
 */
import {
  encryptFamilyProfileValue,
  decryptFamilyProfileValue
} from "./family-profile-crypto.mjs";

const UID = /^[A-Za-z0-9._:-]{1,128}$/;
const PROFILE = /^[A-Za-z0-9_-]{1,128}$/;
const STORES = new Set(["records", "preferences", "outbox", "inbox", "clocks", "cursors", "tombstones"]);

function assertIdentity(ownerUid, profileId, store, recordId) {
  if (typeof ownerUid !== "string" || !UID.test(ownerUid)) throw new Error("UID propietario inválido.");
  if (typeof profileId !== "string" || !PROFILE.test(profileId)) throw new Error("Perfil compartido inválido.");
  if (!STORES.has(store)) throw new Error("Almacén compartido no permitido.");
  if (typeof recordId !== "string" || !recordId.trim() || recordId.length > 512) {
    throw new Error("Identificador de dato compartido inválido.");
  }
}

function scopedRecordId(ownerUid, recordId) {
  return "owner:" + encodeURIComponent(ownerUid) + "/record:" + encodeURIComponent(recordId);
}

export async function encryptFamilySharedProfileValue(
  ownerUid, profileId, store, recordId, value, profileKey
) {
  assertIdentity(ownerUid, profileId, store, recordId);
  const packet = await encryptFamilyProfileValue(
    profileId, store, scopedRecordId(ownerUid, recordId), value, profileKey
  );
  return Object.freeze({
    application: "NIUMI-FAMILY-SHARED-DATA",
    version: 1,
    ownerUid,
    profileId,
    store,
    recordId,
    packet
  });
}

export async function decryptFamilySharedProfileValue(
  ownerUid, profileId, store, recordId, sharedPacket, profileKey
) {
  assertIdentity(ownerUid, profileId, store, recordId);
  if (!sharedPacket || sharedPacket.application !== "NIUMI-FAMILY-SHARED-DATA" ||
      sharedPacket.version !== 1 || sharedPacket.ownerUid !== ownerUid ||
      sharedPacket.profileId !== profileId || sharedPacket.store !== store ||
      sharedPacket.recordId !== recordId || !sharedPacket.packet) {
    throw new Error("El dato compartido no pertenece al propietario, perfil o almacén autenticado.");
  }
  return decryptFamilyProfileValue(
    profileId, store, scopedRecordId(ownerUid, recordId), sharedPacket.packet, profileKey
  );
}

export const FAMILY_SHARED_PROFILE_NAMESPACE_CRYPTO = Object.freeze({
  version: 1,
  ownerUidAuthenticated: true,
  profileIdAuthenticated: true,
  storeAndRecordAuthenticated: true,
  applicationRoutingActivated: false,
  indexedDbMigrationActivated: false,
  productionSyncActivated: false
});
