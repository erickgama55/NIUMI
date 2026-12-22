import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createFamilyVaultEpochManifest,
  deriveFamilyVaultEpochAuthenticationKey,
  verifyFamilyVaultEpochManifest,
  FAMILY_VAULT_EPOCH_PROTOCOL
} from "../family-vault-epoch-crypto.mjs";

const root = crypto.getRandomValues(new Uint8Array(32));
const otherRoot = crypto.getRandomValues(new Uint8Array(32));
const fingerprint = "a".repeat(64);

const epochKeyA = await deriveFamilyVaultEpochAuthenticationKey(root, "d".repeat(64));
const epochKeyARepeat = await deriveFamilyVaultEpochAuthenticationKey(root, "d".repeat(64));
const epochKeyB = await deriveFamilyVaultEpochAuthenticationKey(root, "e".repeat(64));
const otherRootEpochKey = await deriveFamilyVaultEpochAuthenticationKey(otherRoot, "d".repeat(64));
assert.equal(epochKeyA.extractable, false);
await assert.rejects(() => crypto.subtle.exportKey("raw", epochKeyA));
const sample = new TextEncoder().encode("NIUMI epoch key derivation");
const signatureA = await crypto.subtle.sign("HMAC", epochKeyA, sample);
const signatureARepeat = await crypto.subtle.sign("HMAC", epochKeyARepeat, sample);
const signatureB = await crypto.subtle.sign("HMAC", epochKeyB, sample);
const signatureOtherRoot = await crypto.subtle.sign("HMAC", otherRootEpochKey, sample);
assert.deepEqual(new Uint8Array(signatureA), new Uint8Array(signatureARepeat));
assert.notDeepEqual(new Uint8Array(signatureA), new Uint8Array(signatureB));
assert.notDeepEqual(new Uint8Array(signatureA), new Uint8Array(signatureOtherRoot));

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
