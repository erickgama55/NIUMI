import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createFamilyAccessState, addFamilyProfile, resetFamilyProfilePin,
  renameFamilyProfile, rotateFamilyMasterPin, removeFamilyProfileFromState,
  authenticateFamilyProfile, authenticateFamilyAdmin
} from "../family-profiles.mjs";
import { createVault } from "../vault-crypto.mjs";
import { createFamilyAccessWithOwner, addFamilyProfileWithDataKey, familyProfileDescriptorsFromState } from "../family-profile-keyring.mjs";
import { encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan, createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";

// --- PIN policy: weak, duplicate name, reused PIN ---
let state = await createFamilyAccessState("135790");
await assert.rejects(() => addFamilyProfile(state, { name: "Paty", pin: "123456" }), /fácil de adivinar/);
await assert.rejects(() => addFamilyProfile(state, { name: "Paty", pin: "135790" }), /igual al PIN maestro/);
state = await addFamilyProfile(state, { name: "Paty", pin: "246810" });
await assert.rejects(() => addFamilyProfile(state, { name: "paty", pin: "975310" }), /Ya existe un perfil/);
await assert.rejects(() => addFamilyProfile(state, { name: "Monse", pin: "246810" }), /ya lo usa otro perfil/);
await assert.rejects(() => createFamilyAccessState("000000"), /fácil de adivinar/);
const paty = state.profiles[0];
await assert.rejects(() => resetFamilyProfilePin(state, paty.id, "135790", "135790"), /igual al PIN maestro/);

// --- rename / rotate master / remove from state ---
let result = await renameFamilyProfile(state, paty.id, "135790", "Patricia");
assert.equal(result.renamed, true); state = result.state;
assert.equal(state.profiles[0].name, "Patricia");
result = await rotateFamilyMasterPin(state, "135790", "864209");
assert.equal(result.rotated, true); state = result.state;
assert.equal((await authenticateFamilyAdmin(state, "135790")).authenticated, false);
assert.equal((await authenticateFamilyAdmin(state, "864209")).authenticated, true);
assert.equal((await authenticateFamilyProfile(state, paty.id, "246810")).authenticated, true,
  "rotating the master PIN keeps individual PINs and data keys");
await assert.rejects(() => removeFamilyProfileFromState(state, "owner", "864209"), /principal no se puede eliminar/);
result = await removeFamilyProfileFromState(state, paty.id, "864209");
assert.equal(result.removed, true);
assert.equal(result.state.profiles.length, 0);

// --- runtime removeProfile purges rows, inbox, clocks and markers ---
class FakeRequest {}
class FakeDB {
  constructor() {
    this.stores = new Map();
    for (const name of ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox","profileVaultInbox","profileVaultClocks","familyRestoreVaultRecords","familyRestoreVaultPreferences","familyRestoreVaultOutbox","vaultMeta"])
      this.stores.set(name, new Map());
    this.objectStoreNames = { contains: name => this.stores.has(name) };
  }
  transaction(names) {
    const list = Array.isArray(names) ? names : [names];
    const working = new Map(list.map(name => [name, new Map(this.stores.get(name))]));
    let pending = 0, scheduled = false, settled = false, aborted = false;
    const tx = { error: null, oncomplete: null, onabort: null, onerror: null, abort: () => {
      if (settled || aborted) return; aborted = true; settled = true; tx.onabort?.();
    }};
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
          try { if (aborted) throw new Error("aborted"); req.result = work(); req.onsuccess?.(); }
          catch (e) { req.error = e; tx.error = e; tx.onerror?.(); req.onerror?.(); }
          pending--; maybeComplete();
        });
        return req;
      };
      const write = work => {
        pending++; scheduled = false;
        queueMicrotask(() => {
          try { if (aborted) throw new Error("aborted"); work(); }
          catch (e) { tx.error = e; tx.abort(); }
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
const family = await createVault("accounts-profiles-test-passphrase");
let setup = await createFamilyAccessWithOwner("135790", family.key);
setup.state = await addFamilyProfileWithDataKey(setup.state, { name: "Paty", pin: "246810" }, setup.keyring);
setup.keyring.lock();
const memberId = setup.state.profiles[0].id;
const descriptors = familyProfileDescriptorsFromState(setup.state);
const ids = Object.keys(descriptors).sort();
const { FamilyProfileKeyring } = await import("../family-profile-keyring.mjs");
const access = new FamilyProfileKeyring({ familyVaultKey: family.key, descriptors });
await access.unlockAllForAdministrator();
const rows = [];
for (const profileId of ids) {
  const record = { id: "same-id", profileId, kind: "nutrition", data: { privateFor: profileId } };
  const packet = await encryptFamilyProfileValue(profileId, "records", "same-id", record, access.getKey(profileId));
  rows.push({ id: `${profileId}::same-id`, logicalId: "same-id", kind: "family-encrypted-v1", profileId,
    familyEncrypted: true, data: { __niumiFamilyEncryptedV1: packet }, createdAt: "2026-12-22", updatedAt: "2026-12-22", source: "profile-encrypted" });
}
access.lock();
const plan = { format: "NIUMI-PROFILE-VAULT-REPOSITORY-V1", sourceFingerprint: "accounts-fixture",
  profileIds: ids, counts: { records: rows.length, preferences: 1, outbox: 0 }, records: rows,
  preferences: [{ key: "_familyAccessState", value: setup.state, updatedAt: "2026-12-22" }], outbox: [],
  writesNothing: true, activatesNothing: true };
const { adapter, metaAdapter } = createIndexedDbFamilyVaultCutoverAdapter(db);
const storeNames = { vaultRecords: "records", vaultPreferences: "preferences", vaultOutbox: "outbox" };
const repository = new EncryptedVaultRepository({ key: family.key, adapter: {
  get: (s, id) => adapter.get(storeNames[s], id), getAll: s => adapter.getAll(storeNames[s]),
  put: (s, row) => adapter.put(storeNames[s], row), delete: (s, id) => adapter.delete(storeNames[s], id),
  clear: s => adapter.clear(storeNames[s]) }});
await persistFamilyVaultCutoverPlan({ plan, repository, metaAdapter, batchSize: 1 });
const runtime = new FamilyVaultRuntime({ db, deviceId: "device-owner-0001" });
await runtime.activate({ familyVaultKey: family.key, masterPin: "135790", profileId: "owner", pin: "135790" });
// member writes a record + preference, then owner removes the profile
await runtime.unlockProfile({ familyVaultKey: family.key, profileId: memberId, pin: "246810" });
await runtime.getStorage().saveRecord({ id: "member-only", profileId: memberId, kind: "nutrition", data: { secret: 1 } });
await runtime.getStorage().setPreference(`profile:${memberId}:theme`, "dark");
await assert.rejects(() => runtime.removeProfile({ profileId: memberId, masterPin: "135790" }), /principal/,
  "a member cannot remove profiles");
await runtime.unlockProfile({ familyVaultKey: family.key, profileId: "owner", pin: "135790" });
await assert.rejects(() => runtime.removeProfile({ profileId: "owner", masterPin: "135790" }), /principal no se puede eliminar/);
const removed = await runtime.removeProfile({ profileId: memberId, masterPin: "135790" });
assert.equal(removed.removed, true);
assert.deepEqual(runtime.listProfiles().map(p => p.id), ["owner"]);
assert.equal([...db.stores.get("profileVaultRecords").keys()].some(id => id.startsWith(memberId + "::")), false,
  "member records purged");
assert.equal([...db.stores.get("profileVaultInbox").values()].some(row => row.profileId === memberId), false);
assert.equal([...db.stores.get("profileVaultClocks").values()].some(row => row.profileId === memberId), false);
const active = await metaAdapter.readMeta("familyVaultActive");
assert.deepEqual(active.profileIds, ["owner"]);
assert.equal(active.counts.records, 1, "marker counts follow the purge");
// owner still unlocks after removal; removed profile is gone
await runtime.unlockProfile({ familyVaultKey: family.key, profileId: "owner", pin: "135790" });
await assert.rejects(() => runtime.unlockProfile({ familyVaultKey: family.key, profileId: memberId, pin: "246810" }), /no coincide|no existe/);
// rename + rotate through runtime
const added = await runtime.addProfile({ name: "Monse", pin: "112233", masterPin: "135790" });
await runtime.renameProfile({ profileId: added.id, name: "Montserrat", masterPin: "135790" });
assert.equal(runtime.listProfiles().find(p => p.id === added.id).name, "Montserrat");
await runtime.rotateMasterPin({ currentMasterPin: "135790", newMasterPin: "864209" });
await assert.rejects(() => runtime.unlockProfile({ familyVaultKey: family.key, profileId: "owner", pin: "135790" }), /PIN incorrecto/);
await runtime.unlockProfile({ familyVaultKey: family.key, profileId: "owner", pin: "864209" });

// --- static UI guarantees ---
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /async function signOutClean\(\)/);
assert.match(app, /Solo el perfil principal puede borrar todos los datos/);
assert.match(app, /Solo el perfil principal puede borrar todos los registros locales/);
assert.doesNotMatch(app, /prompt\("[^"]*(PIN maestro|contraseña)[^"]*"\)/i, "secrets never use visible prompt()");
assert.match(app, /askSecret\(/);
assert.match(app, /purgeTransientProfileState\(\);\s*\n\s*activeProfileId=profileId;/);
const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
assert.match(sw, /const precached=FILES\.includes\(url\.pathname\);[\s\S]*cache\.put\(url\.pathname/);
console.log("PASS: accounts, profiles and permissions (PIN policy, rename/rotate/remove, logout cleanup, SW cache)");
