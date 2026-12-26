import assert from "node:assert/strict";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";

const profileId="owner";
const opId="mutation:12345678-1234-4234-8234-123456789abc";
const packet={ciphertext:"opaque"};
const operation={opId,profileId,entity:"record",action:"upsert",id:"remote-record",
  clock:{device_owner_0001:1},payload:{id:"owner::remote-record",logicalId:"remote-record",
    profileId:"owner",familyEncrypted:true,kind:"family-encrypted-v1",
    data:{__niumiFamilyEncryptedV1:{ciphertext:"inner"}}}};
let cursor=null, accepted=null, applied=null;
const adapter={
  async get(dataset,id){assert.equal(dataset,"cursors");assert.equal(id,"familyVaultInboxCursor:owner");return {value:cursor};},
  async acceptInboxPage(rows,next,expected){assert.equal(expected,cursor);accepted={rows,next};cursor=next;return {accepted:rows.length,retained:0,cursor:next,atomic:true};},
  async list(dataset){assert.equal(dataset,"inbox");return accepted?.rows||[];},
  async applyAuthenticatedInboxOperation(args){applied=args;return {status:"applied",atomic:true};}
};
const runtime=Object.create(FamilyVaultRuntime.prototype);
Object.assign(runtime,{state:"ready",sessionGeneration:7,activeProfileId:profileId,
  authenticatedInboxOps:new Map(),
  async createOwnerScopedEncryptedAdapter(){return adapter;}});
const inbox=await runtime.getOwnerScopedInboxAdapter({authenticatedUid:"owner-runtime-test"});
assert.equal(await inbox.getInboxCursor(profileId),null);
const remote={opId:"outbox:"+"a".repeat(64),profileId,kind:"family-outbox-v1",
  familyEncrypted:true,packet,createdAt:"2026-12-26T00:00:00.000Z"};
assert.deepEqual(await inbox.acceptInboxAndCursor(profileId,[remote],"cursor-1",null),
  {accepted:1,retained:0,cursor:"cursor-1",atomic:true});
assert.deepEqual(await inbox.listInbox(profileId),[remote]);
assert.deepEqual(await inbox.listPendingInbox(profileId),[remote]);
runtime.authenticatedInboxOps.set(profileId+"::"+opId,{
  fingerprint:JSON.stringify(packet),operation,sessionGeneration:7
});
const result=await inbox.commitInboxMutation(profileId,{
  puts:[{kind:"records",item:operation.payload}],deletes:[],opId,status:"applied"
});
assert.deepEqual(result,{status:"applied",atomic:true});
assert.equal(applied.opId,opId);
assert.equal(applied.causalId,"record:remote-record");
assert.equal(applied.puts[0].dataset,"records");
assert.equal(applied.puts[0].logicalId,"remote-record");
await assert.rejects(()=>inbox.listInbox("another-profile"),/otro perfil/);
runtime.sessionGeneration++;
await assert.rejects(()=>inbox.getInboxCursor(profileId),/La sesión cambió/);

const childRuntime=Object.create(FamilyVaultRuntime.prototype);
Object.assign(childRuntime,{state:"ready",sessionGeneration:3,activeProfileId:"child",
  authenticatedInboxOps:new Map(),
  async createOwnerScopedEncryptedAdapter(){return {
    async get(){return {value:"child-cursor"};},
    async acceptInboxPage(){return {accepted:0,retained:0,cursor:"child-cursor",atomic:true};},
    async list(){return [{opId:"child-op",profileId:"child"}];},
    async applyAuthenticatedInboxOperation(){return {status:"applied",atomic:true};}
  };}});
const childInbox=await childRuntime.getOwnerScopedInboxAdapter({authenticatedUid:"owner-runtime-test"});
assert.equal(await childInbox.getInboxCursor("child"),"child-cursor");
assert.deepEqual(await childInbox.listPendingInbox("child"),[{opId:"child-op",profileId:"child"}]);
await assert.rejects(()=>childInbox.listInbox("owner"),/otro perfil/);
console.log("family-vault-owner-inbox-runtime: ok");
