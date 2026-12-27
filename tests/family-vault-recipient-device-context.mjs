import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { indexedDB } from "fake-indexeddb";
globalThis.crypto ||= webcrypto;

import { createVault } from "../vault-crypto.mjs";
import {
  createFamilyProfileDataKey, exportFamilyProfileDataKeyMaterial,
  encryptFamilyProfileValue, decryptFamilyProfileValue
} from "../family-profile-crypto.mjs";
import { createFamilyProfileKeyEnvelope } from "../family-profile-key-envelope.mjs";
import {
  registerFamilyVaultRecipientDevice, acceptFamilyVaultRecipientGrant
} from "../family-vault-recipient-onboarding.mjs";
import { createIndexedDbFamilySharedProfileGrantStore } from "../family-vault-shared-profile-grant-store.mjs";
import { FamilyVaultRecipientDeviceContext } from "../family-vault-recipient-device-context.mjs";

function openDb(name) {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => request.result.createObjectStore("vaultMeta", { keyPath: "id" });
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const ownerUid = "fresh-install-owner";
const recipientUid = "fresh-install-recipient";
const profileId = "paty-profile";
const inviteId = "accepted-invite-fresh";
const keyId = "recipient-device-fresh-01";
const ownerVault = await createVault("owner fresh install passphrase");
const recipientVault = await createVault("recipient local vault passphrase");
const profile = await createFamilyProfileDataKey(profileId, ownerVault.key);
const db = await openDb("niumi-recipient-fresh-" + crypto.randomUUID());
const context = new FamilyVaultRecipientDeviceContext({
  db, recipientUid, familyVaultKey: recipientVault.key
});
assert.equal(context.state, "ready");
assert.equal(context.familyVaultKey, recipientVault.key);

let publicKeyRecord = null;
let grantRecord = null;
const recipientAdapter = {
  async registerPublicKey({ keyId: id, publicKey }) {
    publicKeyRecord = { recipientUid, keyId: id, publicKey, algorithm: "ECDH-P256", version: 1 };
    return { recipientUid, keyId: id, algorithm: "ECDH-P256", version: 1 };
  },
  async getGrant() { return grantRecord && structuredClone(grantRecord); }
};
const registered = await registerFamilyVaultRecipientDevice({
  runtime: context, recipientAdapter, recipientUid, keyId
});
assert.equal(registered.registered, true);
assert.equal(publicKeyRecord.recipientUid, recipientUid);
assert.equal((await context.getRecipientKeyIdentity({ recipientUid, keyId })).privateKey.extractable, false);

const rawProfileKey = await exportFamilyProfileDataKeyMaterial(profileId, profile.descriptor, ownerVault.key);
const envelope = await createFamilyProfileKeyEnvelope({
  rawProfileKey, recipientPublicKey: publicKeyRecord.publicKey,
  context: { ownerUid, recipientUid, profileId, epoch: 1, keyVersion: 1 }
});
grantRecord = {
  ownerUid, recipientUid, profileId, inviteId, keyId,
  epoch: 1, keyVersion: 1, status: "active", envelope
};
const grantStore = createIndexedDbFamilySharedProfileGrantStore(db, {
  recipientUid, familyVaultKey: recipientVault.key
});
const accepted = await acceptFamilyVaultRecipientGrant({
  runtime: context, recipientAdapter, ownerUid, recipientUid, profileId, inviteId, keyId,
  installProfileKey: grant => grantStore.installProfileKey(grant)
});
assert.equal(accepted.installed, true);
const unlocked = await grantStore.unlock({ ownerUid, profileId });
const packet = await encryptFamilyProfileValue(profileId, "records", "fresh-install-record",
  { shared: "opened on a fresh recipient device" }, profile.key);
assert.deepEqual(await decryptFamilyProfileValue(profileId, "records", "fresh-install-record",
  packet, unlocked.key), { shared: "opened on a fresh recipient device" });

context.lock();
await assert.rejects(() => context.getRecipientKeyIdentity({ recipientUid, keyId }), /bloqueada/);
db.close();
console.log("NIÚMI fresh recipient device context, invitation key handoff and durable local grant: PASS");
