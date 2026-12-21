import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey, encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { syncFamilyVaultOnce, FAMILY_VAULT_SYNC_ENGINE } from "../family-vault-sync-engine.mjs";

const { key: familyKey } = await createVault("sync-engine-test-passphrase");
const { key: profileKey } = await createFamilyProfileDataKey("erick", familyKey);
const physicalId = `outbox:${"a".repeat(64)}`;
const operation = {
  opId: "record:weight-entry-1", entity: "record", action: "upsert",
  id: "weight-entry-1", profileId: "erick",
  payload: { id: "weight-entry-1", data: { weight: 88.4 } },
  createdAt: "2026-12-20T12:00:00.000Z"
};
const packet = await encryptFamilyProfileValue("erick", "outbox", physicalId, operation, profileKey);
const row = {
  opId: physicalId, profileId: "erick", kind: "family-outbox-v1",
  familyEncrypted: true, packet, createdAt: "2026-12-20T12:00:00.000Z"
};

const state = { pending: [row], inbox: [], cursor: null, uploaded: [] };
const remoteDocs = new Map();
const local = {
  async listPending(profileId, limit) {
    assert.equal(profileId, "erick");
    return state.pending.slice(0, limit);
  },
  async markUploaded(profileId, opId, documentId) {
    state.uploaded.push({ profileId, opId, documentId });
    state.pending = state.pending.filter(item => item.opId !== opId);
  },
  async getCursor() { return state.cursor; },
  async acceptInboxAndCursor(profileId, rows, cursor) {
    assert.equal(profileId, "erick");
    const next = [...state.inbox];
    for (const remoteRow of rows) if (!next.some(item => item.opId === remoteRow.opId)) next.push(remoteRow);
    state.inbox = next;
    state.cursor = cursor;
  }
};
const remote = {
  async createIfAbsent(profileId, documentId, data) {
    assert.equal(profileId, "erick");
    if (!remoteDocs.has(documentId)) remoteDocs.set(documentId, structuredClone(data));
    return remoteDocs.get(documentId);
  },
  async listPage(profileId, cursor, limit) {
    assert.equal(profileId, "erick");
    assert.equal(cursor, null);
    assert.equal(limit, 50);
    return { documents: [...remoteDocs].map(([documentId, data]) => ({ documentId, data })), nextCursor: "page-1" };
  }
};

const result = await syncFamilyVaultOnce({ profileId: "erick", local, remote });
assert.deepEqual(
  { uploaded: result.uploaded, downloaded: result.downloaded, nextCursor: result.nextCursor },
  { uploaded: 1, downloaded: 1, nextCursor: "page-1" }
);
assert.equal(state.pending.length, 0);
assert.equal(state.uploaded.length, 1);
assert.equal(state.inbox.length, 1);
assert.equal(state.cursor, "page-1");

// A retry is idempotent: no pending upload remains and inbox does not duplicate.
remote.listPage = async () => ({
  documents: [...remoteDocs].map(([documentId, data]) => ({ documentId, data })),
  nextCursor: "page-1"
});
const retry = await syncFamilyVaultOnce({ profileId: "erick", local, remote });
assert.equal(retry.uploaded, 0);
assert.equal(retry.downloaded, 1);
assert.equal(state.inbox.length, 1);

// A conflicting remote document is never overwritten or acknowledged.
const collisionLocal = {
  ...local,
  async listPending() { return [row]; },
  async markUploaded() { assert.fail("No debe confirmarse una colisión."); },
  async getCursor() { return null; },
  async acceptInboxAndCursor() {}
};
const collisionRemote = {
  async createIfAbsent(profileId, documentId, data) { return { ...data, injected: true }; },
  async listPage() { return { documents: [], nextCursor: null }; }
};
await assert.rejects(
  () => syncFamilyVaultOnce({ profileId: "erick", local: collisionLocal, remote: collisionRemote }),
  /no coincide/
);
assert.equal(FAMILY_VAULT_SYNC_ENGINE.remoteWrites, "immutable-create-if-absent");

// Cross-profile local rows fail before any remote write.
const foreignLocal = { ...local, async listPending() { return [{ ...row, profileId: "paty" }]; } };
let wrote = false;
const guardedRemote = { ...remote, async createIfAbsent() { wrote = true; }, async listPage() { return { documents: [], nextCursor: null }; } };
await assert.rejects(
  () => syncFamilyVaultOnce({ profileId: "erick", local: foreignLocal, remote: guardedRemote }),
  /otro perfil/
);
assert.equal(wrote, false);

console.log("NIÚMI family-vault sync engine: PASS");
