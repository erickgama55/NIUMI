import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createFamilyVaultEpochManifest,
  verifyFamilyVaultEpochManifest,
  FAMILY_VAULT_EPOCH_PROTOCOL
} from "../family-vault-epoch-crypto.mjs";

const root = crypto.getRandomValues(new Uint8Array(32));
const otherRoot = crypto.getRandomValues(new Uint8Array(32));
const fingerprint = "a".repeat(64);
const manifest = await createFamilyVaultEpochManifest({
  rootSecret: root,
  vaultId: "vault-owner-0001",
  epochSequence: 2,
  previousEpochId: "b".repeat(64),
  restoreFingerprint: fingerprint,
  profileIds: ["paty", "owner"],
  createdAt: "2026-12-22T12:00:00.000Z"
});

assert.equal(FAMILY_VAULT_EPOCH_PROTOCOL.networkEnabled, false);
assert.equal(manifest.profileIds.join(","), "owner,paty");
assert.match(manifest.epochId, /^[0-9a-f]{64}$/);
assert.equal(Object.hasOwn(manifest, "rootSecret"), false);
const verified = await verifyFamilyVaultEpochManifest(manifest, {
  rootSecret: root,
  expectedVaultId: "vault-owner-0001",
  expectedPreviousEpochId: "b".repeat(64),
  minimumSequence: 2
});
assert.equal(verified.authenticated, true);
assert.equal(verified.epochId, manifest.epochId);
await assert.rejects(() => verifyFamilyVaultEpochManifest(manifest, { rootSecret: otherRoot }), /autenticación/);
await assert.rejects(() => verifyFamilyVaultEpochManifest(manifest, {
  rootSecret: root, expectedVaultId: "vault-other-0001"
}), /otra bóveda/);
await assert.rejects(() => verifyFamilyVaultEpochManifest(manifest, {
  rootSecret: root, expectedPreviousEpochId: "c".repeat(64)
}), /predecesor/);
await assert.rejects(() => verifyFamilyVaultEpochManifest(manifest, {
  rootSecret: root, minimumSequence: 3
}), /degradación/);
await assert.rejects(() => verifyFamilyVaultEpochManifest({
  ...manifest, epochSequence: 3
}, { rootSecret: root }), /autenticación/);
await assert.rejects(() => verifyFamilyVaultEpochManifest({
  ...manifest, profileIds: ["paty", "owner"]
}, { rootSecret: root }), /ordenados/);
await assert.rejects(() => verifyFamilyVaultEpochManifest({
  ...manifest, extra: "unexpected"
}, { rootSecret: root }), /campos ausentes o no permitidos/);
await assert.rejects(() => createFamilyVaultEpochManifest({
  rootSecret: new Uint8Array(16),
  vaultId: "vault-owner-0001",
  epochSequence: 1,
  restoreFingerprint: fingerprint,
  profileIds: ["owner"]
}), /32 bytes/);
console.log("NIÚMI authenticated family vault epoch manifest primitives: PASS");
