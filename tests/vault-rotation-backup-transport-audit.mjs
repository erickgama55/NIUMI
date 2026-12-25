import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createVault, unlockVaultWithPassword, unlockVaultWithRecovery,
  rotateVaultRecoveryKey, rotateVaultDataEncryptionKey, encryptVaultValue, decryptVaultValue
} from "../vault-crypto.mjs";
import {
  encryptFamilyProfileValue, decryptFamilyProfileValue, rewrapFamilyProfileDataKeyDescriptor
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
import { createFamilyVaultEpochManifest } from "../family-vault-epoch-manifest.mjs";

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
// True DEK rotation primitive: the replacement descriptor opens a different
// key, and data re-encrypted under it is not readable with the previous key.
const dekRotation = await rotateVaultDataEncryptionKey(created.vault, "contrasena-boveda-1");
const oldCiphertext = await encryptVaultValue(created.key, { secret: "antes-de-rotar" }, "rotation/record");
const newCiphertext = await encryptVaultValue(dekRotation.key, { secret: "despues-de-rotar" }, "rotation/record");
await assert.rejects(() => decryptVaultValue(dekRotation.key, oldCiphertext, "rotation/record"));
await assert.rejects(() => decryptVaultValue(created.key, newCiphertext, "rotation/record"));
assert.deepEqual(await decryptVaultValue(dekRotation.key, newCiphertext, "rotation/record"), { secret: "despues-de-rotar" });
assert.notEqual(dekRotation.vault.createdAt, created.vault.createdAt, "rotation invalidates device-unlock records bound to the old vault identity");
assert.notEqual(dekRotation.vault.passwordWrap.data, created.vault.passwordWrap.data);
assert.ok(await unlockVaultWithPassword(dekRotation.vault, "contrasena-boveda-1"));
assert.ok(await unlockVaultWithRecovery(dekRotation.vault, dekRotation.recoveryKey));
await assert.rejects(() => unlockVaultWithRecovery(dekRotation.vault, created.recoveryKey));

// Recovery-key rotation and password changes above only re-wrap the same
// DEK. The separate full DEK-rotation runtime path is covered by
// family-vault-runtime.mjs; it is not wired into the production UI.

let { state, keyring } = await createFamilyAccessWithOwner("135790", created.key);
state = await addFamilyProfileWithDataKey(state, { name: "Paty", pin: "246810" }, keyring);
const patyId = state.profiles[0].id;
// Existing independent profile keys must be re-wrapped under the new DEK.
const rotatedDescriptors = familyProfileDescriptorsFromState(state);
const rewrappedDescriptors = {};
for (const [profileId, descriptor] of Object.entries(rotatedDescriptors)) {
  rewrappedDescriptors[profileId] = await rewrapFamilyProfileDataKeyDescriptor(
    profileId, descriptor, created.key, dekRotation.key
  );
  await assert.rejects(() => unlockVaultWithPassword(created.vault, "contrasena-boveda-1").then(async oldKey => {
    const probe = await import("../family-profile-crypto.mjs");
    return probe.unlockFamilyProfileDataKey(profileId, rewrappedDescriptors[profileId], oldKey);
  }));
}
const rotatedKeyring = new FamilyProfileKeyring({familyVaultKey:dekRotation.key,descriptors:rewrappedDescriptors});
for (const profileId of Object.keys(rewrappedDescriptors)) assert.ok(await rotatedKeyring.unlockProfile(profileId));
rotatedKeyring.lock();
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
  preferences: [], outbox: [], causalState: { version: 1, inbox: [], clocks: [], cursors: [] },
  familyVaultKey: created.key, keyResolver: id => keys.get(id),
  passphrase: "respaldo-familiar-audit-1"
}), /sin cifrado|mal asignado/);

const envelope = await createFamilyVaultBackupEnvelope({
  familyAccessState: state, records, preferences: [], outbox: [], causalState: { version: 1, inbox: [], clocks: [], cursors: [] },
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
assert.ok(app.includes("family-vault-sync-coordinator"), "app.js may import the staged coordinator");
assert.ok(app.includes("family-vault-sync-session"), "app.js may import the staged session helper");
assert.ok(app.includes("const FAMILY_VAULT_SYNC_ENABLED=false"), "staged app integration must remain disabled");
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
  familyEncrypted: true, epoch: 1, packet: outboxPacket, createdAt: operation.createdAt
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
const auditEpoch1 = await createFamilyVaultEpochManifest({
  epoch: 1, prevEpoch: 0, prevManifestHash: "genesis", keyVersion: 1,
  createdAt: "2026-12-22T00:00:00.000Z"
});
const anchorDocs = new Map([
  ["users/uid-audit/familyVaultProfiles/owner/epochAnchor/current", {
    epoch: 1, status: "active", manifestHash: auditEpoch1.manifestHash,
    prevManifestHash: "genesis", updatedAt: "2026-12-22T00:00:00.000Z"
  }],
  ["users/uid-audit/familyVaultProfiles/owner/epochManifests/1", auditEpoch1]
]);
const sdk = {
  collection: (db, ...path) => ({ path }),
  doc: (coll, id) => ({ path: coll.path, id }),
  getDoc: async ref => {
    const key = [...ref.path, ref.id].join("/");
    const value = anchorDocs.get(key);
    return { exists: () => value !== undefined, data: () => structuredClone(value) };
  },
  getDocs: async query => {
    const prefix = query.baseRef.path.join("/") + "/";
    const rows = [...anchorDocs.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, data]) => ({ id: key.slice(prefix.length), data }))
      .filter(row => row.data && Number.isSafeInteger(row.data.epoch))
      .sort((a, b) => a.data.epoch - b.data.epoch);
    return { docs: rows.map(row => ({ id: row.id, data: () => structuredClone(row.data) })) };
  },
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
    const basePath = q.baseRef?.path?.join("/") || "";
    if (basePath.endsWith("/epochManifests")) {
      const prefix = basePath + "/";
      const rows = [...anchorDocs.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, data]) => ({ id: key.slice(prefix.length), data }))
        .filter(row => row.data && Number.isSafeInteger(row.data.epoch))
        .sort((a, b) => a.data.epoch - b.data.epoch);
      return { docs: rows.map(row => ({ id: row.id, data: () => structuredClone(row.data) })) };
    }
    const start = q.constraints.find(c => c.startAfter)?.startAfter;
    const epochFilter = q.constraints.find(c => c.where)?.where;
    const max = q.constraints.find(c => c.limit)?.limit ?? Infinity;
    const sorted = [...remoteDocs].sort((a, b) =>
      a[1].createdAt - b[1].createdAt || (a[0] < b[0] ? -1 : 1));
    const page = sorted
      .filter(([id, data]) => !epochFilter || data.epoch === epochFilter[2])
      .filter(([id, data]) => !start ||
        data.createdAt > start[0] ||
        (data.createdAt === start[0] && id > start[1]))
      .slice(0, max);
    return { docs: page.map(([id, data]) => ({ id, data: () => structuredClone(data) })) };
  }
};
const runtime = { state: "ready", activeProfileId: "owner", base, db: fakeIndexedDb(),
  async assertOwnerIdentity(uid) { assert.equal(uid,"uid-audit"); return {uid}; } };
// Test fixture: epoch 1 represents the already-authenticated current anchor.
// Production must resolve and verify this value from Firestore epochAnchor/current.
const coordinator = createFamilyVaultSyncCoordinator({
  enabled: true, runtime, firestoreDb: {}, uid: "uid-audit", sdk
});
const transported = await coordinator.syncOnce();
assert.equal(transported.status, "transported-not-applied");
assert.equal(transported.uploaded, 1);
assert.equal(transported.downloaded, 1);
assert.equal(transported.applied, 0);
assert.equal(pending.length, 0, "acknowledged outbox row is removed");
assert.equal(remoteDocs.size, 1);
assert.ok(!JSON.stringify([...remoteDocs.values()]).includes("secreto-owner-audit"));
assert.equal(runtime.db.stores.get("profileVaultInbox").size, 1, "downloaded packet lands in the inbox, unapplied");

// If the active session changes while an immutable remote upload is in flight,
// the remote operation may safely exist, but the old session must not
// acknowledge/remove its local outbox row.
const switchRow = structuredClone(outboxRow);
pending.push(switchRow);
const switchingRuntime = {
  state: "ready", activeProfileId: "owner", sessionGeneration: 7,
  base, db: fakeIndexedDb(),
  async assertOwnerIdentity(uid) { assert.equal(uid,"uid-audit"); return {uid}; }
};
const switchingSdk = {
  ...sdk,
  async runTransaction(db, callback) {
    const result = await sdk.runTransaction(db, callback);
    switchingRuntime.sessionGeneration++;
    switchingRuntime.activeProfileId = "another-profile";
    return result;
  }
};
const switchingCoordinator = createFamilyVaultSyncCoordinator({
  enabled: true, runtime: switchingRuntime, firestoreDb: {}, uid: "uid-audit", sdk: switchingSdk
});
await assert.rejects(() => switchingCoordinator.syncOnce(),
  /sesión o el perfil activo cambió durante la sincronización/);
assert.ok(pending.some(row => row.opId === switchRow.opId),
  "A profile switch during upload must leave the local outbox row available for idempotent retry.");

// A profile switch during remote download must prevent both inbox acceptance
// and cursor advancement in the session that initiated the request.
const downloadDb = fakeIndexedDb();
const downloadRuntime = {
  state: "ready", activeProfileId: "owner", sessionGeneration: 11,
  base: {
    async allOutbox() { return []; },
    async removeOutbox() {}
  },
  db: downloadDb,
  async assertOwnerIdentity(uid) { assert.equal(uid,"uid-audit"); return {uid}; }
};
const downloadSdk = {
  ...sdk,
  async getDocs(query) {
    const result = await sdk.getDocs(query);
    const basePath = query.baseRef?.path?.join("/") || "";
    if (basePath.endsWith("/operations")) {
      downloadRuntime.sessionGeneration++;
      downloadRuntime.activeProfileId = "another-profile";
    }
    return result;
  }
};
const downloadCoordinator = createFamilyVaultSyncCoordinator({
  enabled: true, runtime: downloadRuntime, firestoreDb: {}, uid: "uid-audit", sdk: downloadSdk
});
await assert.rejects(() => downloadCoordinator.syncOnce(),
  /sesión o el perfil activo cambió durante la sincronización/);
assert.equal(downloadDb.stores.get("profileVaultInbox").size, 0,
  "A profile switch during download must not accept the fetched page into the inbox.");
assert.equal(downloadDb.stores.get("vaultMeta").has("familyVaultInboxCursor:owner"), false,
  "A profile switch during download must not advance the inbox cursor.");

// A plaintext outbox row is never transported: the local adapter filters it
// out and the remote store gains no document.
pending.push({
  opId: `outbox:${"b".repeat(64)}`, profileId: "owner", kind: "record",
  familyEncrypted: false, packet: null, createdAt: operation.createdAt
});
const docsBefore = remoteDocs.size;
const secondPass = await coordinator.syncOnce();
assert.equal(secondPass.uploaded, 1,
  "The retained outbox row must retry against the identical immutable remote document.");
assert.equal(remoteDocs.size, docsBefore,
  "Retrying the same operation must not create a second remote document.");
assert.ok(!pending.some(row => row.opId === switchRow.opId),
  "The outbox row is acknowledged only after the retry completes in the original active session.");
assert.ok(!JSON.stringify([...remoteDocs.values()]).includes("secreto-owner-audit"));

console.log("NIÚMI vault rotation / per-profile backup / disabled encrypted transport audit: PASS");

// --- 15. Canonical remote epoch manifest integrity -------------------------
const {
  verifyFamilyVaultEpochManifest,
  verifyFamilyVaultEpochChain,
  FAMILY_VAULT_EPOCH_MANIFEST
} = await import("../family-vault-epoch-manifest.mjs");
const epoch1 = await createFamilyVaultEpochManifest({
  epoch: 1, prevEpoch: 0, prevManifestHash: "genesis",
  keyVersion: 1, createdAt: "2026-12-22T00:00:00.000Z"
});
const epoch2 = await createFamilyVaultEpochManifest({
  epoch: 2, prevEpoch: 1, prevManifestHash: epoch1.manifestHash,
  keyVersion: 2, createdAt: "2026-12-23T00:00:00.000Z"
});
assert.equal(await verifyFamilyVaultEpochManifest(epoch1), true);
assert.equal(await verifyFamilyVaultEpochManifest(epoch2), true);
assert.deepEqual(await verifyFamilyVaultEpochChain([epoch2, epoch1], {
  epoch: 2, status: "active", manifestHash: epoch2.manifestHash,
  prevManifestHash: epoch2.prevManifestHash
}), { verifiedEpochs: 2, manifestHash: epoch2.manifestHash });
await assert.rejects(() => verifyFamilyVaultEpochManifest({
  ...epoch2, keyVersion: 99
}), /hash criptográfico/);
const brokenLinkEpoch2 = await createFamilyVaultEpochManifest({
  epoch: 2, prevEpoch: 1, prevManifestHash: "0".repeat(64),
  keyVersion: 2, createdAt: "2026-12-23T00:00:00.000Z"
});
await assert.rejects(() => verifyFamilyVaultEpochChain([epoch1, brokenLinkEpoch2], {
  epoch: 2, status: "active", manifestHash: epoch2.manifestHash,
  prevManifestHash: epoch2.prevManifestHash
}), /salto o enlace/);
await assert.rejects(() => verifyFamilyVaultEpochChain([epoch1, epoch2], {
  epoch: 3, status: "active", manifestHash: epoch2.manifestHash,
  prevManifestHash: epoch2.prevManifestHash
}), /ancla/);
assert.equal(FAMILY_VAULT_EPOCH_MANIFEST.remotePublicationEnabled, false);
