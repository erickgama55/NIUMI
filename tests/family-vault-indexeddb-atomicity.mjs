import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createProfileNamespaceAdapter } from "../family-vault-runtime.mjs";

const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
const requestValue = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
});
const transactionDone = tx => new Promise((resolve,reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
});

const dbName = "niumi-family-vault-atomicity-" + crypto.randomUUID();
const open = indexedDB.open(dbName, 1);
open.onupgradeneeded = () => {
  const db = open.result;
  const records = db.createObjectStore("profileVaultRecords", { keyPath: "id" });
  records.createIndex("uniqueToken", "token", { unique: true });
  db.createObjectStore("profileVaultPreferences", { keyPath: "id" });
  db.createObjectStore("profileVaultOutbox", { keyPath: "id" });
  db.createObjectStore("profileVaultInbox", { keyPath: "id" });
  db.createObjectStore("profileVaultClocks", { keyPath: "id" });
  db.createObjectStore("vaultMeta", { keyPath: "id" });
};
let db = await requestValue(open);
let adapter = createProfileNamespaceAdapter(db);
const opId = "outbox:atomicity-regression";
const inboxId = "owner::" + opId;
const clockId = "clock:atomicity-regression";
const packet = { version: 1, ciphertext: "opaque-test-packet" };
const inboxRow = {
  id: inboxId, opId, profileId: "owner", kind: "family-outbox-v1",
  familyEncrypted: true, packet, status: "pending"
};
const initialClock = {
  id: clockId, version: 1, clock: { "device-a": 1 },
  lastApplied: { opId: "outbox:prior", action: "upsert", entity: "record", clock: { "device-a": 1 } },
  frontier: [{ opId: "outbox:prior", action: "upsert", entity: "record", clock: { "device-a": 1 } }]
};
{
  const tx = db.transaction(["profileVaultRecords", "profileVaultInbox", "profileVaultClocks"], "readwrite");
  tx.objectStore("profileVaultRecords").put({
    id: "existing-row", encrypted: true, envelope: { ciphertext: "existing" }, token: "unique-collision"
  });
  tx.objectStore("profileVaultInbox").put(inboxRow);
  tx.objectStore("profileVaultClocks").put(initialClock);
  await transactionDone(tx);
}
const inboxUpdate = {
  id: inboxId, expectedOpId: opId, expectedProfileId: "owner",
  expectedPacketFingerprint: stable(packet), status: "applied"
};
const causalStateUpdate = {
  id: clockId, profileId: "owner",
  operation: {
    opId, entity: "record", action: "upsert", id: "atomicity-record",
    clock: { "device-a": 2 }, deviceId: "device-a"
  }
};
await assert.rejects(
  () => adapter.applyBatchWithInbox({
    puts: [{
      store: "vaultRecords",
      row: {
        id: "new-row", encrypted: true, envelope: { ciphertext: "new" },
        token: "unique-collision"
      }
    }],
    inboxUpdate, causalStateUpdate
  }),
  error => error instanceof Error,
  "An IndexedDB uniqueness failure must reject the transaction."
);
{
  const tx = db.transaction(["profileVaultRecords", "profileVaultInbox", "profileVaultClocks"], "readonly");
  const records = tx.objectStore("profileVaultRecords");
  const inbox = tx.objectStore("profileVaultInbox");
  const clocks = tx.objectStore("profileVaultClocks");
  assert.equal(await requestValue(records.get("new-row")), undefined,
    "Failed domain writes must not leave a partial record.");
  assert.equal((await requestValue(records.get("existing-row"))).token, "unique-collision");
  assert.equal((await requestValue(inbox.get(inboxId))).status, "pending",
    "Inbox status must roll back with the failed domain write.");
  assert.deepEqual(await requestValue(clocks.get(clockId)), initialClock,
    "Causal clock and frontier must roll back with the failed domain write.");
  await transactionDone(tx);
}
const retry = await adapter.applyBatchWithInbox({
  puts: [{
    store: "vaultRecords",
    row: {
      id: "new-row", encrypted: true, envelope: { ciphertext: "new" },
      token: "unique-after-retry"
    }
  }],
  inboxUpdate, causalStateUpdate
});
assert.equal(retry.status, "applied");
{
  const tx = db.transaction(["profileVaultRecords", "profileVaultInbox", "profileVaultClocks"], "readonly");
  assert.equal((await requestValue(tx.objectStore("profileVaultRecords").get("new-row"))).token, "unique-after-retry");
  assert.equal((await requestValue(tx.objectStore("profileVaultInbox").get(inboxId))).status, "applied");
  const clock = await requestValue(tx.objectStore("profileVaultClocks").get(clockId));
  assert.deepEqual(clock.lastApplied.clock, { "device-a": 2 });
  assert.equal(clock.frontier.length, 1);
  await transactionDone(tx);
}
// Persisted causal-frontier corruption must fail closed without advancing the inbox or domain row.
const malformedOpId = "outbox:malformed-frontier";
const malformedInboxId = "owner::" + malformedOpId;
const malformedClockId = "clock:malformed-frontier";
const malformedPacket = { version: 1, ciphertext: "opaque-malformed-frontier-packet" };
const malformedInboxRow = {
  id: malformedInboxId, opId: malformedOpId, profileId: "owner",
  kind: "family-outbox-v1", familyEncrypted: true, packet: malformedPacket, status: "pending"
};
const malformedClockRow = {
  id: malformedClockId, version: 1,
  frontier: [{
    opId: "outbox:corrupt-prior", action: "upsert", entity: "record",
    clock: { "invalid device!": 1 }
  }]
};
{
  const tx = db.transaction(["profileVaultInbox", "profileVaultClocks"], "readwrite");
  tx.objectStore("profileVaultInbox").put(malformedInboxRow);
  tx.objectStore("profileVaultClocks").put(malformedClockRow);
  await transactionDone(tx);
}
await assert.rejects(
  () => adapter.applyBatchWithInbox({
    puts: [{
      store: "vaultRecords",
      row: { id: "must-not-apply", encrypted: true, envelope: { ciphertext: "new" } }
    }],
    inboxUpdate: {
      id: malformedInboxId, expectedOpId: malformedOpId, expectedProfileId: "owner",
      expectedPacketFingerprint: stable(malformedPacket), status: "applied"
    },
    causalStateUpdate: {
      id: malformedClockId, profileId: "owner",
      operation: {
        opId: "mutation:malformed-frontier", entity: "record", action: "upsert",
        id: "malformed-frontier-record", clock: { "device-a": 2 }
      }
    }
  }),
  /Contador causal inválido/,
  "A malformed persisted frontier must reject reconciliation."
);
{
  const tx = db.transaction(["profileVaultRecords", "profileVaultInbox", "profileVaultClocks"], "readonly");
  assert.equal(await requestValue(tx.objectStore("profileVaultRecords").get("must-not-apply")), undefined,
    "Corrupt causal state must never apply a domain mutation.");
  assert.equal((await requestValue(tx.objectStore("profileVaultInbox").get(malformedInboxId))).status, "pending",
    "Corrupt causal state must leave the inbox operation pending for safe handling.");
  assert.deepEqual(await requestValue(tx.objectStore("profileVaultClocks").get(malformedClockId)), malformedClockRow,
    "Corrupt causal state must remain unchanged after rejection.");
  await transactionDone(tx);
}
// A full causal frontier must not grow beyond its persisted safety bound.
const fullFrontierOpId = "outbox:full-frontier";
const fullFrontierInboxId = "owner::" + fullFrontierOpId;
const fullFrontierClockId = "clock:full-frontier";
const fullFrontierPacket = { version: 1, ciphertext: "opaque-full-frontier-packet" };
const fullFrontier = Array.from({ length: 256 }, (_, index) => ({
  opId: "outbox:retained-" + index, action: "upsert", entity: "record",
  clock: { "device-a": 1 }
}));
const fullFrontierRow = { id: fullFrontierClockId, version: 1, frontier: fullFrontier };
{
  const tx = db.transaction(["profileVaultInbox", "profileVaultClocks"], "readwrite");
  tx.objectStore("profileVaultInbox").put({
    id: fullFrontierInboxId, opId: fullFrontierOpId, profileId: "owner",
    kind: "family-outbox-v1", familyEncrypted: true, packet: fullFrontierPacket, status: "pending"
  });
  tx.objectStore("profileVaultClocks").put(fullFrontierRow);
  await transactionDone(tx);
}
await assert.rejects(
  () => adapter.applyBatchWithInbox({
    inboxUpdate: {
      id: fullFrontierInboxId, expectedOpId: fullFrontierOpId, expectedProfileId: "owner",
      expectedPacketFingerprint: stable(fullFrontierPacket), status: "applied"
    },
    causalStateUpdate: {
      id: fullFrontierClockId, profileId: "owner",
      operation: {
        opId: "mutation:overflow-frontier", entity: "record", action: "upsert",
        id: "overflow-frontier-record", clock: { "device-b": 1 }
      }
    }
  }),
  /La frontera causal excede el límite de operaciones/,
  "A concurrent operation must not persist a 257-entry causal frontier."
);
{
  const tx = db.transaction(["profileVaultInbox", "profileVaultClocks"], "readonly");
  assert.equal((await requestValue(tx.objectStore("profileVaultInbox").get(fullFrontierInboxId))).status, "pending",
    "A frontier-overflow rejection must leave the inbox pending.");
  assert.deepEqual(await requestValue(tx.objectStore("profileVaultClocks").get(fullFrontierClockId)), fullFrontierRow,
    "A frontier-overflow rejection must preserve the prior causal frontier.");
  await transactionDone(tx);
}
// Empty vector clocks are invalid at the atomic adapter boundary too.
await assert.rejects(
  () => adapter.applyBatchWithInbox({
    inboxUpdate: {
      id: "owner::empty-clock", expectedOpId: "outbox:empty-clock",
      expectedProfileId: "owner", expectedPacketFingerprint: "empty-clock-fingerprint",
      status: "applied"
    },
    causalStateUpdate: {
      id: "clock:empty-clock", profileId: "owner",
      operation: {
        opId: "mutation:empty-clock", entity: "record", action: "upsert",
        id: "empty-clock-record", clock: {}
      }
    }
  }),
  /El reloj causal debe incluir al menos un dispositivo/,
  "An empty vector clock must be rejected before opening a transaction."
);

// Concurrent delete versus update must be retained as an explicit conflict.
// Neither side may mutate the domain record until a causally later resolution.
const conflictInboxId = "owner::outbox:causal-delete-update";
const conflictClockId = "clock:causal-delete-update";
const conflictPacket = { version: 1, ciphertext: "opaque-delete-update-conflict" };
const conflictInboxRow = {
  id: conflictInboxId, opId: "outbox:causal-delete-update", profileId: "owner",
  kind: "family-outbox-v1", familyEncrypted: true, packet: conflictPacket, status: "pending"
};
const conflictClockRow = {
  id: conflictClockId, version: 1,
  clock: { "device-a-0001": 1 },
  lastApplied: { opId: "outbox:prior-delete", action: "delete", entity: "record", clock: { "device-a-0001": 1 } },
  frontier: [{ opId: "outbox:prior-delete", action: "delete", entity: "record", clock: { "device-a-0001": 1 } }]
};
{
  const tx = db.transaction(["profileVaultInbox", "profileVaultClocks"], "readwrite");
  tx.objectStore("profileVaultInbox").put(conflictInboxRow);
  tx.objectStore("profileVaultClocks").put(conflictClockRow);
  await transactionDone(tx);
}
const concurrentUpdate = await adapter.applyBatchWithInbox({
  puts: [{ store: "vaultRecords", row: { id: "must-wait-for-resolution", encrypted: true, envelope: { ciphertext: "opaque-update" } } }],
  inboxUpdate: {
    id: conflictInboxId, expectedOpId: conflictInboxRow.opId, expectedProfileId: "owner",
    expectedPacketFingerprint: stable(conflictPacket), status: "applied"
  },
  causalStateUpdate: {
    id: conflictClockId, profileId: "owner",
    operation: {
      opId: "outbox:causal-delete-update", entity: "record", action: "upsert",
      id: "causal-delete-update", clock: { "device-b-0001": 1 }
    }
  }
});
assert.equal(concurrentUpdate.status, "conflict",
  "Concurrent delete and upsert must be recorded as conflict.");
{
  const tx = db.transaction(["profileVaultRecords", "profileVaultInbox", "profileVaultClocks"], "readonly");
  assert.equal(await requestValue(tx.objectStore("profileVaultRecords").get("must-wait-for-resolution")), undefined,
    "Conflicting upsert must not modify domain data.");
  assert.equal((await requestValue(tx.objectStore("profileVaultInbox").get(conflictInboxId))).status, "conflict");
  const clock = await requestValue(tx.objectStore("profileVaultClocks").get(conflictClockId));
  assert.equal(clock.frontier.length, 2, "Both concurrent branches must remain in the causal frontier.");
  assert.deepEqual(clock.clock, { "device-a-0001": 1, "device-b-0001": 1 });
  await transactionDone(tx);
}
// Simulate an application restart while the conflict is unresolved. The
// persisted frontier and terminal inbox state must survive closing IndexedDB.
db.close();
const reopenedRequest = indexedDB.open(dbName, 1);
db = await requestValue(reopenedRequest);
adapter = createProfileNamespaceAdapter(db);
{
  const tx = db.transaction(["profileVaultInbox", "profileVaultClocks"], "readonly");
  assert.equal((await requestValue(tx.objectStore("profileVaultInbox").get(conflictInboxId))).status, "conflict",
    "Conflict status must survive an application restart.");
  const clock = await requestValue(tx.objectStore("profileVaultClocks").get(conflictClockId));
  assert.equal(clock.frontier.length, 2,
    "Both concurrent branches must survive an application restart.");
  assert.deepEqual(clock.clock, { "device-a-0001": 1, "device-b-0001": 1 });
  await transactionDone(tx);
}
// A later operation that observes both branches may resolve the conflict.
const resolutionInboxId = "owner::outbox:causal-resolution";
const resolutionPacket = { version: 1, ciphertext: "opaque-causal-resolution" };
{
  const tx = db.transaction(["profileVaultInbox"], "readwrite");
  tx.objectStore("profileVaultInbox").put({
    id: resolutionInboxId, opId: "outbox:causal-resolution", profileId: "owner",
    kind: "family-outbox-v1", familyEncrypted: true, packet: resolutionPacket, status: "pending"
  });
  await transactionDone(tx);
}
const resolved = await adapter.applyBatchWithInbox({
  puts: [{ store: "vaultRecords", row: { id: "resolved-record", encrypted: true, envelope: { ciphertext: "opaque-resolved" } } }],
  inboxUpdate: {
    id: resolutionInboxId, expectedOpId: "outbox:causal-resolution", expectedProfileId: "owner",
    expectedPacketFingerprint: stable(resolutionPacket), status: "applied"
  },
  causalStateUpdate: {
    id: conflictClockId, profileId: "owner",
    operation: {
      opId: "outbox:causal-resolution", entity: "record", action: "upsert",
      id: "causal-delete-update", clock: { "device-a-0001": 2, "device-b-0001": 1 }
    }
  }
});
assert.equal(resolved.status, "applied");
{
  const tx = db.transaction(["profileVaultRecords", "profileVaultInbox", "profileVaultClocks"], "readonly");
  assert.ok(await requestValue(tx.objectStore("profileVaultRecords").get("resolved-record")),
    "Causally later resolution may apply its domain mutation.");
  const clock = await requestValue(tx.objectStore("profileVaultClocks").get(conflictClockId));
  assert.equal(clock.frontier.length, 1, "A dominating resolution must compact the frontier to one branch.");
  assert.equal(clock.frontier[0].opId, "outbox:causal-resolution");
  assert.deepEqual(clock.clock, { "device-a-0001": 2, "device-b-0001": 1 });
  await transactionDone(tx);
}
// Replaying an already terminal operation must be idempotent: it must not
// overwrite a newer local value or alter the causal frontier.
const replay = await adapter.applyBatchWithInbox({
  puts: [{ store: "vaultRecords", row: {
    id: "resolved-record", encrypted: true, envelope: { ciphertext: "stale-replay-must-not-win" }
  } }],
  inboxUpdate: {
    id: resolutionInboxId, expectedOpId: "outbox:causal-resolution",
    expectedProfileId: "owner", expectedPacketFingerprint: stable(resolutionPacket),
    status: "applied"
  },
  causalStateUpdate: {
    id: conflictClockId, profileId: "owner",
    operation: {
      opId: "outbox:causal-resolution", entity: "record", action: "upsert",
      id: "causal-delete-update", clock: { "device-a-0001": 2, "device-b-0001": 1 }
    }
  }
});
assert.deepEqual(replay, { status: "applied", idempotent: true });
{
  const tx = db.transaction(["profileVaultRecords", "profileVaultClocks"], "readonly");
  assert.equal((await requestValue(tx.objectStore("profileVaultRecords").get("resolved-record"))).envelope.ciphertext,
    "opaque-resolved", "A replay must not overwrite the committed record.");
  const clock = await requestValue(tx.objectStore("profileVaultClocks").get(conflictClockId));
  assert.equal(clock.frontier.length, 1);
  assert.equal(clock.frontier[0].opId, "outbox:causal-resolution");
  await transactionDone(tx);
}
// The DEK rotation boundary must replace every vault namespace row and the
// descriptor while deleting remembered-device unlock in one IndexedDB commit.
const nextDescriptor={application:"NIUMI-VAULT",version:1,cipher:"AES-256-GCM",createdAt:"rotation-test"};
{
  const tx=db.transaction(["vaultMeta","profileVaultRecords","profileVaultPreferences","profileVaultOutbox"],"readwrite");
  tx.objectStore("vaultMeta").put({id:"descriptor",value:{createdAt:"old-vault"}});
  tx.objectStore("vaultMeta").put({id:"deviceUnlock",value:{id:"deviceUnlock",data:"old"}});
  tx.objectStore("profileVaultRecords").put({id:"rotation-old-record",encrypted:true,envelope:{ciphertext:"old"},token:"rotation-collision"});
  tx.objectStore("profileVaultPreferences").put({id:"rotation-old-pref",encrypted:true,envelope:{ciphertext:"old"}});
  tx.objectStore("profileVaultOutbox").put({id:"rotation-old-outbox",encrypted:true,envelope:{ciphertext:"old"}});
  await transactionDone(tx);
}
const snapshotTx=db.transaction(["profileVaultRecords","profileVaultPreferences","profileVaultOutbox"],"readonly");
const [rotationRecords,rotationPreferences,rotationOutbox]=await Promise.all([
  requestValue(snapshotTx.objectStore("profileVaultRecords").getAll()),
  requestValue(snapshotTx.objectStore("profileVaultPreferences").getAll()),
  requestValue(snapshotTx.objectStore("profileVaultOutbox").getAll())
]);
await transactionDone(snapshotTx);
const rotationSnapshot={
  profileVaultRecords:rotationRecords,
  profileVaultPreferences:rotationPreferences,
  profileVaultOutbox:rotationOutbox
};
await assert.rejects(()=>adapter.applyVaultRotation({descriptor:nextDescriptor,expected:rotationSnapshot,puts:[
  {store:"profileVaultRecords",row:{id:"rotation-new-record",encrypted:true,envelope:{ciphertext:"new"},token:"rotation-collision"}},
  {store:"profileVaultRecords",row:{id:"rotation-duplicate-record",encrypted:true,envelope:{ciphertext:"new-duplicate"},token:"rotation-collision"}},
  {store:"profileVaultPreferences",row:{id:"rotation-new-pref",encrypted:true,envelope:{ciphertext:"new"}}},
  {store:"profileVaultOutbox",row:{id:"rotation-new-outbox",encrypted:true,envelope:{ciphertext:"new"}}}
]}),error=>error instanceof Error);
{
  const tx=db.transaction(["vaultMeta","profileVaultRecords","profileVaultPreferences","profileVaultOutbox"],"readonly");
  assert.equal((await requestValue(tx.objectStore("vaultMeta").get("descriptor"))).value.createdAt,"old-vault");
  assert.ok(await requestValue(tx.objectStore("vaultMeta").get("deviceUnlock")),"Failed rotation must preserve remembered unlock.");
  assert.ok(await requestValue(tx.objectStore("profileVaultRecords").get("rotation-old-record")),"Failed rotation must preserve old records.");
  assert.ok(await requestValue(tx.objectStore("profileVaultPreferences").get("rotation-old-pref")));
  assert.ok(await requestValue(tx.objectStore("profileVaultOutbox").get("rotation-old-outbox")));
  await transactionDone(tx);
}
await adapter.applyVaultRotation({descriptor:nextDescriptor,expected:rotationSnapshot,puts:[
  {store:"profileVaultRecords",row:{id:"rotation-new-record",encrypted:true,envelope:{ciphertext:"new"}}},
  {store:"profileVaultPreferences",row:{id:"rotation-new-pref",encrypted:true,envelope:{ciphertext:"new"}}},
  {store:"profileVaultOutbox",row:{id:"rotation-new-outbox",encrypted:true,envelope:{ciphertext:"new"}}}
]});
{
  const tx=db.transaction(["vaultMeta","profileVaultRecords","profileVaultPreferences","profileVaultOutbox"],"readonly");
  assert.deepEqual((await requestValue(tx.objectStore("vaultMeta").get("descriptor"))).value,nextDescriptor);
  assert.equal(await requestValue(tx.objectStore("vaultMeta").get("deviceUnlock")),undefined);
  assert.ok(await requestValue(tx.objectStore("profileVaultRecords").get("rotation-new-record")));
  assert.ok(await requestValue(tx.objectStore("profileVaultPreferences").get("rotation-new-pref")));
  assert.ok(await requestValue(tx.objectStore("profileVaultOutbox").get("rotation-new-outbox")));
  assert.equal(await requestValue(tx.objectStore("profileVaultRecords").get("rotation-old-record")),undefined);
  await transactionDone(tx);
}
db.close();
await new Promise((resolve,reject) => {
  const deletion = indexedDB.deleteDatabase(dbName);
  deletion.onsuccess = resolve;
  deletion.onerror = () => reject(deletion.error);
  deletion.onblocked = () => reject(new Error("IndexedDB test database deletion was blocked."));
});
console.log("NIÚMI family vault atomic commit/rollback on fake-indexeddb: PASS");
