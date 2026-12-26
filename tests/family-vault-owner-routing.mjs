import assert from "node:assert/strict";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";

const legacy={name:"legacy"},owner={name:"owner"};
const runtime=Object.create(FamilyVaultRuntime.prototype);
Object.assign(runtime,{state:"ready",sessionGeneration:4,activeProfileId:"owner",storage:legacy,
  ownerScopedStorage:null,
  async createOwnerScopedEncryptedStorage(){return {
    async allRecords(){return [];},async allPreferences(){return [];},async allOutbox(){return [];}
  };}});
assert.equal(runtime.getStorage(),legacy,"legacy routing remains the default");
assert.deepEqual(await runtime.enableOwnerScopedRouting({authenticatedUid:"owner-runtime-test"}),
  {enabled:true,profileId:"owner",namespace:"familyOwnerVault"});
assert.equal(runtime.getStorage(),runtime.ownerScopedStorage);
assert.equal(runtime.getStorage().name,undefined);
assert.deepEqual(runtime.disableOwnerScopedRouting(),{enabled:false,profileId:"owner"});
assert.equal(runtime.getStorage(),legacy,"disabling the opt-in route restores the legacy facade");

const racing=Object.create(FamilyVaultRuntime.prototype);
Object.assign(racing,{state:"ready",sessionGeneration:9,activeProfileId:"child",storage:legacy,ownerScopedStorage:null,
  async createOwnerScopedEncryptedStorage(){return {
    async allRecords(){racing.sessionGeneration++;return [];},
    async allPreferences(){return [];},async allOutbox(){return [];}
  };}});
await assert.rejects(()=>racing.enableOwnerScopedRouting({authenticatedUid:"owner-runtime-test"}),/La sesión cambió/);
assert.equal(racing.ownerScopedStorage,null,"a stale session cannot install owner-scoped routing");

const locked=Object.create(FamilyVaultRuntime.prototype);
Object.assign(locked,{state:"ready",sessionGeneration:1,activeProfileId:"owner",storage:legacy,
  ownerScopedStorage:owner,authenticatedInboxOps:new Map(),repository:null,keyring:null});
locked.lock();
assert.equal(locked.ownerScopedStorage,null,"locking must discard the owner-scoped facade");
assert.throws(()=>locked.getStorage(),/bloqueada/);
console.log("family-vault-owner-routing: ok");
