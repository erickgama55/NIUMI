import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createVault, createVaultRotationSession, createDeviceUnlock,
  unlockVaultWithDeviceRecord, unlockVaultSessionWithPassword,
  unlockVaultSessionWithRecovery, encryptVaultValue, decryptVaultValue
} from "../vault-crypto.mjs";

const password = "rotacion-integral-prueba-2026";
const original = await createVault(password);
const oldEnvelope = await encryptVaultValue(original.key, { generation: "old", secret: "historical" }, "rotation-test");
const oldDeviceRecord = await createDeviceUnlock(original.vault, password, 30);

const rotation = await createVaultRotationSession(original.vault, password);
assert.equal(rotation.activatesNothing, true);
assert.equal(rotation.requiresFullDataReencryption, true);
assert.equal(rotation.vault.createdAt, original.vault.createdAt);
assert.notEqual(rotation.keyGenerationId, original.vault.keyGenerationId);
assert.match(rotation.keyGenerationId, /^[0-9a-f]{64}$/);
assert.notEqual(rotation.keyGenerationId, rotation.previousKeyGenerationId);
assert.equal(rotation.vault.passwordWrap.salt === original.vault.passwordWrap.salt, false);

// Fresh DEK: neither generation can decrypt ciphertext from the other.
await assert.rejects(() => decryptVaultValue(rotation.key, oldEnvelope, "rotation-test"));
const newEnvelope = await encryptVaultValue(rotation.key, { generation: "new", secret: "fresh" }, "rotation-test");
await assert.rejects(() => decryptVaultValue(original.key, newEnvelope, "rotation-test"));
assert.deepEqual(await decryptVaultValue(original.key, oldEnvelope, "rotation-test"),
  { generation: "old", secret: "historical" });
assert.deepEqual(await decryptVaultValue(rotation.key, newEnvelope, "rotation-test"),
  { generation: "new", secret: "fresh" });

// The new descriptor is usable with the authenticated password and new recovery key.
const passwordSession = await unlockVaultSessionWithPassword(rotation.vault, password);
assert.deepEqual(await decryptVaultValue(passwordSession.key, newEnvelope, "rotation-test"),
  { generation: "new", secret: "fresh" });
const recoverySession = await unlockVaultSessionWithRecovery(rotation.vault, rotation.recoveryKey);
assert.deepEqual(await decryptVaultValue(recoverySession.key, newEnvelope, "rotation-test"),
  { generation: "new", secret: "fresh" });
await assert.rejects(() => unlockVaultSessionWithRecovery(rotation.vault, original.recoveryKey));
await assert.rejects(() => unlockVaultSessionWithPassword(rotation.vault, "password-incorrecta"));

// Remembered unlock records from the prior generation must fail even though
// createdAt is preserved across the generation transition.
await assert.rejects(
  () => unlockVaultWithDeviceRecord(rotation.vault, oldDeviceRecord),
  /no existe|venció|no corresponde/i
);

// A failed authentication must not create a replacement generation.
await assert.rejects(() => createVaultRotationSession(original.vault, "password-incorrecta"));
assert.equal(original.vault.keyGenerationId, rotation.previousKeyGenerationId);

console.log("PASS: fresh-DEK rotation session creates a distinct generation; cross-generation decryption and old device unlock are rejected. Activation and full-store migration remain intentionally out of scope.");
