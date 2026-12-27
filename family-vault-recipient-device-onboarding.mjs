/**
 * Recipient-side onboarding facade for a fresh NIÚMI device.
 *
 * Composes local non-exportable ECDH identity, authenticated public-key
 * registration, exact invitation grant acceptance, durable local wrapped
 * descriptor storage, and recipient-local encrypted shared-profile access.
 * It does not activate synchronization.
 */
import { FamilyVaultRecipientDeviceContext } from "./family-vault-recipient-device-context.mjs";
import {
  registerFamilyVaultRecipientDevice,
  acceptFamilyVaultRecipientGrant
} from "./family-vault-recipient-onboarding.mjs";
import { createIndexedDbFamilySharedProfileGrantStore } from "./family-vault-shared-profile-grant-store.mjs";
import { createFamilyVaultRecipientSharedProfileStorage } from "./family-vault-recipient-shared-profile-storage.mjs";\nimport { createFamilyVaultRecipientSyncCoordinator } from "./family-vault-recipient-sync-coordinator.mjs";

function assertAdapter(adapter) {
  if (!adapter || typeof adapter.registerPublicKey !== "function" ||
      typeof adapter.getGrant !== "function") {
    throw new TypeError("Se requiere el adaptador autenticado de Family Vault destinatario.");
  }
}

export function createFamilyVaultRecipientDeviceOnboarding({
  db, recipientUid, familyVaultKey, recipientAdapter
} = {}) {
  assertAdapter(recipientAdapter);
  const context = new FamilyVaultRecipientDeviceContext({ db, recipientUid, familyVaultKey });
  const grantStore = createIndexedDbFamilySharedProfileGrantStore(db, {
    recipientUid, familyVaultKey
  });

  return Object.freeze({
    context,
    async registerDevice({ keyId } = {}) {
      return registerFamilyVaultRecipientDevice({
        runtime: context, recipientAdapter, recipientUid, keyId
      });
    },
    async acceptGrant({ ownerUid, profileId, inviteId, keyId } = {}) {
      return acceptFamilyVaultRecipientGrant({
        runtime: context, recipientAdapter, ownerUid, recipientUid,
        profileId, inviteId, keyId,
        installProfileKey: grant => grantStore.installProfileKey(grant)
      });
    },
    async listInstalledGrants() {
      if (context.state !== "ready") throw new Error("Desbloquea la bóveda local destinataria.");
      return grantStore.list();
    },
    async unlockSharedProfile({ ownerUid, profileId } = {}) {
      if (context.state !== "ready") throw new Error("Desbloquea la bóveda local destinataria.");
      return grantStore.unlock({ ownerUid, profileId });
    },
    async openSharedProfileStorage({ ownerUid, profileId } = {}) {
      if (context.state !== "ready") throw new Error("Desbloquea la bóveda local destinataria.");
      const unlocked = await grantStore.unlock({ ownerUid, profileId });
      if (context.state !== "ready") throw new Error("La sesión destinataria se bloqueó durante la apertura del perfil.");
      const generation = context.sessionGeneration;
      const storage = createFamilyVaultRecipientSharedProfileStorage({
        db, recipientUid, ownerUid, profileId, profileKey: unlocked.key,
        isSessionReady: () => context.state === "ready" && context.sessionGeneration === generation
      });
      return Object.freeze({ ownerUid, recipientUid, profileId, epoch: unlocked.epoch,
        keyVersion: unlocked.keyVersion, storage });
    },
    createSharedProfileSync({storage,firestoreDb,sdk,limit=50,enabled=false}={}) {\n      if(context.state!=="ready") throw new Error("Desbloquea la bóveda local destinataria antes de sincronizar.");\n      return createFamilyVaultRecipientSyncCoordinator({enabled,storage,recipientUid,ownerUid:storage?.ownerUid,firestoreDb,sdk,limit});\n    },\n    lock() { context.lock(); }
  });
}

export const FAMILY_VAULT_RECIPIENT_DEVICE_ONBOARDING = Object.freeze({
  version: 2,
  composesLocalDeviceIdentity: true,
  bindsExactInviteAndRecipient: true,
  persistsWrappedDescriptorOnly: true,
  recipientSharedProfileStorageAvailable: true,
  automaticSyncEnabled: false,
  productionSyncEnabled: false
});
