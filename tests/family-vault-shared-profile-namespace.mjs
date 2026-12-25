import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey } from "../family-profile-crypto.mjs";
import {
  encryptFamilySharedProfileValue,
  decryptFamilySharedProfileValue,
  FAMILY_SHARED_PROFILE_NAMESPACE_CRYPTO
} from "../family-vault-shared-profile-namespace.mjs";

const vault = await createVault("shared namespace test family vault passphrase");
const sharedKey = await createFamilyProfileDataKey("same-profile", vault.key);
const ownerA = "owner-account-a";
const ownerB = "owner-account-b";
const valueA = { note: "owner A private shared record" };
const valueB = { note: "owner B private shared record" };

const packetA = await encryptFamilySharedProfileValue(
  ownerA, "same-profile", "records", "same-record", valueA, sharedKey.key
);
const packetB = await encryptFamilySharedProfileValue(
  ownerB, "same-profile", "records", "same-record", valueB, sharedKey.key
);
assert.deepEqual(await decryptFamilySharedProfileValue(
  ownerA, "same-profile", "records", "same-record", packetA, sharedKey.key
), valueA);
assert.deepEqual(await decryptFamilySharedProfileValue(
  ownerB, "same-profile", "records", "same-record", packetB, sharedKey.key
), valueB);
await assert.rejects(() => decryptFamilySharedProfileValue(
  ownerB, "same-profile", "records", "same-record", packetA, sharedKey.key
), /no pertenece|autenticar|descifrar|incorrecta/i);
await assert.rejects(() => decryptFamilySharedProfileValue(
  ownerA, "same-profile", "preferences", "same-record", packetA, sharedKey.key
), /no pertenece/);
await assert.rejects(() => decryptFamilySharedProfileValue(
  ownerA, "same-profile", "records", "other-record", packetA, sharedKey.key
), /no pertenece/);
await assert.rejects(() => encryptFamilySharedProfileValue(
  "", "same-profile", "records", "same-record", valueA, sharedKey.key
), /UID propietario inválido/);
assert.equal(FAMILY_SHARED_PROFILE_NAMESPACE_CRYPTO.ownerUidAuthenticated, true);
assert.equal(FAMILY_SHARED_PROFILE_NAMESPACE_CRYPTO.applicationRoutingActivated, false);
assert.equal(FAMILY_SHARED_PROFILE_NAMESPACE_CRYPTO.productionSyncActivated, false);

for (const store of ["preferences", "outbox"]) {
  const logicalId = `shared-${store}-id`;
  const payload = { store, owner: ownerA, value: "private" };
  const packet = await encryptFamilySharedProfileValue(
    ownerA, "same-profile", store, logicalId, payload, sharedKey.key
  );
  assert.deepEqual(await decryptFamilySharedProfileValue(
    ownerA, "same-profile", store, logicalId, packet, sharedKey.key
  ), payload, `Owner-scoped ${store} payload must round-trip.`);
  await assert.rejects(() => decryptFamilySharedProfileValue(
    ownerB, "same-profile", store, logicalId, packet, sharedKey.key
  ), /no pertenece|autenticar|descifrar|incorrecta/i,
  `Owner-scoped ${store} payload must reject another owner.`);
  await assert.rejects(() => decryptFamilySharedProfileValue(
    ownerA, "same-profile", store, logicalId + "-tampered", packet, sharedKey.key
  ), /no pertenece/,
  `Owner-scoped ${store} payload must reject a changed logical ID.`);
}
const tamperedOwner = { ...packetA, ownerUid: ownerB };
await assert.rejects(() => decryptFamilySharedProfileValue(
  ownerB, "same-profile", "records", "same-record", tamperedOwner, sharedKey.key
), /no pertenece/);
const tamperedStore = { ...packetA, store: "fito" };
await assert.rejects(() => decryptFamilySharedProfileValue(
  ownerA, "same-profile", "records", "same-record", tamperedStore, sharedKey.key
), /no pertenece/);


await assert.rejects(() => encryptFamilySharedProfileValue(
  ownerA, "same-profile", "fito", "fito-entry-1", valueA, sharedKey.key
), /Almacén compartido no permitido/,
"Fito diary entries must not use a fictitious dedicated store.");
const fitoRecord = await encryptFamilySharedProfileValue(
  ownerA, "same-profile", "records", "fito-entry-1", { kind: "fitoDiario", value: "entry" }, sharedKey.key
);
assert.deepEqual(await decryptFamilySharedProfileValue(
  ownerA, "same-profile", "records", "fito-entry-1", fitoRecord, sharedKey.key
), { kind: "fitoDiario", value: "entry" });
await assert.rejects(() => decryptFamilySharedProfileValue(
  ownerB, "same-profile", "records", "fito-entry-1", fitoRecord, sharedKey.key
), /no pertenece|autenticar|descifrar|incorrecta/i,
"Fito records must retain owner isolation inside the records store.");
console.log("NIÚMI owner-scoped shared-profile cryptographic namespace isolation: PASS");
