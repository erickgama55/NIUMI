/**
 * One-pass Family Vault sync session: opaque transport followed by authenticated
 * inbox application. This module is opt-in and side-effect free while disabled.
 *
 * It deliberately does not schedule work, subscribe to connectivity, initialize
 * Firebase, or change production state. The application owns those decisions.
 */
import { applyFamilyVaultInbox } from "./family-vault-inbox-apply.mjs";

export const FAMILY_VAULT_SYNC_SESSION = Object.freeze({
  version: 1,
  enabled: false,
  transportBeforeApply: true,
  applyRequiresAuthenticatedBatch: true,
  schedulesAutomatically: false,
  productionSyncActivated: false
});

export function createFamilyVaultSyncSession({ enabled = false, coordinator = null,
  runtime = null, limit = 50 } = {}) {
  const isEnabled = enabled === true;
  if (isEnabled && (!coordinator || typeof coordinator.syncOnce !== "function")) {
    throw new TypeError("La sesión Family Vault requiere un coordinador de transporte válido.");
  }
  return Object.freeze({
    enabled: isEnabled,
    async syncOnce() {
      if (!isEnabled) {
        return Object.freeze({ status: "disabled", uploaded: 0, downloaded: 0,
          applied: 0, ignored: 0, conflicts: 0, productionSyncActivated: false });
      }
      if (!runtime || runtime.state !== "ready" ||
          typeof runtime.activeProfileId !== "string" ||
          !Number.isSafeInteger(runtime.sessionGeneration)) {
        throw new Error("Desbloquea un perfil de Family Vault antes de iniciar la sesión de sincronización.");
      }
      const profileId = runtime.activeProfileId;
      const generation = runtime.sessionGeneration;
      const assertSession = () => {
        if (runtime.state !== "ready" || runtime.activeProfileId !== profileId ||
            runtime.sessionGeneration !== generation) {
          throw new Error("La sesión o el perfil activo cambió entre el transporte y la aplicación del inbox.");
        }
      };
      const transported = await coordinator.syncOnce();
      assertSession();
      if (transported?.status === "disabled") {
        return Object.freeze({ ...transported, applied: 0, ignored: 0, conflicts: 0 });
      }
      if (transported?.status !== "transported-not-applied") {
        throw new Error("El coordinador no confirmó un transporte Family Vault aplicable.");
      }
      const applied = await applyFamilyVaultInbox({ runtime, limit });
      assertSession();
      if (applied.profileId !== profileId) {
        throw new Error("El inbox aplicado no pertenece al perfil que inició la sesión.");
      }
      return Object.freeze({
        ...transported,
        status: "transported-and-applied",
        applied: applied.applied,
        ignored: applied.ignored,
        conflicts: applied.conflicts,
        authenticated: applied.authenticated,
        processed: applied.processed,
        productionSyncActivated: false
      });
    }
  });
}
