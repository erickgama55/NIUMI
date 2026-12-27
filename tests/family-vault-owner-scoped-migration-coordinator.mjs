import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createFamilyVaultOwnerScopedMigrationCoordinator } from "../family-vault-owner-scoped-migration-coordinator.mjs";

const makeSnapshot = () => ({
  ownerUid:"firebase-owner-123",profileIds:["owner","paty"],
  source:{records:[{id:"r1",profileId:"owner"},{id:"r2",profileId:"paty"}],
    preferences:[{id:"p1"}],outbox:[{id:"o1"}],inbox:[{id:"i1"}],
    clocks:[{id:"c1"}],cursors:[{id:"u1"}],tombstones:[{id:"t1"}]}
});
const transformSnapshot = snapshot => Object.fromEntries(
  ["records","preferences","outbox","inbox","clocks","cursors","tombstones"]
    .map(name=>[name,snapshot.source[name].map(row=>({id:`${name}:${row.id}`,ownerUid:snapshot.ownerUid,encrypted:true,payload:row}))])
);
const verifyRow = async (_name,row,ownerUid) => row.encrypted===true&&row.ownerUid===ownerUid;
function memoryStaging({failOnce=false}={}) {
  const manifests=new Map(),datasets=new Map(),calls=[];
  let shouldFail=failOnce,successfulBatches=0;
  let activeLease=null;
  return {
    calls,datasets,
    async acquireLease(ownerUid,token){if(activeLease&&activeLease.ownerUid===ownerUid&&activeLease.token!==token)throw new Error("lease busy");activeLease={ownerUid,token};},
    async releaseLease(ownerUid,token){if(activeLease?.ownerUid===ownerUid&&activeLease.token===token)activeLease=null;},
    async commitBatchAndManifest(name,rows,{manifest,expectedCursor,leaseToken}){
      if(!activeLease||activeLease.ownerUid!==manifest.ownerUid||activeLease.token!==leaseToken)throw new Error("lease invalid");
      calls.push({name,count:rows.length});
      if(shouldFail&&successfulBatches===1){shouldFail=false;throw new Error("simulated interruption");}
      const previous=manifests.get(manifest.id);if(!previous||previous.cursors[name]!==expectedCursor)throw new Error("stale cursor");
      const current=datasets.get(name)||[],byId=new Map(current.map(row=>[row.id,row]));
      for(const row of rows){const old=byId.get(row.id);if(old&&!same(old,row))throw new Error("conflicting duplicate target row");byId.set(row.id,structuredClone(row));}
      datasets.set(name,[...byId.values()]);manifests.set(manifest.id,structuredClone(manifest));successfulBatches++;
    },
    async finalizeVerifiedManifest(manifest,{leaseToken}){
      if(!activeLease||activeLease.ownerUid!==manifest.ownerUid||activeLease.token!==leaseToken)throw new Error("lease invalid at finalize");
      if(Object.values(manifest.cursors).some((cursor,index)=>cursor!==Object.values(manifest.counts)[index]))throw new Error("incomplete finalize");
      manifests.set(manifest.id,structuredClone(manifest));
    },
    async readManifest(id){return manifests.get(id)||null;},
    async writeManifest(value){manifests.set(value.id,structuredClone(value));},
    async readRows(name){return structuredClone(datasets.get(name)||[]);},
    async putBatch(name,rows){
      calls.push({name,count:rows.length});
      if(shouldFail&&successfulBatches===1){shouldFail=false;throw new Error("simulated interruption");}
      const current=datasets.get(name)||[],byId=new Map(current.map(row=>[row.id,row]));
      for(const row of rows){
        const previous=byId.get(row.id);
        if(previous&&!same(previous,row))throw new Error("conflicting duplicate target row");
        byId.set(row.id,structuredClone(row));
      }
      datasets.set(name,[...byId.values()]);successfulBatches++;
    }
  };
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

{
  const snapshot=makeSnapshot(),staging=memoryStaging({failOnce:true});
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>structuredClone(snapshot)},staging,transformSnapshot,verifyRow,batchSize:1
  });
  await assert.rejects(()=>coordinator.stageAndVerify(),/simulated interruption/);
  const verified=await coordinator.stageAndVerify();
  assert.equal(verified.status,"verified");
  assert.deepEqual(verified.counts,{records:2,preferences:1,outbox:1,inbox:1,clocks:1,cursors:1,tombstones:1});
  assert.equal(staging.calls.filter(call=>call.name==="records").length,3,
    "restart resumes from durable cursor and does not rewrite the completed first batch");
  assert.equal(verified.cursors.tombstones,1);
}

{
  const snapshot=makeSnapshot(),staging=memoryStaging();
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>structuredClone(snapshot)},staging,transformSnapshot,verifyRow,batchSize:2
  });
  const verified=await coordinator.stageAndVerify();
  await staging.writeManifest({...verified,status:"staging",counts:{...verified.counts,records:verified.counts.records+1}});
  await assert.rejects(()=>coordinator.stageAndVerify(),/conteos durables no coinciden/,
    "A durable manifest with count drift must not resume or finalize against a different transformed snapshot.");
}
{
  const snapshot=makeSnapshot(),staging=memoryStaging();
  let reads=0;
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>{reads++;const value=structuredClone(snapshot);if(reads===2)value.source.records[0].payloadChanged=true;return value;}},
    staging,transformSnapshot,verifyRow,batchSize:2
  });
  await assert.rejects(()=>coordinator.stageAndVerify(),/El origen cambió/);
  const manifest=await staging.readManifest("family-owner-migration:v1:firebase-owner-123");
  assert.equal(manifest.status,"staging","source mutation must never mark migration verified");
}

{
  const snapshot=makeSnapshot(),staging=memoryStaging();
  let reads=0;
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>{
      reads++;
      const value=structuredClone(snapshot);
      if(reads===2)value.profileIds=["owner"];
      return value;
    }},
    staging,transformSnapshot,verifyRow,batchSize:10
  });
  await assert.rejects(()=>coordinator.stageAndVerify(),/El origen cambió/);
  const manifest=await staging.readManifest("family-owner-migration:v1:firebase-owner-123");
  assert.equal(manifest.status,"staging",
    "A profile membership change must block verification even when row data fingerprint is unchanged.");
}

{
  const snapshot=makeSnapshot(),staging=memoryStaging();
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>structuredClone(snapshot)},staging,transformSnapshot,
    verifyRow:async()=>false,batchSize:10
  });
  await assert.rejects(()=>coordinator.stageAndVerify(),/Readback criptográfico/);
  const manifest=await staging.readManifest("family-owner-migration:v1:firebase-owner-123");
  assert.equal(manifest.status,"staging");
}

{
  const snapshot=makeSnapshot(),staging=memoryStaging();
  let enteredResolve,continueResolve;
  const entered=new Promise(resolve=>{enteredResolve=resolve;});
  const hold=new Promise(resolve=>{continueResolve=resolve;});
  const first=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>structuredClone(snapshot)},staging,
    transformSnapshot:async value=>{enteredResolve();await hold;return transformSnapshot(value);},verifyRow,batchSize:2
  });
  const second=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>structuredClone(snapshot)},staging,transformSnapshot,verifyRow,batchSize:2
  });
  const firstRun=first.stageAndVerify();
  await entered;
  await assert.rejects(()=>second.stageAndVerify(),/lease busy/);
  continueResolve();
  const result=await firstRun;
  assert.equal(result.status,"verified");
  assert.equal(staging.calls.filter(call=>call.name==="records").length,1,
    "A competing coordinator must not write or advance the same owner's cursor.");
}

{
  const snapshot=makeSnapshot(),staging=memoryStaging();
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>structuredClone(snapshot)},staging,transformSnapshot,verifyRow,batchSize:2
  });
  const first=await coordinator.stageAndVerify();
  assert.equal(first.status,"verified");
  staging.datasets.set("records",[]);
  await assert.rejects(()=>coordinator.stageAndVerify(),/Readback incompleto en records/,
    "A previously verified manifest must not bypass durable staging readback on restart.");
}

{
  const snapshot=makeSnapshot(),staging=memoryStaging();
  const verifiedDatasets=[];
  const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
    source:{readSnapshot:async()=>structuredClone(snapshot)},staging,transformSnapshot,
    verifyRows:async(name,rows,ownerUid)=>{
      verifiedDatasets.push(name);
      return rows.every(row=>row.ownerUid===ownerUid&&row.encrypted===true)?rows.length:0;
    },batchSize:2
  });
  const manifest=await coordinator.stageAndVerify();
  assert.equal(manifest.status,"verified");
  assert.deepEqual(verifiedDatasets,["records","preferences","outbox","inbox","clocks","cursors","tombstones"],
    "The coordinator must invoke the batched cryptographic verifier for every dataset.");
}

console.log("family-vault-owner-scoped-migration-coordinator: OK");
