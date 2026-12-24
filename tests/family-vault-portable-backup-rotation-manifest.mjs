import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;

import { createVault } from "../vault-crypto.mjs";
import {
  createFamilyAccessWithOwner, FamilyProfileKeyring,
  familyProfileDescriptorsFromState, authenticateAdminAndUnlockAll
} from "../family-profile-keyring.mjs";
import { createFamilyVaultBackupEnvelope } from "../family-vault-backup.mjs";
import { prepareFamilyVaultPortableBackupRotationManifest } from "../family-vault-portable-backup-rotation-manifest.mjs";

const vault = await createVault("portable-backup-manifest-vault-test");
let { state, keyring } = await createFamilyAccessWithOwner("135790", vault.key);
keyring = new FamilyProfileKeyring({
  familyVaultKey: vault.key,
  descriptors: familyProfileDescriptorsFromState(state)
});
const admin = await authenticateAdminAndUnlockAll(state, "135790", keyring);
assert.equal(admin.authenticated, true);
state = admin.state;

const envelope = await createFamilyVaultBackupEnvelope({
  familyAccessState: state,
  records: [],
  preferences: [],
  outbox: [],
  familyVaultKey: vault.key,
  keyResolver: id => keyring.getKey(id),
  passphrase: "portable-backup-passphrase"
});
const declaration = {
  mode: "provided",
  entries: [{ id: "backup-1", envelope, passphrase: "portable-backup-passphrase" }]
};
const manifest = await prepareFamilyVaultPortableBackupRotationManifest({
  declaration, currentFamilyVaultKey: vault.key
});
assert.equal(manifest.count, 1);
assert.equal(manifest.allProvidedBackupsAuthenticated, true);
assert.equal(manifest.backupPayloadsReencrypted, false);
assert.equal(manifest.requiresBackupPayloadReencryptionBeforeFullRotation, true);
assert.equal(manifest.writesNothing, true);
assert.equal(manifest.activatesNothing, true);
assert.equal(manifest.entries[0].counts.records, 0);
assert.deepEqual(manifest.entries[0].profileIds, ["owner"]);

await assert.rejects(
  () => prepareFamilyVaultPortableBackupRotationManifest({
    declaration: {
      mode: "provided",
      entries: [{ id: "backup-1", envelope, passphrase: "wrong-backup-passphrase" }]
    },
    currentFamilyVaultKey: vault.key
  }),
  /Contraseña incorrecta|archivo dañado/
);
await assert.rejects(
  () => prepareFamilyVaultPortableBackupRotationManifest({
    declaration: { mode: "provided", entries: [
      { id: "backup-1", envelope, passphrase: "portable-backup-passphrase" },
      { id: "backup-2", envelope, passphrase: "portable-backup-passphrase" }
    ] },
    currentFamilyVaultKey: vault.key
  }),
  /mismo archivo/
);
await assert.rejects(
  () => prepareFamilyVaultPortableBackupRotationManifest({
    declaration: { mode: "provided", entries: [] },
    currentFamilyVaultKey: vault.key
  }),
  /proporcionar los respaldos/
);
await assert.rejects(
  () => prepareFamilyVaultPortableBackupRotationManifest({
    declaration: { mode: "none", confirmedNoPortableBackups: false },
    currentFamilyVaultKey: vault.key
  }),
  /confirmación explícita/
);

const none = await prepareFamilyVaultPortableBackupRotationManifest({
  declaration: { mode: "none", confirmedNoPortableBackups: true },
  currentFamilyVaultKey: vault.key
});
assert.equal(none.mode, "explicit-none");
assert.equal(none.count, 0);
assert.equal(none.writesNothing, true);
assert.equal(none.activatesNothing, true);

console.log("NIÚMI authenticated portable backup rotation manifest: PASS");
