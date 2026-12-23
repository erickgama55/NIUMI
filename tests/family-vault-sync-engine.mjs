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
    assert.equal(limit, 50);
    if (cursor === null) return { documents: [...remoteDocs].map(([documentId, data]) => ({ documentId, data })), nextCursor: "page-1" };
    assert.equal(cursor, "page-1");
    return { documents: [], nextCursor: null };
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

// Active epoch v2: sequence and generation identity travel together.
const activeEpochId = "b".repeat(64);
const activeEpochSequence = 2;
const activeEpochRow = { ...row, epochId: activeEpochId };
const numericLegacyRow = { ...row, epoch: 1 };
const epochState = { pending: [row, numericLegacyRow, activeEpochRow], inbox: [], cursor: null, uploaded: [] };
const epochRemoteDocs = new Map();
const epochLocal = {
  async listPending(_profileId, limit) { return epochState.pending.slice(0, limit); },
  async markUploaded(profileId, opId, documentId) {
    epochState.uploaded.push({ profileId, opId, documentId });
    epochState.pending = epochState.pending.filter(item => item.opId !== opId);
  },
  async getCursor() { return epochState.cursor; },
  async acceptInboxAndCursor(_profileId, rows, cursor) {
    epochState.inbox.push(...rows);
    epochState.cursor = cursor;
  }
};
const epochRemote = {
  async createIfAbsent(_profileId, documentId, data) {
    if (!epochRemoteDocs.has(documentId)) epochRemoteDocs.set(documentId, structuredClone(data));
    return epochRemoteDocs.get(documentId);
  },
  async listPage(_profileId, cursor) {
    if (cursor === null) return {
      documents: [...epochRemoteDocs].map(([documentId, data]) => ({ documentId, data })),
      nextCursor: "epoch-page-1"
    };
    return { documents: [], nextCursor: null };
  }
};
const epochResult = await syncFamilyVaultOnce({
  profileId: "erick", local: epochLocal, remote: epochRemote,
  activeEpoch: { manifest: { epochId: activeEpochId, epochSequence: activeEpochSequence, profileIds: ["erick"] } }
});
assert.equal(epochResult.uploaded, 1);
assert.equal(epochResult.quarantinedUploads, 2, "epoch-less and numeric-only v1 rows must not be uploaded as v2");
assert.equal(epochResult.downloaded, 1);
assert.equal(epochState.inbox[0].epoch, activeEpochSequence);
assert.equal(epochState.inbox[0].epochSequence, activeEpochSequence);
assert.equal(epochState.inbox[0].epochId, activeEpochId);
const [epochDocument] = [...epochRemoteDocs.values()];
assert.equal(epochDocument.epoch, activeEpochSequence);
assert.equal(epochDocument.epochSequence, activeEpochSequence);
assert.equal(epochDocument.epochId, activeEpochId);

// A retry is idempotent: no pending upload remains and inbox does not duplicate.
remote.listPage = async (_profileId, cursor) => cursor === null
  ? { documents: [...remoteDocs].map(([documentId, data]) => ({ documentId, data })), nextCursor: "page-1" }
  : { documents: [], nextCursor: null };
const retry = await syncFamilyVaultOnce({ profileId: "erick", local, remote });
assert.equal(retry.uploaded, 0);
assert.equal(retry.downloaded, 1);
assert.equal(state.inbox.length, 1);

// A late upload may carry a client timestamp older than the previously seen page.
// The next pass must restart at the beginning and discover it instead of trusting
// the persisted local cursor as a remote high-water mark.
const latePhysicalId = `outbox:${"d".repeat(64)}`;
const lateOperation = {
  opId: "record:late-arrival", entity: "record", action: "upsert",
  id: "late-arrival", profileId: "erick", payload: { data: { weight: 87.9 } },
  createdAt: "2026-12-01T08:00:00.000Z"
};
const latePacket = await encryptFamilyProfileValue("erick", "outbox", latePhysicalId, lateOperation, profileKey);
const lateRow = { opId: latePhysicalId, profileId: "erick", kind: "family-outbox-v1",
  familyEncrypted: true, packet: latePacket, createdAt: lateOperation.createdAt };
const { createFamilyVaultRemoteEnvelope } = await import("../family-vault-remote-transport.mjs");
const lateEnvelope = await createFamilyVaultRemoteEnvelope(lateRow);
remoteDocs.set(lateEnvelope.documentId, lateEnvelope.data);
const lateRetry = await syncFamilyVaultOnce({ profileId: "erick", local, remote });
assert.equal(lateRetry.downloaded, 2, "A full rescan must include both the old row and the late-arriving older timestamp.");
assert.equal(state.inbox.length, 2, "Late arrivals must be accepted idempotently without losing earlier rows.");

// If the immutable remote create succeeds but local acknowledgement fails,
// retry must confirm the exact same document and then safely remove the outbox row.
const crashState={pending:[row],cursor:null,ackAttempts:0};
const crashRemoteDocs=new Map();
let createAttempts=0;
const crashLocal={
  async listPending(profileId,limit){return crashState.pending.slice(0,limit);},
  async markUploaded(profileId,opId){
    crashState.ackAttempts++;
    if(crashState.ackAttempts===1) throw new Error("injected local acknowledgement failure");
    crashState.pending=crashState.pending.filter(item=>item.opId!==opId);
  },
  async getCursor(){return crashState.cursor;},
  async acceptInboxAndCursor(profileId,rows,cursor,expectedCursor){
    assert.equal(crashState.cursor,expectedCursor);
    crashState.cursor=cursor;
  }
};
const crashRemote={
  async createIfAbsent(profileId,documentId,data){
    createAttempts++;
    if(!crashRemoteDocs.has(documentId)) crashRemoteDocs.set(documentId,structuredClone(data));
    return crashRemoteDocs.get(documentId);
  },
  async listPage(){return {documents:[],nextCursor:null};}
};
await assert.rejects(()=>syncFamilyVaultOnce({profileId:"erick",local:crashLocal,remote:crashRemote}),/acknowledgement failure/);
assert.equal(crashRemoteDocs.size,1,"Remote immutable write must remain available after local ack failure.");
assert.equal(crashState.pending.length,1,"Failed local acknowledgement must preserve the outbox row for retry.");
const recovered=await syncFamilyVaultOnce({profileId:"erick",local:crashLocal,remote:crashRemote});
assert.equal(recovered.uploaded,1);
assert.equal(createAttempts,2,"Retry must re-confirm the existing immutable remote document.");
assert.equal(crashState.pending.length,0,"Successful retry must finally acknowledge the outbox row.");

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
assert.equal(FAMILY_VAULT_SYNC_ENGINE.remotePagination, "full-rescan-each-pass");
assert.equal(FAMILY_VAULT_SYNC_ENGINE.lateArrivalSafe, true);

// Cross-profile local rows fail before any remote write.
const foreignLocal = { ...local, async listPending() { return [{ ...row, profileId: "paty" }]; } };
let wrote = false;
const guardedRemote = { ...remote, async createIfAbsent() { wrote = true; }, async listPage() { return { documents: [], nextCursor: null }; } };
await assert.rejects(
  () => syncFamilyVaultOnce({ profileId: "erick", local: foreignLocal, remote: guardedRemote }),
  /otro perfil/
);
assert.equal(wrote, false);

// A remote page that returns after another sync advanced the local CAS token is stale.
// The local atomic compare-and-set must reject it instead of rolling progress back.
const raceState = { cursor: null, inbox: [] };
const raceLocal = {
  async listPending() { return []; },
  async markUploaded() {},
  async getCursor() { return raceState.cursor; },
  async acceptInboxAndCursor(profileId, rows, nextCursor, expectedCursor) {
    if (raceState.cursor !== expectedCursor) throw new Error("stale cursor rejected");
    raceState.inbox.push(...rows);
    raceState.cursor = nextCursor;
  }
};
const delayedRemote = {
  async createIfAbsent() { throw new Error("No pending uploads expected."); },
  async listPage(profileId, cursor) {
    assert.equal(cursor, null);
    // Simulate a faster concurrent sync committing its page first.
    raceState.cursor = "newer-page";
    return { documents: [...remoteDocs].map(([documentId, data]) => ({ documentId, data })), nextCursor: "older-page" };
  }
};
await assert.rejects(
  () => syncFamilyVaultOnce({ profileId: "erick", local: raceLocal, remote: delayedRemote }),
  /stale cursor rejected/
);
assert.equal(raceState.cursor, "newer-page");
assert.deepEqual(raceState.inbox, []);


// A concurrent insert can land behind the page cursor after that page was read.
// It may be missed in this pass, but a subsequent pass must restart at null and
// recover it. A scan is exhausted, not a point-in-time snapshot.
const concurrentState = { cursor: null, inbox: [] };
const concurrentDocs = new Map([[lateEnvelope.documentId, lateEnvelope.data]]);
const concurrentLocal = {
  async listPending() { return []; },
  async markUploaded() {},
  async getCursor() { return concurrentState.cursor; },
  async acceptInboxAndCursor(_profileId, rows, cursor, expectedCursor) {
    if (concurrentState.cursor !== expectedCursor) throw new Error("stale cursor rejected");
    for (const item of rows) if (!concurrentState.inbox.some(x => x.opId === item.opId)) concurrentState.inbox.push(item);
    concurrentState.cursor = cursor;
  }
};
let concurrentPass = 0;
const concurrentRemote = {
  async createIfAbsent() { throw new Error("No pending uploads expected."); },
  async listPage(_profileId, cursor) {
    if (cursor === null) {
      concurrentPass++;
      if (concurrentPass === 1) {
        const docs = [...concurrentDocs].slice(0, 1).map(([documentId, data]) => ({documentId,data}));
        // Simulate a newly committed document whose timestamp sorts before the
        // already returned page. It is now behind this pass's cursor.
        const concurrentPhysicalId = "outbox:" + "f".repeat(64);
        const concurrentOperation = {
          opId: "record:concurrent-late-write", entity: "record", action: "upsert",
          id: "concurrent-late-write", profileId: "erick", payload: { data: { weight: 86.8 } },
          createdAt: "2026-11-01T08:00:00.000Z"
        };
        const concurrentPacket = await encryptFamilyProfileValue("erick", "outbox", concurrentPhysicalId, concurrentOperation, profileKey);
        const concurrentRow = { opId: concurrentPhysicalId, profileId: "erick", kind: "family-outbox-v1",
          familyEncrypted: true, packet: concurrentPacket, createdAt: concurrentOperation.createdAt };
        const concurrentEnvelope = await createFamilyVaultRemoteEnvelope(concurrentRow);
        concurrentDocs.set(concurrentEnvelope.documentId, concurrentEnvelope.data);
        return { documents: docs, nextCursor: "concurrent-page-1" };
      }
      return { documents: [...concurrentDocs].map(([documentId,data]) => ({documentId,data})), nextCursor: "concurrent-page-2" };
    }
    if (cursor === "concurrent-page-1") return { documents: [], nextCursor: null };
    if (cursor === "concurrent-page-2") return { documents: [], nextCursor: null };
    throw new Error("Unexpected concurrent test cursor.");
  }
};
const firstConcurrent = await syncFamilyVaultOnce({profileId:"erick",local:concurrentLocal,remote:concurrentRemote});
assert.equal(firstConcurrent.scanExhausted,true);
assert.equal(firstConcurrent.completeScan,undefined);
const secondConcurrent = await syncFamilyVaultOnce({profileId:"erick",local:concurrentLocal,remote:concurrentRemote});
assert.equal(secondConcurrent.downloaded,2,"The next full rescan must recover a write missed behind the active page cursor.");
assert.equal(concurrentState.inbox.length,2);
console.log("NIÚMI family-vault sync engine: PASS");
