import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createVaultSession, unlockVaultSessionWithPassword, unlockVaultSessionWithRecovery,
  createDeviceUnlock, unlockVaultSessionWithDeviceRecord,
  changeVaultPassword, rotateVaultRecoveryKey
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
// Credential re-wrapping must not orphan the epoch: a password change
// regenerates the salt and recovery rotation replaces the wrap, but the
// DEK and the epoch vault identity stay the same.
const rewrapped = await changeVaultPassword(
  created.vault, "epoch-protocol-long-passphrase", "epoch-protocol-new-passphrase");
assert.notEqual(rewrapped.passwordWrap.salt, created.vault.passwordWrap.salt);
assert.equal(await familyVaultEpochVaultId(rewrapped), vaultId);
const byNewPassword = await unlockVaultSessionWithPassword(rewrapped, "epoch-protocol-new-passphrase");
const afterRewrap = await readAuthenticatedFamilyVaultEpoch(db, {
  epochKeyMaterial: byNewPassword.epochKeyMaterial,
  expectedVaultId: await familyVaultEpochVaultId(rewrapped),
  expectedProfileIds: ["owner", "paty"]
});
assert.equal(afterRewrap.manifest.epochId, genesis.manifest.epochId);
const rotatedRecovery = await rotateVaultRecoveryKey(rewrapped, "epoch-protocol-new-passphrase");
assert.equal(await familyVaultEpochVaultId(rotatedRecovery.vault), vaultId);
// Forged / unauthenticated epochs are rejected.
await assert.rejects(() => verifyFamilyVaultEpochManifest(
  { ...genesis.manifest, epochSequence: 99 }, { epochKeyMaterial: byPassword.epochKeyMaterial }
), /autenticación/);
await assert.rejects(() => verifyFamilyVaultEpochManifest(
  { ...genesis.manifest, profileIds: ["intruder", "owner"] }, { epochKeyMaterial: byPassword.epochKeyMaterial }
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

// ---------- (9) Sync fail-closed: invalid/stale claims never move cursor ----------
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
const staleEnvelope = await createFamilyVaultRemoteEnvelope(staleRow, {
  epochId: genesis.manifest.epochId,
  epochSequence: genesis.manifest.epochSequence
});
const uploadedDocs = [];
let pageCalls = 0;
let cursor = null;
let inboxAcceptCalls = 0;
await assert.rejects(() => syncFamilyVaultOnce({
  profileId: "owner", activeEpoch: epoch2,
  local: {
    listPending: async () => [staleRow, legacyRow, newRow],
    markUploaded: async () => {},
    getCursor: async () => cursor,
    acceptInboxAndCursor: async (profileId, rows, nextCursor) => {
      inboxAcceptCalls++;
      cursor = nextCursor;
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
}), /campos no permitidos o incompletos|no pertenece al perfil, protocolo o época activa/);
assert.equal(inboxAcceptCalls, 0, "invalid remote page must not be committed to the inbox");
assert.equal(cursor, null, "invalid remote page must not advance the durable cursor");
assert.equal(pageCalls, 1, "scan must stop on the first invalid remote page");
assert.equal(uploadedDocs.length, 1, "only the active-epoch local operation is uploaded");
assert.equal(uploadedDocs[0].epochId, epoch2.manifest.epochId);
assert.equal(uploadedDocs[0].schemaVersion, 2);

// ---------- (9) Inbox adapter + atomic apply epoch race ----------
const inboxAdapter = createIndexedDbFamilyVaultInboxAdapter(db);
await assert.rejects(
  () => inboxAdapter.acceptInboxAndCursor("owner", [oldRow], "c1", null, epoch2.manifest.epochId),
  /época antigua/
);
const goodRow = await inboxRow(goodOp);
await inboxAdapter.acceptInboxAndCursor("owner", [goodRow], "c1", null, epoch2.manifest.epochId);

const namespace = createProfileNamespaceAdapter(db);
const applyArgs = fingerprint => ({
  puts: [{ store: "vaultRecords", row: { id: "owner::record-1", encrypted: true, envelope: { data: "x" } } }],
  deletes: [],
  inboxUpdate: { id: `owner::${goodRow.opId}`, expectedOpId: goodRow.opId,
    expectedProfileId: "owner", expectedPacketFingerprint: JSON.stringify(goodRow.packet)
      .replace(/"([^"]+)":/g, '"$1":'), status: "applied" },
  causalStateUpdate: { id: "clock:epoch-test", profileId: "owner", operation: goodOp },
  expectedEpoch: { epochId: epoch2.manifest.epochId, fingerprint }
});
// Packet fingerprint must match the adapter's stable serialization; build it
// the same way the runtime capability does.
const stable = value => Array.isArray(value) ? `[${value.map(stable).join(",")}]`
  : value && typeof value === "object"
    ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`
    : JSON.stringify(value);
const raceArgs = applyArgs("0".repeat(64));
raceArgs.inboxUpdate.expectedPacketFingerprint = stable(goodRow.packet);
await assert.rejects(() => namespace.applyBatchWithInbox(raceArgs), /época activa cambió/);
assert.equal(db.stores.get("profileVaultRecords").size, 0, "epoch race must abort domain writes");
assert.equal(db.stores.get("profileVaultInbox").get(`owner::${goodRow.opId}`).status, undefined);
const okArgs = applyArgs(epoch2.fingerprint);
okArgs.inboxUpdate.expectedPacketFingerprint = stable(goodRow.packet);
const applied = await namespace.applyBatchWithInbox(okArgs);
assert.equal(applied.status, "applied");
assert.equal(db.stores.get("profileVaultClocks").get("clock:epoch-test").epochId, epoch2.manifest.epochId);

// ---------- (9) Causal clocks are epoch-namespaced ----------
const clockDb = new FakeDB();
await reserveFamilyVaultVectorClock(clockDb, {
  profileId: "owner", entityId: "record:r1", deviceId: "device-old-0001", epochId: genesis.manifest.epochId
});
await reserveFamilyVaultVectorClock(clockDb, {
  profileId: "owner", entityId: "record:r1", deviceId: "device-old-0001", epochId: genesis.manifest.epochId
});
const newClock = await reserveFamilyVaultVectorClock(clockDb, {
  profileId: "owner", entityId: "record:r1", deviceId: "device-new-0001", epochId: epoch2.manifest.epochId
});
assert.deepEqual(newClock, { "device-new-0001": 1 }, "old-epoch counters must not merge into the new frontier");
assert.notEqual(
  await familyVaultClockKey("owner", "record:r1", genesis.manifest.epochId),
  await familyVaultClockKey("owner", "record:r1", epoch2.manifest.epochId)
);

// ---------- (9)(10) Storage stamps, quarantines, never mixes profiles ----------
function fakeBase() {
  const stores = { records: new Map(), preferences: new Map(), outbox: new Map() };
  const keyOf = { records: "id", preferences: "key", outbox: "opId" };
  return {
    stores,
    saveRecord: async record => stores.records.set(record.id, record),
    getRecord: async id => stores.records.get(id),
    allRecords: async () => [...stores.records.values()],
    deleteRecord: async id => stores.records.delete(id),
    getPreference: async key => stores.preferences.get(key)?.value ?? "",
    getPreferenceMeta: async key => stores.preferences.get(key)?.updatedAt || "",
    setPreference: async (key, value, updatedAt) => stores.preferences.set(key, { key, value, updatedAt }),
    allPreferences: async () => [...stores.preferences.values()],
    allOutbox: async () => [...stores.outbox.values()],
    removeOutbox: async opId => stores.outbox.delete(opId),
    putOutbox: async row => stores.outbox.set(row.opId, row),
    applyProfileMutation: async ({ puts = [], deletes = [] }) => {
      for (const entry of puts) stores[entry.kind].set(entry.item[keyOf[entry.kind]], entry.item);
      for (const entry of deletes) stores[entry.kind].delete(entry.id);
    }
  };
}
const base = fakeBase();
const signer = epochId => operation => signFamilyVaultEpochOperation(
  { ...operation, epochId }, { epochKeyMaterial: byPassword.epochKeyMaterial });
let observedClockArg = "unset";
const storageEpoch2 = new ProfileEncryptedStorage({
  base, activeProfileId: () => "owner", keyResolver: () => profileKey,
  deviceId: "device-new-0001",
  clockResolver: async (profileId, entityId, deviceId, observed) => {
    observedClockArg = observed; return { [deviceId]: 1 };
  },
  epochId: epoch2.manifest.epochId, epochOperationSigner: signer(epoch2.manifest.epochId)
});
await storageEpoch2.saveRecord({ id: "r-epoch", profileId: "owner", kind: "nutrition", data: { value: 1 } });
const [stampedRow] = [...base.stores.outbox.values()];
assert.equal(stampedRow.epochId, epoch2.manifest.epochId);
const [stampedOp] = await storageEpoch2.allOutbox();
assert.equal(stampedOp.epochId, epoch2.manifest.epochId);
await verifyFamilyVaultEpochOperation(stampedOp, { epochKeyMaterial: byPassword.epochKeyMaterial });
// Same store under a later epoch: the epoch-2 operation is quarantined.
const epoch3 = await advanceFamilyVaultEpoch(db, {
  epochKeyMaterial: byPassword.epochKeyMaterial, vaultId,
  profileIds: ["owner", "paty"], restoreFingerprint: "second-restore"
});
const storageEpoch3 = new ProfileEncryptedStorage({
  base, activeProfileId: () => "owner", keyResolver: () => profileKey,
  deviceId: "device-new-0001",
  clockResolver: async (profileId, entityId, deviceId, observed) => {
    observedClockArg = observed; return { [deviceId]: 1 };
  },
  epochId: epoch3.manifest.epochId, epochOperationSigner: signer(epoch3.manifest.epochId)
});
assert.deepEqual(await storageEpoch3.allOutbox(), [], "stale-epoch outbox must be quarantined, not offered");
// Import under the new epoch: fresh ID, old clock never merged.
await storageEpoch3.importBatch({ outbox: [{
  opId: "mutation:123e4567-e89b-42d3-a456-426614174999", entity: "record", action: "delete",
  id: "r-old", profileId: "owner", deviceId: "device-old-0001",
  clock: { "device-old-0001": 99 }, epochId: genesis.manifest.epochId
}] });
assert.equal(observedClockArg, null);
const imported = await storageEpoch3.allOutbox();
assert.equal(imported.length, 1);
assert.notEqual(imported[0].opId, "mutation:123e4567-e89b-42d3-a456-426614174999");
assert.equal(imported[0].epochId, epoch3.manifest.epochId);
// Profile mixing is impossible through the facade.
await assert.rejects(() => storageEpoch3.saveRecord(
  { id: "x", profileId: "paty", kind: "nutrition", data: {} }), /otro perfil/);
await assert.rejects(() => storageEpoch3.importBatch({ records: [
  { id: "x", profileId: "paty", kind: "nutrition", data: {} }] }), /otro perfil/);
await assert.rejects(() => storageEpoch3.importBatch({ preferences: [
  { key: "profile:paty:theme", value: "dark" }] }), /otro perfil/);
await assert.rejects(() => storageEpoch3.importBatch({ outbox: [{
  opId: "mutation:123e4567-e89b-42d3-a456-426614174998", entity: "record", action: "delete",
  id: "r", profileId: "paty" }] }), /otro perfil/);

// ---------- (10) Restore plan cannot mix undeclared profiles ----------
const planStubs = {
  repository: { put: async () => {}, getAll: async () => [], clear: async () => {} },
  metaAdapter: { readMeta: async () => null, writeMeta: async () => {} }
};
function restorePlan(overrides) {
  return {
    format: "NIUMI-FAMILY-RESTORE-PLAN-V1", mode: "preflight-only",
    writesNothing: true, activatesNothing: true,
    profileIds: ["owner", "paty"],
    familyAccessState: {
      version: 1, ownerDataKey: { profileId: "owner", wrappedKey: {} },
      profiles: [{ id: "paty", dataKey: { profileId: "paty", wrappedKey: {} } }]
    },
    records: [], preferences: [], outbox: [],
    counts: { records: 0, preferences: 0, outbox: 0 },
    createdAt: "2026-12-22T00:00:00.000Z",
    ...overrides
  };
}
await assert.rejects(() => persistFamilyVaultRestorePlan({ ...planStubs, plan: restorePlan({
  records: [{ id: "intruder::r1", logicalId: "r1", profileId: "intruder", familyEncrypted: true }],
  counts: { records: 1, preferences: 0, outbox: 0 }
}) }), /mezcla registros/);
await assert.rejects(() => persistFamilyVaultRestorePlan({ ...planStubs, plan: restorePlan({
  preferences: [{ key: "profile:intruder:theme", value: {}, updatedAt: "2026-12-22" }],
  counts: { records: 0, preferences: 1, outbox: 0 }
}) }), /mezcla preferencias/);
await assert.rejects(() => persistFamilyVaultRestorePlan({ ...planStubs, plan: restorePlan({
  outbox: [{ opId: "outbox:x", profileId: "intruder", familyEncrypted: true, kind: "family-outbox-v1" }],
  counts: { records: 0, preferences: 0, outbox: 1 }
}) }), /mezcla operaciones/);
await assert.rejects(() => persistFamilyVaultRestorePlan({ ...planStubs, plan: restorePlan({
  profileIds: ["owner", "paty", "paty"]
}) }), /duplicados|no coincide/);

// ---------- (7)(8)(9)(10) Runtime: genesis, growth, restore advance ----------
const runtimeDb = new FakeDB();
const family = await createVaultSession("runtime-epoch-long-passphrase");
const runtimeVaultId = await familyVaultEpochVaultId(family.vault);
let { state, keyring } = await createFamilyAccessWithOwner("135790", family.key);
state = await addFamilyProfileWithDataKey(state, { name: "Paty", pin: "246810" }, keyring);
keyring.lock();
const descriptors = familyProfileDescriptorsFromState(state);
const ids = Object.keys(descriptors).sort();
const accessKeyring = new FamilyProfileKeyring({ familyVaultKey: family.key, descriptors });
await accessKeyring.unlockAllForAdministrator();
const rows = [];
for (const profileId of ids) {
  const record = { id: "same-id", profileId, kind: "nutrition", data: { privateFor: profileId } };
  const packet = await encryptFamilyProfileValue(profileId, "records", "same-id", record, accessKeyring.getKey(profileId));
  rows.push({ id: `${profileId}::same-id`, logicalId: "same-id", kind: "family-encrypted-v1",
    profileId, familyEncrypted: true, data: { __niumiFamilyEncryptedV1: packet },
    createdAt: "2026-12-22", updatedAt: "2026-12-22", source: "profile-encrypted" });
}
accessKeyring.lock();
const cutoverPlan = { format: "NIUMI-PROFILE-VAULT-REPOSITORY-V1",
  sourceFingerprint: "runtime-epoch-fixture", profileIds: ids,
  counts: { records: rows.length, preferences: 1, outbox: 0 },
  records: rows, preferences: [{ key: "_familyAccessState", value: state, updatedAt: "2026-12-22" }],
  outbox: [], writesNothing: true, activatesNothing: true };
const cutover = createIndexedDbFamilyVaultCutoverAdapter(runtimeDb);
const storeNames = { vaultRecords: "records", vaultPreferences: "preferences", vaultOutbox: "outbox" };
const cutoverRepository = new EncryptedVaultRepository({
  adapter: {
    get: (store, id) => cutover.adapter.get(storeNames[store], id),
    getAll: store => cutover.adapter.getAll(storeNames[store]),
    put: (store, row) => cutover.adapter.put(storeNames[store], row),
    delete: (store, id) => cutover.adapter.delete(storeNames[store], id),
    clear: store => cutover.adapter.clear(storeNames[store])
  },
  key: family.key
});
await persistFamilyVaultCutoverPlan({ plan: cutoverPlan, repository: cutoverRepository, metaAdapter: cutover.metaAdapter, batchSize: 1 });

const runtime = new FamilyVaultRuntime({
  db: runtimeDb, deviceId: "device-owner-0001",
  epochKeyMaterial: family.epochKeyMaterial, vaultId: runtimeVaultId
});
const activated = await runtime.activate({
  familyVaultKey: family.key, masterPin: "135790", profileId: "owner", pin: "135790"
});
assert.equal(activated.epochSequence, 1, "genesis epoch created at authenticated activation");
const genesisId = activated.epochId;
const added = await runtime.addProfile({ name: "Monse", pin: "112233", masterPin: "135790" });
assert.equal(added.epochId, genesisId, "profile growth stays in the same epoch");
const afterGrowth = await readAuthenticatedFamilyVaultEpoch(runtimeDb, {
  epochKeyMaterial: family.epochKeyMaterial, expectedVaultId: runtimeVaultId
});
assert.equal(afterGrowth.manifest.profileIds.length, 3);

await runtime.getStorage().saveRecord({ id: "pre-restore", profileId: "owner", kind: "nutrition", data: { value: 7 } });
const [preRestoreOp] = await runtime.getStorage().allOutbox();
assert.equal(preRestoreOp.epochId, genesisId);

// Backup + stage restore, then seed stale causal history.
const backupState = await runtime.base.getPreference("_familyAccessState");
await runtime.keyring.unlockAllForAdministrator();
const [backupRecords, backupPreferences, backupOutbox] = await Promise.all([
  runtime.base.allRecords(), runtime.base.allPreferences(), runtime.base.allOutbox()
]);
const envelope = await createFamilyVaultBackupEnvelope({
  familyAccessState: backupState, records: backupRecords,
  preferences: backupPreferences.filter(item => !item.key.startsWith("_") && item.key !== "pendingDeletes"),
  outbox: backupOutbox, familyVaultKey: family.key,
  keyResolver: id => runtime.keyring.getKey(id),
  passphrase: "runtime-epoch-restore-passphrase"
});
runtime.keyring.lock();
await runtime.keyring.unlockProfile("owner");
const plan = await prepareFamilyVaultBackupRestore(envelope, "runtime-epoch-restore-passphrase", family.key);
const restoreTarget = createIndexedDbFamilyVaultRestoreRepository(runtimeDb, family.key);
await persistFamilyVaultRestorePlan({
  plan, repository: restoreTarget.repository, metaAdapter: restoreTarget.metaAdapter, batchSize: 1
});
runtimeDb.stores.get("profileVaultClocks").set("clock:stale", {
  id: "clock:stale", clock: { "device-old-0001": 9 }, version: 1
});
runtimeDb.stores.get("profileVaultInbox").set("owner::outbox:stale", {
  id: "owner::outbox:stale", opId: "outbox:stale", profileId: "owner",
  kind: "family-outbox-v1", familyEncrypted: true, packet: {}, epochId: genesisId
});

const restored = await runtime.activateRestore({
  familyVaultKey: family.key, authorizationPin: "135790", masterPin: "135790",
  profileId: "owner", pin: "135790"
});
assert.equal(restored.restored, true);
assert.equal(restored.epochSequence, 2, "restore advances the epoch instead of refusing causal history");
assert.notEqual(restored.epochId, genesisId);
assert.ok(restored.quarantinedCausalRows >= 2);
// Stale rows remain stored (quarantine/audit) but cannot be applied.
assert.ok(runtimeDb.stores.get("profileVaultInbox").has("owner::outbox:stale"));
await assert.rejects(
  () => runtime.getInboxAdapter().acceptInboxAndCursor("owner", [{
    opId: `outbox:${"d".repeat(64)}`, profileId: "owner", kind: "family-outbox-v1",
    familyEncrypted: true, packet: {}, epochId: genesisId, createdAt: "2026-12-22T00:00:00.000Z"
  }], "cursor-x", null),
  /época antigua/
);
// Pre-restore outbox is quarantined under the new epoch; owner data intact,
// other profiles' records are not mixed into the owner's view.
assert.deepEqual(await runtime.getStorage().allOutbox(), []);
const ownerRecords = await runtime.getStorage().allRecords();
assert.ok(ownerRecords.every(record => record.profileId === "owner"));
assert.ok(ownerRecords.some(record => record.id === "pre-restore"));
// Persistence across restart: a fresh runtime verifies the same epoch.
runtime.lock();
const restarted = new FamilyVaultRuntime({
  db: runtimeDb, deviceId: "device-owner-0001",
  epochKeyMaterial: family.epochKeyMaterial, vaultId: runtimeVaultId
});
const reopened = await restarted.unlockProfile({ familyVaultKey: family.key, profileId: "owner", pin: "135790" });
assert.equal(reopened.epochId, restored.epochId);
assert.equal(reopened.epochSequence, 2);
// A session without epoch material fails closed once an epoch exists.
const blind = new FamilyVaultRuntime({ db: runtimeDb, deviceId: "device-owner-0002" });
await assert.rejects(
  () => blind.unlockProfile({ familyVaultKey: family.key, profileId: "owner", pin: "135790" }),
  /no puede verificarla/
);
// New mutations are stamped with the new epoch and authenticated.
await restarted.getStorage().saveRecord({ id: "post-restore", profileId: "owner", kind: "nutrition", data: { value: 8 } });
const [postOp] = await restarted.getStorage().allOutbox();
assert.equal(postOp.epochId, restored.epochId);
await verifyFamilyVaultEpochOperation(postOp, { epochKeyMaterial: family.epochKeyMaterial });

// Removing a profile must advance the epoch in the same transaction:
// the manifest may only shrink in a new epoch. Regression: without the
// advance, the persisted manifest kept naming the removed profile and
// the next unlock failed closed on the profile-set mismatch.
const removed = await restarted.removeProfile({ profileId: added.id, masterPin: "135790" });
assert.equal(removed.removed, true);
assert.equal(removed.epochSequence, 3, "profile removal advances the epoch");
assert.notEqual(removed.epochId, restored.epochId);
const afterRemoval = await readAuthenticatedFamilyVaultEpoch(runtimeDb, {
  epochKeyMaterial: family.epochKeyMaterial, expectedVaultId: runtimeVaultId,
  expectedProfileIds: removed.profileIds
});
assert.ok(!afterRemoval.manifest.profileIds.includes(added.id));
// Operations stamped under the pre-removal epoch are now quarantined.
await assert.rejects(
  () => restarted.getInboxAdapter().acceptInboxAndCursor("owner", [{
    opId: `outbox:${"e".repeat(64)}`, profileId: "owner", kind: "family-outbox-v1",
    familyEncrypted: true, packet: {}, epochId: restored.epochId, createdAt: "2026-12-22T00:00:00.000Z"
  }], "cursor-y", null),
  /época antigua/
);
// The vault still unlocks after removal (no profile-set brick).
restarted.lock();
const afterRemovalRuntime = new FamilyVaultRuntime({
  db: runtimeDb, deviceId: "device-owner-0001",
  epochKeyMaterial: family.epochKeyMaterial, vaultId: runtimeVaultId
});
const reopenedAfterRemoval = await afterRemovalRuntime.unlockProfile({
  familyVaultKey: family.key, profileId: "owner", pin: "135790"
});
assert.equal(reopenedAfterRemoval.epochSequence, 3);
// Epoch CAS: a batch built from a stale epoch fingerprint is rejected
// inside the transaction and writes nothing.
const casNamespace = createProfileNamespaceAdapter(runtimeDb);
const metaBefore = structuredClone(runtimeDb.stores.get("vaultMeta").get("familyVaultActive"));
await assert.rejects(
  () => casNamespace.applyBatchWithMeta({
    puts: [], deletes: [],
    metaPuts: [{ id: "familyVaultActive", value: { status: "forked" } }],
    expectedEpochFingerprint: "0".repeat(64)
  }),
  /época activa cambió/
);
assert.deepEqual(runtimeDb.stores.get("vaultMeta").get("familyVaultActive"), metaBefore);

console.log("NIÚMI family vault restore epoch protocol (points 7-10): PASS");
