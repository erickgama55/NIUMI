import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault, encryptVaultValue } from "../vault-crypto.mjs";
import {
  createFamilyProfileDataKey, unlockFamilyProfileDataKey,
  createFamilyProfileKeyRotationPlan,
  encryptFamilyProfileValue, decryptFamilyProfileValue,
  FAMILY_PROFILE_CRYPTO_INFO
} from "../family-profile-crypto.mjs";

const { key: familyVaultKey } = await createVault("a-long-family-vault-passphrase");
const { key: secondVaultKey } = await createVault("another-long-vault-passphrase");
const paty = await createFamilyProfileDataKey("paty", familyVaultKey);
const erick = await createFamilyProfileDataKey("erick", familyVaultKey);

assert.equal(FAMILY_PROFILE_CRYPTO_INFO.pinIsEncryptionKey, false);
assert.equal(paty.descriptor.profileId, "paty");
assert.notDeepEqual(paty.descriptor.wrappedKey, erick.descriptor.wrappedKey);

const restoredPatyKey = await unlockFamilyProfileDataKey("paty", paty.descriptor, familyVaultKey);
const payload = { weight: 72.4, note: "private profile data" };
const packet = await encryptFamilyProfileValue("paty", "records", "weight-1", payload, restoredPatyKey);
assert.deepEqual(await decryptFamilyProfileValue("paty", "records", "weight-1", packet, restoredPatyKey), payload);

await assert.rejects(
  () => unlockFamilyProfileDataKey("paty", paty.descriptor, secondVaultKey),
  /incorrecta|autenticar|descifrar/i
);
await assert.rejects(
  () => unlockFamilyProfileDataKey("erick", paty.descriptor, familyVaultKey),
  /no corresponde/
);
await assert.rejects(
  () => decryptFamilyProfileValue("erick", "records", "weight-1", packet, restoredPatyKey),
  /no pertenece/
);
await assert.rejects(
  () => decryptFamilyProfileValue("paty", "preferences", "weight-1", packet, restoredPatyKey),
  /no pertenece/
);
await assert.rejects(
  () => encryptFamilyProfileValue("paty", "unknown", "x", payload, restoredPatyKey),
  /no permitido/
);
const altered = { ...packet, recordId: "weight-2" };
await assert.rejects(
  () => decryptFamilyProfileValue("paty", "records", "weight-1", altered, restoredPatyKey),
  /no pertenece/
);
console.log("NIÚMI family profile crypto primitives: PASS");


const nextGenerationId = "a".repeat(64);
const rotation = await createFamilyProfileKeyRotationPlan({
  profileIds: ["erick", "paty"],
  currentDescriptors: { erick: erick.descriptor, paty: paty.descriptor },
  previousFamilyVaultKey: familyVaultKey,
  nextFamilyVaultKey: secondVaultKey,
  keyGenerationId: nextGenerationId
});
assert.equal(rotation.activatesNothing, true);
assert.equal(rotation.requiresFullDataReencryption, true);
assert.deepEqual(rotation.profileIds, ["erick", "paty"]);
assert.equal(rotation.descriptors.paty.version, 2);
assert.equal(rotation.descriptors.paty.keyGenerationId, nextGenerationId);
assert.notDeepEqual(rotation.descriptors.paty.wrappedKey, paty.descriptor.wrappedKey);
const newPatyPacket = await encryptFamilyProfileValue(
  "paty", "records", "weight-after-rotation", payload, rotation.keys.paty
);
assert.deepEqual(
  await decryptFamilyProfileValue("paty", "records", "weight-after-rotation", newPatyPacket, rotation.keys.paty),
  payload
);
await assert.rejects(
  () => decryptFamilyProfileValue("paty", "records", "weight-after-rotation", newPatyPacket, restoredPatyKey),
  /incorrecta|autenticar|descifrar/i
);
await assert.rejects(
  () => unlockFamilyProfileDataKey("paty", rotation.descriptors.paty, familyVaultKey),
  /incorrecta|autenticar|descifrar/i
);
await assert.rejects(
  () => createFamilyProfileKeyRotationPlan({
    profileIds: ["paty"],
    currentDescriptors: { paty: paty.descriptor, erick: erick.descriptor },
    previousFamilyVaultKey: familyVaultKey,
    nextFamilyVaultKey: secondVaultKey,
    keyGenerationId: "b".repeat(64)
  }),
  /no coinciden exactamente/
);
console.log("NIÚMI fresh profile-key generation rotation: PASS");
