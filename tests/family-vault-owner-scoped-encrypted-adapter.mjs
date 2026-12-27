import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
globalThis.crypto ||= webcrypto;
import {createVault} from "../vault-crypto.mjs";
import {createFamilyProfileDataKey} from "../family-profile-crypto.mjs";
import {decryptFamilySharedProfileValue} from "../family-vault-shared-profile-namespace.mjs";
import {createFamilyOwnerScopedEncryptedAdapter,prepareFamilyOwnerScopedRestore} from "../family-vault-owner-scoped-encrypted-adapter.mjs";

const ownerUid="owner-runtime-test";
const vault=await createVault("owner adapter integration test");
const ownerKey=(await createFamilyProfileDataKey("owner",vault.key)).key;
const childKey=(await createFamilyProfileDataKey("child",vault.key)).key;
let active="owner";
const stores=Object.fromEntries(["records","preferences","outbox","inbox","clocks","cursors","tombstones"].map(name=>[name,new Map()]));
const repository={
  ownerUid,
  async getAll(name){return [...stores[name].values()];},
  async get(name,id){return stores[name].get(id);},
  async applyBatch({puts=[],deletes=[],expects=[]}={}){
    for(const {dataset,id,expected} of expects){
      const current=stores[dataset].get(id)??null;
      try { assert.deepEqual(current,expected,"CAS expected row must match inside the repository transaction"); } catch { throw new Error("Conflicto owner-scoped: la fila cambió dentro de la transacción."); }
    }
    for(const {dataset,row} of puts)stores[dataset].set(row.id,structuredClone(row));
    for(const {dataset,id} of deletes)stores[dataset].delete(id);
  },
  async snapshot(){
    const datasets=Object.fromEntries(Object.entries(stores).map(([name,map])=>[name,[...map.values()]]));
    return {ownerUid,profileIds:["owner","child"],counts:Object.fromEntries(Object.entries(datasets).map(([name,rows])=>[name,rows.length])),datasets};
  }
};
const resolve=id=>id==="owner"?ownerKey:id==="child"?childKey:null;
const adapter=createFamilyOwnerScopedEncryptedAdapter({repository,ownerUid,resolveProfileKey:resolve,activeProfileId:()=>active});

await adapter.put("clocks","clock-cas",{profileId:"owner",clock:{"device-123":1}});
const firstClock=await adapter.get("clocks","clock-cas");
assert.equal(await adapter.compareAndSwap("clocks","clock-cas",firstClock,
  {profileId:"owner",clock:{"device-123":2}}),true);
assert.equal(await adapter.compareAndSwap("clocks","clock-cas",firstClock,
  {profileId:"owner",clock:{"device-123":3}}),false,"stale causal state must not overwrite a newer frontier");
const pageRow={opId:"outbox:"+ "a".repeat(64),profileId:"owner",kind:"family-outbox-v1",familyEncrypted:true,packet:{marker:true,packet:{ciphertext:"opaque"}},createdAt:"2026-12-26T00:00:00.000Z"};
assert.deepEqual(await adapter.acceptInboxPage([pageRow],"page-1",null),{accepted:1,retained:0,cursor:"page-1",atomic:true});
assert.deepEqual(await adapter.acceptInboxPage([pageRow],"page-2","page-1"),{accepted:0,retained:1,cursor:"page-2",atomic:true});
await assert.rejects(()=>adapter.acceptInboxPage([],"page-3","page-1"),/Cursor de inbox obsoleto/);
const authenticatedOperation={opId:pageRow.opId,id:"inbox-applied",entity:"record",action:"upsert",clock:{"device-123":1}};
const inboxPuts=[{dataset:"records",logicalId:"inbox-applied",value:{id:"inbox-applied",profileId:"owner",data:{fromInbox:true}}}];
const inboxDecision=await adapter.applyAuthenticatedInboxOperation({
  opId:pageRow.opId,packetFingerprint:JSON.stringify(pageRow.packet),operation:authenticatedOperation,
  puts:inboxPuts,causalId:"record:inbox-applied"
});
assert.equal(inboxDecision.status,"applied");
assert.equal(inboxDecision.atomic,true);
assert.deepEqual(await adapter.get("records","inbox-applied"),{id:"inbox-applied",profileId:"owner",data:{fromInbox:true}});
assert.equal((await adapter.get("inbox",pageRow.opId)).status,"applied");
assert.deepEqual(await adapter.applyAuthenticatedInboxOperation({
  opId:pageRow.opId,packetFingerprint:JSON.stringify(pageRow.packet),operation:authenticatedOperation,
  puts:inboxPuts,causalId:"record:inbox-applied"
}),{status:"applied",idempotent:true});

// The adapter, not the caller, derives ignored/conflict from the persisted frontier.
const makeInboxRow=n=>({opId:"outbox:"+String(n).padStart(64,"0"),profileId:"owner",kind:"family-outbox-v1",familyEncrypted:true,packet:{marker:true,packet:{ciphertext:"opaque-"+n}},createdAt:"2026-12-26T00:00:00.000Z"});
const ignoredRow=makeInboxRow(2);
await adapter.acceptInboxPage([ignoredRow],"page-ignored","page-2");
await adapter.put("clocks","record:ignored-target",{profileId:"owner",clock:{"device-123":5},
  frontier:[{opId:"outbox:"+ "b".repeat(64),entity:"record",action:"upsert",clock:{"device-123":5}}]});
const ignoredResult=await adapter.applyAuthenticatedInboxOperation({opId:ignoredRow.opId,
  packetFingerprint:JSON.stringify(ignoredRow.packet),
  operation:{opId:ignoredRow.opId,id:"ignored-target",entity:"record",action:"upsert",clock:{"device-123":4}},
  causalId:"record:ignored-target",puts:[{dataset:"records",logicalId:"ignored-target",value:{profileId:"owner",id:"ignored-target"}}]});
assert.equal(ignoredResult.status,"ignored");
assert.equal(await adapter.get("records","ignored-target"),undefined);
assert.equal((await adapter.get("inbox",ignoredRow.opId)).status,"ignored");
const conflictRow=makeInboxRow(3);
await adapter.acceptInboxPage([conflictRow],"page-conflict","page-ignored");
await adapter.put("clocks","record:conflict-target",{profileId:"owner",clock:{"device-123":5},
  frontier:[{opId:"outbox:"+ "c".repeat(64),entity:"record",action:"upsert",clock:{"device-123":5}}]});
const conflictResult=await adapter.applyAuthenticatedInboxOperation({opId:conflictRow.opId,
  packetFingerprint:JSON.stringify(conflictRow.packet),
  operation:{opId:conflictRow.opId,id:"conflict-target",entity:"record",action:"upsert",clock:{"device-456":1}},
  causalId:"record:conflict-target",puts:[{dataset:"records",logicalId:"conflict-target",value:{profileId:"owner",id:"conflict-target"}}]});
assert.equal(conflictResult.status,"conflict");
assert.equal(await adapter.get("records","conflict-target"),undefined);
assert.equal((await adapter.get("inbox",conflictRow.opId)).status,"conflict");
assert.equal((await adapter.get("clocks","record:conflict-target")).frontier.length,2);
const invalidRow=makeInboxRow(4);
await adapter.acceptInboxPage([invalidRow],"page-invalid","page-conflict");
await assert.rejects(()=>adapter.applyAuthenticatedInboxOperation({opId:invalidRow.opId,
  packetFingerprint:JSON.stringify(invalidRow.packet),
  operation:{opId:invalidRow.opId,id:"target-a",entity:"record",action:"upsert",clock:{"device-123":6}},
  causalId:"record:target-a",puts:[{dataset:"records",logicalId:"target-b",value:{profileId:"owner"}}]}),
  /no coincide/,"authenticated causal operation cannot authorize a different logical row");
const causalUpdate=await adapter.updateCausalState("clocks","clock-cas",value=>({...value,clock:{"device-123":value.clock["device-123"]+1}}));
assert.equal(causalUpdate.attempts,1);
assert.deepEqual((await adapter.get("clocks","clock-cas")).clock,{"device-123":3});
const reservedClock1 = await adapter.reserveMutationClock("record:clock-reserve", "device-123");
assert.deepEqual(reservedClock1, {"device-123":1});
const reservedClock2 = await adapter.reserveMutationClock("record:clock-reserve", "device-123", {"device-456":3});
assert.deepEqual(reservedClock2, {"device-123":2,"device-456":3},
  "owner-scoped reservations must merge observed history and increment atomically");
await assert.rejects(()=>adapter.reserveMutationClock("record:clock-reserve","bad",null),/dispositivo causal inválido/);
await adapter.put("records","r1",{id:"r1",kind:"note",profileId:"owner",data:{secret:"owner"}});
const physical=[...stores.records.values()][0];
assert.equal(physical.encrypted,true);
assert.equal(physical.familyEncrypted,true);
assert.equal(JSON.stringify(physical).includes('"secret":"owner"'),false);
assert.deepEqual(await adapter.get("records","r1"),{id:"r1",kind:"note",profileId:"owner",data:{secret:"owner"}});
const beforeAtomic=await adapter.get("records","r1");
await adapter.applyAtomic({expects:[{dataset:"records",logicalId:"r1",expectedValue:beforeAtomic}],puts:[
  {dataset:"records",logicalId:"r1",value:{...beforeAtomic,data:{secret:"atomic-update"}}}
]});
assert.equal((await adapter.get("records","r1")).data.secret,"atomic-update","logical precondition and write must commit atomically");
await assert.rejects(()=>adapter.applyAtomic({expects:[{dataset:"records",logicalId:"r1",expectedValue:beforeAtomic}],puts:[
  {dataset:"records",logicalId:"r1",value:{...beforeAtomic,data:{secret:"stale-write"}}}
]}),/Conflicto owner-scoped/,"stale logical preconditions must reject the whole batch");
active="child";
assert.equal(await adapter.get("records","r1"),undefined);
await adapter.put("records","r1",{id:"r1",kind:"note",profileId:"child",data:{secret:"child"}});
assert.equal((await adapter.list("records")).length,1);
active="owner";
await adapter.applyAtomic({puts:[
  {dataset:"outbox",logicalId:"op-owner-1",value:{opId:"op-owner-1",profileId:"owner",entity:"record",action:"upsert"}},
  {dataset:"clocks",logicalId:"clock-owner-1",value:{profileId:"owner",clock:{"device-123":1},frontier:[]}},
  {dataset:"cursors",logicalId:"cursor-owner",value:{profileId:"owner",value:"cursor-1"}}
]});
assert.deepEqual((await adapter.get("clocks","clock-owner-1")).clock,{"device-123":1});
await assert.rejects(()=>adapter.applyAtomic({puts:[{dataset:"records",logicalId:"foreign",profileId:"child",value:{}}]}),/otro perfil/);
const snap=await adapter.snapshot();
assert.equal(snap.datasets.records.length,3,"snapshot includes the inbox-applied record and both isolated profile records");
assert.equal(snap.datasets.clocks.length,6,"snapshot includes CAS, inbox applied, ignored, conflict, reserved vector, and atomic batch clocks");
const restore=await prepareFamilyOwnerScopedRestore({ownerUid,profileIds:["owner","child"],resolveProfileKey:resolve,
  datasets:{records:[{profileId:"owner",id:"restore-r",value:{id:"restore-r",kind:"note",profileId:"owner",data:{restored:true}}}],
    preferences:[],outbox:[],inbox:[],clocks:[],cursors:[],tombstones:[]}});
assert.equal(restore.status,"verified-not-activated");
assert.equal(restore.counts.records,1);
const restored=restore.datasets.records[0];
assert.deepEqual(await decryptFamilySharedProfileValue(ownerUid,"owner","records","restore-r",restored.envelope,ownerKey),
  {id:"restore-r",kind:"note",profileId:"owner",data:{restored:true}});

const sevenNames=["records","preferences","outbox","inbox","clocks","cursors","tombstones"];
const sevenInput=Object.fromEntries(sevenNames.map((name,index)=>[name,[{
  profileId:index%2?"child":"owner",id:"crypto-"+name,
  value:{profileId:index%2?"child":"owner",dataset:name,marker:"authenticated-"+name,index}
}]]));
const sevenRestore=await prepareFamilyOwnerScopedRestore({ownerUid,profileIds:["owner","child"],datasets:sevenInput,resolveProfileKey:resolve});
for(let index=0;index<sevenNames.length;index++){
  const dataset=sevenNames[index],row=sevenRestore.datasets[dataset][0];
  assert.equal(row.dataset,dataset);
  assert.equal(row.ownerUid,ownerUid);
  assert.equal(row.encrypted,true);
  assert.equal(row.familyEncrypted,true);
  const key=resolve(row.profileId);
  const plaintext=await decryptFamilySharedProfileValue(ownerUid,row.profileId,dataset,row.logicalId,row.envelope,key);
  assert.deepEqual(plaintext,sevenInput[dataset][0].value);
}
assert.deepEqual(sevenRestore.counts,Object.fromEntries(sevenNames.map(name=>[name,1])));

let releaseKey;
let keyRequested;
const waitingKey=new Promise(resolve=>{releaseKey=resolve;});
const requested=new Promise(resolve=>{keyRequested=resolve;});
const guarded=createFamilyOwnerScopedEncryptedAdapter({repository,ownerUid,
  resolveProfileKey:async id=>{if(id==="owner"){keyRequested();await waitingKey;}return resolve(id);},
  activeProfileId:()=>active});
active="owner";
const beforeRace=stores.records.size;
const racingWrite=guarded.put("records","must-not-cross-session",{id:"must-not-cross-session",kind:"note",profileId:"owner",data:{safe:true}});
await requested;
active="child";
releaseKey(ownerKey);
await assert.rejects(racingWrite,/La sesión cambió/);
assert.equal(stores.records.size,beforeRace,"profile switch during key resolution must not write into another session");
active="owner";


let releaseReadKey;
let readKeyRequested;
const waitingReadKey=new Promise(resolve=>{releaseReadKey=resolve;});
const requestedReadKey=new Promise(resolve=>{readKeyRequested=resolve;});
const guardedRead=createFamilyOwnerScopedEncryptedAdapter({repository,ownerUid,
  resolveProfileKey:async id=>{if(id==="owner"){readKeyRequested();await waitingReadKey;}return resolve(id);},
  activeProfileId:()=>active});
active="owner";
const racingRead=guardedRead.get("records","r1");
await requestedReadKey;
active="child";
releaseReadKey(ownerKey);
await assert.rejects(racingRead,/La sesión cambió/);
active="owner";

// Two concurrent read/merge/CAS updates must preserve both causal increments.
const concurrentStart=await adapter.get("clocks","clock-cas");
let releaseConcurrentRead;
let concurrentReads=0;
const bothRead=new Promise(resolve=>{releaseConcurrentRead=resolve;});
const concurrentAdapter=createFamilyOwnerScopedEncryptedAdapter({repository,ownerUid,resolveProfileKey:resolve,activeProfileId:()=>active});
const originalGet=repository.get.bind(repository);
let pauseNextTwoReads=true;
repository.get=async(dataset,id)=>{
  const value=await originalGet(dataset,id);
  if(pauseNextTwoReads&&dataset==="clocks"&&id===await (async()=>{
    // Resolve the physical key through the adapter's deterministic read path.
    const row=[...stores.clocks.values()].find(item=>item.logicalId==="clock-cas"&&item.profileId==="owner");
    return row?.id;
  })()){
    concurrentReads++;
    if(concurrentReads===2){pauseNextTwoReads=false;releaseConcurrentRead();}
    await bothRead;
  }
  return value;
};
const increment=()=>concurrentAdapter.updateCausalState("clocks","clock-cas",value=>({...value,clock:{"device-123":value.clock["device-123"]+1}}));
const concurrentResults=await Promise.all([increment(),increment()]);
repository.get=originalGet;
assert.ok(concurrentResults.every(result=>result.updated));
assert.deepEqual((await adapter.get("clocks","clock-cas")).clock,{"device-123":concurrentStart.clock["device-123"]+2},
  "concurrent causal updates must retry CAS and preserve both increments");

// Concurrent mutation-clock reservations must retry CAS without losing increments.
const reservationAdapter=createFamilyOwnerScopedEncryptedAdapter({repository,ownerUid,resolveProfileKey:resolve,activeProfileId:()=>active});
await reservationAdapter.reserveMutationClock("record:clock-reserve-concurrent","device-123");
const concurrentReservationRow=[...stores.clocks.values()].find(row=>row.logicalId==="vector:record:clock-reserve-concurrent"&&row.profileId==="owner");
assert.ok(concurrentReservationRow,"initial reservation must persist an owner-scoped vector row");
let releaseReservationReads;
let reservationReadCount=0;
let pauseReservationReads=true;
const bothReservationReads=new Promise(resolve=>{releaseReservationReads=resolve;});
repository.get=async(dataset,id)=>{
  const value=await originalGet(dataset,id);
  if(pauseReservationReads&&dataset==="clocks"&&id===concurrentReservationRow.id){
    reservationReadCount++;
    if(reservationReadCount===2){pauseReservationReads=false;releaseReservationReads();}
    await bothReservationReads;
  }
  return value;
};
const concurrentReservations=await Promise.all([
  reservationAdapter.reserveMutationClock("record:clock-reserve-concurrent","device-123"),
  reservationAdapter.reserveMutationClock("record:clock-reserve-concurrent","device-123")
]);
repository.get=originalGet;
assert.deepEqual(concurrentReservations.map(clock=>clock["device-123"]).sort((a,b)=>a-b),[2,3],
  "concurrent reservations must return distinct monotonic counters");
assert.deepEqual((await reservationAdapter.get("clocks","vector:record:clock-reserve-concurrent")).clock,{"device-123":3},
  "CAS retry must persist both concurrent reservations without losing an increment");

// A fresh process re-encrypts with randomized nonces, but the restore identity
// must remain bound to the stable portable source snapshot rather than ciphertext.
const portableRestore={
  records:[{profileId:"owner",id:"restore-record",value:{id:"restore-record",name:"Persisted source"}}],
  preferences:[],outbox:[],inbox:[],clocks:[],cursors:[],tombstones:[]
};
const restorePlanA=await prepareFamilyOwnerScopedRestore({
  ownerUid,profileIds:["owner"],datasets:portableRestore,resolveProfileKey:resolve
});
const restorePlanB=await prepareFamilyOwnerScopedRestore({
  ownerUid,profileIds:["owner"],datasets:structuredClone(portableRestore),resolveProfileKey:resolve
});
assert.equal(restorePlanA.sourceFingerprint,restorePlanB.sourceFingerprint,
  "restore source fingerprint must survive process restart and randomized re-encryption");
assert.notDeepEqual(restorePlanA.datasets.records[0].envelope,restorePlanB.datasets.records[0].envelope,
  "fresh restore plans should be independently encrypted");
const explicitFingerprint="d".repeat(64);
const explicitPlan=await prepareFamilyOwnerScopedRestore({
  ownerUid,profileIds:["owner"],datasets:portableRestore,resolveProfileKey:resolve,
  sourceFingerprint:explicitFingerprint
});
assert.equal(explicitPlan.sourceFingerprint,explicitFingerprint,
  "validated portable source fingerprint must be preserved");
await assert.rejects(()=>prepareFamilyOwnerScopedRestore({
  ownerUid,profileIds:["owner"],datasets:portableRestore,resolveProfileKey:resolve,
  sourceFingerprint:"not-a-fingerprint"
}),/huella/i);

console.log("NIÚMI owner-scoped encrypted adapter and restore bridge: PASS");
