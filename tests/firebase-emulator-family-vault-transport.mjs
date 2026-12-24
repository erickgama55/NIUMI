// Firestore Emulator rules suite: Family Vault epoch transport v2.
//
// Runs ONLY against the local emulator with a demo-* project (CI:
// nium-validation.yml / rank-emulator.yml). It never connects to production,
// deploys rules, or enables sync/billing. See docs/FIRESTORE-EPOCH-RULES-V2.md
// for what rules can and cannot verify (manifest/operation HMACs and
// ciphertext authenticity are client-side checks, not rules checks).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import {
  doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, writeBatch
} from "firebase/firestore";

const projectId = "demo-niumi-family-vault";
const rules = await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });

let checks = 0;
const ok = async promise => { checks += 1; return assertSucceeds(promise); };
const denied = async promise => { checks += 1; return assertFails(promise); };

const hex = char => char.repeat(64);
const EPOCH_1 = hex("1"), EPOCH_2 = hex("2"), EPOCH_3 = hex("3"), EPOCH_FORGED = hex("f");
const FP = { g1: hex("a"), g1Grow: hex("b"), shrink: hex("c"), substitute: hex("d"),
  g2: hex("e"), skip: hex("9"), fork: hex("8"), otherVault: hex("7"), g3: hex("6"),
  stranger: hex("5"), growRestore: hex("4"), growCreated: hex("3"),
  growNoop: hex("2"), oldSeq: hex("1"), adminGenesis: hex("0"),
  malformedSeed: "f".repeat(63) + "e" };
const VAULT_ID = "vault-epoch-test-1";
const NOW = "2026-12-23T12:00:00.000Z";
const AUTHENTICATOR = "A".repeat(43) + "=";

const manifest = (overrides = {}) => ({
  application: "NIUMI-FAMILY-EPOCH", version: 1,
  algorithm: "HKDF-SHA256-HMAC-SHA256", vaultId: VAULT_ID,
  epochId: EPOCH_1, epochSequence: 1, previousEpochId: null,
  restoreFingerprint: hex("0"), profileIds: ["owner"],
  createdAt: NOW, authenticator: AUTHENTICATOR, ...overrides
});
const head = (overrides = {}) => ({
  application: "NIUMI-FAMILY-EPOCH-HEAD", version: 1, vaultId: VAULT_ID,
  epochId: EPOCH_1, epochSequence: 1, previousEpochId: null,
  manifestFingerprint: FP.g1, updatedAt: NOW, ...overrides
});
let opCounter = 0;
const operation = (overrides = {}) => {
  opCounter += 1;
  const operationId = "outbox:" + opCounter.toString(16).padStart(64, "0");
  const base = {
    application: "NIUMI-FAMILY-SYNC", schemaVersion: 1, profileId: "owner",
    operationId, familyEncrypted: true,
    packet: {
      application: "NIUMI-FAMILY-DATA", version: 1, profileId: "owner",
      store: "outbox", recordId: operationId,
      envelope: { application: "NIUMI-VAULT-DATA", version: 1,
        cipher: "AES-256-GCM", iv: "AAECAwQFBgcICQoL", data: "AQIDBAUGBwgJCgsMDQ4PEA==" }
    },
    createdAt: NOW
  };
  const merged = { ...base, ...overrides };
  if (overrides.packet) merged.packet = { ...base.packet, ...overrides.packet };
  if (overrides.packet?.envelope) {
    merged.packet.envelope = { ...base.packet.envelope, ...overrides.packet.envelope };
  }
  return merged;
};
const epochSequenceFor = epochId => epochId === EPOCH_1 ? 1 : epochId === EPOCH_2 ? 2 : epochId === EPOCH_3 ? 3 : 99;
const v2 = (epochId, overrides = {}) => {
  const epochSequence = epochSequenceFor(epochId);
  return operation({ schemaVersion: 2, epoch: epochSequence, epochSequence, epochId, ...overrides });
};
const opPath = (uid, profileId = "owner") =>
  `users/${uid}/familyVaultProfiles/${profileId}/operations/op_${(++opCounter).toString(16).padStart(64, "0")}`;

try {
  await env.clearFirestore();
  const members = {
    "vault-owner": "member", "vault-admin": "admin", "vault-stranger": "member",
    "vault-revoked": "member", "vault-unverified": "member"
  };
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (const [uid, role] of Object.entries(members)) {
      await setDoc(doc(db, `groups/niumioax-main/members/${uid}`),
        { uid, role, status: uid === "vault-revoked" ? "revoked" : "active" });
    }
  });
  const ctx = (uid, verified = true) => env.authenticatedContext(uid,
    { email: `${uid}@example.test`, email_verified: verified }).firestore();
  const owner = ctx("vault-owner"), admin = ctx("vault-admin"),
    stranger = ctx("vault-stranger"), revoked = ctx("vault-revoked"),
    unverified = ctx("vault-unverified", false),
    nonmember = ctx("vault-nonmember"),
    anonymous = env.unauthenticatedContext().firestore();

  // ---- Phase A: legacy v1 before any epoch head exists ----
  const v1Path = opPath("vault-owner");
  await ok(setDoc(doc(owner, v1Path), operation()));
  const snapshot = await ok(getDoc(doc(owner, v1Path)));
  assert.equal(snapshot.data().familyEncrypted, true);
  await ok(getDocs(collection(owner, "users/vault-owner/familyVaultProfiles/owner/operations")));
  // Nobody else reads or writes another account's operations, admin included.
  await denied(getDoc(doc(stranger, v1Path)));
  await denied(getDoc(doc(admin, v1Path)));
  await denied(getDocs(collection(stranger, "users/vault-owner/familyVaultProfiles/owner/operations")));
  await denied(setDoc(doc(stranger, opPath("vault-owner")), operation()));
  await denied(setDoc(doc(admin, opPath("vault-owner")), operation()));
  // Membership gate: non-member, unverified, revoked and anonymous all fail
  // even under their own UID.
  await denied(setDoc(doc(nonmember, opPath("vault-nonmember")), operation()));
  await denied(setDoc(doc(unverified, opPath("vault-unverified")), operation()));
  await denied(setDoc(doc(revoked, opPath("vault-revoked")), operation()));
  await denied(getDoc(doc(anonymous, v1Path)));
  await denied(setDoc(doc(anonymous, opPath("vault-owner")), operation()));
  // v2 is meaningless before a head is published.
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_1)));
  // Malformed / plaintext / oversize envelopes are denied for the owner too.
  const malformed = [
    operation({ plaintext: "must be rejected" }),
    operation({ packet: { extra: true } }),
    operation({ packet: { envelope: { extra: true } } }),
    operation({ schemaVersion: 3 }),
    operation({ familyEncrypted: false }),
    operation({ profileId: "paty" }),
    operation({ packet: { profileId: "paty" } }),
    operation({ packet: { recordId: "outbox:" + hex("0") } }),
    operation({ packet: { store: "records" } }),
    operation({ packet: { envelope: { cipher: "AES-128-GCM" } } }),
    operation({ packet: { envelope: { iv: "short" } } }),
    operation({ packet: { envelope: { iv: "!!!!AwQFBgcICQoL" } } }),
    operation({ packet: { envelope: { data: "not base64!!" } } }),
    operation({ packet: { envelope: { data: "AQID" } } }),
    operation({ packet: { envelope: { data: "A".repeat(700_004) } } }),
    operation({ createdAt: "2026-12-23" }),
    operation({ operationId: "outbox:not-hex" })
  ];
  delete malformed[0].createdAt; malformed[0].createdAt = NOW; // keep extra-field case pure
  const missingField = operation(); delete missingField.createdAt;
  malformed.push(missingField);
  for (const bad of malformed) {
    await denied(setDoc(doc(owner, opPath("vault-owner")), bad));
  }
  await denied(setDoc(doc(owner,
    "users/vault-owner/familyVaultProfiles/owner/operations/not-an-op-id"), operation()));
  await denied(setDoc(doc(owner, opPath("vault-owner", "paty")), operation()));
  // Immutability and deny-by-default.
  await denied(updateDoc(doc(owner, v1Path), { "packet.envelope.data": "plaintext" }));
  await denied(deleteDoc(doc(owner, v1Path)));
  await denied(getDoc(doc(owner, "users/vault-owner/unknownCollection/doc1")));
  await denied(setDoc(doc(owner, "users/vault-owner/unknownCollection/doc1"), { x: 1 }));
  await denied(getDocs(collection(owner, "groups/niumioax-main/members")));

  // ---- Phase B: manifest + epoch head (genesis) ----
  const manifestPath = fp => `users/vault-owner/familyVaultEpochManifests/${fp}`;
  const headPath = "users/vault-owner/familyVaultEpochHead/current";
  await denied(setDoc(doc(nonmember,
    `users/vault-nonmember/familyVaultEpochManifests/${FP.g1}`), manifest()));
  await denied(setDoc(doc(owner, manifestPath(FP.g1)), manifest({ extra: true })));
  await denied(setDoc(doc(owner, manifestPath(FP.g1)), manifest({ authenticator: "short" })));
  await denied(setDoc(doc(owner, manifestPath(FP.g1)), manifest({ previousEpochId: EPOCH_2 })));
  await denied(setDoc(doc(owner, manifestPath(FP.g1)), manifest({ profileIds: ["paty"] })));
  await denied(setDoc(doc(owner, manifestPath(FP.g1)),
    manifest({ profileIds: ["owner", ...Array.from({ length: 129 }, (_, i) => `p${i}`)] })));
  await denied(setDoc(doc(owner, manifestPath("not-a-fingerprint")), manifest()));
  await denied(setDoc(doc(stranger, manifestPath(FP.g1)), manifest()));
  await ok(setDoc(doc(owner, manifestPath(FP.g1)), manifest()));
  await denied(updateDoc(doc(owner, manifestPath(FP.g1)), { epochSequence: 99 }));
  await denied(deleteDoc(doc(owner, manifestPath(FP.g1))));
  await denied(getDoc(doc(stranger, manifestPath(FP.g1))));
  await ok(getDoc(doc(owner, manifestPath(FP.g1))));
  await ok(getDocs(collection(owner, "users/vault-owner/familyVaultEpochManifests")));

  // Head cannot skip genesis, point at a missing manifest, or be listed.
  await denied(setDoc(doc(owner, headPath),
    head({ epochId: EPOCH_2, epochSequence: 2, previousEpochId: EPOCH_1 })));
  await denied(setDoc(doc(owner, headPath), head({ manifestFingerprint: FP.shrink })));
  await denied(setDoc(doc(stranger, headPath), head()));
  await ok(setDoc(doc(owner, headPath), head()));
  await denied(getDoc(doc(stranger, headPath)));
  await denied(getDocs(collection(owner, "users/vault-owner/familyVaultEpochHead")));
  await denied(deleteDoc(doc(owner, headPath)));
  await denied(setDoc(doc(owner, headPath), head())); // no-op rewrite is not a transition

  // Publication window: before any head, only a genesis manifest may be
  // published (admin's own account has no head yet).
  await denied(setDoc(doc(admin,
    `users/vault-admin/familyVaultEpochManifests/${FP.g2}`),
    manifest({ epochId: EPOCH_2, epochSequence: 2, previousEpochId: EPOCH_1 })));
  // A malformed manifest seeded with rules disabled (older rules / admin
  // SDK) cannot be legitimized by pointing a genesis head at it: head
  // agreement re-validates the exact manifest schema.
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(),
      `users/vault-admin/familyVaultEpochManifests/${FP.malformedSeed}`),
      manifest({ extra: true }));
  });
  await denied(setDoc(doc(admin, "users/vault-admin/familyVaultEpochHead/current"),
    head({ manifestFingerprint: FP.malformedSeed })));
  await env.withSecurityRulesDisabled(async context => {
    await deleteDoc(doc(context.firestore(),
      `users/vault-admin/familyVaultEpochManifests/${FP.malformedSeed}`));
  });
  // A v1 upload cannot be smuggled into the genesis batch either: the
  // whole batch is denied and nothing is published.
  const smuggleBatch = writeBatch(admin);
  smuggleBatch.set(doc(admin,
    `users/vault-admin/familyVaultEpochManifests/${FP.adminGenesis}`), manifest());
  smuggleBatch.set(doc(admin, "users/vault-admin/familyVaultEpochHead/current"),
    head({ manifestFingerprint: FP.adminGenesis }));
  smuggleBatch.set(doc(admin, opPath("vault-admin")), operation());
  await denied(smuggleBatch.commit());
  const adminHeadAfterSmuggle =
    await ok(getDoc(doc(admin, "users/vault-admin/familyVaultEpochHead/current")));
  assert.equal(adminHeadAfterSmuggle.exists(), false);
  const adminBatch = writeBatch(admin);
  adminBatch.set(doc(admin,
    `users/vault-admin/familyVaultEpochManifests/${FP.adminGenesis}`), manifest());
  adminBatch.set(doc(admin, "users/vault-admin/familyVaultEpochHead/current"),
    head({ manifestFingerprint: FP.adminGenesis }));
  await ok(adminBatch.commit());
  await ok(setDoc(doc(admin, opPath("vault-admin")), v2(EPOCH_1)));

  // Another account publishes its own genesis atomically (manifest + head
  // in one batch) and stays fully isolated from the owner.
  const strangerBatch = writeBatch(stranger);
  strangerBatch.set(doc(stranger, `users/vault-stranger/familyVaultEpochManifests/${FP.stranger}`),
    manifest());
  strangerBatch.set(doc(stranger, "users/vault-stranger/familyVaultEpochHead/current"),
    head({ manifestFingerprint: FP.stranger }));
  await ok(strangerBatch.commit());
  await ok(setDoc(doc(stranger, opPath("vault-stranger")), v2(EPOCH_1)));
  await denied(getDoc(doc(owner, "users/vault-stranger/familyVaultEpochHead/current")));

  // ---- Phase C: v2 fencing once the head exists ----
  await denied(setDoc(doc(owner, opPath("vault-owner")), operation())); // v1 downgrade
  const v2Path = opPath("vault-owner");
  await ok(setDoc(doc(owner, v2Path), v2(EPOCH_1)));
  await ok(getDoc(doc(owner, v2Path)));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_FORGED)));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_2)));
  const noEpoch = v2(EPOCH_1); delete noEpoch.epochId;
  await denied(setDoc(doc(owner, opPath("vault-owner")), noEpoch));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_1, { extra: true })));
  // Numeric epoch and cryptographic epoch identity must agree exactly.
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_1, { epoch: 2 })));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_1, { epochSequence: 2 })));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_1, { epoch: 2, epochSequence: 2 })));

  // Profile outside the head manifest cannot upload, even well-formed.
  await denied(setDoc(doc(owner, opPath("vault-owner", "ghost")),
    v2(EPOCH_1, { profileId: "ghost", packet: { profileId: "ghost" } })));
  await denied(updateDoc(doc(owner, v2Path), { epochId: EPOCH_2 }));
  await denied(deleteDoc(doc(owner, v2Path)));

  // ---- Phase D: same-epoch profile growth, never shrink/substitute ----
  await ok(setDoc(doc(owner, manifestPath(FP.g1Grow)),
    manifest({ profileIds: ["owner", "paty"] })));
  await ok(setDoc(doc(owner, headPath), head({ manifestFingerprint: FP.g1Grow })));
  await ok(setDoc(doc(owner, opPath("vault-owner", "paty")),
    v2(EPOCH_1, { profileId: "paty", packet: { profileId: "paty" } })));
  await denied(setDoc(doc(owner, manifestPath(FP.shrink)), manifest({ profileIds: ["owner"] })));
  await denied(setDoc(doc(owner, headPath), head({ manifestFingerprint: FP.shrink })));
  await denied(setDoc(doc(owner, manifestPath(FP.substitute)),
    manifest({ profileIds: ["owner", "otro"] })));
  await denied(setDoc(doc(owner, headPath), head({ manifestFingerprint: FP.substitute })));
  // Growth must keep epoch identity immutable and strictly gain profiles,
  // mirroring assertFamilyVaultEpochTransition in #238.
  await denied(setDoc(doc(owner, manifestPath(FP.growRestore)),
    manifest({ profileIds: ["owner", "otro", "paty"], restoreFingerprint: hex("9") })));
  await denied(setDoc(doc(owner, headPath), head({ manifestFingerprint: FP.growRestore })));
  await denied(setDoc(doc(owner, manifestPath(FP.growCreated)),
    manifest({ profileIds: ["owner", "otro", "paty"],
      createdAt: "2026-12-24T12:00:00.000Z" })));
  await denied(setDoc(doc(owner, headPath), head({ manifestFingerprint: FP.growCreated })));
  await denied(setDoc(doc(owner, manifestPath(FP.growNoop)),
    manifest({ profileIds: ["owner", "paty"] })));
  await denied(setDoc(doc(owner, headPath), head({ manifestFingerprint: FP.growNoop })));

  // ---- Phase E: advance, downgrade, skip, fork, vault swap ----
  await ok(setDoc(doc(owner, manifestPath(FP.g2)),
    manifest({ epochId: EPOCH_2, epochSequence: 2, previousEpochId: EPOCH_1 })));
  await ok(setDoc(doc(owner, headPath),
    head({ epochId: EPOCH_2, epochSequence: 2, previousEpochId: EPOCH_1,
      manifestFingerprint: FP.g2 })));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_1))); // old epoch fenced
  await ok(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_2)));
  // Downgrade back to genesis.
  await denied(setDoc(doc(owner, headPath), head()));
  // Skip a sequence: the manifest itself is outside the publication
  // window (head is at sequence 2, only 2 or 3 may publish).
  await denied(setDoc(doc(owner, manifestPath(FP.skip)),
    manifest({ epochId: EPOCH_3, epochSequence: 4, previousEpochId: EPOCH_2 })));
  await denied(setDoc(doc(owner, headPath),
    head({ epochId: EPOCH_3, epochSequence: 4, previousEpochId: EPOCH_2,
      manifestFingerprint: FP.skip })));
  // Fork: right sequence, wrong predecessor.
  await denied(setDoc(doc(owner, manifestPath(FP.fork)),
    manifest({ epochId: EPOCH_3, epochSequence: 3, previousEpochId: EPOCH_1 })));
  await denied(setDoc(doc(owner, headPath),
    head({ epochId: EPOCH_3, epochSequence: 3, previousEpochId: EPOCH_1,
      manifestFingerprint: FP.fork })));
  // Vault identity cannot change mid-chain, and its manifest cannot even
  // be published once a head for another vault exists.
  await denied(setDoc(doc(owner, manifestPath(FP.otherVault)),
    manifest({ vaultId: "vault-other-9999", epochId: EPOCH_3, epochSequence: 3,
      previousEpochId: EPOCH_2 })));
  await denied(setDoc(doc(owner, headPath),
    head({ vaultId: "vault-other-9999", epochId: EPOCH_3, epochSequence: 3,
      previousEpochId: EPOCH_2, manifestFingerprint: FP.otherVault })));
  // Malformed manifest lineage never publishes.
  await denied(setDoc(doc(owner, manifestPath(FP.g3)),
    manifest({ epochId: EPOCH_3, epochSequence: 3, previousEpochId: null })));
  await denied(setDoc(doc(owner, manifestPath(FP.g3)),
    manifest({ epochId: EPOCH_3, epochSequence: 3, previousEpochId: EPOCH_3 })));
  // The one legal advance wins.
  await ok(setDoc(doc(owner, manifestPath(FP.g3)),
    manifest({ epochId: EPOCH_3, epochSequence: 3, previousEpochId: EPOCH_2 })));
  await ok(setDoc(doc(owner, headPath),
    head({ epochId: EPOCH_3, epochSequence: 3, previousEpochId: EPOCH_2,
      manifestFingerprint: FP.g3 })));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_2)));
  await ok(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_3)));
  // Historical manifests cannot be backfilled after the head moved past
  // them; each manifest must publish at its own transition.
  await denied(setDoc(doc(owner, manifestPath(FP.oldSeq)), manifest()));

  // ---- Phase F: membership revocation takes effect immediately ----
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "groups/niumioax-main/members/vault-owner"),
      { uid: "vault-owner", role: "member", status: "revoked" });
  });
  await denied(getDoc(doc(owner, v2Path)));
  await denied(getDoc(doc(owner, headPath)));
  await denied(getDoc(doc(owner, manifestPath(FP.g3))));
  await denied(setDoc(doc(owner, opPath("vault-owner")), v2(EPOCH_3)));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "groups/niumioax-main/members/vault-owner"),
      { uid: "vault-owner", role: "member", status: "active" });
  });
  await ok(getDoc(doc(owner, headPath)));

  console.log(`NIÚMI Family Vault epoch v2 Firestore rules: PASS (${checks} allow/deny checks)`);
} finally {
  await env.cleanup();
}
