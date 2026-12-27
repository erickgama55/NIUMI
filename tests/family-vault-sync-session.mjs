import assert from "node:assert/strict";
import { createFamilyVaultSyncSession, FAMILY_VAULT_SYNC_SESSION } from "../family-vault-sync-session.mjs";

const disabled = createFamilyVaultSyncSession();
assert.deepEqual(await disabled.syncOnce(), {
  status: "disabled", uploaded: 0, downloaded: 0, applied: 0,
  ignored: 0, conflicts: 0, productionSyncActivated: false
});
assert.equal(disabled.enabled, false);
assert.equal(FAMILY_VAULT_SYNC_SESSION.schedulesAutomatically, false);
assert.throws(() => createFamilyVaultSyncSession({ enabled: true }), /coordinador/);

let transportCalls = 0;
let commits = [];
const inboxOperation = {
  opId: "outbox:" + "a".repeat(64),
  status: "pending"
};
const authenticatedOperation = {
  inboxOpId: inboxOperation.opId,
  operation: {
    profileId: "owner", entity: "record", action: "upsert",
    id: "weight-1", payload: { id: "owner::weight-1", profileId: "owner", familyEncrypted: true }
  }
};
const runtime = {
  state: "ready",
  activeProfileId: "owner",
  sessionGeneration: 7,
  getInboxAdapter() {
    return {
      async listPendingInbox(profileId, limit) {
        assert.equal(profileId, "owner");
        assert.equal(limit, 50);
        return [inboxOperation];
      },
      async commitInboxMutation(profileId, mutation) {
        assert.equal(profileId, "owner");
        commits.push(mutation);
        return { status: "applied" };
      }
    };
  },
  async authenticateInboxRows(rows) {
    assert.deepEqual(rows, [inboxOperation]);
    return [authenticatedOperation];
  }
};
const coordinator = {
  async syncOnce() {
    transportCalls++;
    return { status: "transported-not-applied", uploaded: 1, downloaded: 1, applied: 0 };
  }
};
const session = createFamilyVaultSyncSession({ enabled: true, coordinator, runtime });
const result = await session.syncOnce();
assert.equal(transportCalls, 1);
assert.equal(commits.length, 1);
assert.deepEqual({
  status: result.status, uploaded: result.uploaded, downloaded: result.downloaded,
  applied: result.applied, ignored: result.ignored, conflicts: result.conflicts,
  authenticated: result.authenticated, processed: result.processed
}, {
  status: "transported-and-applied", uploaded: 1, downloaded: 1,
  applied: 1, ignored: 0, conflicts: 0, authenticated: 1, processed: 1
});
assert.equal(result.productionSyncActivated, false);

// A lock/profile switch after network transport must prevent inbox application.
let forbiddenCommits = 0;
const switchingRuntime = {
  ...runtime,
  sessionGeneration: 10,
  getInboxAdapter() {
    return {
      listPendingInbox: async () => [inboxOperation],
      commitInboxMutation: async () => { forbiddenCommits++; return { status: "applied" }; }
    };
  },
  authenticateInboxRows: async () => [authenticatedOperation]
};
const switchingCoordinator = {
  async syncOnce() {
    switchingRuntime.sessionGeneration++;
    return { status: "transported-not-applied", uploaded: 0, downloaded: 1 };
  }
};
const switchingSession = createFamilyVaultSyncSession({
  enabled: true, coordinator: switchingCoordinator, runtime: switchingRuntime
});
await assert.rejects(() => switchingSession.syncOnce(), /cambió entre el transporte/);
assert.equal(forbiddenCommits, 0);

// Unexpected coordinator results fail closed rather than applying an inbox.
const unexpected = createFamilyVaultSyncSession({
  enabled: true, runtime,
  coordinator: { syncOnce: async () => ({ status: "unknown" }) }
});
await assert.rejects(() => unexpected.syncOnce(), /no confirmó un transporte/);

console.log("NIÚMI Family Vault guarded sync session: PASS");
