import assert from "node:assert/strict";
import { applyFamilyVaultInbox, FAMILY_VAULT_INBOX_APPLY } from "../family-vault-inbox-apply.mjs";

const recordUpsert = {
  opId: "outbox:" + "a".repeat(64),
  inboxOpId: "outbox:" + "a".repeat(64),
  operation: { profileId: "owner", entity: "record", action: "upsert", id: "r/1",
    payload: { id: "owner::r%2F1", profileId: "owner", familyEncrypted: true } }
};
const preferenceUpsert = {
  opId: "outbox:" + "b".repeat(64),
  inboxOpId: "outbox:" + "b".repeat(64),
  operation: { profileId: "owner", entity: "preference", action: "upsert",
    id: "profile:owner:theme", payload: { key: "profile:owner:theme", value: { packet: "opaque" } } }
};
const recordDelete = {
  opId: "outbox:" + "c".repeat(64),
  inboxOpId: "outbox:" + "c".repeat(64),
  operation: { profileId: "owner", entity: "record", action: "delete", id: "old/id" }
};
const preferenceDelete = {
  opId: "outbox:" + "d".repeat(64),
  inboxOpId: "outbox:" + "d".repeat(64),
  operation: { profileId: "owner", entity: "preference", action: "delete", id: "profile:owner:legacy" }
};

const rows = [recordUpsert, preferenceUpsert, recordDelete, preferenceDelete,
  { opId: "outbox:" + "e".repeat(64), status: "applied" }];
const commits = [];
const runtime = {
  state: "ready",
  activeProfileId: "owner",
  getInboxAdapter() {
    return {
      async listPendingInbox(profileId, limit) {
        assert.equal(profileId, "owner");
        assert.equal(limit, 50);
        return rows.slice(0, 4);
      },
      async commitInboxMutation(profileId, mutation) {
        assert.equal(profileId, "owner");
        commits.push(mutation);
        return { status: mutation.opId === recordUpsert.inboxOpId ? "applied"
          : mutation.opId === preferenceUpsert.inboxOpId ? "conflict"
          : "ignored" };
      }
    };
  },
  async authenticateInboxRows(pending) {
    assert.deepEqual(pending, rows.slice(0, 4));
    return [recordUpsert, preferenceUpsert, recordDelete, preferenceDelete];
  }
};

const result = await applyFamilyVaultInbox({ runtime });
assert.deepEqual(result, {
  profileId: "owner", authenticated: 4, applied: 1, ignored: 2,
  conflicts: 1, alreadyProcessed: 0, processed: 4
});
assert.deepEqual(commits[0], {
  puts: [{ kind: "records", item: recordUpsert.operation.payload }],
  deletes: [], opId: recordUpsert.inboxOpId, status: "applied"
});
assert.deepEqual(commits[1], {
  puts: [{ kind: "preferences", item: preferenceUpsert.operation.payload }],
  deletes: [], opId: preferenceUpsert.inboxOpId, status: "applied"
});
assert.deepEqual(commits[2], {
  puts: [], deletes: [{ kind: "records", id: "owner::old%2Fid" }],
  opId: recordDelete.inboxOpId, status: "applied"
});
assert.deepEqual(commits[3], {
  puts: [], deletes: [{ kind: "preferences", id: "profile:owner:legacy" }],
  opId: preferenceDelete.inboxOpId, status: "applied"
});

const locked = { ...runtime, state: "locked" };
await assert.rejects(() => applyFamilyVaultInbox({ runtime: locked }), /Desbloquea/);
await assert.rejects(() => applyFamilyVaultInbox({ runtime, limit: 101 }), /entre 1 y 100/);

let authenticated = false;
const processedRuntime = {
  state: "ready", activeProfileId: "owner",
  getInboxAdapter: () => ({ listPendingInbox: async () => [] }),
  authenticateInboxRows: async () => { authenticated = true; return []; }
};
const processed = await applyFamilyVaultInbox({ runtime: processedRuntime });
assert.equal(processed.processed, 0);
assert.equal(processed.alreadyProcessed, 0);
assert.equal(authenticated, false);

const wrongProfileRuntime = {
  state: "ready", activeProfileId: "owner",
  getInboxAdapter: () => ({ listPendingInbox: async () => [recordUpsert] }),
  authenticateInboxRows: async () => [{ ...recordUpsert, operation: { ...recordUpsert.operation, profileId: "paty" } }]
};
await assert.rejects(() => applyFamilyVaultInbox({ runtime: wrongProfileRuntime }), /otro perfil/);

const wrongInboxIdentityRuntime = {
  state: "ready", activeProfileId: "owner",
  getInboxAdapter: () => ({ listPendingInbox: async () => [recordUpsert] }),
  authenticateInboxRows: async () => [{ ...recordUpsert, inboxOpId: "outbox:" + "f".repeat(64) }]
};
await assert.rejects(
  () => applyFamilyVaultInbox({ runtime: wrongInboxIdentityRuntime }),
  /identidad ajena o duplicada/
);

let firstCommit = true;
const failingRuntime = {
  ...runtime,
  getInboxAdapter() {
    return {
      listPendingInbox: async () => [recordUpsert, preferenceUpsert],
      commitInboxMutation: async () => {
        if (firstCommit) { firstCommit = false; throw new Error("injected atomic commit failure"); }
        return { status: "applied" };
      }
    };
  },
  authenticateInboxRows: async () => [recordUpsert, preferenceUpsert]
};
await assert.rejects(() => applyFamilyVaultInbox({ runtime: failingRuntime }), /injected atomic commit failure/);


const switchingDuringAuthentication = {
  state: "ready", activeProfileId: "owner",
  getInboxAdapter: () => ({
    listPendingInbox: async () => [recordUpsert],
    commitInboxMutation: async () => { assert.fail("No domain write is allowed after profile switch."); }
  }),
  authenticateInboxRows: async () => {
    switchingDuringAuthentication.activeProfileId = "paty";
    return [recordUpsert];
  }
};
await assert.rejects(
  () => applyFamilyVaultInbox({ runtime: switchingDuringAuthentication }),
  /perfil activo cambió durante la autenticación/
);

// A cryptographic failure anywhere in the fetched batch must happen before
// the first domain mutation; partial authentication is never sufficient.
let commitsAfterAuthenticationFailure = 0;
const authenticationFailureRuntime = {
  state: "ready",
  activeProfileId: "owner",
  getInboxAdapter: () => ({
    listPendingInbox: async () => [recordUpsert, preferenceUpsert],
    commitInboxMutation: async () => {
      commitsAfterAuthenticationFailure++;
      return { status: "applied" };
    }
  }),
  authenticateInboxRows: async () => {
    throw new Error("injected authentication failure in second packet");
  }
};
await assert.rejects(
  () => applyFamilyVaultInbox({ runtime: authenticationFailureRuntime }),
  /injected authentication failure in second packet/
);
assert.equal(commitsAfterAuthenticationFailure, 0,
  "No operation may be committed unless the complete pending batch authenticates.");

let midBatchCommits = 0;
const switchingBetweenCommits = {
  state: "ready", activeProfileId: "owner",
  getInboxAdapter: () => ({
    listPendingInbox: async () => [recordUpsert, preferenceUpsert],
    commitInboxMutation: async () => {
      midBatchCommits++;
      switchingBetweenCommits.activeProfileId = "paty";
      return { status: "applied" };
    }
  }),
  authenticateInboxRows: async () => [recordUpsert, preferenceUpsert]
};
await assert.rejects(
  () => applyFamilyVaultInbox({ runtime: switchingBetweenCommits }),
  /perfil activo cambió durante la aplicación/
);
assert.equal(midBatchCommits, 1, "A profile switch must stop the batch before its next mutation.");

assert.equal(FAMILY_VAULT_INBOX_APPLY.atomicDomainAndInboxCommit, true);
assert.equal(FAMILY_VAULT_INBOX_APPLY.causalDecisionOwnedByRuntime, true);
console.log("NIÚMI family vault inbox apply stage: PASS");


// A failure halfway through a batch must leave only the uncommitted operation
// pending. Retrying must not apply the first operation twice.
const retryPending = [recordUpsert, preferenceUpsert];
let retryCalls = 0;
let failSecondOnce = true;
const retryRuntime = {
  state: "ready",
  activeProfileId: "owner",
  getInboxAdapter: () => ({
    listPendingInbox: async (_profileId, limit) => retryPending.slice(0, limit),
    commitInboxMutation: async (_profileId, mutation) => {
      retryCalls++;
      if (mutation.opId === preferenceUpsert.inboxOpId && failSecondOnce) {
        failSecondOnce = false;
        throw new Error("injected second-operation failure");
      }
      const index = retryPending.findIndex(row => row.opId === mutation.opId);
      if (index >= 0) retryPending.splice(index, 1);
      return { status: "applied" };
    }
  }),
  authenticateInboxRows: async pending => pending.map(row => row.opId === recordUpsert.opId
    ? recordUpsert : preferenceUpsert)
};
await assert.rejects(
  () => applyFamilyVaultInbox({ runtime: retryRuntime }),
  /injected second-operation failure/
);
assert.deepEqual(retryPending.map(row => row.opId), [preferenceUpsert.opId],
  "A successful first operation must be terminal while the failed second operation remains pending.");
const retried = await applyFamilyVaultInbox({ runtime: retryRuntime });
assert.equal(retried.applied, 1);
assert.equal(retried.processed, 1);
assert.equal(retryPending.length, 0);
assert.equal(retryCalls, 3,
  "Retry must apply only the previously failed operation, not duplicate the successful first operation.");
