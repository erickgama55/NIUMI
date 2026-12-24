import assert from "node:assert/strict";
import { readFamilyVaultRotationSnapshot } from "../family-vault-rotation-snapshot.mjs";

class Request {}
class SnapshotDB {
  constructor(seed) {
    this.data = new Map(Object.entries(seed).map(([name, rows]) =>
      [name, new Map(rows.map(row => [row.id, structuredClone(row)]))]));
    this.objectStoreNames = { contains: name => this.data.has(name) };
    this.readTransactions = 0;
  }
  transaction(names, mode) {
    assert.equal(mode, "readonly", "El snapshot jamás debe abrir una transacción de escritura.");
    const list = Array.isArray(names) ? names : [names];
    this.readTransactions++;
    const view = new Map(list.map(name => [name, this.data.get(name)]));
    let pending = 0, scheduled = false, settled = false;
    const tx = { error: null, oncomplete: null, onabort: null, onerror: null };
    const finish = () => {
      if (pending || scheduled || settled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (pending || settled) return;
        settled = true;
        tx.oncomplete?.();
      });
    };
    tx.abort = () => {
      if (settled) return;
      settled = true;
      tx.error = new Error("aborted");
      queueMicrotask(() => tx.onabort?.());
    };
    tx.objectStore = name => {
      if (!view.has(name)) throw new Error("store not in transaction");
      const map = view.get(name);
      return {
        getAll() {
          const req = new Request();
          pending++; scheduled = false;
          queueMicrotask(() => {
            if (settled) return;
            req.result = [...map.values()].map(row => structuredClone(row));
            req.onsuccess?.();
            pending--; finish();
          });
          return req;
        }
      };
    };
    return tx;
  }
}

const storeMap = {
  records: "profileVaultRecords",
  preferences: "profileVaultPreferences",
  outbox: "profileVaultOutbox",
  inbox: "profileVaultInbox",
  vectorClocks: "profileVaultClocks",
  meta: "vaultMeta"
};
const seed = {
  profileVaultRecords: [{ id: "owner::record:1", encrypted: true }],
  profileVaultPreferences: [{ id: "owner::theme", encrypted: true }],
  profileVaultOutbox: [{ id: "owner::op:1", encrypted: true }],
  profileVaultInbox: [{ id: "owner::inbox:1", status: "pending" }],
  profileVaultClocks: [{ id: "clock:owner:record:1", clock: { device: 1 } }],
  vaultMeta: [
    { id: "familyVaultInboxCursor:owner", value: "cursor-1" },
    { id: "familyVaultEpoch", value: { epochId: "epoch-1" } },
    { id: "unrelated", value: true }
  ]
};
const db = new SnapshotDB(seed);
const externalSnapshot = {
  revision: "backup-fito-revision-7",
  backups: [{ id: "backup-1", envelope: "opaque" }],
  fito: [{ id: "fito-1", envelope: "opaque" }]
};

const snapshot = await readFamilyVaultRotationSnapshot({ db, storeMap, externalSnapshot });
assert.equal(db.readTransactions, 1, "Todos los almacenes locales deben leerse en una sola transacción.");
assert.equal(snapshot.records.length, 1);
assert.equal(snapshot.preferences.length, 1);
assert.equal(snapshot.outbox.length, 1);
assert.equal(snapshot.inbox.length, 1);
assert.equal(snapshot.vectorClocks.length, 1);
assert.equal(snapshot.inboxCursors.length, 1);
assert.equal(snapshot.inboxCursors[0].value, "cursor-1");
assert.equal(snapshot.backups.length, 1);
assert.equal(snapshot.fito.length, 1);
assert.equal(snapshot.externalRevision, "backup-fito-revision-7");
assert.equal(snapshot.writesNothing, true);
assert.equal(snapshot.snapshotBoundary, "indexeddb-readonly-transaction-plus-versioned-external-snapshot");
assert.equal(db.data.get("profileVaultRecords").size, 1, "La lectura no debe modificar datos.");

await assert.rejects(
  readFamilyVaultRotationSnapshot({ db, storeMap: { ...storeMap, vectorClocks: "missing" }, externalSnapshot }),
  /no existe/
);
await assert.rejects(
  readFamilyVaultRotationSnapshot({ db, storeMap, externalSnapshot: { backups: [], fito: [] } }),
  /instantánea versionada/
);
await assert.rejects(
  readFamilyVaultRotationSnapshot({ db, storeMap: { ...storeMap, meta: "profileVaultInbox" }, externalSnapshot }),
  /compartir el mismo almacén/
);

console.log("Family Vault rotation snapshot tests passed.");
