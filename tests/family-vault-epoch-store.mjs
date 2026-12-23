import assert from "node:assert/strict";
import {
  assertFamilyVaultEpochTransition,
  classifyFamilyVaultEpochItem
} from "../family-vault-epoch-store.mjs";

const base = {
  application: "NIUMI-FAMILY-EPOCH",
  version: 1,
  algorithm: "HKDF-SHA256-HMAC-SHA256",
  vaultId: "vault-owner-0001",
  epochId: "a".repeat(64),
  epochSequence: 1,
  previousEpochId: null,
  restoreFingerprint: "f".repeat(64),
  profileIds: ["owner", "paty"],
  createdAt: "2026-12-23T12:00:00.000Z",
  authenticator: "A".repeat(43) + "="
};
const next = {
  ...base,
  epochId: "b".repeat(64),
  epochSequence: 2,
  previousEpochId: base.epochId,
  restoreFingerprint: "e".repeat(64),
  createdAt: "2026-12-23T12:01:00.000Z"
};

assert.equal(assertFamilyVaultEpochTransition(null, base), "genesis");
assert.equal(assertFamilyVaultEpochTransition(base, base), "idempotent");
assert.equal(assertFamilyVaultEpochTransition(base, next), "advance");
assert.throws(() => assertFamilyVaultEpochTransition(null, next), /génesis/);
assert.throws(() => assertFamilyVaultEpochTransition(base, { ...next, epochSequence: 3 }), /exactamente en uno/);
assert.throws(() => assertFamilyVaultEpochTransition(base, { ...next, previousEpochId: "c".repeat(64) }), /bifurcación/);
assert.throws(() => assertFamilyVaultEpochTransition(base, { ...base, profileIds: ["owner"] }), /solo puede ampliarse/);

const growth = { ...base, profileIds: ["owner", "paty", "monse"] };
assert.equal(assertFamilyVaultEpochTransition(base, growth), "profile-growth");
const active = { manifest: base };
assert.deepEqual(classifyFamilyVaultEpochItem({ epochId: base.epochId }, active, "owner"), { status: "active" });
assert.deepEqual(classifyFamilyVaultEpochItem({ epochId: "b".repeat(64) }, active, "owner"),
  { status: "quarantined", reason: "stale-epoch" });
assert.deepEqual(classifyFamilyVaultEpochItem({ epochId: base.epochId }, active, "other"),
  { status: "quarantined", reason: "profile-not-in-epoch" });
assert.deepEqual(classifyFamilyVaultEpochItem({}, active, "owner"),
  { status: "quarantined", reason: "missing-epoch" });
assert.deepEqual(classifyFamilyVaultEpochItem({}, null, "owner"), { status: "legacy-unfenced" });

console.log("NIÚMI family vault epoch transition fences: PASS");
