import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, writeBatch } from "firebase/firestore";

const projectId = "demo-niumi-family-vault";
const rules = await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });
const ownerUid = "vault-owner";
const strangerUid = "vault-stranger";
const profileId = "owner";
const documentId = "op_" + "a".repeat(64);
const operationId = "outbox:" + "b".repeat(64);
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
    for (const uid of [ownerUid, strangerUid]) {
      const { setDoc: seed } = await import("firebase/firestore");
      await seed(doc(db, "groups/niumioax-main/members/" + uid),
        { uid, role: "member", status: "active" });
    }
    const { setDoc: seedAnchor } = await import("firebase/firestore");
    const profilePath = "users/" + ownerUid + "/familyVaultProfiles/" + profileId;
    await seedAnchor(doc(db, profilePath + "/epochAnchor/current"),
      { epoch: 1, status: "active", manifestHash: "1111111111111111111111111111111111111111111111111111111111111111", prevManifestHash: "genesis", updatedAt: "2026-12-20T12:00:00.000Z" });
    await seedAnchor(doc(db, profilePath + "/epochManifests/1"),
      { version: 1, epoch: 1, prevEpoch: 0, manifestHash: "1111111111111111111111111111111111111111111111111111111111111111", prevManifestHash: "genesis", keyVersion: 1, createdAt: "2026-12-20T12:00:00.000Z" });
  });
  const owner = env.authenticatedContext(ownerUid,
    { email: "owner@example.test", email_verified: true }).firestore();
  const stranger = env.authenticatedContext(strangerUid,
    { email: "stranger@example.test", email_verified: true }).firestore();
  const anonymous = env.unauthenticatedContext().firestore();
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

  await assertFails(updateDoc(anchorRef, { epoch: 3, status: "active", manifestHash: "3333333333333333333333333333333333333333333333333333333333333333", prevManifestHash: "2222222222222222222222222222222222222222222222222222222222222222", updatedAt: "2026-12-24T12:00:00.000Z" }));
  await assertFails(updateDoc(anchorRef, { epoch: 2, status: "active", manifestHash: "2222222222222222222222222222222222222222222222222222222222222222", prevManifestHash: "1111111111111111111111111111111111111111111111111111111111111111", updatedAt: "2026-12-24T12:00:00.000Z" }));
  const epoch2Batch = writeBatch(owner);
  epoch2Batch.set(doc(owner, profilePath + "/epochManifests/2"),
    { version: 1, epoch: 2, prevEpoch: 1, manifestHash: "2222222222222222222222222222222222222222222222222222222222222222", prevManifestHash: "1111111111111111111111111111111111111111111111111111111111111111", keyVersion: 2, createdAt: "2026-12-24T12:00:00.000Z" });
  epoch2Batch.update(anchorRef,
    { epoch: 2, status: "active", manifestHash: "2222222222222222222222222222222222222222222222222222222222222222", prevManifestHash: "1111111111111111111111111111111111111111111111111111111111111111", updatedAt: "2026-12-24T12:00:00.000Z" });
  await assertSucceeds(epoch2Batch.commit());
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
  await assertFails(setDoc(doc(stranger, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "d".repeat(64)), { ...operation, operationId: "outbox:" + "e".repeat(64), packet: { ...operation.packet, recordId: "outbox:" + "e".repeat(64) } }));
  await assertFails(getDoc(doc(anonymous, path)));
  await assertFails(updateDoc(ownerRef, { "packet.envelope.data": "plaintext" }));
  await assertFails(deleteDoc(ownerRef));
  await assertFails(setDoc(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "c".repeat(64)),
    { ...operation, plaintext: "must be rejected" }));
  console.log("NIÚMI Family Vault Firestore ownership, opaque payload and immutability rules: PASS");
} finally {
  await env.cleanup();
}
