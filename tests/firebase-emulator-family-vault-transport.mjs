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
  application: "NIUMI-FAMILY-SYNC", schemaVersion: 1, profileId, operationId, epoch: 1,
  epoch: 1,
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
  });
  const owner = env.authenticatedContext(ownerUid,
    { email: "owner@example.test", email_verified: true }).firestore();
  const stranger = env.authenticatedContext(strangerUid,
    { email: "stranger@example.test", email_verified: true }).firestore();
  const anonymous = env.unauthenticatedContext().firestore();
  const path = "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/" + documentId;
  const ownerRef = doc(owner, path);
  const anchorRef = doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochAnchor/current");
  // No operation may be uploaded before an active epoch anchor exists.
  await assertFails(setDoc(ownerRef, operation));
  const manifest1Ref = doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochManifests/1");
  const initialEpochBatch = writeBatch(owner);
  initialEpochBatch.set(manifest1Ref, {
    epoch: 1, prevEpoch: 0, manifestHash: "manifest-1",
    prevManifestHash: "genesis", keyVersion: 1, createdAt: "2026-12-20T12:00:00.000Z"
  });
  initialEpochBatch.set(anchorRef, {
    epoch: 1, status: "active", manifestHash: "manifest-1",
    prevManifestHash: "genesis", updatedAt: "2026-12-20T12:00:00.000Z"
  });
  await assertSucceeds(initialEpochBatch.commit());
  await assertSucceeds(setDoc(ownerRef, operation));
  await assertSucceeds(getDoc(ownerRef));
  await assertSucceeds(getDocs(collection(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations")));
  await assertFails(getDoc(doc(stranger, path)));
  await assertFails(getDocs(collection(stranger, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations")));
  await assertFails(setDoc(doc(stranger, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "d".repeat(64)), { ...operation, operationId: "outbox:" + "e".repeat(64), packet: { ...operation.packet, recordId: "outbox:" + "e".repeat(64) } }));
  await assertFails(getDoc(doc(anonymous, path)));
  await assertFails(updateDoc(ownerRef, { "packet.envelope.data": "plaintext" }));
  await assertFails(deleteDoc(ownerRef));
  // Epoch must match the current anchor; future/stale writes are fenced.
  const secondOperationId = "outbox:" + "f".repeat(64);
  const secondOperation = {
    ...operation, operationId: secondOperationId,
    packet: { ...operation.packet, recordId: secondOperationId }
  };
  await assertFails(setDoc(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "f".repeat(64)), {
    ...secondOperation, epoch: 2
  }));
  await assertFails(updateDoc(anchorRef, {
    epoch: 3, status: "active", manifestHash: "manifest-3",
    prevManifestHash: "manifest-1", updatedAt: "2026-12-20T12:01:00.000Z"
  }));
  const manifest2Ref = doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/epochManifests/2");
  const nextEpochBatch = writeBatch(owner);
  nextEpochBatch.set(manifest2Ref, {
    epoch: 2, prevEpoch: 1, manifestHash: "manifest-2",
    prevManifestHash: "manifest-1", keyVersion: 1, createdAt: "2026-12-20T12:01:00.000Z"
  });
  nextEpochBatch.update(anchorRef, {
    epoch: 2, status: "active", manifestHash: "manifest-2",
    prevManifestHash: "manifest-1", updatedAt: "2026-12-20T12:01:00.000Z"
  });
  await assertSucceeds(nextEpochBatch.commit());
  await assertFails(setDoc(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "e".repeat(64)), operation));
  await assertSucceeds(setDoc(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "f".repeat(64)), {
    ...secondOperation, epoch: 2
  }));
  await assertFails(setDoc(doc(owner, "users/" + ownerUid + "/familyVaultProfiles/" + profileId + "/operations/op_" + "c".repeat(64)),
    { ...operation, plaintext: "must be rejected" }));
  console.log("NIÚMI Family Vault Firestore ownership, opaque payload and immutability rules: PASS");
} finally {
  await env.cleanup();
}
