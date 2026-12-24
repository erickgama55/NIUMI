import assert from "node:assert/strict";
import { createFirestoreFamilyVaultRemoteAdapter } from "../firestore-family-vault-remote-adapter.mjs";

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
      .sort((a, b) => a.data.createdAt.localeCompare(b.data.createdAt) || a.id.localeCompare(b.id));
    const after = query.constraints.find(x => x.type === "startAfter");
    const filtered = after ? rows.filter(row =>
      row.data.createdAt > after.createdAt ||
      (row.data.createdAt === after.createdAt && row.id > after.id)) : rows;
    const count = query.constraints.find(x => x.type === "limit").value;
    return { docs: filtered.slice(0, count).map(row => ({ id: row.id, data: () => structuredClone(row.data) })) };
  }
};

const uid = "firebase-owner-uid";
const adapter = createFirestoreFamilyVaultRemoteAdapter({ db, uid, sdk });
const profileId = "owner";
const profilePath = `users/${uid}/familyVaultProfiles/${profileId}`;
store.set(profilePath + "/epochAnchor/current", {
  epoch: 3, status: "active", manifestHash: "manifest-3",
  prevManifestHash: "manifest-2", updatedAt: "2026-12-20T12:00:00.000Z"
});
store.set(profilePath + "/epochManifests/3", {
  epoch: 3, prevEpoch: 2, manifestHash: "manifest-3",
  prevManifestHash: "manifest-2", keyVersion: 3, createdAt: "2026-12-20T12:00:00.000Z"
});
assert.deepEqual(await adapter.readEpochAnchor(profileId), {
  epoch: 3, status: "active", manifestHash: "manifest-3", prevManifestHash: "manifest-2"
});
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
assert.equal(page.documents.length, 1, "old-epoch operations must not block the active-epoch scan");
assert.equal(page.documents[0].data.epoch, 3);
assert.equal(page.documents[0].documentId, documentId);
assert.equal(typeof page.nextCursor, "string",
  "A short non-empty final page must advance the durable cursor.");
const exhausted = await adapter.listPage(profileId, page.nextCursor, 10, 3);
assert.equal(exhausted.documents.length, 0);
assert.equal(exhausted.nextCursor, null,
  "An empty page must not manufacture a new cursor.");
await assert.rejects(() => adapter.listPage(profileId, null, 101, 3), /página/);
store.set(profilePath + "/epochAnchor/current", {
  epoch: 4, status: "active", manifestHash: "manifest-4",
  prevManifestHash: "manifest-3", updatedAt: "2026-12-20T12:00:00.000Z"
});
await assert.rejects(() => adapter.readEpochAnchor(profileId), /manifiesto/);
store.set(profilePath + "/epochAnchor/current", {
  epoch: 3, status: "migrating", manifestHash: "manifest-3",
  prevManifestHash: "manifest-2", updatedAt: "2026-12-20T12:00:00.000Z"
});
await assert.rejects(() => adapter.readEpochAnchor(profileId), /inactiva/);
console.log("NIÚMI Firestore Family Vault adapter: PASS");
