import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createVaultSession, unlockVaultSessionWithPassword, unlockVaultSessionWithRecovery,
  createDeviceUnlock, unlockVaultSessionWithDeviceRecord
} from "../vault-crypto.mjs";
import {
  verifyFamilyVaultEpochManifest,
  signFamilyVaultEpochOperation, verifyFamilyVaultEpochOperation,
  FAMILY_VAULT_EPOCH_PROTOCOL
} from "../family-vault-epoch-crypto.mjs";
import {
  readAuthenticatedFamilyVaultEpoch, createGenesisFamilyVaultEpoch,
  advanceFamilyVaultEpoch, buildNextFamilyVaultEpoch, persistFamilyVaultEpoch,
  buildFamilyVaultEpochProfileGrowth, classifyFamilyVaultEpochItem,
  familyVaultEpochVaultId, FAMILY_VAULT_EPOCH_STORE
} from "../family-vault-epoch-store.mjs";
import { authenticateFamilyVaultInboxRows } from "../family-vault-inbox-authentication.mjs";
import { encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { syncFamilyVaultOnce, FAMILY_VAULT_SYNC_ENGINE } from "../family-vault-sync-engine.mjs";
import { createFamilyVaultRemoteEnvelope } from "../family-vault-remote-transport.mjs";
import { createIndexedDbFamilyVaultInboxAdapter } from "../indexeddb-family-vault-inbox-adapter.mjs";
import { reserveFamilyVaultVectorClock, familyVaultClockKey } from "../family-vault-vector-clock-store.mjs";
import { ProfileEncryptedStorage } from "../profile-encrypted-storage.mjs";
import { persistFamilyVaultRestorePlan } from "../family-vault-restore-persistence.mjs";
import { FamilyVaultRuntime, createProfileNamespaceAdapter } from "../family-vault-runtime.mjs";
import { createFamilyAccessWithOwner, addFamilyProfileWithDataKey, familyProfileDescriptorsFromState, FamilyProfileKeyring } from "../family-profile-keyring.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan, createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { createFamilyVaultBackupEnvelope, prepareFamilyVaultBackupRestore } from "../family-vault-backup.mjs";
import { createIndexedDbFamilyVaultRestoreRepository } from "../family-vault-restore-persistence.mjs";

class FakeRequest {}
class FakeDB {
  constructor() {
    this.stores = new Map();
    for (const name of ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox",
      "profileVaultInbox","profileVaultClocks","familyRestoreVaultRecords",
      "familyRestoreVaultPreferences","familyRestoreVaultOutbox","vaultMeta"]) {
      this.stores.set(name, new Map());
    }
    this.objectStoreNames = { contains: name => this.stores.has(name) };
  }
  transaction(names) {
    const list = Array.isArray(names) ? names : [names];
    const working = new Map(list.map(name => [name, new Map(this.stores.get(name))]));
    let pending = 0, scheduled = false, settled = false, aborted = false;
    const tx = { error: null, oncomplete: null, onabort: null, onerror: null, abort: () => {
      if (settled || aborted) return;
      aborted = true; settled = true; tx.onabort?.();
    } };
    const maybeComplete = () => {
      if (pending === 0 && !scheduled && !settled && !aborted) {
        scheduled = true;
        queueMicrotask(() => {
          if (pending === 0 && !settled && !aborted) {
            for (const name of list) this.stores.set(name, working.get(name));
            settled = true; tx.oncomplete?.();
          } else scheduled = false;
        });
      }
    };
    tx.objectStore = name => {
      if (!list.includes(name)) throw new Error("store not in transaction");
      const map = working.get(name);
      const request = work => {
        const req = new FakeRequest(); pending++; scheduled = false;
        queueMicrotask(() => {
          try {
            if (aborted) throw new Error("Transaction aborted");
            req.result = work(); req.onsuccess?.();
          } catch (error) { req.error = error; tx.error = error; tx.onerror?.(); req.onerror?.(); }
          pending--; maybeComplete();
        });
        return req;
      };
      const write = work => {
        pending++; scheduled = false;
        queueMicrotask(() => {
          try { if (aborted) throw new Error("Transaction aborted"); work(); }
          catch (error) { tx.error = error; tx.abort(); }
          pending--; maybeComplete();
        });
      };
      return {
        get: key => request(() => map.get(key)),
        getAll: () => request(() => [...map.values()]),
        put: value => write(() => map.set(value.id ?? value.key, value)),
        delete: key => write(() => map.delete(key)),
        clear: () => write(() => map.clear())
      };
    };
    return tx;
  }
}
const physicalOutboxId = async (profileId, logicalId) => {
  const digest = new Uint8Array(await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(`niumi-profile-outbox/v1/${profileId}/${logicalId}`)));
  return `outbox:${Array.from(digest, x => x.toString(16).padStart(2, "0")).join("")}`;
};

// ---------- (8) Session material + authenticated persistent epoch ----------
assert.equal(FAMILY_VAULT_EPOCH_PROTOCOL.networkEnabled, false);
assert.equal(FAMILY_VAULT_EPOCH_STORE.productionSyncEnabled, false);
assert.equal(FAMILY_VAULT_SYNC_ENGINE.appIntegrationEnabled, false);

const created = await createVaultSession("epoch-protocol-long-passphrase");
assert.equal(created.epochKeyMaterial.extractable, false);
assert.equal(created.epochKeyMaterial.algorithm.name, "HKDF");
await assert.rejects(() => crypto.subtle.exportKey("raw", created.epochKeyMaterial));
const byPassword = await unlockVaultSessionWithPassword(created.vault, "epoch-protocol-long-passphrase");
const byRecovery = await unlockVaultSessionWithRecovery(created.vault, created.recoveryKey);
const deviceRecord = await createDeviceUnlock(created.vault, "epoch-protocol-long-passphrase", 30);
const byDevice = await unlockVaultSessionWithDeviceRecord(created.vault, deviceRecord);
const vaultId = await familyVaultEpochVaultId(created.vault);

const db = new FakeDB();
assert.equal(await readAuthenticatedFamilyVaultEpoch(db, { epochKeyMaterial: byPassword.epochKeyMaterial }), null);
const genesis = await createGenesisFamilyVaultEpoch(db, {
  epochKeyMaterial: byPassword.epochKeyMaterial, vaultId,
  profileIds: ["paty", "owner"], restoreFingerprint: "genesis-fixture"
});
assert.equal(genesis.manifest.epochSequence, 1);
assert.equal(genesis.manifest.previousEpochId, null);
// Persistence across "restarts": every unlock path verifies the same epoch.
for (const session of [byPassword, byRecovery, byDevice]) {
  const read = await readAuthenticatedFamilyVaultEpoch(db, {
    epochKeyMaterial: session.epochKeyMaterial, expectedVaultId: vaultId,
    expectedProfileIds: ["owner", "paty"]
  });
  assert.equal(read.manifest.epochId, genesis.manifest.epochId);
  assert.equal(read.fingerprint, genesis.fingerprint);
}
// Forged / unauthenticated epochs are rejected.
await assert.rejects(() => verifyFamilyVaultEpochManifest(
  { ...genesis.manifest, epochSequence: 99 }, { epochKeyMaterial: byPassword.epochKeyMaterial }
), /autenticación/);
await assert.rejects(() => verifyFamilyVaultEpochManifest(
  { ...genesis.manifest, profileIds: ["owner", "intruder"] }, { epochKeyMaterial: byPassword.epochKeyMaterial }
), /autenticación/);
const otherVault = await createVaultSession("other-epoch-long-passphrase");
await assert.rejects(() => readAuthenticatedFamilyVaultEpoch(db, {
  epochKeyMaterial: otherVault.epochKeyMaterial
}), /autenticación/);
await assert.rejects(() => readAuthenticatedFamilyVaultEpoch(db, {}), /no puede verificarla/);
await assert.rejects(() => readAuthenticatedFamilyVaultEpoch(db, {
  epochKeyMaterial: byPassword.epochKeyMaterial, expectedProfileIds: ["owner"]
}), /no coinciden/);
// Tampering with the persisted record fails closed.
const epochRow = db.stores.get("vaultMeta").get("familyVaultEpoch");
db.stores.get("vaultMeta").set("familyVaultEpoch", {
  id: "familyVaultEpoch",
  value: { ...epochRow.value, manifest: { ...epochRow.value.manifest, profileIds: ["owner"] } }
});
await assert.rejects(() => readAuthenticatedFamilyVaultEpoch(db, {
  epochKeyMaterial: byPassword.epochKeyMaterial
}), /autenticación|huella/);
db.stores.get("vaultMeta").set("familyVaultEpoch", epochRow);

// Profile growth inside the same epoch; removal is impossible.
const grown = await buildFamilyVaultEpochProfileGrowth(genesis, {
  epochKeyMaterial: byPassword.epochKeyMaterial, profileIds: ["owner", "paty", "monse"]
});
assert.equal(grown.manifest.epochId, genesis.manifest.epochId);
await assert.rejects(() => buildFamilyVaultEpochProfileGrowth(
  { manifest: grown.manifest, fingerprint: grown.fingerprint },
  { epochKeyMaterial: byPassword.epochKeyMaterial, profileIds: ["owner", "paty"] }
), /solo puede ampliarse/);
await persistFamilyVaultEpoch(db, grown.manifest, { epochKeyMaterial: byPassword.epochKeyMaterial });
const grownRead = await readAuthenticatedFamilyVaultEpoch(db, { epochKeyMaterial: byPassword.epochKeyMaterial });
assert.deepEqual(grownRead.manifest.profileIds, ["monse", "owner", "paty"]);

// Advance (restore) + fork/downgrade rejection.
const staleFork = await buildNextFamilyVaultEpoch(grownRead, {
  epochKeyMaterial: byPassword.epochKeyMaterial, vaultId,
  profileIds: ["owner", "paty"], restoreFingerprint: "fork-fixture"
});
const epoch2 = await advanceFamilyVaultEpoch(db, {
  epochKeyMaterial: byPassword.epochKeyMaterial, vaultId,
  profileIds: ["owner", "paty"], restoreFingerprint: "restore-fixture"
});
assert.equal(epoch2.manifest.epochSequence, 2);
assert.equal(epoch2.manifest.previousEpochId, genesis.manifest.epochId);
await assert.rejects(() => persistFamilyVaultEpoch(db, staleFork.manifest, {
  epochKeyMaterial: byPassword.epochKeyMaterial
}), /predecesor|bifurcación/);
await assert.rejects(() => persistFamilyVaultEpoch(db, genesis.manifest, {
  epochKeyMaterial: byPassword.epochKeyMaterial
}), /predecesor|bifurcación/);
assert.equal(classifyFamilyVaultEpochItem({ epochId: genesis.manifest.epochId }, epoch2, "owner").status, "quarantined");
assert.equal(classifyFamilyVaultEpochItem({}, epoch2, "owner").reason, "missing-epoch");
assert.equal(classifyFamilyVaultEpochItem({ epochId: epoch2.manifest.epochId }, epoch2, "intruder").reason, "profile-not-in-epoch");
assert.equal(classifyFamilyVaultEpochItem({ epochId: epoch2.manifest.epochId }, epoch2, "owner").status, "active");

// ---------- (9) Operation MAC + inbox fencing ----------
const profileKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
async function inboxRow(operation) {
  const opId = await physicalOutboxId(operation.profileId, operation.opId);
  const packet = await encryptFamilyProfileValue(operation.profileId, "outbox", opId, operation, profileKey);
  return { opId, profileId: operation.profileId, epochId: operation.epochId,
    kind: "family-outbox-v1", familyEncrypted: true, packet, createdAt: "2026-12-22T00:00:00.000Z" };
}
function baseOperation(epochId) {
  return {
    opId: "mutation:123e4567-e89b-42d3-a456-426614174000",
    entity: "record", action: "delete", id: "record-1", profileId: "owner",
    deviceId: "device-old-0001", clock: { "device-old-0001": 3 }, epochId
  };
}
const verifier = operation => verifyFamilyVaultEpochOperation(operation, { epochKeyMaterial: byPassword.epochKeyMaterial });
const goodOp = baseOperation(epoch2.manifest.epochId);
goodOp.epochAuthenticator = await signFamilyVaultEpochOperation(goodOp, { epochKeyMaterial: byPassword.epochKeyMaterial });
const authenticated = await authenticateFamilyVaultInboxRows({
  profileId: "owner", rows: [await inboxRow(goodOp)], profileKey,
  activeEpoch: epoch2, epochOperationVerifier: verifier
});
assert.equal(authenticated[0].operation.epochId, epoch2.manifest.epochId);

// Old-epoch operation (valid MAC for the old epoch) cannot enter.
const oldOp = baseOperation(genesis.manifest.epochId);
oldOp.epochAuthenticator = await signFamilyVaultEpochOperation(oldOp, { epochKeyMaterial: byPassword.epochKeyMaterial });
const oldRow = await inboxRow(oldOp);
await assert.rejects(() => authenticateFamilyVaultInboxRows({
  profileId: "owner", rows: [oldRow], profileKey,
  activeEpoch: epoch2, epochOperationVerifier: verifier
}), /época antigua/);
// Forged new-epoch stamp signed with another root cannot enter.
const forgedOp = baseOperation(epoch2.manifest.epochId);
forgedOp.epochAuthenticator = await signFamilyVaultEpochOperation(forgedOp, { epochKeyMaterial: otherVault.epochKeyMaterial });
const forgedRow = await inboxRow(forgedOp);
await assert.rejects(() => authenticateFamilyVaultInboxRows({
  profileId: "owner", rows: [forgedRow], profileKey,
  activeEpoch: epoch2, epochOperationVerifier: verifier
}), /autenticación de época/);
// Epoch-less legacy operation cannot enter.
const legacyOp = baseOperation(undefined);
delete legacyOp.epochId;
const legacyRowInbox = await inboxRow(legacyOp);
await assert.rejects(() => authenticateFamilyVaultInboxRows({
  profileId: "owner", rows: [legacyRowInbox], profileKey,
  activeEpoch: epoch2, epochOperationVerifier: verifier
}), /época antigua o sin época/);
// Profile outside the manifest cannot enter.
const intruderRow = await inboxRow({ ...goodOp, profileId: "intruder" });
await assert.rejects(() => authenticateFamilyVaultInboxRows({
  profileId: "intruder", rows: [intruderRow],
  profileKey, activeEpoch: epoch2, epochOperationVerifier: verifier
}), /no pertenece a la época/);

// ---------- (9) Sync quarantine: stale upload/download never move ----------
function transportRow(epochId, suffix) {
  const opId = `outbox:${suffix.repeat(64).slice(0, 64)}`;
  return {
    opId, profileId: "owner", ...(epochId ? { epochId } : {}),
    kind: "family-outbox-v1", familyEncrypted: true, createdAt: "2026-12-22T00:00:00.000Z",
    packet: { application: "NIUMI-FAMILY-DATA", version: 1, profileId: "owner", store: "outbox",
      recordId: opId, envelope: { application: "NIUMI-VAULT-DATA", version: 1,
        cipher: "AES-256-GCM", iv: "aXY=", data: "ZGF0YQ==" } }
  };
}
const newRow = transportRow(epoch2.manifest.epochId, "a");
const staleRow = transportRow(genesis.manifest.epochId, "b");
const legacyRow = transportRow(null, "c");
const legacyEnvelope = await createFamilyVaultRemoteEnvelope(legacyRow);
const staleEnvelope = await createFamilyVaultRemoteEnvelope(staleRow, { epochId: genesis.manifest.epochId });
const uploadedDocs = [];
let pageCalls = 0;
const syncResult = await syncFamilyVaultOnce({
  profileId: "owner", activeEpoch: epoch2,
  local: {
    listPending: async () => [staleRow, legacyRow, newRow],
    markUploaded: async () => {},
    getCursor: async () => null,
    acceptInboxAndCursor: async (profileId, rows) => {
      assert.ok(rows.every(row => row.epochId === epoch2.manifest.epochId));
    }
  },
  remote: {
    createIfAbsent: async (profileId, documentId, data) => { uploadedDocs.push(data); return data; },
    listPage: async () => {
      pageCalls++;
      if (pageCalls === 1) return { documents: [
        { documentId: legacyEnvelope.documentId, data: legacyEnvelope.data },
        { documentId: staleEnvelope.documentId, data: staleEnvelope.data }
      ], nextCursor: "cursor-1" };
      return { documents: [], nextCursor: null };
    }
  }
});
assert.equal(syncResult.uploaded, 1);
assert.equal(syncResult.quarantinedUploads, 2);
assert.equal(syncResult.quarantinedDownloads, 2);
assert.equal(syncResult.downloaded, 0);
assert.equal(uploadedDocs[0].epochId, epoch2.manifest.epochId);
assert.equal(uploadedDocs[0].schemaVersion, 2);

console.log("partial PASS");
