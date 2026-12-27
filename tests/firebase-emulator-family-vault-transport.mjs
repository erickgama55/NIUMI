import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, query, where, orderBy, startAfter, limit, documentId as firestoreDocumentId } from "firebase/firestore";
import { createFirestoreFamilyVaultRemoteAdapter } from "../firestore-family-vault-remote-adapter.mjs";
import { createFamilyVaultEpochManifest } from "../family-vault-epoch-manifest.mjs";

const projectId = "demo-niumi-family-vault";
const rules = await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });
const ownerUid = "vault-owner";
const strangerUid = "vault-stranger";
const outsiderUid = "vault-unrelated-member";
const profileId = "owner";
const documentId = "op_" + "a".repeat(64);
const operationId = "outbox:" + "b".repeat(64);
const epoch1Manifest = await createFamilyVaultEpochManifest({
  epoch: 1, prevEpoch: 0, prevManifestHash: "genesis", keyVersion: 1,
  createdAt: "2026-12-20T12:00:00.000Z"
});
const epoch2Manifest = await createFamilyVaultEpochManifest({
  epoch: 2, prevEpoch: 1, prevManifestHash: epoch1Manifest.manifestHash, keyVersion: 2,
  createdAt: "2026-12-24T12:00:00.000Z"
});
const operation = {
  application: "NIUMI-FAMILY-SYNC", schemaVersion: 1, profileId, operationId,
  epoch: 2,
  familyEncrypted: true,
  packet: {
    application: "NIUMI-FAMILY-DATA", version: 1, profileId,
    store: "outbox", recordId: operationId,
    envelope: { application: "NIUMI-VAULT-DATA", version: 1,
      cipher: "AES-256-GCM", iv: "AAECAwQFBgcICQoL", data: "AQIDBAUGBwgJCgsMDQ4PEA==" }
  },
  createdAt: "2026-12-20T12:00:00.000Z"
};

try {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (const uid of [ownerUid, strangerUid, outsiderUid]) {
      const { setDoc: seed } = await import("firebase/firestore");
      await seed(doc(db, "groups/niumioax-main/members/" + uid),
        { uid, role: "member", status: "active",
          ...(uid === strangerUid ? { inviteId: "accepted-invite-for-stranger" } : {}) });
    }
    const { setDoc: seedAnchor } = await import("firebase/firestore");
    const profilePath = "users/" + ownerUid + "/familyVaultProfiles/" + profileId;
    await seedAnchor(doc(db, profilePath + "/epochAnchor/current"),
      { epoch: 1, status: "active", manifestHash: epoch1Manifest.manifestHash, prevManifestHash: "genesis", updatedAt: "2026-12-20T12:00:00.000Z" });
    await seedAnchor(doc(db, profilePath + "/epochManifests/1"),
      epoch1Manifest);
  });
  const owner = env.authenticatedContext(ownerUid,
    { email: "owner@example.test", email_verified: true }).firestore();
  const stranger = env.authenticatedContext(strangerUid,
    { email: "stranger@example.test", email_verified: true }).firestore();
  const outsider = env.authenticatedContext(outsiderUid,
    { email: "outsider@example.test", email_verified: true }).firestore();
  const anonymous = env.unauthenticatedContext().firestore();
  const sdk = { collection, doc, getDoc, getDocs, runTransaction, query, where,
    orderBy, startAfter, limit, documentId: firestoreDocumentId };
  const profilePath = "users/" + ownerUid + "/familyVaultProfiles/" + profileId;
  const anchorRef = doc(owner, profilePath + "/epochAnchor/current");
  const createWithoutManifest = "users/" + ownerUid + "/familyVaultProfiles/no-manifest";
  await assertFails(setDoc(doc(owner, createWithoutManifest + "/epochAnchor/current"),
    { epoch: 1, status: "active", manifestHash: "5555555555555555555555555555555555555555555555555555555555555555", prevManifestHash: "genesis", updatedAt: "2026-12-24T12:00:00.000Z" }));
  const validCreateBatch = writeBatch(owner);
  validCreateBatch.set(doc(owner, createWithoutManifest + "/epochManifests/1"),
    { version: 1, epoch: 1, prevEpoch: 0, manifestHash: "6666666666666666666666666666666666666666666666666666666666666666", prevManifestHash: "genesis", keyVersion: 1, createdAt: "2026-12-24T12:00:00.000Z" });
  validCreateBatch.set(doc(owner, createWithoutManifest + "/epochAnchor/current"),
    { epoch: 1, status: "active", manifestHash: "6666666666666666666666666666666666666666666666666666666666666666", prevManifestHash: "genesis", updatedAt: "2026-12-24T12:00:00.000Z" });
  await assertSucceeds(validCreateBatch.commit());
  const badGenesisBatch = writeBatch(owner);
  badGenesisBatch.set(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/bad-genesis/epochManifests/1"),
    { version: 1, epoch: 1, prevEpoch: 7, manifestHash: "7777777777777777777777777777777777777777777777777777777777777777", prevManifestHash: "genesis", keyVersion: 1, createdAt: "2026-12-24T12:00:00.000Z" });
  badGenesisBatch.set(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/bad-genesis/epochAnchor/current"),
    { epoch: 1, status: "active", manifestHash: "7777777777777777777777777777777777777777777777777777777777777777", prevManifestHash: "genesis", updatedAt: "2026-12-24T12:00:00.000Z" });
  await assertFails(badGenesisBatch.commit());

  await assertFails(updateDoc(anchorRef, { epoch: 3, status: "active", manifestHash: "3333333333333333333333333333333333333333333333333333333333333333", prevManifestHash: epoch2Manifest.manifestHash, updatedAt: "2026-12-24T12:00:00.000Z" }));
  await assertFails(updateDoc(anchorRef, { epoch: 2, status: "active", manifestHash: epoch2Manifest.manifestHash, prevManifestHash: epoch1Manifest.manifestHash, updatedAt: "2026-12-24T12:00:00.000Z" }));
  // A new epoch cannot be activated directly from active: the profile
  // must enter migrating first, which blocks operation writes in the rules.
  const prepareEpoch2Batch = () => {
    const batch = writeBatch(owner);
    batch.set(doc(owner, profilePath + "/epochManifests/2"),
      epoch2Manifest);
    batch.update(anchorRef,
      { epoch: 2, status: "active", manifestHash: epoch2Manifest.manifestHash, prevManifestHash: epoch1Manifest.manifestHash, updatedAt: "2026-12-24T12:00:00.000Z" });
    return batch;
  };
  await assertFails(prepareEpoch2Batch().commit());
  await assertSucceeds(updateDoc(anchorRef, { status: "migrating" }));
  const badSuccessorBatch = writeBatch(owner);
  badSuccessorBatch.set(doc(owner, profilePath + "/epochManifests/2"), { ...epoch2Manifest, prevEpoch: 0 });
  badSuccessorBatch.update(anchorRef, { epoch: 2, status: "active", manifestHash: epoch2Manifest.manifestHash, prevManifestHash: epoch1Manifest.manifestHash, updatedAt: "2026-12-24T12:00:00.000Z" });
  await assertFails(badSuccessorBatch.commit());
  // The migration window must reject operation writes until the new epoch
  // manifest and active anchor are committed together.
  await assertFails(setDoc(doc(owner, profilePath + "/operations/" + documentId), operation));
  await assertSucceeds(prepareEpoch2Batch().commit());
  await assertFails(updateDoc(anchorRef, { manifestHash: "4444444444444444444444444444444444444444444444444444444444444444" }));
  await assertSucceeds(updateDoc(anchorRef, { status: "migrating" }));
  await assertSucceeds(updateDoc(anchorRef, { status: "active" }));

  const path = "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/" + documentId;
  const ownerRef = doc(owner, path);
  await assertSucceeds(setDoc(ownerRef, operation));
  await assertSucceeds(getDoc(ownerRef));
  await assertSucceeds(getDocs(collection(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations")));
  await assertFails(getDoc(doc(stranger, path)));
  await assertFails(getDocs(collection(stranger, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations")));
  // A different, active group member is not a device grant. Membership in the
  // family group alone must not expose another UID's epoch anchor or manifests.
  await assertFails(getDoc(doc(stranger, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochAnchor/current")));
  await assertFails(getDoc(doc(stranger, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochManifests/1")));
  await assertFails(setDoc(doc(stranger, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "d".repeat(64)), { ...operation, operationId: "outbox:" + "e".repeat(64), packet: { ...operation.packet, recordId: "outbox:" + "e".repeat(64) } }));
  await assertFails(getDoc(doc(anonymous, path)));
  await assertFails(updateDoc(ownerRef, { "packet.envelope.data": "plaintext" }));
  await assertFails(deleteDoc(ownerRef));
  await assertFails(setDoc(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "c".repeat(64)),
    { ...operation, plaintext: "must be rejected" }));

  // Group membership alone is not a vault grant. The owner must issue a
  // recipient-bound envelope after the recipient registers a public key.
  const recipientKeyId = "recipient-device-0001";
  await assertSucceeds(setDoc(doc(stranger, "users/" + strangerUid + "/familyVaultRecipientKeys/" + recipientKeyId), {
    recipientUid: strangerUid, keyId: recipientKeyId, algorithm: "ECDH-P256", version: 1,
    publicKey: { kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43), ext: true, key_ops: [] },
    status: "active", createdAt: new Date("2026-12-24T12:00:00.000Z")
  }));
  const grantRef = doc(owner, profilePath + "/recipientGrants/" + strangerUid);
  const grant = {
    ownerUid, recipientUid: strangerUid, profileId,
    inviteId: "accepted-invite-for-stranger", keyId: recipientKeyId,
    epoch: 2, keyVersion: 2, status: "active",
    envelope: {
      application: "NIUMI-FAMILY-PROFILE-KEY", version: 1,
      algorithm: "ECDH-P256/HKDF-SHA256/AES-256-GCM",
      context: { version: 1, ownerUid, recipientUid: strangerUid, profileId, epoch: 2, keyVersion: 2 },
      ephemeralPublicKey: { kty: "EC", crv: "P-256", x: "C".repeat(43), y: "D".repeat(43) },
      salt: "A".repeat(43) + "=",
      iv: "A".repeat(16),
      ciphertext: "A".repeat(64)
    },
    createdAt: new Date("2026-12-24T12:00:00.000Z")
  };
  await assertFails(getDoc(doc(stranger, profilePath + "/epochAnchor/current")));
  await assertFails(getDoc(doc(outsider, profilePath + "/epochAnchor/current")));
  await assertFails(getDocs(collection(outsider, profilePath + "/operations")));
  await assertSucceeds(setDoc(grantRef, grant));
  await assertSucceeds(getDoc(doc(stranger, profilePath + "/recipientGrants/" + strangerUid)));
  await assertSucceeds(getDoc(doc(stranger, profilePath + "/epochAnchor/current")));
  await assertSucceeds(getDoc(doc(stranger, profilePath + "/epochManifests/2")));
  await assertSucceeds(getDocs(collection(stranger, profilePath + "/epochManifests")));
  await assertFails(getDocs(collection(outsider, profilePath + "/epochManifests")));
  await assertSucceeds(getDocs(collection(stranger, profilePath + "/operations")));
  // Re-accepting a group invitation must invalidate a previous profile grant,
  // even if its encrypted envelope and epoch are otherwise still current.
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), "groups/niumioax-main/members/" + strangerUid),
      { inviteId: "newly-accepted-invite-after-rejoin" });
  });
  await assertFails(getDoc(doc(stranger, profilePath + "/recipientGrants/" + strangerUid)));
  await assertFails(getDoc(doc(stranger, profilePath + "/epochAnchor/current")));
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), "groups/niumioax-main/members/" + strangerUid),
      { inviteId: "accepted-invite-for-stranger" });
  });
  await assertSucceeds(getDoc(doc(stranger, profilePath + "/recipientGrants/" + strangerUid)));
  await assertFails(getDoc(doc(outsider, profilePath + "/recipientGrants/" + strangerUid)));
  await assertFails(getDoc(doc(outsider, profilePath + "/epochAnchor/current")));
  await assertFails(setDoc(doc(stranger, profilePath + "/recipientGrants/" + strangerUid), grant));
  await assertFails(setDoc(doc(owner, profilePath + "/recipientGrants/vault-stranger-2"), {
    ...grant, recipientUid: "vault-stranger-2", inviteId: "wrong-invite"
  }));
  const recipientOperationId = "outbox:" + "f".repeat(64);
  const recipientOperation = { ...operation, operationId: recipientOperationId,
    packet: { ...operation.packet, recordId: recipientOperationId },
    createdAt: "2026-12-24T12:02:00.000Z" };
  await assertSucceeds(setDoc(doc(stranger, profilePath + "/operations/op_" + "f".repeat(64)), recipientOperation));
  // Exercise the real transport with recipient authentication and the owner's
  // namespace. Security Rules must authorize the grant, not a recipient-owned
  // shadow collection.
  const recipientRemote = createFirestoreFamilyVaultRemoteAdapter({
    db: stranger, uid: strangerUid, ownerUid, sdk
  });
  assert.deepEqual(await recipientRemote.readEpochAnchor(profileId), {
    epoch: 2, status: "active",
    manifestHash: epoch2Manifest.manifestHash,
    prevManifestHash: epoch1Manifest.manifestHash
  });
  const recipientRemotePage = await recipientRemote.listPage(profileId, null, 10, 2);
  assert.equal(recipientRemotePage.documents.some(row => row.documentId === "op_" + "f".repeat(64)), true,
    "A granted recipient must read the owner's operation log through the shared transport.");
  const recipientRemoteRetry = await recipientRemote.createIfAbsent(
    profileId, "op_" + "f".repeat(64), recipientOperation
  );
  assert.deepEqual(recipientRemoteRetry, recipientOperation,
    "A granted recipient must retry an immutable owner-scoped operation idempotently.");
  // Epoch rotation invalidates the old envelope automatically; a stale grant
  // cannot continue reading or writing with the previous profile DEK.
  await assertSucceeds(updateDoc(anchorRef, { status: "migrating" }));
  const epoch3Batch = writeBatch(owner);
  epoch3Batch.set(doc(owner, profilePath + "/epochManifests/3"), {
    version: 1, epoch: 3, prevEpoch: 2,
    manifestHash: "3333333333333333333333333333333333333333333333333333333333333333",
    prevManifestHash: epoch2Manifest.manifestHash,
    keyVersion: 3, createdAt: "2026-12-24T12:03:00.000Z"
  });
  epoch3Batch.update(anchorRef, {
    epoch: 3, status: "active",
    manifestHash: "3333333333333333333333333333333333333333333333333333333333333333",
    prevManifestHash: epoch2Manifest.manifestHash,
    updatedAt: "2026-12-24T12:03:00.000Z"
  });
  await assertSucceeds(epoch3Batch.commit());
  await assertFails(getDoc(doc(stranger, profilePath + "/epochAnchor/current")));
  await assertFails(getDoc(doc(stranger, profilePath + "/epochManifests/2")));
  await assertFails(getDoc(doc(stranger, profilePath + "/operations/op_" + "f".repeat(64))));
  await assertFails(setDoc(doc(stranger, profilePath + "/operations/op_" + "e".repeat(64)),
    { ...recipientOperation, operationId: "outbox:" + "e".repeat(64),
      packet: { ...recipientOperation.packet, recordId: "outbox:" + "e".repeat(64) } }));
  await assertSucceeds(updateDoc(grantRef, {
    status: "revoked", revokedBy: ownerUid, revokedAt: new Date("2026-12-24T12:03:00.000Z")
  }));
  await assertFails(getDoc(doc(stranger, profilePath + "/recipientGrants/" + strangerUid)));
  await assertFails(getDoc(doc(stranger, profilePath + "/epochAnchor/current")));
  await assertFails(getDoc(doc(stranger, profilePath + "/operations/op_" + "f".repeat(64))));
  await assertFails(setDoc(doc(stranger, profilePath + "/operations/op_" + "e".repeat(64)),
    { ...recipientOperation, operationId: "outbox:" + "e".repeat(64),
      packet: { ...recipientOperation.packet, recordId: "outbox:" + "e".repeat(64) } }));

  // Exercise the actual Firestore adapter through two independent authenticated
  // clients representing two devices owned by the same verified Firebase UID.
  const deviceProfileId = "device-pair";
  const deviceProfilePath = "users/" + ownerUid + "/familyVaultProfiles/" + deviceProfileId;
  const emulatorManifest = await createFamilyVaultEpochManifest({
    epoch: 1, prevEpoch: 0, prevManifestHash: "genesis", keyVersion: 1,
    createdAt: "2026-12-24T12:00:00.000Z"
  });
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, deviceProfilePath + "/epochManifests/1"), emulatorManifest);
    await setDoc(doc(db, deviceProfilePath + "/epochAnchor/current"), {
      epoch: 1, status: "active", manifestHash: emulatorManifest.manifestHash,
      prevManifestHash: "genesis", updatedAt: "2026-12-24T12:00:00.000Z"
    });
  });

  const deviceA = createFirestoreFamilyVaultRemoteAdapter({ db: owner, uid: ownerUid, sdk });
  const deviceB = createFirestoreFamilyVaultRemoteAdapter({ db: env.authenticatedContext(ownerUid,
    { email: "owner@example.test", email_verified: true }).firestore(), uid: ownerUid, sdk });
  assert.deepEqual(await deviceA.readEpochAnchor(deviceProfileId), {
    epoch: 1, status: "active", manifestHash: emulatorManifest.manifestHash,
    prevManifestHash: "genesis"
  });
  const deviceAOperationId = "outbox:" + "1".repeat(64);
  const deviceADocumentId = "op_" + "1".repeat(64);
  const deviceAOperation = { ...operation, profileId: deviceProfileId,
    operationId: deviceAOperationId, epoch: 1,
    packet: { ...operation.packet, profileId: deviceProfileId,
      recordId: deviceAOperationId },
    createdAt: "2026-12-24T12:01:00.000Z" };
  const created = await deviceA.createIfAbsent(deviceProfileId, deviceADocumentId, deviceAOperation);
  assert.deepEqual(created, deviceAOperation);
  assert.deepEqual(await deviceB.createIfAbsent(deviceProfileId, deviceADocumentId, deviceAOperation),
    deviceAOperation, "A retry from device B must return the immutable operation created by device A.");
  const received = await deviceB.listPage(deviceProfileId, null, 10, 1);
  assert.equal(received.documents.length, 1);
  assert.equal(received.documents[0].documentId, deviceADocumentId);
  assert.deepEqual(received.documents[0].data, deviceAOperation);
  assert.equal(typeof received.nextCursor, "string");
  const exhausted = await deviceA.listPage(deviceProfileId, received.nextCursor, 10, 1);
  assert.equal(exhausted.documents.length, 0);
  const conflictingRetry = await deviceB.createIfAbsent(deviceProfileId, deviceADocumentId,
    { ...deviceAOperation, packet: { ...deviceAOperation.packet,
      envelope: { ...deviceAOperation.packet.envelope, data: "different-ciphertext" } } });
  assert.deepEqual(conflictingRetry, deviceAOperation,
    "An immutable remote operation must return the original value without overwriting it.");
  assert.deepEqual((await deviceB.listPage(deviceProfileId, null, 10, 1)).documents[0].data,
    deviceAOperation, "A conflicting retry must leave the original remote ciphertext unchanged.");

  console.log("NIÚMI Family Vault Firestore ownership, opaque payload and immutability rules: PASS");
} finally {
  await env.cleanup();
}
