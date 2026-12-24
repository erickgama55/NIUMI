import assert from "node:assert/strict";
import {
  buildFamilyVaultRotationInventory,
  FAMILY_VAULT_ROTATION_REQUIRED_DOMAINS
} from "../family-vault-rotation-inventory.mjs";

const emptySnapshot = () => Object.fromEntries(
  FAMILY_VAULT_ROTATION_REQUIRED_DOMAINS.map(domain => [domain, []])
);
const profiles = [{ id: "owner" }, { id: "paty" }];

const first = await buildFamilyVaultRotationInventory({
  profiles,
  snapshot: emptySnapshot()
});
assert.equal(first.format, "NIUMI-FAMILY-ROTATION-INVENTORY-V1");
assert.equal(first.requiresFullDataReencryption, true);
assert.equal(first.requiresConsistentSnapshot, true);
assert.equal(first.writesNothing, true);
assert.equal(first.activatesNothing, true);
assert.deepEqual(first.profileIds, ["owner", "paty"]);
assert.deepEqual(Object.keys(first.counts).sort(), [...FAMILY_VAULT_ROTATION_REQUIRED_DOMAINS].sort());
assert.equal(first.fingerprint.length, 64);

const same = await buildFamilyVaultRotationInventory({
  profiles: [...profiles].reverse(),
  snapshot: emptySnapshot()
});
assert.equal(first.fingerprint, same.fingerprint, "El manifiesto debe ser determinista.");

const changedSnapshot = emptySnapshot();
changedSnapshot.inboxCursors.push({ id: "familyVaultInboxCursor:owner", value: "cursor-1" });
const changed = await buildFamilyVaultRotationInventory({ profiles, snapshot: changedSnapshot });
assert.notEqual(first.fingerprint, changed.fingerprint, "Un cursor cambiado debe alterar la huella.");
assert.equal(changed.counts.inboxCursors, 1);

const missing = emptySnapshot();
delete missing.vectorClocks;
await assert.rejects(
  buildFamilyVaultRotationInventory({ profiles, snapshot: missing }),
  /Inventario incompleto/
);

const extra = { ...emptySnapshot(), untrackedStore: [] };
await assert.rejects(
  buildFamilyVaultRotationInventory({ profiles, snapshot: extra }),
  /Inventario incompleto o inesperado/
);

const duplicate = emptySnapshot();
duplicate.outbox.push({ opId: "op-1", profileId: "owner" }, { opId: "op-1", profileId: "owner" });
await assert.rejects(
  buildFamilyVaultRotationInventory({ profiles, snapshot: duplicate }),
  /duplicada/
);

await assert.rejects(
  buildFamilyVaultRotationInventory({ profiles: [{ id: "owner" }, { id: "owner" }], snapshot: emptySnapshot() }),
  /duplicados/
);

console.log("Family Vault rotation inventory tests passed.");
