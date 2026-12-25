/**
 * Step 2 Family Vault security/privacy audit (draft PR #253 tree).
 *
 * Executable counterexamples for the guarantees that can be proven in CI:
 * encryption context binding, PIN-as-gate (never a key), terminal session
 * invalidation, inner-packet inbox authentication, profile-deletion purge
 * of causal clocks/cursor, honest recovery semantics, and the fact that
 * encrypted sync / inbox apply / epoch manifests are NOT wired into app.js.
 * Guarantees that remain unproven or branch-only are documented in
 * docs/FAMILY-VAULT-ROTATION-BACKUP-TRANSPORT.md section 17.
 */
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
globalThis.crypto ||= webcrypto;

import {
  createVault, unlockVaultWithPassword, unlockVaultWithRecovery,
  rotateVaultRecoveryKey, rotateVaultDataEncryptionKey,
  encryptVaultValue, decryptVaultValue, VAULT_CRYPTO_INFO
} from "../vault-crypto.mjs";
import {
  createFamilyProfileDataKey, encryptFamilyProfileValue,
  decryptFamilyProfileValue, FAMILY_PROFILE_CRYPTO_INFO
} from "../family-profile-crypto.mjs";
import {
  createFamilyAccessWithOwner, addFamilyProfileWithDataKey,
  familyProfileDescriptorsFromState, FamilyProfileKeyring
} from "../family-profile-keyring.mjs";
import {
  authenticateFamilyAdmin, authenticateFamilyProfile, FAMILY_PIN_POLICY
} from "../family-profiles.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { createProfileNamespaceAdapter } from "../family-vault-runtime.mjs";
import { reserveFamilyVaultVectorClock } from "../family-vault-vector-clock-store.mjs";
import { authenticateFamilyVaultInboxRows } from "../family-vault-inbox-authentication.mjs";
import { encryptBackupEnvelope, decryptBackupEnvelope } from "../backup-crypto.mjs";
import { FAMILY_VAULT_SYNC_COORDINATOR } from "../family-vault-sync-coordinator.mjs";

// --- 1. Encryption: random DEK, AES-256-GCM, AAD context binding -----------
assert.equal(VAULT_CRYPTO_INFO.cipher, "AES-256-GCM");
assert.equal(VAULT_CRYPTO_INFO.kdf, "PBKDF2-SHA256");
const family = await createVault("audit-family-vault-passphrase");
const envelope = await encryptVaultValue(family.key, { secreto: 42 }, "repository/vaultRecords/owner::r1");
assert.deepEqual(await decryptVaultValue(family.key, envelope, "repository/vaultRecords/owner::r1"), { secreto: 42 });
await assert.rejects(() => decryptVaultValue(family.key, envelope, "repository/vaultRecords/paty::r1"),
  /autenticar o descifrar/, "AAD must bind a row to its profile-scoped identity");
const tampered = { ...envelope, data: (envelope.data[0] === "A" ? "B" : "A") + envelope.data.slice(1) };
await assert.rejects(() => decryptVaultValue(family.key, tampered, "repository/vaultRecords/owner::r1"));
await assert.rejects(() => unlockVaultWithPassword(family.vault, "wrong-audit-passphrase"));
assert.ok(!JSON.stringify(family.vault).includes("audit-family-vault-passphrase"),
  "The persisted descriptor must never contain the password");

// --- 6. Recovery rotation re-wraps the SAME DEK (honest semantics) ---------
const rotatedRecovery = await rotateVaultRecoveryKey(family.vault, "audit-family-vault-passphrase");
await assert.rejects(() => unlockVaultWithRecovery(rotatedRecovery.vault, family.recoveryKey),
  /incorrecta|dañada/, "The old recovery key must not open the new descriptor");
// Counterexample that must stay documented, never presented as revocation:
// old recovery key + copied old descriptor still recovers the same DEK and
// decrypts data written after the rotation.
const oldDek = await unlockVaultWithRecovery(family.vault, family.recoveryKey);
const afterRotation = await encryptVaultValue(family.key, { nuevo: true }, "ctx-after-rotation");
assert.deepEqual(await decryptVaultValue(oldDek, afterRotation, "ctx-after-rotation"), { nuevo: true },
  "Re-wrapping is not DEK revocation; UI/docs must keep saying so");

// Branch-only true family-DEK rotation prepares a cryptographically new key.
const rotatedDek = await rotateVaultDataEncryptionKey(family.vault, "audit-family-vault-passphrase");
const newEnvelope = await encryptVaultValue(rotatedDek.key, { probe: 1 }, "ctx-new-dek");
await assert.rejects(() => decryptVaultValue(family.key, newEnvelope, "ctx-new-dek"));
await assert.rejects(() => unlockVaultWithRecovery(rotatedDek.vault, family.recoveryKey));

// --- 3+10. PIN is an access gate, never an encryption key; admin split -----
assert.equal(FAMILY_PROFILE_CRYPTO_INFO.pinIsEncryptionKey, false);
assert.equal(FAMILY_PROFILE_CRYPTO_INFO.administratorCanRecover, true,
  "Administrator recovery is by design and must stay declared");
assert.match(FAMILY_PIN_POLICY.securityNote, /no sustituye el cifrado/);
let { state, keyring } = await createFamilyAccessWithOwner("135790", family.key);
state = await addFamilyProfileWithDataKey(state, { name: "Paty", pin: "246810" }, keyring);
const paty = state.profiles[0];
assert.ok(!JSON.stringify(state).includes("135790") && !JSON.stringify(state).includes("246810"),
  "PINs must persist only as salted verifiers inside the encrypted state");
assert.equal((await authenticateFamilyProfile(state, paty.id, "135790")).authenticated, false,
  "The master PIN must not open an individual profile as that profile");
assert.equal((await authenticateFamilyAdmin(state, "246810")).authenticated, false,
  "An individual PIN must not authenticate as administrator");
const patyAuth = await authenticateFamilyProfile(state, paty.id, "246810");
assert.equal(patyAuth.authenticated, true);
state = patyAuth.state;

// --- 2. Profile packets cannot cross profile/store/record boundaries -------
const descriptors = familyProfileDescriptorsFromState(state);
const session = new FamilyProfileKeyring({ familyVaultKey: family.key, descriptors });
await session.unlockProfile(paty.id);
const patyKey = session.getKey(paty.id);
assert.throws(() => session.getKey("owner"), /no está desbloqueada|no pertenece/,
  "One unlocked profile must not reach another profile key");
const packet = await encryptFamilyProfileValue(paty.id, "records", "r1",
  { id: "r1", profileId: paty.id, data: { private: true } }, patyKey);
const { key: ownerKey } = await createFamilyProfileDataKey("owner", family.key);
await assert.rejects(() => decryptFamilyProfileValue("owner", "records", "r1", packet, ownerKey));
await assert.rejects(() => decryptFamilyProfileValue(paty.id, "records", "r2", packet, patyKey));
await assert.rejects(() => decryptFamilyProfileValue(paty.id, "preferences", "r1", packet, patyKey));

// --- 4. Lock boundaries: soft lock vs terminal dispose ---------------------
// Soft lock is only for an in-flight PIN-authenticated transition.
session.lock();
await session.unlockProfile(paty.id);
assert.ok(session.getKey(paty.id), "Soft lock must allow the authenticated transition to finish");
// Terminal dispose: a stale reference can never revive keys without a
// fresh credential-backed unlock through a new keyring.
session.dispose();
assert.equal(session.familyVaultKey, null);
assert.throws(() => session.getKey(paty.id), /invalidada/);
await assert.rejects(() => session.unlockProfile(paty.id), /invalidada/);
await assert.rejects(() => session.unlockAllForAdministrator(), /invalidada/);

const rows = new Map();
const adapter = {
  async get(store, id) { return rows.get(store + "/" + id); },
  async getAll(store) { return [...rows.entries()].filter(([k]) => k.startsWith(store + "/")).map(([, v]) => v); },
  async put(store, row) { rows.set(store + "/" + row.id, row); },
  async delete(store, id) { rows.delete(store + "/" + id); },
  async clear(store) { for (const k of [...rows.keys()]) if (k.startsWith(store + "/")) rows.delete(k); }
};
const repository = new EncryptedVaultRepository({ adapter, key: family.key });
await repository.put("records", { id: "owner::r1", profileId: "owner", data: { value: 1 } });
assert.equal((await repository.get("records", "owner::r1")).data.value, 1);
repository.dispose();
await assert.rejects(() => repository.get("records", "owner::r1"), /bloqueada/);
await assert.rejects(() => repository.put("records", { id: "owner::r2", data: {} }), /bloqueada/);
assert.throws(() => repository.unlock(family.key), /invalidada/,
  "A disposed repository must not revive even with a retained CryptoKey");

// --- 5. Backup envelope integrity ------------------------------------------
const backup = await encryptBackupEnvelope({ perfil: "owner", datos: [1, 2] }, "backup-passphrase-12");
assert.deepEqual((await decryptBackupEnvelope(backup, "backup-passphrase-12")).datos, [1, 2]);
await assert.rejects(() => decryptBackupEnvelope(backup, "backup-passphrase-99"));
await assert.rejects(() => decryptBackupEnvelope(
  { ...backup, data: (backup.data[0] === "A" ? "B" : "A") + backup.data.slice(1) },
  "backup-passphrase-12"));

// --- 7. Inbox: inner domain packet is authenticated before apply -----------
const { key: inboxProfileKey } = await createFamilyProfileDataKey("owner", family.key);
async function inboxRow(innerPacket, logicalId = "record-1") {
  const mutationId = "mutation:12345678-1234-4234-8234-123456789abc";
  const bytes = new TextEncoder().encode(`niumi-profile-outbox/v1/owner/${mutationId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const opId = `outbox:${Array.from(digest, x => x.toString(16).padStart(2, "0")).join("")}`;
  const operation = {
    opId: mutationId, entity: "record", action: "upsert", id: logicalId, profileId: "owner",
    payload: { id: `owner::${logicalId}`, logicalId, kind: "family-encrypted-v1",
      profileId: "owner", familyEncrypted: true, data: { __niumiFamilyEncryptedV1: innerPacket } },
    deviceId: "device-owner-0001", clock: { "device-owner-0001": 1 },
    createdAt: "2026-12-24T12:00:00.000Z"
  };
  const outer = await encryptFamilyProfileValue("owner", "outbox", opId, operation, inboxProfileKey);
  return { opId, profileId: "owner", kind: "family-outbox-v1", familyEncrypted: true,
    packet: outer, createdAt: operation.createdAt };
}
const goodInner = await encryptFamilyProfileValue("owner", "records", "record-1",
  { id: "record-1", profileId: "owner", kind: "nutrition", data: { value: 1 } }, inboxProfileKey);
assert.equal((await authenticateFamilyVaultInboxRows(
  { profileId: "owner", rows: [await inboxRow(goodInner)], profileKey: inboxProfileKey })).length, 1);
// Poison counterexample: outer-valid operation, inner packet bound to a
// different record. Storing it would break every later profile read.
const poisonInner = await encryptFamilyProfileValue("owner", "records", "record-2",
  { id: "record-2", profileId: "owner", kind: "nutrition", data: { value: 2 } }, inboxProfileKey);
await assert.rejects(async () => authenticateFamilyVaultInboxRows(
  { profileId: "owner", rows: [await inboxRow(poisonInner)], profileKey: inboxProfileKey }),
  /no pertenece|autenticar|descifrar|interna/);
await assert.rejects(async () => authenticateFamilyVaultInboxRows(
  { profileId: "owner", rows: [await inboxRow({ opaque: true })], profileKey: inboxProfileKey }));

// --- 9. Profile deletion purges tagged clocks, inbox rows and cursor ------
// Minimal FakeDB with the same transaction semantics as the runtime tests.
class FakeDB {
  constructor() {
    this.stores = new Map();
    for (const name of ["profileVaultRecords", "profileVaultPreferences", "profileVaultOutbox",
      "profileVaultInbox", "profileVaultClocks", "vaultMeta"]) this.stores.set(name, new Map());
    this.objectStoreNames = { contains: name => this.stores.has(name) };
  }
  transaction(names) {
    const list = Array.isArray(names) ? names : [names];
    const working = new Map(list.map(name => [name, new Map(this.stores.get(name))]));
    let pending = 0, scheduled = false, settled = false, aborted = false;
    const tx = { error: null, oncomplete: null, onabort: null, onerror: null,
      abort: () => { if (!settled && !aborted) { aborted = true; settled = true; tx.onabort?.(); } } };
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
      const map = working.get(name);
      const request = work => {
        const req = { result: undefined, error: null, onsuccess: null, onerror: null };
        pending++; scheduled = false;
        queueMicrotask(() => {
          try { if (aborted) throw new Error("Transaction aborted"); req.result = work(); req.onsuccess?.(); }
          catch (error) { req.error = error; tx.error = error; tx.onerror?.(); req.onerror?.(); }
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
const db = new FakeDB();
await reserveFamilyVaultVectorClock(db,
  { profileId: paty.id, entityId: "record:r1", deviceId: "device-owner-0001" });
await reserveFamilyVaultVectorClock(db,
  { profileId: "owner", entityId: "record:r1", deviceId: "device-owner-0001" });
const clockRows = [...db.stores.get("profileVaultClocks").values()];
assert.equal(clockRows.length, 2);
assert.ok(clockRows.every(row => typeof row.profileId === "string"),
  "New causal clock rows must carry their profileId for exact purge");
db.stores.get("profileVaultInbox").set(`${paty.id}::outbox:abc`,
  { id: `${paty.id}::outbox:abc`, profileId: paty.id, opId: "outbox:abc" });
db.stores.get("vaultMeta").set(`familyVaultInboxCursor:${paty.id}`,
  { id: `familyVaultInboxCursor:${paty.id}`, value: "cursor-paty" });
db.stores.get("vaultMeta").set("familyVaultInboxCursor:owner",
  { id: "familyVaultInboxCursor:owner", value: "cursor-owner" });
const namespace = createProfileNamespaceAdapter(db);
await namespace.applyBatchWithMeta({
  puts: [], deletes: [],
  metaPuts: [{ id: "familyVaultActive", value: { status: "active" } }],
  purgeProfileId: paty.id
});
assert.equal([...db.stores.get("profileVaultClocks").values()]
  .filter(row => row.profileId === paty.id).length, 0, "Removed profile clocks must be purged");
assert.equal([...db.stores.get("profileVaultClocks").values()]
  .filter(row => row.profileId === "owner").length, 1, "Other profile clocks must survive");
assert.equal(db.stores.get("profileVaultInbox").size, 0);
assert.equal(db.stores.get("vaultMeta").has(`familyVaultInboxCursor:${paty.id}`), false,
  "Removed profile inbox cursor must be purged");
assert.equal(db.stores.get("vaultMeta").has("familyVaultInboxCursor:owner"), true);

// --- 7+8. Sync stays off in the app; no vault-module console leakage -------
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.enabled, false);
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.appIntegrationEnabled, false);
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.productionSyncActivated, false);
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
for (const forbidden of ["family-vault-inbox-apply",
  "family-vault-epoch-manifest", "applyFamilyVaultInbox", "syncFamilyVaultOnce",
  "rotateVaultDataEncryptionKey"]) {
  assert.ok(!app.includes(forbidden), `app.js must not wire ${forbidden} yet`);
}
assert.ok(app.includes("assertLegacyCloudSyncAllowed"),
  "Legacy plaintext sync must stay blocked while a vault is configured");
assert.equal((app.split("new FamilyVaultRuntime({db,deviceId:deviceId()})").length-1), 2,
  "Every family runtime construction must pass a stable deviceId");
assert.ok(!app.includes("new FamilyVaultRuntime({db})"));
assert.ok(app.includes("la clave de datos no cambia"),
  "Recovery rotation UI must keep stating the DEK does not change");
assert.ok(app.includes("async function rotateFamilyVaultDataKey()"),
  "Family DEK rotation must be exposed only through its dedicated guarded flow.");
assert.ok(app.includes("vaultRuntime.activeProfileId!==\"owner\"||activeProfileId!==\"owner\""),
  "Family DEK rotation must require the unlocked owner profile.");
assert.ok(app.includes("rotateDataEncryptionKey({newFamilyVaultKey:created.key,newVaultDescriptor:created.vault})"),
  "The guarded UI must call the tested atomic family DEK rotation runtime.");
assert.ok(app.includes("id=\"vaultRotateDataKey\""),
  "Family DEK rotation must be discoverable in privacy settings.");
assert.ok(app.includes("copias anteriores de migración o restauración no se borran"),
  "Profile deletion UI must declare backup/staging copies survive");
const purgeStart = app.indexOf("async function purgePlaintextVaultCopies()");
const purgeEnd = app.indexOf("async function stageLocalVaultMigration()", purgeStart);
assert.ok(purgeStart >= 0 && purgeEnd > purgeStart, "Legacy plaintext purge implementation must remain auditable.");
const purgeSource = app.slice(purgeStart, purgeEnd);
assert.ok(purgeSource.includes("vaultRuntime instanceof FamilyVaultRuntime"),
  "Family mode must fail closed until its dedicated all-profile purge proof exists.");
assert.ok(purgeSource.includes("tx.objectStore(STORE).clear();tx.objectStore(PREF).clear();tx.objectStore(OUTBOX).clear();"),
  "The legacy purge may clear only the three identified plaintext stores.");
for (const forbiddenStore of ["profileVaultRecords", "profileVaultPreferences", "profileVaultOutbox",
  "familyVaultRecords", "familyRestoreVaultRecords", "vaultRecords"]) {
  assert.ok(!purgeSource.includes(forbiddenStore), `Legacy purge must never clear ${forbiddenStore}.`);
}
for (const moduleName of ["vault-crypto.mjs", "family-profile-crypto.mjs",
  "family-vault-runtime.mjs", "family-vault-inbox-authentication.mjs",
  "family-vault-backup.mjs", "backup-crypto.mjs"]) {
  const source = await readFile(new URL("../" + moduleName, import.meta.url), "utf8");
  assert.ok(!source.includes("console."), `${moduleName} must not log`);
}

console.log("NIÚMI family vault security/privacy audit (step 2): PASS");
