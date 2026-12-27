import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultRestorePlan } from "../family-vault-restore-persistence.mjs";
import { encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import {
  createFamilyAccessWithOwner, addFamilyProfileWithDataKey,
  FamilyProfileKeyring, familyProfileDescriptorsFromState,
  authenticateAdminAndUnlockAll, authenticateAndUnlockFamilyProfile
} from "../family-profile-keyring.mjs";
import {
  createFamilyVaultBackupEnvelope, prepareFamilyVaultBackupRestore,
  familyVaultRestorePlanToOwnerScopedDatasets
} from "../family-vault-backup.mjs";

async function outboxRow(profileId, operation, key) {
  const bytes = new TextEncoder().encode(`niumi-profile-outbox/v1/${profileId}/${operation.opId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const opId = `outbox:${Array.from(digest, x => x.toString(16).padStart(2, "0")).join("")}`;
  const packet = await encryptFamilyProfileValue(profileId, "outbox", opId, operation, key);
  return { opId, profileId, kind: "family-outbox-v1", familyEncrypted: true, packet, createdAt: operation.createdAt };
}

const sourceVault = await createVault("source-family-vault-passphrase");
const destinationVault = await createVault("destination-family-vault-passphrase");
let { state, keyring } = await createFamilyAccessWithOwner("135790", sourceVault.key);
state = await addFamilyProfileWithDataKey(state, { name: "Paty", pin: "246810" }, keyring);
keyring = new FamilyProfileKeyring({ familyVaultKey: sourceVault.key, descriptors: familyProfileDescriptorsFromState(state) });
const admin = await authenticateAdminAndUnlockAll(state, "135790", keyring);
assert.equal(admin.authenticated, true);
state = admin.state;
const keys = new Map([["owner", keyring.getKey("owner")], [state.profiles[0].id, keyring.getKey(state.profiles[0].id)]]);
const patyId = state.profiles[0].id;

const records = [];
for (const [profileId, logicalId, food] of [["owner", "r1", "private-owner-secret"], [patyId, "r1", "private-paty-secret"]]) {
  const value = { id: logicalId, profileId, kind: "nutrition", data: { food }, createdAt: "2026-12-16T08:00:00.000Z" };
  const packet = await encryptFamilyProfileValue(profileId, "records", logicalId, value, keys.get(profileId));
  records.push({ id: `${profileId}::${encodeURIComponent(logicalId)}`, logicalId, kind: "family-encrypted-v1",
    profileId, familyEncrypted: true, data: { __niumiFamilyEncryptedV1: packet },
    createdAt: value.createdAt, updatedAt: value.createdAt, source: "profile-encrypted" });
}
const preferences = [];
for (const profileId of ["owner", patyId]) {
  const key = `profile:${profileId}:settings`;
  const packet = await encryptFamilyProfileValue(profileId, "preferences", key, { theme: "dark" }, keys.get(profileId));
  preferences.push({ key, value: { __niumiFamilyEncryptedV1: true, packet }, updatedAt: "2026-12-16T08:00:00.000Z" });
}
const causalState = { version: 1, inbox: [], clocks: [], cursors: [], tombstones: [{ profileId: "removed-profile", removedAt: "2026-12-10T10:00:00.000Z" }] };
const outbox = [];
for (const profileId of ["owner", patyId]) {
  outbox.push(await outboxRow(profileId, {
    opId: "record:r1", entity: "record", action: "upsert", id: "r1",
    profileId, payload: structuredClone(records.find(row => row.profileId === profileId && row.logicalId === "r1")),
    createdAt: "2026-12-16T08:00:00.000Z"
  }, keys.get(profileId)));
}

// A pending delete is a first-class operation and must survive a family backup.
outbox.push(await outboxRow("owner", {
  opId: "record:r2", entity: "record", action: "delete", id: "r2",
  profileId: "owner", updatedAt: "2026-12-16T09:00:00.000Z",
  createdAt: "2026-12-16T09:00:00.000Z"
}, keys.get("owner")));

// Exercise non-empty causal backup state: an authenticated pending inbox packet,
// a persisted two-branch frontier, and the opaque remote pagination cursor.
const pendingInboxOperation = await outboxRow("owner", {
  opId: "record:r3", entity: "record", action: "delete", id: "r3",
  profileId: "owner", updatedAt: "2026-12-16T10:00:00.000Z",
  createdAt: "2026-12-16T10:00:00.000Z"
}, keys.get("owner"));
causalState.inbox.push({
  ...pendingInboxOperation, status: "pending"
});
const causalClock = { "device-peer-0001": 2, "device-local-0001": 1 };
const causalFrontier = [
  { opId: "record:r3", entity: "record", action: "delete", clock: { "device-peer-0001": 2 } },
  { opId: "record:r4", entity: "record", action: "upsert", clock: { "device-local-0001": 1 } }
];
causalState.clocks.push({
  id: "clock:" + "a".repeat(64), profileId: "owner", version: 1,
  clock: causalClock, frontier: causalFrontier, lastApplied: causalFrontier[0]
});
causalState.cursors.push({
  profileId: "owner", value: JSON.stringify({ version: 1, createdAt: "2026-12-16T10:00:00.000Z",
    documentId: "op_" + "c".repeat(64) })
});
const contradictoryDelete = await outboxRow("owner", {
  opId: "record:r1", entity: "record", action: "delete", id: "r1",
  profileId: "owner", updatedAt: "2026-12-16T09:00:00.000Z",
  createdAt: "2026-12-16T09:00:00.000Z"
}, keys.get("owner"));
await assert.rejects(() => createFamilyVaultBackupEnvelope({
  familyAccessState: state, records, preferences, outbox: [contradictoryDelete], causalState,
  familyVaultKey: sourceVault.key, keyResolver: id => keys.get(id),
  passphrase: "portable-family-backup-passphrase"
}), /eliminación pendiente contradice/);

const envelope = await createFamilyVaultBackupEnvelope({
  familyAccessState: state, records, preferences, outbox, causalState,
  familyVaultKey: sourceVault.key, keyResolver: id => keys.get(id),
  passphrase: "portable-family-backup-passphrase"
});
assert.equal(envelope.application, "NIÚMI-ENCRYPTED");
assert.ok(!JSON.stringify(envelope).includes("private-owner-secret"));
assert.ok(!JSON.stringify(envelope).includes("private-paty-secret"));
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(envelope, "wrong-passphrase-123", destinationVault.key),
  /Contraseña incorrecta|dañado/
);

const plan = await prepareFamilyVaultBackupRestore(
  envelope, "portable-family-backup-passphrase", destinationVault.key
);
assert.equal(plan.mode, "preflight-only");
assert.equal(plan.writesNothing, true);
assert.equal(plan.activatesNothing, true);
assert.deepEqual(plan.counts, { records: 2, preferences: 2, outbox: 3, inbox: 1, clocks: 1, cursors: 1, tombstones: 1 });
assert.deepEqual(plan.profileIds, ["owner", patyId]);
assert.deepEqual(plan.causalState.inbox, causalState.inbox);
assert.deepEqual(plan.causalState.clocks, causalState.clocks);
assert.deepEqual(plan.causalState.cursors, causalState.cursors);
assert.equal(plan.causalState.tombstones.length, 1);
assert.equal(plan.causalState.tombstones[0].profileId, "removed-profile");
assert.equal(plan.causalState.tombstones[0].removedAt, "2026-12-10T10:00:00.000Z");
assert.equal(plan.format, "NIUMI-FAMILY-RESTORE-PLAN-V2");
assert.ok(plan.familyAccessState.ownerDataKey.wrappedKey);
assert.ok(plan.familyAccessState.profiles[0].dataKey.wrappedKey);
assert.ok(!JSON.stringify(plan).includes("keyMaterial"));
assert.ok(!JSON.stringify(plan).includes("private-owner-secret"));

const restoredKeyring = new FamilyProfileKeyring({
  familyVaultKey: destinationVault.key,
  descriptors: familyProfileDescriptorsFromState(plan.familyAccessState)
});
const restoredAdmin = await authenticateAdminAndUnlockAll(plan.familyAccessState, "135790", restoredKeyring);
assert.equal(restoredAdmin.authenticated, true);
const restoredOwnerKey = restoredKeyring.getKey("owner");
const restoredPatyKey = restoredKeyring.getKey(patyId);
const ownerScopedDatasets=await familyVaultRestorePlanToOwnerScopedDatasets(plan,{
  resolveProfileKey:id=>restoredKeyring.getKey(id),
  resolveDestinationProfileKey:id=>restoredKeyring.getKey(id)
});
assert.deepEqual(Object.fromEntries(Object.entries(ownerScopedDatasets).map(([name,rows])=>[name,rows.length])),{
  records:2,preferences:2,outbox:3,inbox:1,clocks:1,cursors:1,tombstones:1
});
const convertedOwnerRecord=ownerScopedDatasets.records.find(row=>row.profileId==="owner").value;
const convertedPatyRecord=ownerScopedDatasets.records.find(row=>row.profileId===patyId).value;
assert.equal((await decryptFamilyProfileValue("owner","records","r1",
  convertedOwnerRecord.data.__niumiFamilyEncryptedV1,restoredOwnerKey)).data.food,"private-owner-secret");
assert.equal((await decryptFamilyProfileValue(patyId,"records","r1",
  convertedPatyRecord.data.__niumiFamilyEncryptedV1,restoredPatyKey)).data.food,"private-paty-secret");
assert.equal(ownerScopedDatasets.inbox[0].value.operation.id,"r3");
assert.equal(ownerScopedDatasets.outbox[0].id,ownerScopedDatasets.outbox[0].value.opId,
  "owner-scoped outbox identity must use the decrypted logical operation ID, not the legacy physical hash");
assert.equal(ownerScopedDatasets.clocks[0].value.clock["device-peer-0001"],2);
assert.equal(ownerScopedDatasets.cursors[0].value.profileId,"owner");
assert.equal(ownerScopedDatasets.tombstones[0].profileId,"owner");
assert.equal(ownerScopedDatasets.tombstones[0].value.profileId,"removed-profile");
assert.equal(JSON.stringify(ownerScopedDatasets).includes("private-owner-secret"),true,
  "the conversion is an in-memory plaintext bridge and must be passed directly to encryption staging");

const ownerPacket = plan.records.find(row => row.profileId === "owner").data.__niumiFamilyEncryptedV1;
const patyPacket = plan.records.find(row => row.profileId === patyId).data.__niumiFamilyEncryptedV1;
import { decryptFamilyProfileValue } from "../family-profile-crypto.mjs";
assert.equal((await decryptFamilyProfileValue("owner", "records", "r1", ownerPacket, restoredOwnerKey)).data.food, "private-owner-secret");
assert.equal((await decryptFamilyProfileValue(patyId, "records", "r1", patyPacket, restoredPatyKey)).data.food, "private-paty-secret");
await assert.rejects(
  () => decryptFamilyProfileValue("owner", "records", "r1", ownerPacket, restoredPatyKey),
  /no pertenece|autenticar|descifrar/
);

// Persist the validated plan into an encrypted, isolated restore namespace.
// Active stores are separate and must remain untouched.
class RestoreAdapter {
  constructor() {
    this.stores = { vaultRecords: new Map(), vaultPreferences: new Map(), vaultOutbox: new Map(),
      familyRestoreVaultRecords: new Map(), familyRestoreVaultPreferences: new Map(), familyRestoreVaultOutbox: new Map() };
    this.failAt = null;
    this.writes = 0;
  }
  async get(store, id) { return structuredClone(this.stores[store].get(id)); }
  async getAll(store) { return [...this.stores[store].values()].map(value => structuredClone(value)); }
  async put(store, row) {
    this.writes++;
    if (this.failAt === this.writes) throw new Error("restore staging interruption");
    this.stores[store].set(row.id, structuredClone(row));
  }
  async delete(store, id) { this.stores[store].delete(id); }
  async clear(store) { this.stores[store].clear(); }
}
const restoreAdapter = new RestoreAdapter();
const restoreRepositoryAdapter = {
  get: (store, id) => restoreAdapter.get(store === "vaultRecords" ? "familyRestoreVaultRecords" : store === "vaultPreferences" ? "familyRestoreVaultPreferences" : "familyRestoreVaultOutbox", id),
  getAll: store => restoreAdapter.getAll(store === "vaultRecords" ? "familyRestoreVaultRecords" : store === "vaultPreferences" ? "familyRestoreVaultPreferences" : "familyRestoreVaultOutbox"),
  put: (store, row) => restoreAdapter.put(store === "vaultRecords" ? "familyRestoreVaultRecords" : store === "vaultPreferences" ? "familyRestoreVaultPreferences" : "familyRestoreVaultOutbox", row),
  delete: (store, id) => restoreAdapter.delete(store === "vaultRecords" ? "familyRestoreVaultRecords" : store === "vaultPreferences" ? "familyRestoreVaultPreferences" : "familyRestoreVaultOutbox", id),
  clear: store => restoreAdapter.clear(store === "vaultRecords" ? "familyRestoreVaultRecords" : store === "vaultPreferences" ? "familyRestoreVaultPreferences" : "familyRestoreVaultOutbox")
};
const encryptedRestoreRepository = new EncryptedVaultRepository({ adapter: restoreRepositoryAdapter, key: destinationVault.key });
const causalStageStores = { inbox: new Map(), clocks: new Map(), cursors: new Map(), tombstones: new Map() };
const causalRestoreRepository = { async put(store,row){causalStageStores[store].set(row.id,structuredClone(row));}, async getAll(store){return [...causalStageStores[store].values()].map(row=>structuredClone(row));}, async clear(store){causalStageStores[store].clear();} };
const restoreMeta = new Map();
const restoreMetaAdapter = {
  async readMeta(key) { return structuredClone(restoreMeta.get(key) || null); },
  async writeMeta(key, value) { restoreMeta.set(key, structuredClone(value)); }
};
restoreAdapter.failAt = 2;
await assert.rejects(
  () => persistFamilyVaultRestorePlan({ plan, repository: encryptedRestoreRepository, causalRepository: causalRestoreRepository, metaAdapter: restoreMetaAdapter, batchSize: 1 }),
  /restore staging interruption/
);
assert.equal(restoreMeta.get("familyVaultRestore").status, "staging");
assert.equal((await encryptedRestoreRepository.getAll("records")).length, 1);
assert.equal((await encryptedRestoreRepository.getAll("preferences")).length, 0);
assert.equal(restoreAdapter.stores.vaultRecords.size, 0, "Active record store must remain untouched.");
assert.ok([...restoreAdapter.stores.familyRestoreVaultRecords.values()].every(row => row.encrypted && row.envelope));
assert.ok(!JSON.stringify([...restoreAdapter.stores.familyRestoreVaultRecords.values()]).includes("private-owner-secret"));
restoreAdapter.failAt = null;
const persistedRestore = await persistFamilyVaultRestorePlan({
  plan, repository: encryptedRestoreRepository, causalRepository: causalRestoreRepository, metaAdapter: restoreMetaAdapter, batchSize: 1
});
assert.equal(persistedRestore.status, "verified-not-activated");
assert.equal(persistedRestore.activeStoresUntouched, true);
assert.deepEqual(persistedRestore.counts, { records: 2, preferences: 3, outbox: 3, inbox: 1, clocks: 1, cursors: 1, tombstones: 1 });
const restoredAdminPreference = await encryptedRestoreRepository.getAll("preferences");
assert.ok(restoredAdminPreference.some(row => row.key === "_familyAccessState"));
assert.deepEqual(restoredAdminPreference.find(row => row.key === "_familyAccessState").value.profiles[0].id, patyId);
assert.deepEqual(await encryptedRestoreRepository.getAll("records"), plan.records);
assert.deepEqual(await encryptedRestoreRepository.getAll("outbox"), plan.outbox);
assert.equal(causalStageStores.inbox.size, 1, "A pending authenticated inbox packet must be staged.");
assert.equal(causalStageStores.clocks.size, 1, "The full causal clock frontier must be staged.");
assert.equal(causalStageStores.cursors.size, 1, "The remote pagination cursor must be staged.");
assert.equal(causalStageStores.tombstones.size, 1, "Deleted-profile tombstones must be staged.");
assert.equal([...causalStageStores.tombstones.values()][0].profileId, "removed-profile");
assert.equal([...causalStageStores.tombstones.values()][0].removedAt, "2026-12-10T10:00:00.000Z");
const stagedInbox = [...causalStageStores.inbox.values()][0];
assert.equal(stagedInbox.status, "pending");
assert.equal(stagedInbox.opId, causalState.inbox[0].opId);
assert.deepEqual([...causalStageStores.clocks.values()][0].frontier, causalFrontier);
assert.deepEqual([...causalStageStores.cursors.values()][0].value, causalState.cursors[0].value);
assert.equal(restoreAdapter.stores.vaultRecords.size, 0, "Causal restore staging must not activate records.");
await assert.rejects(
  () => persistFamilyVaultRestorePlan({ plan: { ...plan, profileIds: ["owner"] }, repository: encryptedRestoreRepository, causalRepository: causalRestoreRepository, metaAdapter: restoreMetaAdapter }),
  /plan de restauración familiar|manifiesto de claves|perfiles del plan cambió/
);

const tampered = structuredClone(envelope);
tampered.data = tampered.data.slice(0, -4) + "AAAA";
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(tampered, "portable-family-backup-passphrase", destinationVault.key),
  /Contraseña incorrecta|dañado/
);

const { decryptBackupEnvelope, encryptBackupEnvelope } = await import("../backup-crypto.mjs");
const authenticatedPayload = await decryptBackupEnvelope(envelope, "portable-family-backup-passphrase");
authenticatedPayload.outbox[0].packet.envelope.data =
  authenticatedPayload.outbox[0].packet.envelope.data.slice(0, -4) + "AAAA";
const tamperedOutboxEnvelope = await encryptBackupEnvelope(
  authenticatedPayload, "portable-family-backup-passphrase"
);
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(tamperedOutboxEnvelope, "portable-family-backup-passphrase", destinationVault.key),
  /autenticar|descifrar|identidad cifrada/
);

// Reject an authenticated but semantically inconsistent operation.
const semanticPayload = await decryptBackupEnvelope(envelope, "portable-family-backup-passphrase");
const firstOwnerRow = semanticPayload.outbox.find(row => row.profileId === "owner");
const originalOperation = await decryptFamilyProfileValue("owner", "outbox", firstOwnerRow.opId, firstOwnerRow.packet, keys.get("owner"));
const mismatchedOperation = { ...originalOperation, id: "different-record" };
const mismatchedOperationRow = await outboxRow("owner", mismatchedOperation, keys.get("owner"));
semanticPayload.outbox = [mismatchedOperationRow, ...semanticPayload.outbox.filter(row => row !== firstOwnerRow)];
const semanticMismatchEnvelope = await encryptBackupEnvelope(semanticPayload, "portable-family-backup-passphrase");
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(semanticMismatchEnvelope, "portable-family-backup-passphrase", destinationVault.key),
  /identidad, entidad o acción/
);
const profileMismatchPayload = await decryptBackupEnvelope(envelope, "portable-family-backup-passphrase");
profileMismatchPayload.records[0].profileId = "unknown-profile";
const mismatchedProfileEnvelope = await encryptBackupEnvelope(
  profileMismatchPayload, "portable-family-backup-passphrase"
);
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(mismatchedProfileEnvelope, "portable-family-backup-passphrase", destinationVault.key),
  /perfil inválido|perfil desconocido|mal asignado/
);

const corruptPayloadEnvelope = await (async () => {
  // Construct a valid outer envelope containing a deliberately incomplete family manifest.
  const { encryptBackupEnvelope } = await import("../backup-crypto.mjs");
  return encryptBackupEnvelope({
    application: "NIUMI-FAMILY-BACKUP", version: 2,
    familyAccessState: state, profileKeys: [{ profileId: "owner", keyMaterial: "bad" }],
    records: [], preferences: [], outbox: [], causalState
  }, "portable-family-backup-passphrase");
})();
await assert.rejects(
  () => prepareFamilyVaultBackupRestore(corruptPayloadEnvelope, "portable-family-backup-passphrase", destinationVault.key),
  /exactamente una clave|Clave de perfil|longitud/
);

console.log("NIÚMI portable family backup and restore preflight: PASS");