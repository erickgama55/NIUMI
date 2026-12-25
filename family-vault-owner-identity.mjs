/**
 * Canonical owner identity binding for Family Vault.
 *
 * The UID must be supplied by the caller from its current authenticated
 * Firebase Auth session. This module never reads account labels, email,
 * profile IDs, or cached application preferences as identity authority.
 */
const OWNER_UID = /^[A-Za-z0-9._:-]{1,128}$/;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function createFamilyVaultOwnerBinding(uid, claimedAt = new Date().toISOString()) {
  if (typeof uid !== "string" || !OWNER_UID.test(uid)) {
    throw new Error("UID autenticado del propietario inválido.");
  }
  if (typeof claimedAt !== "string" || !ISO_TIMESTAMP.test(claimedAt) ||
      !Number.isFinite(Date.parse(claimedAt)) || new Date(claimedAt).toISOString() !== claimedAt) {
    throw new Error("Fecha de claim del propietario inválida.");
  }
  return Object.freeze({
    version: 1,
    uid,
    claimedAt,
    method: "authenticated-owner-claim"
  });
}

export function assertFamilyVaultOwnerBinding(binding, authenticatedUid) {
  if (!binding || typeof binding !== "object" || Array.isArray(binding) ||
      binding.version !== 1 || typeof binding.uid !== "string" ||
      !OWNER_UID.test(binding.uid) || typeof binding.claimedAt !== "string" ||
      !ISO_TIMESTAMP.test(binding.claimedAt) || !Number.isFinite(Date.parse(binding.claimedAt)) || new Date(binding.claimedAt).toISOString() !== binding.claimedAt ||
      binding.method !== "authenticated-owner-claim") {
    throw new Error("El vínculo cifrado de identidad del propietario está dañado o no es compatible.");
  }
  if (typeof authenticatedUid !== "string" || !OWNER_UID.test(authenticatedUid) ||
      binding.uid !== authenticatedUid) {
    throw new Error("La cuenta autenticada no coincide con el propietario de esta bóveda. Acceso bloqueado.");
  }
  return binding;
}
