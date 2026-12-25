import assert from "node:assert/strict";
import { createFamilyVaultSyncCoordinator } from "../family-vault-sync-coordinator.mjs";

let checkedUid = null;
const runtime = {
  state: "ready",
  activeProfileId: "owner",
  sessionGeneration: 1,
  base: {},
  db: {},
  async assertOwnerIdentity(uid) {
    checkedUid = uid;
    throw new Error("La cuenta autenticada no coincide con el propietario de esta bóveda. Acceso bloqueado.");
  }
};
const coordinator = createFamilyVaultSyncCoordinator({
  enabled: true,
  runtime,
  firestoreDb: {},
  uid: "firebase-other-uid",
  sdk: {}
});
await assert.rejects(
  () => coordinator.syncOnce(),
  /no coincide con el propietario/
);
assert.equal(checkedUid, "firebase-other-uid",
  "Sync must validate the authenticated UID against the encrypted owner binding before any transport.");
const disabled = createFamilyVaultSyncCoordinator({ enabled: false });
assert.deepEqual(await disabled.syncOnce(), {
  status: "disabled", uploaded: 0, downloaded: 0, applied: 0, productionSyncActivated: false
});
console.log("Family Vault sync owner identity gate: PASS");
