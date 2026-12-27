import assert from "node:assert/strict";
import { createFirestoreFamilyVaultRemoteAdapter } from "../firestore-family-vault-remote-adapter.mjs";
import { createFamilyVaultEpochManifest } from "../family-vault-epoch-manifest.mjs";

const store = new Map();
const db = {};
const sdk = {
  collection(_db, ...parts) { return { path: parts.join("/") }; },
  doc(collectionRef, id) { return { path: collectionRef.path + "/" + id, id }; },
  async getDoc(ref) {
    const value = store.get(ref.path);
    return { exists: () => value !== undefined, data: () => structuredClone(value) };
  },
  async runTransaction(_db, callback) {
    const staged = new Map();
    const tx = {
      async get(ref) {
        const value = staged.has(ref.path) ? staged.get(ref.path) : store.get(ref.path);
        return { exists: () => value !== undefined, data: () => structuredClone(value) };
      },
      set(ref, value) { staged.set(ref.path, structuredClone(value)); }
    };
    const result = await callback(tx);
    for (const [key, value] of staged) store.set(key, value);
    return result;
  },
  query(base, ...constraints) { return { base, constraints }; },
  where(field, operator, value) { return { type: "where", field, operator, value }; },
  orderBy(field, direction) { return { type: "orderBy", field, direction }; },
  startAfter(createdAt, id) { return { type: "startAfter", createdAt, id }; },
  limit(value) { return { type: "limit", value }; },
  documentId() { return "__name__"; },
  async getDocs(query) {
    const prefix = query.base.path + "/";
    const rows = [...store.entries()]
      .filter(([path]) => path.startsWith(prefix))
      .map(([path, data]) => ({ id: path.slice(prefix.length), data }))
      .filter(row => query.constraints.filter(x => x.type === "where").every(x => row.data[x.field] === x.value))
      .sort((a, b) => {
        const epochOrder = query.constraints.some(x => x.type === "orderBy" && x.field === "epoch");
        return epochOrder ? a.data.epoch - b.data.epoch :
          a.data.createdAt.localeCompare(b.data.createdAt) || a.id.localeCompare(b.id);
      });
    const after = query.constraints.find(x => x.type === "startAfter");
    const filtered = after ? rows.filter(row =>
      row.data.createdAt > after.createdAt ||
      (row.data.createdAt === after.createdAt && row.id > after.id)) : rows;
    const count = query.constraints.find(x => x.type === "limit")?.value ?? filtered.length;
    return { docs: filtered.slice(0, count).map(row => ({ id: row.id, data: () => structuredClone(row.data) })) };
  }
};

const uid = "firebase-owner-uid";
const adapter = createFirestoreFamilyVaultRemoteAdapter({ db, uid, sdk });
const profileId = "owner";
const profilePath = `users/${uid}/familyVaultProfiles/${profileId}`;
const epoch1 = await createFamilyVaultEpochManifest({
  epoch: 1, prevEpoch: 0, prevManifestHash: "genesis", keyVersion: 1,
  createdAt: "2026-12-18T12:00:00.000Z"
});
const epoch2 = await createFamilyVaultEpochManifest({
  epoch: 2, prevEpoch: 1, prevManifestHash: epoch1.manifestHash, keyVersion: 2,
  createdAt: "2026-12-19T12:00:00.000Z"
});
const epoch3 = await createFamilyVaultEpochManifest({
  epoch: 3, prevEpoch: 2, prevManifestHash: epoch2.manifestHash, keyVersion: 3,
  createdAt: "2026-12-20T12:00:00.000Z"
});
for (const manifest of [epoch1, epoch2, epoch3]) {
  store.set(profilePath + "/epochManifests/" + manifest.epoch, manifest);
}
store.set(profilePath + "/epochAnchor/current", {
  epoch: 3, status: "active", manifestHash: epoch3.manifestHash,
  prevManifestHash: epoch3.prevManifestHash, updatedAt: "2026-12-20T12:00:00.000Z"
});
assert.deepEqual(await adapter.readEpochAnchor(profileId), {
  epoch: 3, status: "active", manifestHash: epoch3.manifestHash,
  prevManifestHash: epoch3.prevManifestHash
});
const tamperedEpoch2 = { ...epoch2, keyVersion: 99 };
store.set(profilePath + "/epochManifests/2", tamperedEpoch2);
await assert.rejects(() => adapter.readEpochAnchor(profileId), /hash criptográfico/);
store.set(profilePath + "/epochManifests/2", epoch2);
const opId = "outbox:" + "a".repeat(64);
const documentId = "op_" + "b".repeat(64);
const data = {
  application: "NIUMI-FAMILY-SYNC",
  schemaVersion: 1,
  profileId,
  operationId: opId,
  epoch: 3,
  familyEncrypted: true,
  packet: {
    application: "NIUMI-FAMILY-DATA",
    version: 1,
    profileId,
    store: "outbox",
    recordId: opId,
    envelope: {
      application: "NIUMI-VAULT-DATA",
      version: 1,
      cipher: "AES-256-GCM",
      iv: "AAECAwQFBgcICQoL",
      data: "AQIDBAUGBwgJCgsMDQ4PEA=="
    }
  },
  createdAt: "2026-12-20T12:00:00.000Z"
};

assert.deepEqual(await adapter.createIfAbsent(profileId, documentId, data), data);
assert.deepEqual(await adapter.createIfAbsent(profileId, documentId, data), data,
  "same operation retry must be idempotent");

// A recipient authenticates with their own UID but addresses the owner's
// namespace. This is the bridge required by recipient grants; it must never
// silently write under users/{recipientUid}.
const recipientUid = "firebase-recipient-uid";
const recipientAdapter = createFirestoreFamilyVaultRemoteAdapter({
  db, uid: recipientUid, ownerUid: uid, sdk
});
assert.deepEqual(await recipientAdapter.readEpochAnchor(profileId), {
  epoch: 3, status: "active", manifestHash: epoch3.manifestHash,
  prevManifestHash: epoch3.prevManifestHash
});
const recipientDocumentId = "op_" + "e".repeat(64);
const recipientOperationId = "outbox:" + "f".repeat(64);
const recipientData = {
  ...data, operationId: recipientOperationId,
  packet: { ...data.packet, recordId: recipientOperationId }
};
assert.deepEqual(await recipientAdapter.createIfAbsent(profileId, recipientDocumentId, recipientData), recipientData);
assert.equal(store.has(`users/${uid}/familyVaultProfiles/${profileId}/operations/${recipientDocumentId}`), true,
  "recipient writes must target the owner's granted profile namespace");
assert.equal(store.has(`users/${recipientUid}/familyVaultProfiles/${profileId}/operations/${recipientDocumentId}`), false,
  "recipient writes must not create a shadow namespace under the recipient UID");
store.set(`users/${uid}/familyVaultProfiles/${profileId}/operations/op_${"c".repeat(64)}`, {
  ...data, operationId: "outbox:" + "d".repeat(64), epoch: 2
});
await assert.rejects(
  () => adapter.createIfAbsent(profileId, documentId, { ...data, operationId: "outbox:" + "c".repeat(64) }),
  /protocolo E2EE/
);
await assert.rejects(
  () => adapter.createIfAbsent("paty", documentId, data),
  /protocolo E2EE/
);
const page = await adapter.listPage(profileId, null, 10, 3);
assert.equal(page.documents.length, 2, "old-epoch operations must not block the active-epoch scan");
assert.ok(page.documents.every(item => item.data.epoch === 3), "Only active-epoch operations are returned");
assert.deepEqual(new Set(page.documents.map(item => item.documentId)), new Set([documentId, recipientDocumentId]),
  "Owner and recipient operations in the active epoch are both returned");
assert.equal(typeof page.nextCursor, "string",
  "A short non-empty final page must advance the durable cursor.");
const exhausted = await adapter.listPage(profileId, page.nextCursor, 10, 3);
assert.equal(exhausted.documents.length, 0);
assert.equal(exhausted.nextCursor, null,
  "An empty page must not manufacture a new cursor.");
await assert.rejects(() => adapter.listPage(profileId, null, 101, 3), /página/);
store.set(profilePath + "/epochAnchor/current", {
  epoch: 4, status: "active", manifestHash: "f".repeat(64),
  prevManifestHash: epoch3.manifestHash, updatedAt: "2026-12-20T12:00:00.000Z"
});
await assert.rejects(() => adapter.readEpochAnchor(profileId), /manifiesto/);
store.set(profilePath + "/epochAnchor/current", {
  epoch: 3, status: "migrating", manifestHash: epoch3.manifestHash,
  prevManifestHash: epoch3.prevManifestHash, updatedAt: "2026-12-20T12:00:00.000Z"
});
await assert.rejects(() => adapter.readEpochAnchor(profileId), /inactiva/);
console.log("NIÚMI Firestore Family Vault adapter: PASS");
