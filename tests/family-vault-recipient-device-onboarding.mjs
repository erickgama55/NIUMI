import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { indexedDB } from "fake-indexeddb";
globalThis.crypto ||= webcrypto;

import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey, exportFamilyProfileDataKeyMaterial } from "../family-profile-crypto.mjs";
import { createFamilyProfileKeyEnvelope } from "../family-profile-key-envelope.mjs";
import { createFamilyVaultRecipientDeviceOnboarding } from "../family-vault-recipient-device-onboarding.mjs";

function openDb(name) {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => request.result.createObjectStore("vaultMeta", { keyPath: "id" });
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const ownerUid = "facade-owner";
const recipientUid = "facade-recipient";
const profileId = "family-profile";
const inviteId = "facade-invite-exact";
const keyId = "facade-device-0001";
const ownerVault = await createVault("facade owner vault passphrase");
const recipientVault = await createVault("facade recipient local vault passphrase");
const profile = await createFamilyProfileDataKey(profileId, ownerVault.key);
const db = await openDb("niumi-recipient-facade-" + crypto.randomUUID());
let publicKey = null;
const rawProfileKey = await exportFamilyProfileDataKeyMaterial(profileId, profile.descriptor, ownerVault.key);
const adapter = {
  async registerPublicKey(input) {
    publicKey = structuredClone(input.publicKey);
    return { recipientUid, keyId: input.keyId, algorithm: "ECDH-P256", version: 1 };
  },
  async getGrant() {
    return {
      ownerUid, recipientUid, profileId, inviteId, keyId,
      epoch: 1, keyVersion: 1, status: "active",
      envelope: await createFamilyProfileKeyEnvelope({
        rawProfileKey, recipientPublicKey: publicKey,
        context: { ownerUid, recipientUid, profileId, epoch: 1, keyVersion: 1 }
      })
    };
  }
};
const onboarding = createFamilyVaultRecipientDeviceOnboarding({
  db, recipientUid, familyVaultKey: recipientVault.key, recipientAdapter: adapter
});
assert.equal(onboarding.context.state, "ready");
assert.equal((await onboarding.registerDevice({ keyId })).registered, true);
assert.equal((await onboarding.acceptGrant({ ownerUid, profileId, inviteId, keyId })).installed, true);
const grants = await onboarding.listInstalledGrants();
assert.equal(grants.length, 1);
assert.equal(grants[0].ownerUid, ownerUid);
assert.equal(grants[0].profileId, profileId);
assert.equal((await onboarding.unlockSharedProfile({ ownerUid, profileId })).key.type, "secret");
onboarding.lock();
await assert.rejects(() => onboarding.listInstalledGrants(), /Desbloquea/);
await assert.rejects(() => onboarding.unlockSharedProfile({ ownerUid, profileId }), /Desbloquea/);
db.close();
console.log("NIÚMI recipient onboarding facade: exact invite, local wrapped grant, unlock and lock PASS");
