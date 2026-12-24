import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createVault, unlockVaultWithPassword, unlockVaultWithRecovery,
  rotateVaultRecoveryKey, encryptVaultValue, decryptVaultValue
} from "../vault-crypto.mjs";
import {
  encryptFamilyProfileValue, decryptFamilyProfileValue
} from "../family-profile-crypto.mjs";
import {
  createFamilyAccessWithOwner, addFamilyProfileWithDataKey,
  FamilyProfileKeyring, familyProfileDescriptorsFromState,
  authenticateAdminAndUnlockAll, authenticateAndUnlockFamilyProfile,
  resetFamilyPinAsAdministrator
} from "../family-profile-keyring.mjs";
import {
  createFamilyVaultBackupEnvelope, prepareFamilyVaultBackupRestore
} from "../family-vault-backup.mjs";
import { encryptBackupEnvelope, decryptBackupEnvelope } from "../backup-crypto.mjs";
import {
  createFamilyVaultSyncCoordinator, FAMILY_VAULT_SYNC_COORDINATOR
} from "../family-vault-sync-coordinator.mjs";
import { FAMILY_VAULT_SYNC_ENGINE } from "../family-vault-sync-engine.mjs";
import { FAMILY_VAULT_REMOTE_PROTOCOL } from "../family-vault-remote-transport.mjs";
import { createFamilyVaultEpochManifest, familyVaultEpochManifestFingerprint } from "../family-vault-epoch-crypto.mjs";

// --- 11. Recovery rotation and PIN recovery ---------------------------------
const created = await createVault("contrasena-boveda-1");
const rotated = await rotateVaultRecoveryKey(created.vault, "contrasena-boveda-1");
// Old recovery key no longer opens the NEW descriptor; the new one does.
await assert.rejects(() => unlockVaultWithRecovery(rotated.vault, created.recoveryKey));
const recoveredKey = await unlockVaultWithRecovery(rotated.vault, rotated.recoveryKey);
const afterRotation = await encryptVaultValue(recoveredKey, { secret: "tras-rotacion" }, "audit/1");
assert.deepEqual(await decryptVaultValue(recoveredKey, afterRotation, "audit/1"), { secret: "tras-rotacion" });
// Wrong recovery key and wrong password cannot rotate or unlock.
await assert.rejects(() => unlockVaultWithRecovery(rotated.vault, "00".repeat(32)));
await assert.rejects(() => rotateVaultRecoveryKey(created.vault, "contrasena-incorrecta"));
await assert.rejects(() => unlockVaultWithPassword(rotated.vault, "contrasena-incorrecta"));
// NOTE (documented limitation, not asserted as desirable): rotation only
// re-wraps the same DEK, so old credential + copied old descriptor still
// decrypts new data. True DEK rotation is pending; see
// docs/FAMILY-VAULT-ROTATION-BACKUP-TRANSPORT.md.

let { state, keyring } = await createFamilyAccessWithOwner("135790", created.key);
state = await addFamilyProfileWithDataKey(state, { name: "Paty", pin: "246810" }, keyring);
const patyId = state.profiles[0].id;
keyring = new FamilyProfileKeyring({
  familyVaultKey: created.key,
  descriptors: familyProfileDescriptorsFromState(state)
});
// Wrong PIN: not authenticated and the profile key stays locked.
const wrongPin = await authenticateAndUnlockFamilyProfile(state, patyId, "000000", keyring);
assert.equal(wrongPin.authenticated, false);
assert.throws(() => keyring.getKey(patyId), /no está desbloqueada/);
// Correct PIN unlocks only that profile.
const rightPin = await authenticateAndUnlockFamilyProfile(wrongPin.state, patyId, "246810", keyring);
assert.equal(rightPin.authenticated, true);
assert.ok(keyring.getKey(patyId));
assert.throws(() => keyring.getKey("owner"), /no está desbloqueada|perfil activo/);
state = rightPin.state;
// PIN reset requires the correct master PIN.
const badReset = await resetFamilyPinAsAdministrator(state, patyId, "999999", "112233");
assert.equal(badReset.reset, false);
const goodReset = await resetFamilyPinAsAdministrator(badReset.state, patyId, "135790", "112233");
assert.equal(goodReset.reset, true);
state = goodReset.state;
keyring.lock();
assert.equal((await authenticateAndUnlockFamilyProfile(state, patyId, "246810", keyring)).authenticated, false);
assert.equal((await authenticateAndUnlockFamilyProfile(state, patyId, "112233", keyring)).authenticated, true);

// --- 12. Per-profile encrypted backup ---------------------------------------
keyring = new FamilyProfileKeyring({
  familyVaultKey: created.key,
  descriptors: familyProfileDescriptorsFromState(state)
});
const admin = await authenticateAdminAndUnlockAll(state, "135790", keyring);
assert.equal(admin.authenticated, true);
state = admin.state;
const keys = new Map([["owner", keyring.getKey("owner")], [patyId, keyring.getKey(patyId)]]);
const records = [];
for (const [profileId, secret] of [["owner", "secreto-owner-audit"], [patyId, "secreto-paty-audit"]]) {
  const value = { id: "r1", profileId, kind: "nutrition", data: { note: secret }, createdAt: "2026-12-22T00:00:00.000Z" };
  const packet = await encryptFamilyProfileValue(profileId, "records", "r1", value, keys.get(profileId));
  records.push({
    id: `${profileId}::r1`, logicalId: "r1", kind: "family-encrypted-v1", profileId,
    familyEncrypted: true, data: { __niumiFamilyEncryptedV1: packet },
    createdAt: value.createdAt, updatedAt: value.createdAt, source: "profile-encrypted"
  });
}
// One profile's key cannot decrypt another profile's packet.
await assert.rejects(
  () => decryptFamilyProfileValue("owner", "records", "r1", records[0].data.__niumiFamilyEncryptedV1, keys.get(patyId)),
  /autenticar|descifrar|pertenece/
);
// A plaintext row can never enter a family backup.
await assert.rejects(() => createFamilyVaultBackupEnvelope({
  familyAccessState: state,
  records: [{ id: "owner::r9", logicalId: "r9", kind: "nutrition", profileId: "owner", data: { note: "en-claro" } }],
  preferences: [], outbox: [],
  familyVaultKey: created.key, keyResolver: id => keys.get(id),
  passphrase: "respaldo-familiar-audit-1"
}), /sin cifrado|mal asignado/);

const envelope = await createFamilyVaultBackupEnvelope({
  familyAccessState: state, records, preferences: [], outbox: [],
  familyVaultKey: created.key, keyResolver: id => keys.get(id),
  passphrase: "respaldo-familiar-audit-1"
});
assert.ok(!JSON.stringify(envelope).includes("secreto-owner-audit"));
assert.ok(!JSON.stringify(envelope).includes("secreto-paty-audit"));
const destination = await createVault("contrasena-destino-1");
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(envelope, "respaldo-familiar-audit-2", destination.key),
  /Contraseña incorrecta|dañado/
);
// Swapping the two profile keys inside an authenticated payload is rejected
// because each profile's rows then fail authentication.
const swappedPayload = await decryptBackupEnvelope(envelope, "respaldo-familiar-audit-1");
const ownerEntry = swappedPayload.profileKeys.find(entry => entry.profileId === "owner");
const patyEntry = swappedPayload.profileKeys.find(entry => entry.profileId === patyId);
[ownerEntry.keyMaterial, patyEntry.keyMaterial] = [patyEntry.keyMaterial, ownerEntry.keyMaterial];
const swappedEnvelope = await encryptBackupEnvelope(swappedPayload, "respaldo-familiar-audit-1");
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(swappedEnvelope, "respaldo-familiar-audit-1", destination.key),
  /autenticar|descifrar|identidad/
);
// The untampered backup restores as a preflight-only plan.
const plan = await prepareFamilyVaultBackupRestore(envelope, "respaldo-familiar-audit-1", destination.key);
assert.equal(plan.mode, "preflight-only");
assert.equal(plan.writesNothing, true);
assert.equal(plan.activatesNothing, true);

// No plaintext backup route remains when a vault is configured: the Reports
// JSON/CSV exports must carry the same guard as the Privacy export.
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
for (const fn of ["exportJSON", "exportCSV", "exportCompleteBackup"]) {
  const start = app.indexOf(`async function ${fn}(`);
  assert.ok(start >= 0, `Missing ${fn}`);
  const body = app.slice(start, start + 2000);
  assert.ok(body.includes("if(vaultDescriptor)throw"), `${fn} must refuse plaintext export with a vault configured`);
  assert.ok(body.indexOf("if(vaultDescriptor)throw") < body.indexOf("await download("), `${fn} guard must run before download`);
}
assert.ok(app.includes('id="exportAll" ${vaultDescriptor||localDataBlocked?"disabled":""}'));
assert.ok(app.includes('id="exportCSV" ${vaultDescriptor||localDataBlocked?"disabled":""}'));

// --- 13. Encrypted remote transport: wired, disabled, not in app ------------
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.enabled, false);
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.appIntegrationEnabled, false);
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.productionSyncActivated, false);
assert.equal(FAMILY_VAULT_SYNC_ENGINE.appIntegrationEnabled, false);
assert.equal(FAMILY_VAULT_REMOTE_PROTOCOL.networkEnabled, false);
assert.ok(!app.includes("family-vault-sync-coordinator"), "app.js must not import the sync coordinator yet");
assert.ok(!app.includes("syncFamilyVaultOnce"), "app.js must not run encrypted sync yet");
assert.ok(!app.includes("createFirestoreFamilyVaultRemoteAdapter"), "app.js must not build the Firestore transport yet");

// Disabled coordinator is side-effect free even with hostile collaborators.
let touched = 0;
const hostile = new Proxy({}, { get() { touched++; throw new Error("must not be touched"); } });
const disabled = createFamilyVaultSyncCoordinator({ runtime: hostile, firestoreDb: hostile, uid: "u1", sdk: hostile });
assert.deepEqual(await disabled.syncOnce(), {
  status: "disabled", uploaded: 0, downloaded: 0, applied: 0, productionSyncActivated: false
});
assert.equal(touched, 0);

// Enabled (test-only) coordinator transports opaque packets and applies none.
const operation = {
  opId: "mutation:123e4567-e89b-42d3-a456-426614174000", entity: "record", action: "upsert",
  id: "r1", profileId: "owner", payload: records[0], createdAt: "2026-12-22T00:00:00.000Z"
};
const physicalOpId = await (async () => {
  const bytes = new TextEncoder().encode(`niumi-profile-outbox/v1/owner/${operation.opId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `outbox:${Array.from(digest, x => x.toString(16).padStart(2, "0")).join("")}`;
})();
const outboxPacket = await encryptFamilyProfileValue("owner", "outbox", physicalOpId, operation, keys.get("owner"));
const outboxRow = {
  opId: physicalOpId, profileId: "owner", kind: "family-outbox-v1",
  epochId: "a".repeat(64),
  familyEncrypted: true, packet: outboxPacket, createdAt: operation.createdAt
};
const pending = [structuredClone(outboxRow)];
const base = {
  async allOutbox() { return structuredClone(pending); },
  async removeOutbox(opId) {
    const index = pending.findIndex(row => row.opId === opId);
    if (index >= 0) pending.splice(index, 1);
  }
};
function fakeIndexedDb() {
  const stores = new Map([["profileVaultInbox", new Map()], ["vaultMeta", new Map()]]);
  const request = result => {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => { req.result = result; req.onsuccess?.(); });
    return req;
  };
  return {
    objectStoreNames: { contains: name => stores.has(name) },
    transaction(names) {
      const tx = { error: null, oncomplete: null, onabort: null, onerror: null, abort() {} };
      queueMicrotask(() => tx.oncomplete?.());
      tx.objectStore = name => ({
        get: id => request(structuredClone(stores.get(name).get(id))),
        getAll: () => request([...stores.get(name).values()].map(row => structuredClone(row))),
        put: row => { stores.get(name).set(row.id, structuredClone(row)); return request(row.id); }
      });
      return tx;
    },
    stores
  };
}
const remoteDocs = new Map();
const sdk = {
  collection: (db, ...path) => ({ path }),
  doc: (coll, id) => ({ path: coll.path, id }),
  runTransaction: async (db, fn) => fn({
    get: async ref => ({ exists: () => remoteDocs.has(ref.id), data: () => structuredClone(remoteDocs.get(ref.id)) }),
    set: (ref, data) => remoteDocs.set(ref.id, structuredClone(data))
  }),
  query: (baseRef, ...constraints) => ({ baseRef, constraints }),
  where: (...args) => ({ where: args }),
  orderBy: (...args) => ({ orderBy: args }),
  startAfter: (...args) => ({ startAfter: args }),
  limit: n => ({ limit: n }),
  documentId: () => "__name__",
  // Honor startAfter(createdAt, documentId) + limit like Firestore would:
  // the sync engine rescans from null and requires the cursor to advance
  // until an empty page, so returning every doc on each call loops forever.
  getDocs: async q => {
    const start = q.constraints.find(c => c.startAfter)?.startAfter;
    const max = q.constraints.find(c => c.limit)?.limit ?? Infinity;
    const filters = q.constraints.filter(c => c.where).map(c => c.where);
    const sorted = [...remoteDocs].sort((a, b) =>
      a[1].createdAt - b[1].createdAt || (a[0] < b[0] ? -1 : 1));
    const page = sorted
      // Firestore queries are collection-scoped. This shared fake map also
      // contains the family head document ("current"), so exclude non-manifest
      // IDs when exercising the epoch-manifest collection query.
      .filter(([id]) => q.baseRef.path.at(-1) === "familyVaultEpochManifests"
        ? /^[0-9a-f]{64}$/.test(id)
        : q.baseRef.path.at(-1) === "operations" && /^op_[0-9a-f]{64}$/.test(id))
      .filter(([id, data]) => filters.every(([field, operator, value]) =>
        operator === "==" && data[field] === value))
      .filter(([id, data]) => !start ||
        data.createdAt > start[0] ||
        (data.createdAt === start[0] && id > start[1]))
      .slice(0, max);
    return { docs: page.map(([id, data]) => ({ id, data: () => structuredClone(data) })) };
  }
};
const epochRoot = crypto.getRandomValues(new Uint8Array(32));
const epochKeyMaterial = await crypto.subtle.importKey("raw", epochRoot, "HKDF", false, ["deriveKey"]);
const vaultId = "vault-" + "d".repeat(32);
const localManifest = await createFamilyVaultEpochManifest({
  epochKeyMaterial, vaultId, epochSequence: 1, previousEpochId: null,
  restoreFingerprint: "e".repeat(64), profileIds: ["owner"],
  createdAt: "2026-12-22T00:00:00.000Z"
});
const localFingerprint = await familyVaultEpochManifestFingerprint(localManifest);
outboxRow.epochId = localManifest.epochId;
pending[0].epochId = localManifest.epochId;
const runtime = {
  state: "ready", activeProfileId: "owner", base, db: fakeIndexedDb(),
  epochKeyMaterial, vaultId,
  async getAuthenticatedEpochForSync() {
    return { manifest: { ...localManifest, authenticated: true }, fingerprint: localFingerprint };
  }
};
// Mirror the authenticated epoch authority persisted by FamilyVaultRuntime.
runtime.db.stores.get("vaultMeta").set("familyVaultEpoch", {
  id: "familyVaultEpoch",
  value: { manifest: localManifest, fingerprint: localFingerprint }
});
const remoteAdapter = (await import("../firestore-family-vault-remote-adapter.mjs"))
  .createFirestoreFamilyVaultRemoteAdapter({ db: {}, uid: "uid-audit", sdk });
await remoteAdapter.publishEpochState(localManifest, localFingerprint);
const coordinator = createFamilyVaultSyncCoordinator({
  enabled: true, runtime, firestoreDb: {}, uid: "uid-audit", sdk
});
const transported = await coordinator.syncOnce();
assert.equal(transported.status, "transported-not-applied");
assert.equal(transported.uploaded, 1);
assert.equal(transported.downloaded, 1);
assert.equal(transported.applied, 0);
assert.equal(pending.length, 0, "acknowledged outbox row is removed");
assert.equal([...remoteDocs.values()].filter(document => document?.application === "NIUMI-FAMILY-SYNC").length, 1, "only one encrypted operation is stored remotely");
assert.ok(!JSON.stringify([...remoteDocs.values()]).includes("secreto-owner-audit"));
assert.equal(runtime.db.stores.get("profileVaultInbox").size, 1, "downloaded packet lands in the inbox, unapplied");

// A plaintext outbox row is never transported: the local adapter filters it
// out and the remote store gains no document.
pending.push({
  opId: `outbox:${"b".repeat(64)}`, profileId: "owner", kind: "record",
  familyEncrypted: false, packet: null, createdAt: operation.createdAt
});
const docsBefore = remoteDocs.size;
const secondPass = await coordinator.syncOnce();
assert.equal(secondPass.uploaded, 0);
assert.equal(remoteDocs.size, docsBefore);
assert.ok(!JSON.stringify([...remoteDocs.values()]).includes("secreto-owner-audit"));

console.log("NIÚMI vault rotation / per-profile backup / disabled encrypted transport audit: PASS");


// --- 14. Remote epoch authority is fail-closed before operation transport ---
const guardedRow = {
  ...structuredClone(outboxRow),
  opId: `outbox:${"c".repeat(64)}`,
  createdAt: "2026-12-23T00:00:00.000Z"
};
pending.push(guardedRow);
const inboxBeforeMissingHead = runtime.db.stores.get("profileVaultInbox").size;
const savedHead = structuredClone(remoteDocs.get("current"));
remoteDocs.delete("current");
await assert.rejects(() => coordinator.syncOnce(), /No existe autoridad de época remota/);
assert.equal(pending.some(row => row.opId === guardedRow.opId), true,
  "missing remote head must not acknowledge or remove outbox rows");
assert.equal(runtime.db.stores.get("profileVaultInbox").size, inboxBeforeMissingHead,
  "missing remote head must not accept inbox packets");
remoteDocs.set("current", savedHead);

// A tampered historical authenticator must stop before transport as well.
const savedManifestDocument = structuredClone(remoteDocs.get(localFingerprint));
const tamperedManifestDocument = structuredClone(savedManifestDocument);
tamperedManifestDocument.authenticator = "0".repeat(64);
remoteDocs.set(localFingerprint, tamperedManifestDocument);
const inboxBeforeBadMac = runtime.db.stores.get("profileVaultInbox").size;
await assert.rejects(() => coordinator.syncOnce(), /huella|autenticar|manifiesto/i);
assert.equal(pending.some(row => row.opId === guardedRow.opId), true,
  "unauthenticated remote history must not acknowledge outbox rows");
assert.equal(runtime.db.stores.get("profileVaultInbox").size, inboxBeforeBadMac,
  "unauthenticated remote history must not accept inbox packets");
remoteDocs.set(localFingerprint, savedManifestDocument);


/* A valid but newer remote epoch is authenticated, then rejected because
 * local state has not been explicitly reconciled. No operation transport
 * or inbox acceptance may happen against the ahead authority. */
const remoteAheadManifest = await createFamilyVaultEpochManifest({
  epochKeyMaterial, vaultId, epochSequence: 2,
  previousEpochId: localManifest.epochId,
  restoreFingerprint: "f".repeat(64), profileIds: ["owner"],
  createdAt: "2026-12-23T01:00:00.000Z"
});
const remoteAheadFingerprint = await familyVaultEpochManifestFingerprint(remoteAheadManifest);
const remoteDocsBeforeAhead = new Map(
  [...remoteDocs].map(([id, value]) => [id, structuredClone(value)])
);
await remoteAdapter.publishEpochState(remoteAheadManifest, remoteAheadFingerprint);
const inboxBeforeAhead = runtime.db.stores.get("profileVaultInbox").size;
const pendingBeforeAhead = pending.map(row => row.opId);
await assert.rejects(
  () => coordinator.syncOnce(),
  /no coincide exactamente con la época local autenticada/i
);
assert.deepEqual(pending.map(row => row.opId), pendingBeforeAhead,
  "a valid remote-ahead epoch must not acknowledge or remove pending local operations");
assert.equal(runtime.db.stores.get("profileVaultInbox").size, inboxBeforeAhead,
  "a valid remote-ahead epoch must not accept inbox packets");
remoteDocs.clear();
for (const [id, value] of remoteDocsBeforeAhead) remoteDocs.set(id, value);
