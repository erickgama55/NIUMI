import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import {
  createFamilyAccessWithOwner, addFamilyProfileWithDataKey,
  authenticateAndUnlockFamilyProfile, authenticateAdminAndUnlockAll,
  resetFamilyPinAsAdministrator, FamilyProfileKeyring,
  familyProfileDescriptorsFromState, ensureFamilyProfileDataKeys
} from "../family-profile-keyring.mjs";

const {key:familyVaultKey}=await createVault("long-primary-family-vault-passphrase");
let {state,keyring}=await createFamilyAccessWithOwner("135790",familyVaultKey);
assert.ok(state.ownerDataKey);
assert.ok(keyring.getKey("owner"));

state=await addFamilyProfileWithDataKey(state,{name:"Paty",pin:"246810"},keyring);
const paty=state.profiles[0];
assert.ok(paty.dataKey);
assert.deepEqual(Object.keys(familyProfileDescriptorsFromState(state)).sort(),["owner",paty.id].sort());
assert.throws(()=>keyring.getKey("owner"),/no está desbloqueada/);
assert.throws(()=>keyring.getKey(paty.id),/no está desbloqueada/);

let result=await authenticateAndUnlockFamilyProfile(state,paty.id,"000000",keyring);
assert.equal(result.authenticated,false);
state=result.state;
assert.throws(()=>keyring.getKey(paty.id),/no está desbloqueada/);

result=await authenticateAndUnlockFamilyProfile(state,paty.id,"246810",keyring);
assert.equal(result.authenticated,true);
assert.equal(result.activeProfileId,paty.id);
assert.ok(keyring.getKey(paty.id));
assert.throws(()=>keyring.getKey("owner"),/no está desbloqueada/);

const before=paty.dataKey;
const reset=await resetFamilyPinAsAdministrator(state,paty.id,"135790","112233");
assert.equal(reset.reset,true);
assert.deepEqual(reset.state.profiles[0].dataKey,before);

const admin=await authenticateAdminAndUnlockAll(reset.state,"135790",keyring);
assert.equal(admin.authenticated,true);
assert.equal(admin.activeProfileId,"admin");
assert.ok(keyring.getKey("owner"));
assert.ok(keyring.getKey(paty.id));

keyring.lock();
assert.throws(()=>keyring.getKey(paty.id),/no está desbloqueada/);
const reloadedKeyring=new FamilyProfileKeyring({
  familyVaultKey,
  descriptors:familyProfileDescriptorsFromState(reset.state)
});
await reloadedKeyring.unlockProfile(paty.id);
assert.ok(reloadedKeyring.getKey(paty.id));

// Upgrade an older family state that has PIN verifiers but no per-profile
// descriptors. The upgrade must preserve the credentials and generate keys
// that can be reopened after a fresh application session.
const legacyState={
  ...reset.state,
  ownerDataKey:undefined,
  profiles:reset.state.profiles.map(({dataKey,...profile})=>profile)
};
const upgradeKeyring=new FamilyProfileKeyring({familyVaultKey});
const upgraded=await ensureFamilyProfileDataKeys(legacyState,upgradeKeyring);
assert.ok(upgraded.ownerDataKey);
assert.ok(upgraded.profiles[0].dataKey);
assert.deepEqual(upgraded.profiles[0].pin,legacyState.profiles[0].pin);
assert.throws(()=>upgradeKeyring.getKey("owner"),/no está desbloqueada/);
const upgradedSession=new FamilyProfileKeyring({
  familyVaultKey,
  descriptors:familyProfileDescriptorsFromState(upgraded)
});
await upgradedSession.unlockProfile(paty.id);
assert.ok(upgradedSession.getKey(paty.id));
console.log("NIÚMI family profile keyring and PIN-gated unlock: PASS");
