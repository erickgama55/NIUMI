import assert from "node:assert/strict";
import { createFirestoreFamilyVaultRemoteAdapter } from "../firestore-family-vault-remote-adapter.mjs";

const store = new Map();
const db = {};
const sdk = {
  collection(_db, ...parts) { return { path: parts.join("/") }; },
  doc(collectionRef, id) { return { path: collectionRef.path + "/" + id, id }; },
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
      .sort((a, b) => a.data.createdAt.localeCompare(b.data.createdAt) || a.id.localeCompare(b.id));
    const filteredByEpoch = rows.filter(row => query.constraints
      .filter(x => x.type === "where")
      .every(x => x.operator === "==" && row.data[x.field] === x.value));
    const after = query.constraints.find(x => x.type === "startAfter");
    const filtered = after ? filteredByEpoch.filter(row =>
      row.data.createdAt > after.createdAt ||
      (row.data.createdAt === after.createdAt && row.id > after.id)) : filteredByEpoch;
    const count = query.constraints.find(x => x.type === "limit").value;
    return { docs: filtered.slice(0, count).map(row => ({ id: row.id, data: () => structuredClone(row.data) })) };
  }
};

const uid = "firebase-owner-uid";
const adapter = createFirestoreFamilyVaultRemoteAdapter({ db, uid, sdk });
const profileId = "owner";
const opId = "outbox:" + "a".repeat(64);
const documentId = "op_" + "b".repeat(64);
const data = {
  application: "NIUMI-FAMILY-SYNC",
  schemaVersion: 1,
  profileId,
  operationId: opId,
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
await assert.rejects(
  () => adapter.createIfAbsent(profileId, documentId, { ...data, operationId: "outbox:" + "c".repeat(64) }),
  /protocolo E2EE/
);
await assert.rejects(
  () => adapter.createIfAbsent("paty", documentId, data),
  /protocolo E2EE/
);
const page = await adapter.listPage(profileId, null, 10);
assert.equal(page.documents.length, 1);
assert.equal(page.documents[0].documentId, documentId);
assert.equal(typeof page.nextCursor, "string",
  "A short non-empty final page must advance the durable cursor.");
const exhausted = await adapter.listPage(profileId, page.nextCursor, 10);
assert.equal(exhausted.documents.length, 0);
assert.equal(exhausted.nextCursor, null,
  "An empty page must not manufacture a new cursor.");
await assert.rejects(() => adapter.listPage(profileId, null, 101), /página/);

// Epoch v2 documents are accepted and queries are constrained to the active
// epoch before pagination, so stale rows cannot poison the active scan.
const epochId = "c".repeat(64);
const epochData = {
  ...data,
  schemaVersion: 2,
  epoch: 3,
  epochSequence: 3,
  epochId
};
const epochDocumentId = "op_" + "d".repeat(64);
await adapter.createIfAbsent(profileId, epochDocumentId, epochData);
const activePage = await adapter.listPage(profileId, null, 10, { epochId, epochSequence: 3 });
assert.equal(activePage.documents.length, 1);
assert.equal(activePage.documents[0].documentId, epochDocumentId);
assert.equal(activePage.documents[0].data.epochId, epochId);
assert.equal(typeof activePage.nextCursor, "string");
await assert.rejects(
  () => adapter.listPage(profileId, activePage.nextCursor, 10, { epochId: "e".repeat(64), epochSequence: 4 }),
  /otra época/
);
const nextEpoch = await adapter.listPage(profileId, null, 10, { epochId: "e".repeat(64), epochSequence: 4 });
assert.equal(nextEpoch.documents.length, 0, "A stale epoch document must not enter a new epoch page.");

const remoteManifest = (overrides = {}) => ({
  application: "NIUMI-FAMILY-EPOCH", version: 1,
  algorithm: "HKDF-SHA256-HMAC-SHA256", vaultId: "vault-" + "a".repeat(32),
  epochId: "1".repeat(64), epochSequence: 1, previousEpochId: null,
  restoreFingerprint: "2".repeat(64), profileIds: ["owner"],
  createdAt: "2026-12-23T12:00:00.000Z", authenticator: "A".repeat(43) + "=",
  ...overrides
});
const fingerprintOf = async value => {
  const bytes = new TextEncoder().encode(JSON.stringify(value, Object.keys(value).sort()));
  // The production canonicalizer sorts keys recursively; fixtures below are
  // flat, so this yields the same byte sequence for these manifest objects.
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
};
const genesis = remoteManifest();
const fp1 = await fingerprintOf(genesis);
assert.deepEqual(await adapter.publishEpochState(genesis, fp1),
  { status: "published", transition: "genesis", fingerprint: fp1 });
const publishedGenesis = await adapter.readEpochState();
assert.equal(publishedGenesis.head.manifestFingerprint, fp1);
assert.equal(publishedGenesis.manifest.epochId, genesis.epochId);
assert.deepEqual(await adapter.publishEpochState(genesis, fp1),
  { status: "already-published", fingerprint: fp1 },
  "publishing the exact current state again must be idempotent");
assert.deepEqual(await adapter.publishEpochState({ ...genesis, authenticated: true }, fp1),
  { status: "already-published", fingerprint: fp1 },
  "runtime-only authentication marker must not enter the canonical remote manifest");

const grown = remoteManifest({ profileIds: ["owner", "paty"] });
const fp2 = await fingerprintOf(grown);
assert.deepEqual(await adapter.publishEpochState(grown, fp2),
  { status: "published", transition: "profile-growth", fingerprint: fp2 });
const advanced = remoteManifest({
  epochId: "6".repeat(64), epochSequence: 2, previousEpochId: genesis.epochId,
  restoreFingerprint: "7".repeat(64), profileIds: ["owner", "paty"]
});
const fp3 = await fingerprintOf(advanced);
assert.deepEqual(await adapter.publishEpochState(advanced, fp3),
  { status: "published", transition: "advance", fingerprint: fp3 });
assert.equal((await adapter.readEpochState()).manifest.epochId, advanced.epochId);
const predecessors = await adapter.readEpochManifestsByEpochId(genesis.epochId);
assert.deepEqual(predecessors.documents.map(item => item.fingerprint).sort(), [fp1, fp2].sort(),
  "profile growth may legitimately retain multiple immutable manifests for one epoch identity");
assert.equal(predecessors.documents.every(item => item.manifest.epochId === genesis.epochId), true);
assert.equal(predecessors.nextCursor, null);
const firstManifestPage = await adapter.readEpochManifestsByEpochId(genesis.epochId, null, 1);
assert.equal(firstManifestPage.documents.length, 1);
assert.equal(typeof firstManifestPage.nextCursor, "string",
  "manifest history must expose a continuation cursor when a page is full");
const secondManifestPage = await adapter.readEpochManifestsByEpochId(
  genesis.epochId, firstManifestPage.nextCursor, 1
);
assert.equal(secondManifestPage.documents.length, 1);
assert.equal(typeof secondManifestPage.nextCursor, "string",
  "a full page may require one final empty read to confirm exhaustion");
assert.notEqual(firstManifestPage.documents[0].fingerprint, secondManifestPage.documents[0].fingerprint);
const finalManifestPage = await adapter.readEpochManifestsByEpochId(
  genesis.epochId, secondManifestPage.nextCursor, 1
);
assert.equal(finalManifestPage.documents.length, 0);
assert.equal(finalManifestPage.nextCursor, null);
await assert.rejects(() => adapter.readEpochManifestsByEpochId(
  "f".repeat(64), firstManifestPage.nextCursor, 1
), /incompatible/);
assert.deepEqual((await adapter.readEpochManifestsByEpochId("f".repeat(64))).documents, []);
await assert.rejects(() => adapter.readEpochManifestsByEpochId("invalid"), /Identidad de época/);
const fork = remoteManifest({
  epochId: "8".repeat(64), epochSequence: 2, previousEpochId: genesis.epochId,
  profileIds: ["owner", "paty"]
});
await assert.rejects(async () => adapter.publishEpochState(fork, await fingerprintOf(fork)), /exactamente una época/);
const otherVault = remoteManifest({ vaultId: "vault-" + "b".repeat(32) });
await assert.rejects(async () => adapter.publishEpochState(otherVault, await fingerprintOf(otherVault)), /cambiar la identidad/);
const invalidGrowth = { ...advanced, epochSequence: 3 };
await assert.rejects(async () => adapter.publishEpochState(invalidGrowth, await fingerprintOf(invalidGrowth)), /crecimiento remoto/);
await assert.rejects(() => adapter.publishEpochState(genesis, "a".repeat(64)), /huella SHA-256/);

console.log("NIÚMI Firestore Family Vault adapter: PASS");
