import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
globalThis.crypto ||= webcrypto;

import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey, encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { buildFamilyVaultFitoRotationProjection } from "../family-vault-rotation-fito-projection.mjs";

const vault = await createVault("family-vault-fito-projection-test");
const profile = await createFamilyProfileDataKey("owner", vault.key);
const keys = new Map([["owner", profile.key]]);
const record = async (id, kind) => {
  const value = { id, profileId: "owner", kind, data: { note: "contenido privado" } };
  const packet = await encryptFamilyProfileValue("owner", "records", id, value, profile.key);
  return {
    id: `owner::${encodeURIComponent(id)}`, logicalId: id,
    profileId: "owner", kind: "family-encrypted-v1", familyEncrypted: true,
    data: { __niumiFamilyEncryptedV1: packet }
  };
};
const history = await record("fito-1", "fitoDiario");
const ordinary = await record("record-1", "nutricion");
const memoryKey = "profile:owner:fitoMemory";
const memoryPacket = await encryptFamilyProfileValue(
  "owner", "preferences", memoryKey, "Memoria privada local", profile.key
);
const preferences = [{ key: memoryKey, value: { __niumiFamilyEncryptedV1: true, packet: memoryPacket } }];

const projection = await buildFamilyVaultFitoRotationProjection({
  records: [ordinary, history], preferences, keyResolver: id => keys.get(id)
});
assert.equal(projection.length, 2);
assert.deepEqual(projection.map(row => row.id), [
  "preference:profile:owner:fitoMemory", "record:owner::fito-1"
]);
assert.ok(projection.every(row => row.packet && row.sourceDomain));
assert.equal(JSON.stringify(projection).includes("Memoria privada local"), false);

await assert.rejects(
  () => buildFamilyVaultFitoRotationProjection({
    records: [history], preferences, keyResolver: () => null
  }),
  /Falta la clave/
);
await assert.rejects(
  () => buildFamilyVaultFitoRotationProjection({
    records: [{ ...history, familyEncrypted: false }], preferences,
    keyResolver: id => keys.get(id)
  }),
  /sin cifrado/
);
const tampered = structuredClone(history);
tampered.data.__niumiFamilyEncryptedV1.envelope = "tampered";
await assert.rejects(
  () => buildFamilyVaultFitoRotationProjection({
    records: [tampered], preferences: [], keyResolver: id => keys.get(id)
  })
);

console.log("NIÚMI Family Vault authenticated Fito projection: PASS");

// Keep the remote Fito context out of the local rotation projection. The
// application and Worker guards are tested separately by the boundary audit.
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /if\(vaultDescriptor\)return fitoLocalReply\(message\)/);
