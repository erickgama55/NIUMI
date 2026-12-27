import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;

import { createVault } from "../vault-crypto.mjs";
import {
  createFamilyProfileDataKey, encryptFamilyProfileValue, decryptFamilyProfileValue
} from "../family-profile-crypto.mjs";
import {
  registerFamilyVaultRecipientDevice,
  issueFamilyVaultRecipientGrant,
  acceptFamilyVaultRecipientGrant,
  FAMILY_VAULT_RECIPIENT_ONBOARDING
} from "../family-vault-recipient-onboarding.mjs";
import { createFamilyRecipientKeyPair } from "../family-profile-key-envelope.mjs";

const ownerUid = "onboarding-owner";
const recipientUid = "onboarding-recipient";
const profileId = "sharedprofile";
const inviteId = "accepted-invite-2026";
const keyId = "recipient-device-0001";
const ownerVault = await createVault("owner onboarding passphrase");
const recipientVault = await createVault("recipient onboarding passphrase");
const profile = await createFamilyProfileDataKey(profileId, ownerVault.key);
const ownerRuntime = {
  state: "ready", sessionGeneration: 1, activeProfileId: profileId,
  familyVaultKey: ownerVault.key,
  keyring: {
    getKey(id) { assert.equal(id, profileId); return profile.key; },
    getDescriptor(id) { return id === profileId ? profile.descriptor : null; }
  }
};
const identities = new Map();
const recipientRuntime = {
  state: "ready", sessionGeneration: 1, familyVaultKey: recipientVault.key,
  async getRecipientKeyIdentity({ recipientUid: uid, keyId: id }) {
    return identities.get(uid + ":" + id) || null;
  },
  async createRecipientKeyIdentity({ recipientUid: uid, keyId: id }) {
    if (identities.has(uid + ":" + id)) throw new Error("already exists");
    const pair = await createFamilyRecipientKeyPair();
    const record = { recipientUid: uid, keyId: id, privateKey: pair.privateKey, publicKey: pair.publicKey };
    identities.set(uid + ":" + id, record);
    return { recipientUid: uid, keyId: id, publicKey: pair.publicKey };
  },
  async removeRecipientKeyIdentity({ recipientUid: uid, keyId: id }) {
    identities.delete(uid + ":" + id);
  }
};

let publicRecord = null;
let savedGrant = null;
const recipientAdapter = {
  async registerPublicKey({ keyId: id, publicKey }) {
    assert.equal(id, keyId);
    publicRecord = { recipientUid, keyId: id, algorithm: "ECDH-P256", version: 1, publicKey };
    return { recipientUid, keyId: id, algorithm: "ECDH-P256", version: 1 };
  },
  async getGrant() {
    if (!savedGrant || savedGrant.status !== "active") return null;
    return structuredClone(savedGrant);
  }
};
const ownerAdapter = {
  async getPublicKey({ recipientUid: uid, keyId: id }) {
    return uid === recipientUid && id === keyId ? publicRecord : null;
  },
  async createGrant(record) {
    savedGrant = structuredClone({ ...record, status: "active" });
    return { ownerUid, recipientUid, profileId, epoch: record.epoch,
      keyVersion: record.keyVersion, status: "active" };
  }
};

const registered = await registerFamilyVaultRecipientDevice({
  runtime: recipientRuntime, recipientAdapter, recipientUid, keyId
});
assert.equal(registered.registered, true);
assert.equal(publicRecord.publicKey.x, identities.get(recipientUid + ":" + keyId).publicKey.x);
await assert.rejects(() => registerFamilyVaultRecipientDevice({
  runtime: recipientRuntime, recipientAdapter, recipientUid, keyId
}), /ya tiene una identidad/);

const issued = await issueFamilyVaultRecipientGrant({
  runtime: ownerRuntime, ownerAdapter, ownerUid, recipientUid, profileId,
  inviteId, keyId, epoch: 1, keyVersion: 1
});
assert.equal(issued.status, "active");
assert.equal(savedGrant.envelope.context.ownerUid, ownerUid);
assert.equal(savedGrant.envelope.context.recipientUid, recipientUid);
assert.equal(savedGrant.envelope.context.profileId, profileId);
assert.equal("rawProfileKey" in savedGrant, false);
assert.equal("privateKey" in savedGrant, false);

await assert.rejects(() => acceptFamilyVaultRecipientGrant({
  runtime: recipientRuntime, recipientAdapter, ownerUid, recipientUid, profileId,
  inviteId: "different-invite", keyId, installProfileKey: async () => {}
}), /no coincide con la invitación/);

let installed = null;
const accepted = await acceptFamilyVaultRecipientGrant({
  runtime: recipientRuntime, recipientAdapter, ownerUid, recipientUid, profileId,
  inviteId, keyId, installProfileKey: async value => { installed = value; }
});
assert.equal(accepted.installed, true);
assert.equal(installed.descriptor.profileId, profileId);
assert.equal(installed.key.extractable, false);
const packet = await encryptFamilyProfileValue(profileId, "records", "shared-record",
  { ownerData: "only encrypted payload" }, profile.key);
assert.deepEqual(await decryptFamilyProfileValue(profileId, "records", "shared-record",
  packet, installed.key), { ownerData: "only encrypted payload" });

savedGrant = { ...savedGrant, status: "revoked" };
await assert.rejects(() => acceptFamilyVaultRecipientGrant({
  runtime: recipientRuntime, recipientAdapter, ownerUid, recipientUid, profileId,
  inviteId, keyId, installProfileKey: async () => {}
}), /concesión no coincide|no coincide/);

assert.equal(FAMILY_VAULT_RECIPIENT_ONBOARDING.recipientPrivateKeyUploaded, false);
assert.equal(FAMILY_VAULT_RECIPIENT_ONBOARDING.rawProfileKeyUploaded, false);
assert.equal(FAMILY_VAULT_RECIPIENT_ONBOARDING.automaticSyncEnabled, false);
console.log("NIÚMI Family Vault recipient onboarding, invite binding, key handoff and revocation: PASS");
