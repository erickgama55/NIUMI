/**
 * Fail-closed policy for legacy Firestore synchronization.
 * Family-vault payloads must never pass through the plaintext transport.
 */
export function assertFamilyVaultLegacyCloudSyncAllowed(operation = "sincronización", vaultConfigured = false) {
  if (vaultConfigured) {
    throw new Error(`Se bloqueó ${operation}: la bóveda está configurada y Firestore aún no usa cifrado de extremo a extremo.`);
  }
  return true;
}
