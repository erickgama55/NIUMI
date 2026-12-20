import assert from "node:assert/strict";
import { assertLegacyCloudSyncAllowed } from "../family-vault-sync-policy.mjs";

assert.equal(assertLegacyCloudSyncAllowed(), true);
assert.equal(assertLegacyCloudSyncAllowed({ vaultConfigured: false, operation: "lectura remota" }), true);
for (const operation of ["sincronización", "envío de operaciones pendientes", "aplicación de datos remotos", "aplicación de eliminaciones remotas", "aplicación de preferencias remotas"]) {
  assert.throws(
    () => assertLegacyCloudSyncAllowed({ vaultConfigured: true, operation }),
    error => error instanceof Error && error.message.includes(operation) && error.message.includes("cifrado de extremo a extremo")
  );
}
console.log("NIÚMI family vault legacy cloud-sync fail-closed policy: PASS");
