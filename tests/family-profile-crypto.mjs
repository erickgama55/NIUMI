import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault, encryptVaultValue } from "../vault-crypto.mjs";
import {
  createFamilyProfileDataKey, unlockFamilyProfileDataKey, rotateFamilyProfileDataKey,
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

const rotatedPaty = await rotateFamilyProfileDataKey("paty", paty.descriptor, familyVaultKey);
assert.equal(rotatedPaty.descriptor.profileId, "paty");
assert.notDeepEqual(rotatedPaty.descriptor.wrappedKey, paty.descriptor.wrappedKey);
const rotatedPatyKey = await unlockFamilyProfileDataKey("paty", rotatedPaty.descriptor, familyVaultKey);
const rotatedPacket = await encryptFamilyProfileValue("paty", "records", "weight-2", payload, rotatedPatyKey);
assert.deepEqual(await decryptFamilyProfileValue("paty", "records", "weight-2", rotatedPacket, rotatedPatyKey), payload);
await assert.rejects(
  () => decryptFamilyProfileValue("paty", "records", "weight-1", packet, rotatedPatyKey),
  /autenticar|descifrar|incorrecta/i
);
await assert.rejects(
  () => decryptFamilyProfileValue("paty", "records", "weight-2", rotatedPacket, restoredPatyKey),
  /autenticar|descifrar|incorrecta/i
);
await assert.rejects(
  () => rotateFamilyProfileDataKey("erick", paty.descriptor, familyVaultKey),
  /no corresponde/
);
\nconsole.log("NIÚMI family profile crypto primitives: PASS");
