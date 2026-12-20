import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, writeBatch, serverTimestamp, deleteField } from "firebase/firestore";

const projectId = "demo-niumi-rank-privacy";
const rules = await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });

try {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (const uid of ["rank-owner", "rank-stranger"]) {
      await (await import("firebase/firestore")).setDoc(
        doc(db, "groups/niumioax-main/members/" + uid),
        { uid, role: "member", status: "active" }
      );
    }
  });

  const owner = env.authenticatedContext("rank-owner", {
    email: "rank-owner@example.test", email_verified: true
  }).firestore();
  const stranger = env.authenticatedContext("rank-stranger", {
    email: "rank-stranger@example.test", email_verified: true
  }).firestore();
  const anonymous = env.unauthenticatedContext().firestore();

  // Diagnostic probes isolate each authorization layer before the atomic flow.
  const probeKey = "probe_rank";
  const probeToken = "99999999-8888-4777-8666-555555555555";
  const probeIdentity = doc(owner, "users/rank-owner/rankProfiles/probe");
  await assertSucceeds((await import("firebase/firestore")).setDoc(probeIdentity, {
    alias: probeKey, aliasKey: probeKey, ownerToken: probeToken,
    profileId: "probe", updatedAt: serverTimestamp()
  }));
  console.log("RANK_DIAGNOSTIC profile-only create: PASS");
  await assertSucceeds((await import("firebase/firestore")).setDoc(
    doc(owner, "rankAliases/" + probeKey + "/privateOwners/owner"), {
      uid: "rank-owner", profileId: "probe", aliasKey: probeKey,
      ownerToken: probeToken, updatedAt: serverTimestamp()
    }
  ));
  console.log("RANK_DIAGNOSTIC private-owner-only create: PASS");
  await assertSucceeds((await import("firebase/firestore")).setDoc(
    doc(owner, "rankAliases/" + probeKey), {
      alias: probeKey, aliasKey: probeKey, createdAt: serverTimestamp()
    }
  ));
  console.log("RANK_DIAGNOSTIC public-alias-only create: PASS");

  const aliasKey = "erick_test";
  const token = "11111111-2222-4333-8444-555555555555";
  const publicRef = doc(owner, "rankAliases/" + aliasKey);
  const identityRef = doc(owner, "users/rank-owner/rankProfiles/owner");
  const privateRef = doc(owner, "rankAliases/" + aliasKey + "/privateOwners/owner");

  await assertSucceeds((await import("firebase/firestore")).setDoc(identityRef, {
    alias: "erick_test", aliasKey, ownerToken: token, profileId: "owner",
    updatedAt: serverTimestamp()
  }));
  await assertSucceeds((await import("firebase/firestore")).setDoc(privateRef, {
    uid: "rank-owner", profileId: "owner", aliasKey, ownerToken: token,
    updatedAt: serverTimestamp()
  }));
  await assertSucceeds((await import("firebase/firestore")).setDoc(publicRef, {
    alias: "erick_test", aliasKey, createdAt: serverTimestamp()
  }));
  console.log("RANK_DIAGNOSTIC staged initial registration: PASS");
  await assertSucceeds((await import("firebase/firestore")).setDoc(privateRef, {
    uid: "rank-owner", profileId: "owner", aliasKey, ownerToken: token,
    updatedAt: serverTimestamp()
  }));
  console.log("RANK_DIAGNOSTIC owner can refresh existing private claim: PASS");

  const publicSnapshot = await assertSucceeds(getDoc(doc(stranger, "rankAliases/" + aliasKey)));
  assert.equal(publicSnapshot.data().alias, "erick_test");
  assert.equal("ownerToken" in publicSnapshot.data(), false);
  assert.equal("profileId" in publicSnapshot.data(), false);

  await assertSucceeds(getDoc(doc(owner, "rankAliases/" + aliasKey + "/privateOwners/owner")));
  await assertFails(getDoc(doc(stranger, "rankAliases/" + aliasKey + "/privateOwners/owner")));
  await assertFails(getDoc(doc(anonymous, "rankAliases/" + aliasKey)));

  // Knowing the public alias and its former ownership token must not let
  // another active member manufacture a private ownership record.
  const takeover = writeBatch(stranger);
  takeover.set(doc(stranger, "users/rank-stranger/rankProfiles/owner"), {
    alias: "erick_test", aliasKey, ownerToken: token, profileId: "owner",
    updatedAt: serverTimestamp()
  });
  takeover.set(doc(stranger, "rankAliases/" + aliasKey + "/privateOwners/owner"), {
    uid: "rank-stranger", profileId: "owner", aliasKey, ownerToken: token,
    updatedAt: serverTimestamp()
  });
  await assertFails(takeover.commit());

  // Existing RANK users have legacy public documents containing the
  // ownership token. The owner must be able to migrate that document without
  // losing the alias or allowing another account to claim it.
  const legacyKey = "legacy_rank";
  const legacyToken = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const { setDoc } = await import("firebase/firestore");
    await setDoc(doc(db, "rankAliases/" + legacyKey), {
      alias: "legacy_rank", aliasKey: legacyKey, ownerToken: legacyToken,
      profileId: "legacy-owner", createdAt: new Date()
    });
    await setDoc(doc(db, "users/rank-owner/rankProfiles/legacy-owner"), {
      alias: "legacy_rank", aliasKey: legacyKey, ownerToken: legacyToken,
      profileId: "legacy-owner", updatedAt: new Date()
    });
  });
  // A legacy public token is already exposed, so it cannot safely prove
  // ownership. A different active member copying it must not claim the alias.
  const legacyTakeover = writeBatch(stranger);
  legacyTakeover.set(doc(stranger, "users/rank-stranger/rankProfiles/legacy-owner"), {
    alias: "legacy_rank", aliasKey: legacyKey, ownerToken: legacyToken,
    profileId: "legacy-owner", updatedAt: serverTimestamp()
  });
  legacyTakeover.set(doc(stranger, "rankAliases/" + legacyKey + "/privateOwners/owner"), {
    uid: "rank-stranger", profileId: "legacy-owner", aliasKey: legacyKey,
    ownerToken: legacyToken, updatedAt: serverTimestamp()
  });
  await assertFails(legacyTakeover.commit());
  console.log("RANK_DIAGNOSTIC legacy token takeover rejected: PASS");

  const legacyOwner = writeBatch(owner);
  legacyOwner.update(doc(owner, "users/rank-owner/rankProfiles/legacy-owner"), {
    alias: "legacy_rank", aliasKey: legacyKey, ownerToken: legacyToken,
    profileId: "legacy-owner", updatedAt: serverTimestamp()
  });
  legacyOwner.set(doc(owner, "rankAliases/" + legacyKey + "/privateOwners/owner"), {
    uid: "rank-owner", profileId: "legacy-owner", aliasKey: legacyKey,
    ownerToken: legacyToken, updatedAt: serverTimestamp()
  });
  await assertFails(legacyOwner.commit());
  console.log("RANK_DIAGNOSTIC legacy migration fails closed: PASS");

  const legacyTamper = writeBatch(stranger);
  legacyTamper.update(doc(stranger, "rankAliases/" + legacyKey), { alias: "hijacked" });
  await assertFails(legacyTamper.commit());
  console.log("RANK_DIAGNOSTIC legacy cleanup cannot alter public alias: PASS");

  const legacyPublic = writeBatch(owner);
  legacyPublic.update(doc(owner, "rankAliases/" + legacyKey), {
    ownerToken: deleteField(), profileId: deleteField()
  });
  await assertSucceeds(legacyPublic.commit());
  console.log("RANK_DIAGNOSTIC legacy public credential cleanup: PASS");
  const migratedLegacy = await assertSucceeds(getDoc(doc(stranger, "rankAliases/" + legacyKey)));
  assert.equal("ownerToken" in migratedLegacy.data(), false);
  assert.equal("profileId" in migratedLegacy.data(), false);
  assert.equal(migratedLegacy.data().alias, "legacy_rank");
  await assertFails(getDoc(doc(stranger, "rankAliases/" + legacyKey + "/privateOwners/owner")));

  // Register the replacement first, then retire the old reservation in a
  // second batch. The old alias remains safely reserved if cleanup is retried.
  const nextKey = "erick_next";
  // Legacy migration uses a separate profile; the original profile keeps its token.
  const nextToken = token;
  await assertSucceeds((await import("firebase/firestore")).setDoc(identityRef, {
    alias: "erick_next", aliasKey: nextKey, ownerToken: nextToken,
    profileId: "owner", updatedAt: serverTimestamp()
  }));
  console.log("RANK_DIAGNOSTIC rename profile identity: PASS");
  const rename = writeBatch(owner);
  rename.set(doc(owner, "rankAliases/" + nextKey + "/privateOwners/owner"), {
    uid: "rank-owner", profileId: "owner", aliasKey: nextKey, ownerToken: nextToken,
    updatedAt: serverTimestamp()
  });
  rename.set(doc(owner, "rankAliases/" + nextKey), {
    alias: "erick_next", aliasKey: nextKey, createdAt: serverTimestamp()
  });
  try { await assertSucceeds(rename.commit()); console.log("RANK_DIAGNOSTIC rename registration: PASS"); } catch (error) { console.error("RANK_DIAGNOSTIC rename registration failed:", error?.message || error); throw error; }
  try {
    await assertSucceeds((await import("firebase/firestore")).deleteDoc(publicRef));
    console.log("RANK_DIAGNOSTIC old public alias deletion: PASS");
  } catch (error) { console.error("RANK_DIAGNOSTIC old public alias deletion failed:", error?.message || error); throw error; }
  try {
    await assertSucceeds((await import("firebase/firestore")).deleteDoc(privateRef));
    console.log("RANK_DIAGNOSTIC old private owner deletion: PASS");
  } catch (error) { console.error("RANK_DIAGNOSTIC old private owner deletion failed:", error?.message || error); throw error; }
  const retiredAlias = await assertSucceeds(getDoc(doc(stranger, "rankAliases/" + aliasKey)));
  assert.equal(retiredAlias.exists(), false);
  await assertSucceeds(getDoc(doc(stranger, "rankAliases/" + nextKey)));

  console.log("NIÚMI RANK private alias ownership rules: PASS");
} finally {
  await env.cleanup();
}
