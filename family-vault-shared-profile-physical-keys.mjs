/**
 * Deterministic physical-key helpers for the staged owner-scoped Family Vault
 * namespace migration. These helpers do not change live IndexedDB routing.
 */
const UID = /^[A-Za-z0-9._:-]{1,128}$/;
const PROFILE = /^[A-Za-z0-9_-]{1,128}$/;
const STORES = new Set(["records", "preferences", "outbox", "fito"]);
function assertIdentity(ownerUid, profileId, store, logicalId) {
  if (typeof ownerUid !== "string" || !UID.test(ownerUid)) throw new Error("UID propietario inválido.");
  if (typeof profileId !== "string" || !PROFILE.test(profileId)) throw new Error("Perfil compartido inválido.");
  if (!STORES.has(store)) throw new Error("Almacén compartido no permitido.");
  if (typeof logicalId !== "string" || !logicalId.trim() || logicalId.length > 512) throw new Error("Identificador lógico inválido.");
}
const enc = value => encodeURIComponent(value);
export function familySharedProfilePhysicalKey(ownerUid, profileId, store, logicalId) {
  assertIdentity(ownerUid, profileId, store, logicalId);
  return `family-shared:v1:${store}:${enc(ownerUid)}:${profileId}:${enc(logicalId)}`;
}
export async function familySharedProfileOutboxKey(ownerUid, profileId, operationId) {
  assertIdentity(ownerUid, profileId, "outbox", operationId);
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto seguro no está disponible.");
  const bytes = new TextEncoder().encode(`niumi-family-shared-outbox/v1/${ownerUid}/${profileId}/${operationId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "family-shared-outbox:v1:" + Array.from(digest, value => value.toString(16).padStart(2, "0")).join("");
}
export const FAMILY_SHARED_PROFILE_PHYSICAL_KEYS = Object.freeze({
  version: 1,
  ownerScoped: true,
  deterministic: true,
  liveIndexedDbRoutingActivated: false
});
