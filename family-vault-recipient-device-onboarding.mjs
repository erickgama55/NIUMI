/**
 * Recipient-side onboarding facade for a fresh NIÚMI device.
 *
 * Composes local non-exportable ECDH identity, authenticated public-key
 * registration, exact invitation grant acceptance, and durable local wrapped
 * descriptor storage. It does not activate shared-data routing or sync.
 */
import { FamilyVaultRecipientDeviceContext } from "./family-vault-recipient-device-context.mjs";
import {
  registerFamilyVaultRecipientDevice,
  acceptFamilyVaultRecipientGrant
} from "./family-vault-recipient-onboarding.mjs";
import { createIndexedDbFamilySharedProfileGrantStore } from "./family-vault-shared-profile-grant-store.mjs";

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
    lock() { context.lock(); }
  });
}

export const FAMILY_VAULT_RECIPIENT_DEVICE_ONBOARDING = Object.freeze({
  version: 1,
  composesLocalDeviceIdentity: true,
  bindsExactInviteAndRecipient: true,
  persistsWrappedDescriptorOnly: true,
  sharedDataRoutingEnabled: false,
  automaticSyncEnabled: false,
  productionSyncEnabled: false
});
