/**
 * NIÚMI family-vault encrypted transport coordinator (DISABLED by default).
 *
 * This is the concrete wiring between the already-existing pieces:
 *   FamilyVaultRuntime.base (profile-encrypted outbox rows)
 *     -> createFamilyVaultSyncLocalAdapter (IndexedDB inbox + cursor)
 *     -> syncFamilyVaultOnce (opaque envelopes, immutable create-if-absent)
 *     -> createFirestoreFamilyVaultRemoteAdapter (users/{uid}/
 *        familyVaultProfiles/{profileId}/operations/{documentId})
 *
 * It is deliberately NOT imported by app.js and `enabled` defaults to false:
 * with the flag off, syncOnce() returns without touching the runtime, the
 * Firestore SDK or the network. Nothing here activates production sync.
 *
 * Transport only: downloaded packets land in the local inbox. The separate
 * applyFamilyVaultInbox() stage now authenticates a complete pending batch
 * and commits each domain mutation with its terminal inbox status and causal
 * frontier atomically. It is covered by two-device, conflict and interruption
 * recovery tests, but this coordinator deliberately does NOT invoke it.
 * app.js still does not import this coordinator; no production sync is active.
 * Keep that boundary until app integration and Firestore rules deployment are
 * explicitly reviewed; see docs/FAMILY-VAULT-ROTATION-BACKUP-TRANSPORT.md.
 */
import { createFamilyVaultSyncLocalAdapter } from "./family-vault-sync-local-adapter.mjs";
import { createFirestoreFamilyVaultRemoteAdapter } from "./firestore-family-vault-remote-adapter.mjs";
import { syncFamilyVaultOnce } from "./family-vault-sync-engine.mjs";

export const FAMILY_VAULT_SYNC_COORDINATOR = Object.freeze({
  version: 1,
  enabled: false,
  appIntegrationEnabled: false,
  domainApplyIncluded: false,
  transport: "opaque-encrypted-outbox",
  productionSyncActivated: false
});

/**
 * runtime: an unlocked FamilyVaultRuntime (state "ready", activeProfileId,
 *          base, db). Only the active profile is ever synced.
 * firestoreDb / uid / sdk: injected Firebase modular Firestore pieces. The
 *          SDK must provide collection, doc, runTransaction, query, orderBy,
 *          startAfter, limit, getDocs, getDoc and documentId (app.js does not
 *          destructure all of these yet, which is part of the remaining
 *          app-integration work).
 */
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
        // Fail closed and side-effect free: no runtime, SDK or network use.
        return Object.freeze({
          status: "disabled",
          uploaded: 0,
          downloaded: 0,
          applied: 0,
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
      const anchor = await remote.readEpochAnchor(profileId);
      if (runtime.state !== "ready" || runtime.activeProfileId !== profileId) {
        throw new Error("El perfil activo cambió durante la lectura del ancla de época.");
      }
      const result = await syncFamilyVaultOnce({ profileId, local, remote, limit, epoch: anchor.epoch });
      if (runtime.state !== "ready" || runtime.activeProfileId !== profileId) {
        throw new Error("El perfil activo cambió durante la sincronización.");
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
