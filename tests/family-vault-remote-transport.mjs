import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey, encryptFamilyProfileValue, decryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import {
  createFamilyVaultRemoteEnvelope,
  validateFamilyVaultRemoteEnvelope,
  FAMILY_VAULT_REMOTE_PROTOCOL
} from "../family-vault-remote-transport.mjs";

const { key: familyKey } = await createVault("remote-envelope-test-passphrase");
const { key: profileKey } = await createFamilyProfileDataKey("erick", familyKey);
const operationId = `outbox:${"a".repeat(64)}`;
const operation = {
  opId: "record:weight-2026-12-20",
  entity: "record",
  action: "upsert",
  id: "weight-2026-12-20",
  profileId: "erick",
  payload: { data: { weight: 91.2, note: "dato privado" } },
  createdAt: "2026-12-20T12:00:00.000Z"
};
const packet = await encryptFamilyProfileValue("erick", "outbox", operationId, operation, profileKey);
const row = {
  opId: operationId,
  profileId: "erick",
  kind: "family-outbox-v1",
  familyEncrypted: true,
  packet,
  createdAt: "2026-12-20T12:00:00.000Z"
};

assert.equal(FAMILY_VAULT_REMOTE_PROTOCOL.networkEnabled, false);
assert.equal(FAMILY_VAULT_REMOTE_PROTOCOL.conflictResolutionIncluded, false);
const remote = await createFamilyVaultRemoteEnvelope(row);
assert.match(remote.documentId, /^op_[0-9a-f]{64}$/);
assert.equal(remote.data.application, "NIUMI-FAMILY-SYNC");
assert.equal(remote.data.familyEncrypted, true);
assert.equal(remote.data.profileId, "erick");
assert.equal(remote.data.operationId, operationId);
assert.equal(Object.hasOwn(remote.data, "entity"), false);
assert.equal(Object.hasOwn(remote.data, "action"), false);
assert.equal(Object.hasOwn(remote.data, "id"), false);
assert.equal(JSON.stringify(remote.data).includes("dato privado"), false);
assert.equal(JSON.stringify(remote.data).includes("weight-2026-12-20"), false);

const restored = await validateFamilyVaultRemoteEnvelope(remote.documentId, remote.data, "erick");
assert.equal(restored.kind, "family-outbox-v1");
assert.equal(restored.opId, operationId);
assert.deepEqual(
  await decryptFamilyProfileValue("erick", "outbox", operationId, restored.packet, profileKey),
  operation
);

// Stable document identity makes retries target the same Firestore document.
const retry = await createFamilyVaultRemoteEnvelope({ ...row, createdAt: row.createdAt });
assert.equal(retry.documentId, remote.documentId);

// Epoch v2 binds the numeric sequence and cryptographic generation together.
const epochId = "b".repeat(64);
const epochSequence = 2;
const epochRow = { ...row, epochId };
const epochRemote = await createFamilyVaultRemoteEnvelope(epochRow, { epochId, epochSequence });
assert.equal(epochRemote.data.schemaVersion, 2);
assert.equal(epochRemote.data.epoch, epochSequence);
assert.equal(epochRemote.data.epochSequence, epochSequence);
assert.equal(epochRemote.data.epochId, epochId);
const epochRestored = await validateFamilyVaultRemoteEnvelope(
  epochRemote.documentId, epochRemote.data, "erick", { epochId, epochSequence }
);
assert.equal(epochRestored.epoch, epochSequence);
assert.equal(epochRestored.epochSequence, epochSequence);
assert.equal(epochRestored.epochId, epochId);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(epochRemote.documentId, epochRemote.data, "erick",
    { epochId, epochSequence: 3 }),
  /época activa/
);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(epochRemote.documentId,
    { ...epochRemote.data, epoch: 3 }, "erick", { epochId, epochSequence }),
  /época activa/
);
await assert.rejects(
  () => createFamilyVaultRemoteEnvelope(epochRow, { epochId, epochSequence: 0 }),
  /Secuencia numérica/
);

// The previous mainline schema v1 carried only a numeric epoch. It must never
// be silently rewritten as the epoch-less compatibility envelope.
await assert.rejects(
  () => createFamilyVaultRemoteEnvelope({ ...row, epoch: 7 }),
  /época numérica heredada/
);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(remote.documentId,
    { ...remote.data, epoch: 7 }, "erick"),
  /campos no permitidos/
);

// Cross-profile reads, metadata substitution and path substitution fail closed.
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(remote.documentId, remote.data, "paty"),
  /no pertenece/
);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(`op_${"0".repeat(64)}`, remote.data, "erick"),
  /identidad/
);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(remote.documentId, { ...remote.data, profileId: "paty" }, "erick"),
  /no pertenece/
);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(remote.documentId, { ...remote.data, plaintext: "secret" }, "erick"),
  /campos no permitidos/
);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(remote.documentId, { ...remote.data, familyEncrypted: false }, "erick"),
  /no pertenece/
);
await assert.rejects(
  () => validateFamilyVaultRemoteEnvelope(remote.documentId, { ...remote.data, operationId: `outbox:${"b".repeat(64)}` }, "erick"),
  /paquete cifrado/
);
await assert.rejects(
  () => createFamilyVaultRemoteEnvelope({ ...row, familyEncrypted: false }),
  /solo se pueden transportar/i
);
await assert.rejects(
  () => createFamilyVaultRemoteEnvelope({ ...row, packet: { ...packet, recordId: "wrong" } }),
  /no es un paquete cifrado/
);
await assert.rejects(
  () => createFamilyVaultRemoteEnvelope({ ...row, createdAt: "not-a-date" }),
  /Fecha de operación inválida/
);

console.log("NIÚMI family-vault remote envelope protocol: PASS");
