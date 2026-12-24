import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey, encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { createFamilyVaultRemoteEnvelope } from "../family-vault-remote-transport.mjs";
import { acceptFamilyVaultInboxPage, listFamilyVaultInbox } from "../family-vault-inbox.mjs";

const { key: familyKey } = await createVault("family-inbox-test-passphrase");
const { key: profileKey } = await createFamilyProfileDataKey("erick", familyKey);
const operationId = `outbox:${"c".repeat(64)}`;
const operation = {
  opId: "mutation:12345678-1234-4234-8234-123456789abc",
  entity: "record", action: "upsert", id: "private-record",
  profileId: "erick", payload: { id: "private-record", data: { note: "dato privado" } },
  createdAt: "2026-12-20T12:00:00.000Z"
};
const packet = await encryptFamilyProfileValue("erick", "outbox", operationId, operation, profileKey);
const epochId = "b".repeat(64);
const epochSequence = 2;
const activeEpoch = { manifest: { epochId, epochSequence, profileIds: ["erick"] } };
const row = {
  opId: operationId, profileId: "erick", kind: "family-outbox-v1",
  familyEncrypted: true, packet, epochId, createdAt: "2026-12-20T12:00:00.000Z"
};
const envelope = await createFamilyVaultRemoteEnvelope(row, { epochId, epochSequence });

class MemoryInboxAdapter {
  inbox = new Map();
  cursors = new Map();
  fail = false;
  async getInboxCursor(profileId) { return this.cursors.get(profileId) ?? null; }
  async listInbox(profileId, limit) {
    return [...this.inbox.values()].filter(item => item.profileId === profileId).slice(0, limit);
  }
  async acceptInboxAndCursor(profileId, rows, cursor, expectedCursor) {
    if ((this.cursors.get(profileId) ?? null) !== (expectedCursor ?? null)) {
      throw new Error("stale inbox cursor rejected");
    }
    const nextInbox = new Map(this.inbox);
    for (const item of rows) {
      const key = `${profileId}/${item.opId}`;
      const existing = nextInbox.get(key);
      if (existing && JSON.stringify(existing) !== JSON.stringify(item)) {
        throw new Error("Inbox operation identity collision.");
      }
      nextInbox.set(key, structuredClone(item));
    }
    const nextCursors = new Map(this.cursors);
    nextCursors.set(profileId, cursor);
    if (this.fail) throw new Error("simulated transaction failure");
    this.inbox = nextInbox;
    this.cursors = nextCursors;
  }
}
const adapter = new MemoryInboxAdapter();
const accepted = await acceptFamilyVaultInboxPage({
  profileId: "erick", documents: [{ documentId: envelope.documentId, data: envelope.data }],
  nextCursor: "cursor-1", expectedCursor: null, adapter, activeEpoch
});
assert.deepEqual(accepted, { profileId: "erick", accepted: 1, nextCursor: "cursor-1" });

// A v2 document is never accepted through the legacy no-epoch inbox path.
await assert.rejects(() => acceptFamilyVaultInboxPage({
  profileId: "erick", documents: [{ documentId: envelope.documentId, data: envelope.data }],
  nextCursor: "legacy-path", expectedCursor: "cursor-1", adapter
}), /protocolo o época activa/);
assert.equal((await listFamilyVaultInbox({ profileId: "erick", adapter })).length, 1);
assert.equal(JSON.stringify(await listFamilyVaultInbox({ profileId: "erick", adapter })).includes("dato privado"), false);

// Replayed pages are idempotent and retain the same cursor.
await acceptFamilyVaultInboxPage({
  profileId: "erick", documents: [{ documentId: envelope.documentId, data: envelope.data }],
  nextCursor: "cursor-1", expectedCursor: "cursor-1", adapter, activeEpoch
});
assert.equal((await listFamilyVaultInbox({ profileId: "erick", adapter })).length, 1);

// A failed atomic write must not advance the cursor or insert rows.
const before = await adapter.getInboxCursor("erick");
adapter.fail = true;
await assert.rejects(() => acceptFamilyVaultInboxPage({
  profileId: "erick", documents: [], nextCursor: "cursor-2", expectedCursor: "cursor-1", adapter, activeEpoch
}), /simulated transaction failure/);
assert.equal(await adapter.getInboxCursor("erick"), before);
adapter.fail = false;

// A page fetched from cursor-1 cannot commit after another worker advanced it.
adapter.cursors.set("erick", "cursor-newer");
await assert.rejects(() => acceptFamilyVaultInboxPage({
  profileId: "erick", documents: [], nextCursor: "cursor-stale",
  expectedCursor: "cursor-1", adapter
}), /stale inbox cursor rejected/);
assert.equal(await adapter.getInboxCursor("erick"), "cursor-newer");

// Profile isolation and malformed remote documents fail closed.
assert.deepEqual(await listFamilyVaultInbox({ profileId: "paty", adapter }), [], "Profiles must never see another profile's inbox rows.");
await assert.rejects(() => acceptFamilyVaultInboxPage({
  profileId: "paty", documents: [{ documentId: envelope.documentId, data: envelope.data }],
  nextCursor: "x", expectedCursor: "cursor-1", adapter, activeEpoch
}), /época activa no incluye una secuencia válida para este perfil/);
await assert.rejects(() => acceptFamilyVaultInboxPage({
  profileId: "erick", documents: [{ documentId: "bad", data: envelope.data }],
  nextCursor: "x", adapter, activeEpoch
}), /Documento remoto inválido/);


await assert.rejects(() => acceptFamilyVaultInboxPage({
  profileId: "erick", documents: [{ documentId: envelope.documentId, data: envelope.data }],
  nextCursor: "cursor-bad-epoch", expectedCursor: "cursor-newer", adapter,
  activeEpoch: { manifest: { epochId, epochSequence: 3, profileIds: ["erick"] } }
}), /época activa/);

console.log("NIÚMI family vault inbox persistence contract: PASS");
