import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;

import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey } from "../family-profile-crypto.mjs";
import { createFamilyVaultOwnerGrantIssuer } from "../family-vault-owner-grant-issuer.mjs";

const ownerUid="issuer-owner";
const recipientUid="issuer-recipient";
const profileId="shared-profile";
const inviteId="exact-accepted-invite";
const keyId="recipient-device-issuer-01";
const ownerVault=await createVault("owner grant issuer test vault");
const profile=await createFamilyProfileDataKey(profileId,ownerVault.key);
const runtime={
  state:"ready",activeProfileId:profileId,sessionGeneration:7,familyVaultKey:ownerVault.key,
  keyring:{
    getKey(id){assert.equal(id,profileId);return profile.key;},
    getDescriptor(id){assert.equal(id,profileId);return profile.descriptor;}
  }
};
const recipientPair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);
const recipientPublicKey=await crypto.subtle.exportKey("jwk",recipientPair.publicKey);
const calls=[];
const adapter={
  async getActiveRecipientMembership(input){calls.push(["membership",input]);return {ownerUid,recipientUid,inviteId,status:"active",role:"member"};},
  async getCurrentEpoch(input){calls.push(["epoch",input]);return {ownerUid,profileId,epoch:9,keyVersion:3};},
  async getPublicKey(input){calls.push(["public",input]);return {recipientUid,keyId,algorithm:"ECDH-P256",version:1,publicKey:recipientPublicKey};},
  async createGrant(input){calls.push(["grant",input]);return {ownerUid,recipientUid,profileId,epoch:input.epoch,keyVersion:input.keyVersion,status:"active"};}
};
let identityChecks=0;
const issuer=createFamilyVaultOwnerGrantIssuer({
  runtime,ownerAdapter:adapter,ownerUid,
  assertOwnerIdentity:async uid=>{assert.equal(uid,ownerUid);identityChecks++;}
});
const result=await issuer.issue({recipientUid,profileId,inviteId,keyId});
assert.equal(result.status,"active");
assert.equal(result.epoch,9);
assert.equal(result.keyVersion,3);
assert.equal(identityChecks,1);
assert.deepEqual(calls[0],["membership",{ownerUid,recipientUid,inviteId}]);
assert.deepEqual(calls[1],["epoch",{ownerUid,profileId}]);
assert.equal(calls[3][1].epoch,9);
assert.equal(calls[3][1].keyVersion,3);
assert.equal(calls[3][1].inviteId,inviteId);
assert.equal(calls[3][1].keyId,keyId);

const noIdentity=createFamilyVaultOwnerGrantIssuer({
  runtime,ownerAdapter:adapter,ownerUid,
  assertOwnerIdentity:async()=>{throw new Error("owner identity rejected");}
});
await assert.rejects(()=>noIdentity.issue({recipientUid,profileId,inviteId,keyId}),/owner identity rejected/);
const stale=createFamilyVaultOwnerGrantIssuer({
  runtime,ownerAdapter:{...adapter,async getCurrentEpoch(){runtime.sessionGeneration++;return {ownerUid,profileId,epoch:9,keyVersion:3};}},
  ownerUid,assertOwnerIdentity:async()=>{}
});
runtime.sessionGeneration=11;
await assert.rejects(()=>stale.issue({recipientUid,profileId,inviteId,keyId}),/sesión cambió/);
console.log("NIÚMI Family Vault owner grant issuer: owner assertion, live epoch, exact invite and session binding PASS");
