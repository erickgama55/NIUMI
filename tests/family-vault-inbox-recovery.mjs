import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyAccessWithOwner } from "../family-profile-keyring.mjs";
import { encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan, createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";
import { applyFamilyVaultInbox } from "../family-vault-inbox-apply.mjs";
import { familyVaultClockKey } from "../family-vault-vector-clock-store.mjs";

// Recovery after an interruption in the middle of an authenticated inbox
// batch: the app/phone dies (or IndexedDB fails) after the first operation
// has committed but before the rest. After locking/closing the runtime, a
// fresh runtime instance over the reopened database must retry only the
// still-pending operations: the first one must not be applied twice, the
// remaining ones must apply, and the causal frontier must stay intact.

class Request {}
class FakeDB {
  constructor(source) {
    this.stores = source ? new Map([...source.stores].map(([name, rows]) => [name,new Map(rows)])) : new Map();
    for (const name of ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox",
      "profileVaultInbox","profileVaultClocks","familyRestoreVaultRecords",
      "familyRestoreVaultPreferences","familyRestoreVaultOutbox","vaultMeta"]) {
      if (!this.stores.has(name)) this.stores.set(name,new Map());
    }
    this.objectStoreNames = {contains:name=>this.stores.has(name)};
  }
  transaction(names) {
    const list=Array.isArray(names)?names:[names];
    const working=new Map(list.map(name=>[name,new Map(this.stores.get(name))]));
    let pending=0,scheduled=false,settled=false,aborted=false;
    const tx={error:null,oncomplete:null,onabort:null,onerror:null,abort:()=>{
      if(settled||aborted)return;aborted=true;settled=true;tx.onabort?.();
    }};
    const complete=()=>{
      if(pending||scheduled||settled||aborted)return;
      scheduled=true;
      queueMicrotask(()=>{
        if(pending||settled||aborted){scheduled=false;return;}
        for(const name of list)this.stores.set(name,working.get(name));
        settled=true;tx.oncomplete?.();
      });
    };
    tx.objectStore=name=>{
      if(!list.includes(name))throw new Error("store not in transaction");
      const map=working.get(name);
      const request=work=>{
        const req=new Request();pending++;scheduled=false;
        queueMicrotask(()=>{
          try{if(aborted)throw new Error("aborted");req.result=work();req.onsuccess?.();}
          catch(error){req.error=error;tx.error=error;req.onerror?.();tx.onerror?.();}
          pending--;complete();
        });
        return req;
      };
      const write=work=>{
        pending++;scheduled=false;
        queueMicrotask(()=>{
          try{if(aborted)throw new Error("aborted");work();}
          catch(error){tx.error=error;tx.abort();}
          pending--;complete();
        });
      };
      return {get:key=>request(()=>map.get(key)),getAll:()=>request(()=>[...map.values()]),
        put:value=>write(()=>map.set(value.id??value.key,value)),
        delete:key=>write(()=>map.delete(key)),clear:()=>write(()=>map.clear())};
    };
    return tx;
  }
}

const family=await createVault("inbox-recovery-family-test-passphrase");
const {state,keyring}=await createFamilyAccessWithOwner("135790",family.key);
keyring.lock();
const db=new FakeDB();
const {adapter,metaAdapter}=createIndexedDbFamilyVaultCutoverAdapter(db);
const storeNames={vaultRecords:"records",vaultPreferences:"preferences",vaultOutbox:"outbox"};
const repositoryAdapter={
  get:(store,id)=>adapter.get(storeNames[store],id),
  getAll:store=>adapter.getAll(storeNames[store]),
  put:(store,row)=>adapter.put(storeNames[store],row),
  delete:(store,id)=>adapter.delete(storeNames[store],id),
  clear:store=>adapter.clear(storeNames[store])
};
const repository=new EncryptedVaultRepository({adapter:repositoryAdapter,key:family.key});
const plan={format:"NIUMI-PROFILE-VAULT-REPOSITORY-V1",sourceFingerprint:"inbox-recovery-test-fingerprint",
  profileIds:["owner"],counts:{records:0,preferences:1,outbox:0},records:[],
  preferences:[{key:"_familyAccessState",value:state,updatedAt:"2026-12-24T12:00:00.000Z"}],
  outbox:[],writesNothing:true,activatesNothing:true};
await persistFamilyVaultCutoverPlan({plan,repository,metaAdapter,batchSize:10});
const runtime=new FamilyVaultRuntime({db,deviceId:"device-test-A0001"});
await runtime.activate({familyVaultKey:family.key,authorizationPin:"135790",masterPin:"135790",
  profileId:"owner",pin:"135790"});

// Three authenticated remote operations from a peer device. The mutation IDs
// are fixed so their physical inbox IDs sort in causal order (pending rows
// are listed by inbox ID): step 1 and step 2 edit the same record with a
// dominating clock, step 3 creates another record.
async function remoteRecordOperation({mutationId,record,clockCount}) {
  const inboxOpId="outbox:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode("niumi-profile-outbox/v1/owner/"+mutationId))),
    byte=>byte.toString(16).padStart(2,"0")).join("");
  const profileKey=runtime.keyring.getKey("owner");
  const recordPacket=await encryptFamilyProfileValue("owner","records",record.id,record,profileKey);
  const stored={id:"owner::"+encodeURIComponent(record.id),logicalId:record.id,
    kind:"family-encrypted-v1",profileId:"owner",familyEncrypted:true,
    data:{__niumiFamilyEncryptedV1:recordPacket},
    createdAt:"2026-12-24T12:00:00.000Z",updatedAt:"2026-12-24T12:00:00.000Z",
    source:"profile-encrypted"};
  const operation={opId:mutationId,entity:"record",action:"upsert",id:record.id,
    profileId:"owner",payload:stored,deviceId:"device-peer-0001",
    clock:{"device-peer-0001":clockCount}};
  const packet=await encryptFamilyProfileValue("owner","outbox",inboxOpId,operation,profileKey);
  return {mutationId,inboxOpId,
    row:{opId:inboxOpId,profileId:"owner",kind:"family-outbox-v1",
      familyEncrypted:true,packet}};
}

const first=await remoteRecordOperation({
  mutationId:"mutation:00000011-1111-4111-8111-000000000011",
  record:{id:"recovery-shared-record",profileId:"owner",kind:"nutrition",data:{step:1}},
  clockCount:1});
const second=await remoteRecordOperation({
  mutationId:"mutation:0000000f-1111-4111-8111-00000000000f",
  record:{id:"recovery-shared-record",profileId:"owner",kind:"nutrition",data:{step:2}},
  clockCount:2});
const third=await remoteRecordOperation({
  mutationId:"mutation:0000006e-1111-4111-8111-00000000006e",
  record:{id:"recovery-other-record",profileId:"owner",kind:"nutrition",data:{step:3}},
  clockCount:3});
const batch=[first,second,third];
assert.deepEqual(batch.map(item=>item.inboxOpId),
  [...batch.map(item=>item.inboxOpId)].sort(),
  "Fixed mutation IDs must keep the pending batch in causal order.");

const inbox=runtime.getInboxAdapter();
await inbox.acceptInboxAndCursor("owner",batch.map(item=>item.row),
  "recovery-cursor-1",await inbox.getInboxCursor("owner"));
assert.deepEqual((await inbox.listPendingInbox("owner",10)).map(row=>row.opId),
  batch.map(item=>item.inboxOpId),
  "All three authenticated operations must start pending, in order.");

// Interrupt the batch after the first operation has committed: the second
// commit fails before writing anything, as when the app closes, the phone
// restarts, or IndexedDB rejects the transaction at that boundary.
let commitCalls=0;
const committed=[];
const interruptingRuntime={
  get state(){return runtime.state;},
  get activeProfileId(){return runtime.activeProfileId;},
  authenticateInboxRows:rows=>runtime.authenticateInboxRows(rows),
  getInboxAdapter(){
    const real=runtime.getInboxAdapter();
    return {...real,
      async commitInboxMutation(profileId,mutation){
        commitCalls++;
        if(commitCalls===2)throw new Error("injected interruption after first inbox commit");
        const result=await real.commitInboxMutation(profileId,mutation);
        committed.push(mutation.opId);
        return result;
      }};
  }
};
await assert.rejects(()=>applyFamilyVaultInbox({runtime:interruptingRuntime}),
  /injected interruption after first inbox commit/);
assert.equal(commitCalls,2,"The batch must stop at the interrupted second operation.");
assert.deepEqual(committed,[first.inboxOpId],
  "Exactly the first operation may be committed before the interruption.");

const inboxRow=(database,item)=>database.stores.get("profileVaultInbox")
  .get("owner::"+item.inboxOpId);
assert.equal(inboxRow(db,first).status,"applied",
  "The first operation must be terminal after its atomic commit.");
assert.ok(!inboxRow(db,second).status||inboxRow(db,second).status==="pending",
  "The interrupted second operation must remain pending, not terminal.");
assert.ok(!inboxRow(db,third).status||inboxRow(db,third).status==="pending",
  "The unreached third operation must remain pending, not terminal.");
const firstProcessedAt=inboxRow(db,first).processedAt;
assert.equal(typeof firstProcessedAt,"string");
assert.deepEqual((await runtime.getStorage().getRecord("recovery-shared-record")).data,
  {step:1},"Only the first operation's value may be visible after the interruption.");
assert.equal(await runtime.getStorage().getRecord("recovery-other-record"),undefined,
  "The third operation must not have been applied before the interruption.");

const sharedClockKey=await familyVaultClockKey("owner","record:recovery-shared-record");
const otherClockKey=await familyVaultClockKey("owner","record:recovery-other-record");
const frontierBeforeClose=db.stores.get("profileVaultClocks").get(sharedClockKey);
assert.equal(frontierBeforeClose.frontier.length,1,
  "The causal frontier must hold exactly the first committed branch.");
assert.equal(frontierBeforeClose.frontier[0].opId,first.mutationId);
assert.deepEqual(frontierBeforeClose.clock,{"device-peer-0001":1});

// Lock and close the runtime, then recover the vault with a brand-new
// runtime instance over the reopened database, as after an app restart.
runtime.lock();
assert.equal(runtime.state,"locked");
await assert.rejects(()=>applyFamilyVaultInbox({runtime}),/Desbloquea/,
  "A locked runtime must not apply the inbox.");

const reopenedDb=new FakeDB(db);
const recovered=new FamilyVaultRuntime({db:reopenedDb,deviceId:"device-test-A0001"});
await recovered.unlockProfile({familyVaultKey:family.key,profileId:"owner",pin:"135790"});
assert.equal(recovered.state,"ready");
assert.deepEqual((await recovered.getInboxAdapter().listPendingInbox("owner",10))
  .map(row=>row.opId),[second.inboxOpId,third.inboxOpId],
  "After restart only the uncommitted operations may be pending.");
assert.deepEqual((await recovered.getStorage().getRecord("recovery-shared-record")).data,
  {step:1},"The first operation's value must survive the restart exactly once.");
const frontierAfterRestart=reopenedDb.stores.get("profileVaultClocks").get(sharedClockKey);
assert.equal(frontierAfterRestart.frontier.length,1,
  "The causal frontier must survive the restart intact.");
assert.equal(frontierAfterRestart.frontier[0].opId,first.mutationId);
assert.deepEqual(frontierAfterRestart.clock,{"device-peer-0001":1});

// Retry the batch: only the two pending operations are authenticated and
// applied; the first one is not duplicated.
const retried=await applyFamilyVaultInbox({runtime:recovered});
assert.deepEqual(
  {authenticated:retried.authenticated,applied:retried.applied,
   ignored:retried.ignored,conflicts:retried.conflicts,processed:retried.processed},
  {authenticated:2,applied:2,ignored:0,conflicts:0,processed:2},
  "Retry after restart must apply exactly the two remaining operations.");
assert.deepEqual((await recovered.getStorage().getRecord("recovery-shared-record")).data,
  {step:2},"The dominating second operation must win after recovery.");
assert.deepEqual((await recovered.getStorage().getRecord("recovery-other-record")).data,
  {step:3},"The third operation must be applied after recovery.");
for(const item of batch)assert.equal(inboxRow(reopenedDb,item).status,"applied",
  "Every operation must end in the applied terminal state.");
assert.equal(inboxRow(reopenedDb,first).processedAt,firstProcessedAt,
  "The first operation must not be re-committed or duplicated by the retry.");

const sharedFrontier=reopenedDb.stores.get("profileVaultClocks").get(sharedClockKey);
assert.equal(sharedFrontier.frontier.length,1,
  "The shared record's frontier must converge to the dominating branch.");
assert.equal(sharedFrontier.frontier[0].opId,second.mutationId);
assert.deepEqual(sharedFrontier.frontier[0].clock,{"device-peer-0001":2});
assert.deepEqual(sharedFrontier.clock,{"device-peer-0001":2});
assert.equal(sharedFrontier.lastApplied.opId,second.mutationId);
const otherFrontier=reopenedDb.stores.get("profileVaultClocks").get(otherClockKey);
assert.equal(otherFrontier.frontier.length,1);
assert.equal(otherFrontier.frontier[0].opId,third.mutationId);
assert.deepEqual(otherFrontier.clock,{"device-peer-0001":3});

// A further retry is a no-op, and even re-delivery of the whole original
// batch (same immutable envelopes) preserves terminal state instead of
// resurrecting or duplicating operations.
assert.equal((await applyFamilyVaultInbox({runtime:recovered})).processed,0,
  "A completed batch must not be replayed.");
const recoveredInbox=recovered.getInboxAdapter();
await recoveredInbox.acceptInboxAndCursor("owner",batch.map(item=>item.row),
  "recovery-cursor-2",await recoveredInbox.getInboxCursor("owner"));
assert.equal((await applyFamilyVaultInbox({runtime:recovered})).processed,0,
  "Re-delivered terminal operations must not be applied again.");
assert.equal(inboxRow(reopenedDb,first).processedAt,firstProcessedAt,
  "Re-delivery must preserve the first operation's terminal state.");
assert.deepEqual((await recovered.getStorage().getRecord("recovery-shared-record")).data,
  {step:2},"Re-delivery must not roll the record back to the first operation.");

recovered.lock();
console.log("NIÚMI family vault inbox interruption recovery: PASS");
