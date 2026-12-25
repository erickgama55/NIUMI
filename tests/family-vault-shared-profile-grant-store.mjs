import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { indexedDB } from "fake-indexeddb";
globalThis.crypto ||= webcrypto;

import { createVault, unlockVaultWithPassword } from "../vault-crypto.mjs";
import {
  createFamilyProfileDataKey, exportFamilyProfileDataKeyMaterial,
  encryptFamilyProfileValue, decryptFamilyProfileValue
} from "../family-profile-crypto.mjs";
import { createFamilyRecipientKeyPair, createFamilyProfileKeyEnvelope } from "../family-profile-key-envelope.mjs";
import { acceptFamilyVaultRecipientGrant } from "../family-vault-recipient-onboarding.mjs";
import {
  createIndexedDbFamilySharedProfileGrantStore,
  FAMILY_SHARED_PROFILE_GRANT_STORE
} from "../family-vault-shared-profile-grant-store.mjs";

function openDb(name) {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => request.result.createObjectStore("vaultMeta", { keyPath: "id" });
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const ownerUid = "shared-owner-a";
const recipientUid = "shared-recipient";
const profileId = "shared-profile-1";
const inviteId = "accepted-invite-1";
const keyId = "recipient-device-0001";
const ownerVault = await createVault("owner shared profile passphrase");
const recipientVault = await createVault("recipient shared profile passphrase");
const profile = await createFamilyProfileDataKey(profileId, ownerVault.key);
const encoded = await exportFamilyProfileDataKeyMaterial(profileId, profile.descriptor, ownerVault.key);
const recipientPair = await createFamilyRecipientKeyPair();
const envelope = await createFamilyProfileKeyEnvelope({
  rawProfileKey: encoded,
  recipientPublicKey: recipientPair.publicKey,
  context: { ownerUid, recipientUid, profileId, epoch: 1, keyVersion: 1 }
});
const dbName = "niumi-shared-profile-grant-" + crypto.randomUUID();
const db = await openDb(dbName);
const store = createIndexedDbFamilySharedProfileGrantStore(db, {
  recipientUid, familyVaultKey: recipientVault.key
});
const runtime = {
  state: "ready", sessionGeneration: 1, familyVaultKey: recipientVault.key,
  async getRecipientKeyIdentity() {
    return { recipientUid, keyId, privateKey: recipientPair.privateKey };
  }
};
const adapter = {
  async getGrant() {
    return { ownerUid, recipientUid, profileId, inviteId, keyId, epoch: 1,
      keyVersion: 1, status: "active", envelope };
  }
};
const accepted = await acceptFamilyVaultRecipientGrant({
  runtime, recipientAdapter: adapter, ownerUid, recipientUid, profileId, inviteId, keyId,
  installProfileKey: grant => store.installProfileKey(grant)
});
assert.equal(accepted.installed, true);
const installed = await store.get({ ownerUid, profileId });
assert.equal(installed.status, "active");
assert.equal(installed.recipientUid, recipientUid);
assert.equal(installed.descriptor.profileId, profileId);
assert.equal("key" in installed, false);
assert.equal("privateKey" in installed, false);

const unlocked = await store.unlock({ ownerUid, profileId });
const packet = await encryptFamilyProfileValue(profileId, "records", "owner-record-1",
  { value: "authenticated shared payload" }, profile.key);
assert.deepEqual(await decryptFamilyProfileValue(profileId, "records", "owner-record-1",
  packet, unlocked.key), { value: "authenticated shared payload" });

const idempotent = await store.installProfileKey({
  ownerUid, recipientUid, profileId, inviteId, keyId, epoch: 1, keyVersion: 1,
  descriptor: installed.descriptor, status: "active"
});
assert.equal(idempotent.idempotent, true);
await assert.rejects(() => store.installProfileKey({
  ownerUid, recipientUid, profileId, inviteId, keyId, epoch: 1, keyVersion: 1,
  descriptor: { ...installed.descriptor, wrappedKey: { ...installed.descriptor.wrappedKey, data: "tampered" } },
  status: "active"
}), /clave|sobre|descifrar|cifrado|autenticación|integridad/i);
await assert.rejects(() => store.installProfileKey({
  ownerUid, recipientUid: "other-recipient", profileId, inviteId, keyId,
  epoch: 2, keyVersion: 2, descriptor: installed.descriptor, status: "active"
}), /no es válida/);

const listed = await store.list();
assert.equal(listed.length, 1);
assert.equal(listed[0].ownerUid, ownerUid);
const persistedRaw = await new Promise((resolve, reject) => {
  const tx = db.transaction("vaultMeta", "readonly");
  const request = tx.objectStore("vaultMeta").get("familySharedProfileGrant:v1:" + encodeURIComponent(ownerUid) + ":" + encodeURIComponent(profileId));
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
assert.equal("key" in persistedRaw, false);
assert.equal("privateKey" in persistedRaw, false);
assert.ok(persistedRaw.descriptor.wrappedKey);

db.close();
const reopened = await openDb(dbName);
const recipientVaultAfterRestartKey = await unlockVaultWithPassword(
  recipientVault.vault, "recipient shared profile passphrase"
);
const afterRestartStore = createIndexedDbFamilySharedProfileGrantStore(reopened, {
  recipientUid, familyVaultKey: recipientVaultAfterRestartKey
});
const afterRestart = await afterRestartStore.unlock({ ownerUid, profileId });
assert.deepEqual(await decryptFamilyProfileValue(profileId, "records", "owner-record-1",
  packet, afterRestart.key), { value: "authenticated shared payload" });
assert.equal((await afterRestartStore.list()).length, 1);
await afterRestartStore.remove({ ownerUid, profileId });
assert.equal(await afterRestartStore.get({ ownerUid, profileId }), null);
assert.equal(FAMILY_SHARED_PROFILE_GRANT_STORE.persistsRawProfileKey, false);
assert.equal(FAMILY_SHARED_PROFILE_GRANT_STORE.sharedDataNamespaceActivated, false);
assert.equal(FAMILY_SHARED_PROFILE_GRANT_STORE.productionSyncActivated, false);
reopened.close();
console.log("NIÚMI durable recipient grant installation, restart recovery and owner-scoped key isolation: PASS");
