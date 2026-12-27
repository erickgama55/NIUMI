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
 * app.js imports this coordinator through the guarded Family Vault sync
 * entrypoint. The production feature flag remains false; with the flag off,
 * syncOnce() returns without touching the runtime, Firestore SDK or network.
 * Importing the module does not activate production sync.
 *
 * Transport only: downloaded packets land in the local inbox. The separate
 * applyFamilyVaultInbox() stage now authenticates a complete pending batch
 * and commits each domain mutation with its terminal inbox status and causal
 * frontier atomically. It is covered by two-device, conflict and interruption
 * recovery tests, but this coordinator deliberately does NOT invoke it.
 * The application invokes this session only through its authenticated,
 * owner-identity-checked sync entrypoint. Production sync remains gated until
 * the complete deployment and physical-device validation are reviewed; see
 * docs/FAMILY-VAULT-ROTATION-BACKUP-TRANSPORT.md.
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
      if(typeof runtime.assertOwnerIdentity!=="function") {
        throw new Error("La sincronización requiere la verificación canónica de identidad del propietario.");
      }
      await runtime.assertOwnerIdentity(uid);
      const profileId = runtime.activeProfileId;
      const sessionGeneration = runtime.sessionGeneration;
      const assertSession = () => {
        if (runtime.state !== "ready" || runtime.activeProfileId !== profileId ||
            (Number.isSafeInteger(sessionGeneration) && runtime.sessionGeneration !== sessionGeneration)) {
          throw new Error("La sesión o el perfil activo cambió durante la sincronización.");
        }
      };
      const rawLocal = createFamilyVaultSyncLocalAdapter({ base: runtime.base, db: runtime.db });
      // Guard every local boundary, not just the end of the network pass. If
      // the user locks or switches profile while Firestore is in flight, an
      // upload may already exist remotely (immutable/idempotent), but its
      // local acknowledgement must not be committed and a downloaded page
      // must not advance the old profile cursor after the session changed.
      const local = Object.freeze({
        async listPending(...args) {
          assertSession();
          const result = await rawLocal.listPending(...args);
          assertSession();
          return result;
        },
        async markUploaded(...args) {
          assertSession();
          const result = await rawLocal.markUploaded(...args);
          assertSession();
          return result;
        },
        async getCursor(...args) {
          assertSession();
          const result = await rawLocal.getCursor(...args);
          assertSession();
          return result;
        },
        async acceptInboxAndCursor(...args) {
          assertSession();
          const result = await rawLocal.acceptInboxAndCursor(...args);
          assertSession();
          return result;
        }
      });
      const remote = createFirestoreFamilyVaultRemoteAdapter({ db: firestoreDb, uid, sdk });
      const anchor = await remote.readEpochAnchor(profileId);
      assertSession();
      const result = await syncFamilyVaultOnce({ profileId, local, remote, limit, epoch: anchor.epoch });
      assertSession();
      return Object.freeze({
        ...result,
        status: "transported-not-applied",
        applied: 0,
        productionSyncActivated: false
      });
    }
  });
}
