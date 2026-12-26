import assert from "node:assert/strict";
import { createFirestoreFamilyVaultRecipientAdapter } from "../firestore-family-vault-recipient-adapter.mjs";

const store = new Map();
const db = {};
const sdk = {
  doc(_db, ...parts) { return { path: parts.join("/") }; },
  async getDoc(ref) {
    const value = store.get(ref.path);
    return { exists: () => value !== undefined, data: () => structuredClone(value) };
  },
  async setDoc(ref, value) {
    if (store.has(ref.path)) throw new Error("already-exists");
    store.set(ref.path, structuredClone(value));
  },
  async updateDoc(ref, value) {
    const existing = store.get(ref.path);
    if (!existing) throw new Error("not-found");
    store.set(ref.path, { ...existing, ...structuredClone(value) });
  }
};
const ownerUid = "family-owner-uid";
const recipientUid = "family-recipient-uid";
const profileId = "owner";
const keyId = "recipient-device-0001";
const publicKey = { kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43) };
const envelope = {
  application: "NIUMI-FAMILY-PROFILE-KEY", version: 1,
  algorithm: "ECDH-P256/HKDF-SHA256/AES-256-GCM",
  context: { version: 1, ownerUid, recipientUid, profileId, epoch: 4, keyVersion: 2 },
  ephemeralPublicKey: { kty: "EC", crv: "P-256", x: "C".repeat(43), y: "D".repeat(43) },
  salt: "A".repeat(43) + "=", iv: "A".repeat(16), ciphertext: "A".repeat(64)
};
const recipient = createFirestoreFamilyVaultRecipientAdapter({ db, authenticatedUid: recipientUid, sdk });
const owner = createFirestoreFamilyVaultRecipientAdapter({ db, authenticatedUid: ownerUid, sdk });

store.set("groups/niumioax-main/members/" + recipientUid, {
  uid: recipientUid, role: "member", status: "active", inviteId: "accepted-invite"
});
assert.deepEqual(await owner.getActiveRecipientMembership({
  ownerUid, recipientUid, inviteId: "accepted-invite"
}), { ownerUid, recipientUid, inviteId: "accepted-invite", status: "active", role: "member" });
await assert.rejects(() => owner.getActiveRecipientMembership({
  ownerUid, recipientUid, inviteId: "different-invite"
}), /invitación exacta/);
await assert.rejects(() => recipient.getActiveRecipientMembership({
  ownerUid, recipientUid, inviteId: "accepted-invite"
}), /Solo el propietario/);
store.set("users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochAnchor/current", {
  status: "active", epoch: 4
});
store.set("users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochManifests/4", {
  epoch: 4, keyVersion: 2
});
assert.deepEqual(await owner.getCurrentEpoch({ ownerUid, profileId }), {
  ownerUid, profileId, epoch: 4, keyVersion: 2
});
await assert.rejects(() => recipient.getCurrentEpoch({ ownerUid, profileId }), /Solo el propietario/);
store.set("users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochManifests/4", {
  epoch: 3, keyVersion: 2
});
await assert.rejects(() => owner.getCurrentEpoch({ ownerUid, profileId }), /no coincide/);
store.set("users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochManifests/4", {
  epoch: 4, keyVersion: 2
});
await recipient.registerPublicKey({ keyId, publicKey });
assert.equal((await owner.getPublicKey({ recipientUid, keyId })).publicKey.x, "A".repeat(43));
await assert.rejects(() => owner.createGrant({
  ownerUid, profileId, recipientUid, inviteId: "accepted-invite",
  keyId, epoch: 4, keyVersion: 2,
  envelope: { ...envelope, context: { ...envelope.context, recipientUid: ownerUid } }
}), /sobre de clave/);
await assert.rejects(() => recipient.createGrant({
  ownerUid, profileId, recipientUid: "third-party-recipient", inviteId: "accepted-invite",
  keyId, epoch: 4, keyVersion: 2, envelope
}), /Solo el propietario/);
await assert.rejects(() => owner.createGrant({
  ownerUid, profileId, recipientUid, inviteId: "accepted-invite",
  keyId: "missing-key-0001", epoch: 4, keyVersion: 2, envelope
}), /no ha registrado/);
const created = await owner.createGrant({
  ownerUid, profileId, recipientUid, inviteId: "accepted-invite",
  keyId, epoch: 4, keyVersion: 2, envelope
});
assert.deepEqual(created, { ownerUid, recipientUid, profileId, epoch: 4, keyVersion: 2, status: "active" });
const received = await recipient.getGrant({ ownerUid, profileId });
assert.equal(received.envelope.ciphertext, "A".repeat(64));
assert.equal(received.recipientUid, recipientUid);
await assert.rejects(() => owner.revokeGrant({ profileId, recipientUid: ownerUid }), /no puede revocar/);
const revoked = await owner.revokeGrant({ profileId, recipientUid });
assert.equal(revoked.status, "revoked");
await assert.rejects(() => recipient.getGrant({ ownerUid, profileId }), /revocada/);
assert.equal(store.get("users/" + ownerUid + "/familyVaultProfiles/" + profileId +
  "/recipientGrants/" + recipientUid).status, "revoked");
console.log("NIÚMI Family Vault recipient Firestore adapter: PASS");
