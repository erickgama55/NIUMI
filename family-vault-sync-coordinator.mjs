/**
 * NIÚMI family-vault encrypted transport coordinator (DISABLED by default).
 *
 * Remote epoch history is authenticated before any operation transport. A
 * missing, stale, ahead, forked or unauthenticated remote authority blocks
 * sync; this coordinator never publishes or reconciles epochs automatically.
 * Downloaded packets remain unapplied until the separate domain-apply stage
 * and production rules deployment are explicitly approved.
 */
import { createFamilyVaultSyncLocalAdapter } from "./family-vault-sync-local-adapter.mjs";
import { createFirestoreFamilyVaultRemoteAdapter } from "./firestore-family-vault-remote-adapter.mjs";
import { verifyFamilyVaultRemoteEpochHistory } from "./family-vault-epoch-remote-history.mjs";
import { syncFamilyVaultOnce } from "./family-vault-sync-engine.mjs";

export const FAMILY_VAULT_SYNC_COORDINATOR = Object.freeze({
  version: 2,
  enabled: false,
  appIntegrationEnabled: false,
  domainApplyIncluded: false,
  remoteEpochHistoryRequired: true,
  automaticEpochPublication: false,
  transport: "opaque-encrypted-outbox",
  productionSyncActivated: false
});

function assertSameAuthenticatedEpoch(localEpoch, remoteState, history) {
  const remoteFingerprint = remoteState?.head?.manifestFingerprint;
  if (!history?.verified || !remoteFingerprint ||
      history.currentEpochId !== localEpoch.manifest.epochId ||
      history.currentEpochSequence !== localEpoch.manifest.epochSequence ||
      remoteFingerprint !== localEpoch.fingerprint) {
    throw new Error("La autoridad remota no coincide exactamente con la época local autenticada; se requiere reconciliación explícita antes de sincronizar.");
  }
  if (remoteState.manifest?.vaultId !== localEpoch.manifest.vaultId ||
      remoteState.manifest?.epochId !== localEpoch.manifest.epochId ||
      remoteState.manifest?.epochSequence !== localEpoch.manifest.epochSequence) {
    throw new Error("La identidad o secuencia del manifiesto remoto cambió durante la verificación.");
  }
}

export function createFamilyVaultSyncCoordinator({
  enabled = false,
  runtime = null,
  firestoreDb = null,
  uid = null,
  sdk = null,
  limit = 50
} = {}) {
  const isEnabled = enabled === true;
  return Object.freeze({
    enabled: isEnabled,
    async syncOnce() {
      if (!isEnabled) {
        return Object.freeze({
          status: "disabled", uploaded: 0, downloaded: 0, applied: 0,
          productionSyncActivated: false
        });
      }
      if (!runtime || runtime.state !== "ready" || !runtime.activeProfileId ||
          !runtime.base || !runtime.db) {
        throw new Error("La bóveda familiar debe estar desbloqueada para sincronizar.");
      }
      const profileId = runtime.activeProfileId;
      const local = createFamilyVaultSyncLocalAdapter({ base: runtime.base, db: runtime.db });
      const remote = createFirestoreFamilyVaultRemoteAdapter({ db: firestoreDb, uid, sdk });
      if (typeof runtime.getAuthenticatedEpochForSync !== "function") {
        throw new Error("El runtime no expone una época autenticada; sincronización bloqueada.");
      }
      if (!runtime.epochKeyMaterial || !runtime.vaultId) {
        throw new Error("Falta la capacidad criptográfica local para autenticar la historia remota.");
      }

      // Re-authenticate local state, then authenticate the complete remote
      // predecessor chain before listPage/createIfAbsent can touch operations.
      const activeEpoch = await runtime.getAuthenticatedEpochForSync();
      if (!activeEpoch?.manifest?.epochId || !activeEpoch?.fingerprint) {
        throw new Error("No se pudo autenticar la época local; sincronización bloqueada.");
      }
      const remoteState = await remote.readEpochState();
      if (!remoteState) {
        throw new Error("No existe autoridad de época remota. La publicación inicial requiere un flujo explícito; sincronización bloqueada.");
      }
      const history = await verifyFamilyVaultRemoteEpochHistory({
        remote, epochState: remoteState,
        epochKeyMaterial: runtime.epochKeyMaterial,
        expectedVaultId: runtime.vaultId
      });
      assertSameAuthenticatedEpoch(activeEpoch, remoteState, history);

      // Re-check the local authority after network history verification so a
      // concurrent restore/profile change cannot authorize a stale snapshot.
      const confirmedBeforeTransport = await runtime.getAuthenticatedEpochForSync();
      if (confirmedBeforeTransport.fingerprint !== activeEpoch.fingerprint ||
          runtime.state !== "ready" || runtime.activeProfileId !== profileId) {
        throw new Error("El perfil o la época local cambió durante la verificación remota; sincronización bloqueada.");
      }

      const result = await syncFamilyVaultOnce({ profileId, local, remote, limit, activeEpoch });
      if (runtime.state !== "ready" || runtime.activeProfileId !== profileId) {
        throw new Error("El perfil activo cambió durante la sincronización.");
      }
      const confirmedEpoch = await runtime.getAuthenticatedEpochForSync();
      if (confirmedEpoch.fingerprint !== activeEpoch.fingerprint) {
        throw new Error("La época cambió durante la sincronización; los datos recibidos no se aplicarán.");
      }
      return Object.freeze({
        ...result,
        status: "transported-not-applied",
        applied: 0,
        productionSyncActivated: false
      });
    }
  });
}
