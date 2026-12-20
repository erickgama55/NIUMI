import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";

const projectId = "demo-niumi-family-vault";
const rules = await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: { rules }
});

try {
  await testEnv.clearFirestore();

  // Seed only the membership prerequisite. This bypass is limited to test setup;
  // every assertion below uses normal authenticated/unauthenticated clients.
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(
      doc(context.firestore(), "groups/niumioax-main/members/owner-uid"),
      { uid: "owner-uid", role: "admin", status: "active" }
    );
  });

  const owner = testEnv.authenticatedContext("owner-uid", {
    email: "owner@example.test",
    email_verified: true
  }).firestore();
  const stranger = testEnv.authenticatedContext("stranger-uid", {
    email: "stranger@example.test",
    email_verified: true
  }).firestore();
  const unverified = testEnv.authenticatedContext("unverified-uid", {
    email: "unverified@example.test",
    email_verified: false
  }).firestore();
  const anonymous = testEnv.unauthenticatedContext().firestore();

  // A vault-synced document is represented as an opaque encrypted envelope.
  // The known plaintext sentinel must never appear in the stored document.
  const encryptedRecord = {
    id: "record-001",
    logicalId: "record-001",
    profileId: "owner",
    kind: "family-encrypted-v1",
    familyEncrypted: true,
    data: {
      __niumiFamilyEncryptedV1: {
        application: "NIUMI-FAMILY-DATA",
        version: 1,
        profileId: "owner",
        store: "records",
        recordId: "record-001",
        envelope: {
          iv: "AAECAwQFBgcICQoL",
          data: "AQIDBAUGBwgJCgsMDQ4PEA=="
        }
      }
    },
    createdAt: "2026-12-19T00:00:00.000Z",
    updatedAt: "2026-12-19T00:00:00.000Z"
  };

  const recordRef = doc(owner, "users/owner-uid/records/record-001");
  await assertSucceeds(setDoc(recordRef, encryptedRecord));
  const snapshot = await assertSucceeds(getDoc(recordRef));
  assert.equal(snapshot.exists(), true);
  assert.equal(snapshot.data().familyEncrypted, true);
  assert.equal(snapshot.data().data.__niumiFamilyEncryptedV1.application, "NIUMI-FAMILY-DATA");
  assert.equal(JSON.stringify(snapshot.data()).includes("plaintext-secret-sentinel"), false);

  const preferenceRef = doc(owner, "users/owner-uid/preferences/profile-owner-settings");
  await assertSucceeds(setDoc(preferenceRef, {
    key: "profile:owner:settings",
    value: { __niumiFamilyEncryptedV1: {
      application: "NIUMI-FAMILY-DATA",
      version: 1,
      profileId: "owner",
      store: "preferences",
      recordId: "profile:owner:settings",
      envelope: { iv: "AAECAwQFBgcICQoL", data: "AQIDBA==" }
    } },
    updatedAt: "2026-12-19T00:00:00.000Z"
  }));

  // Plaintext and malformed envelopes must never pass, even for the owner.
  await assertFails(setDoc(doc(owner, "users/owner-uid/records/plaintext"), {
    id: "plaintext",
    profileId: "owner",
    kind: "weight",
    data: { weight: 99, note: "plaintext-secret-sentinel" }
  }));
  await assertFails(setDoc(doc(owner, "users/owner-uid/records/malformed-envelope"), {
    ...encryptedRecord,
    id: "malformed-envelope",
    logicalId: "malformed-envelope",
    data: { __niumiFamilyEncryptedV1: {
      application: "NIUMI-FAMILY-DATA",
      version: 1,
      profileId: "owner",
      store: "records",
      recordId: "different-id",
      envelope: { iv: "AAECAwQFBgcICQoL", data: "AQIDBA==" }
    } }
  }));
  await assertFails(setDoc(doc(owner, "users/owner-uid/preferences/plaintext"), {
    key: "profile:owner:settings",
    value: { dailyGoal: 2000 },
    updatedAt: "2026-12-19T00:00:00.000Z"
  }));

  // UID ownership and active, verified membership are mandatory.
  await assertFails(getDoc(doc(stranger, "users/owner-uid/records/record-001")));
  await assertFails(setDoc(doc(stranger, "users/owner-uid/records/foreign-write"), encryptedRecord));
  await assertFails(setDoc(doc(stranger, "users/stranger-uid/records/own-without-membership"), encryptedRecord));
  await assertFails(setDoc(doc(unverified, "users/unverified-uid/records/unverified-write"), encryptedRecord));
  await assertFails(setDoc(doc(anonymous, "users/owner-uid/records/anonymous-write"), encryptedRecord));

  console.log("NIÚMI Firebase Emulator family-vault rules: PASS");
} finally {
  await testEnv.cleanup();
}
