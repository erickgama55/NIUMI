import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname,resolve,sep } from "node:path";
import { chromium } from "playwright";

const root=resolve(process.cwd());
const server=createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    if(path==="/"){res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><title>Owner migration IndexedDB test</title>");return;}
    const file=resolve(root,"."+path);
    if(!file.startsWith(root+sep)||extname(file)!==".mjs"){res.writeHead(403);res.end();return;}
    res.writeHead(200,{"content-type":"text/javascript","cache-control":"no-store"});res.end(await readFile(file));
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolveListen=>server.listen(0,"127.0.0.1",resolveListen));
let browser;
try{
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const result=await page.evaluate(async()=>{
    const {createIndexedDbFamilyVaultOwnerMigrationStagingAdapter}=await import("/indexeddb-family-vault-owner-migration-staging.mjs");
    const names=["familyOwnerMigrationRecords","familyOwnerMigrationPreferences","familyOwnerMigrationOutbox",
      "familyOwnerMigrationInbox","familyOwnerMigrationClocks","familyOwnerMigrationCursors","familyOwnerMigrationTombstones"];
    const dbName="niumi-owner-migration-"+crypto.randomUUID(),open=indexedDB.open(dbName,1);
    open.onupgradeneeded=()=>{
      const db=open.result;db.createObjectStore("vaultMeta",{keyPath:"id"});
      db.createObjectStore("records",{keyPath:"id"});
      for(const name of names)db.createObjectStore(name,{keyPath:"id"});
    };
    const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
    const adapter=createIndexedDbFamilyVaultOwnerMigrationStagingAdapter(db);
    const manifest={version:1,id:"family-owner-migration:v1:owner-uid",ownerUid:"owner-uid",
      profileIds:["owner"],sourceFingerprint:"f".repeat(64),status:"staging",
      counts:{records:1,preferences:0,outbox:0,inbox:0,clocks:0,cursors:0,tombstones:0},
      cursors:{records:0,preferences:0,outbox:0,inbox:0,clocks:0,cursors:0,tombstones:0}};
    await adapter.writeManifest(manifest);
    let prematureVerified=false;
    try{await adapter.writeManifest({...manifest,status:"verified"});}catch{prematureVerified=true;}
    if(!prematureVerified)throw new Error("Incomplete manifest was marked verified.");
    let bypassedAtomicCommit=false;
    try{await adapter.writeManifest({...manifest,cursors:{...manifest.cursors,records:1}});}catch{bypassedAtomicCommit=true;}
    if(!bypassedAtomicCommit)throw new Error("Manifest write advanced a cursor without atomically committing its rows.");
    let invalidCursor=false;
    try{await adapter.writeManifest({...manifest,cursors:{...manifest.cursors,records:2}});}catch{invalidCursor=true;}
    if(!invalidCursor)throw new Error("Out-of-range durable cursor was accepted.");
    const row={id:"owner-uid::owner::record::abc",ownerUid:"owner-uid",profileId:"owner",
      encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"opaque"}};
    let writeWithoutLeaseRejected=false;
    try{await adapter.putBatch("records",[row]);}catch{writeWithoutLeaseRejected=true;}
    if(!writeWithoutLeaseRejected)throw new Error("Legacy staging writer accepted a batch without an owner lease.");
    const legacyLeaseToken="legacy-test-owner-lease";
    await adapter.acquireLease("owner-uid",legacyLeaseToken,Date.now(),60000);
    await adapter.putBatch("records",[row]);
    await adapter.putBatch("records",[row]);
    const rows=await adapter.readRows("records","owner-uid");
    if(rows.length!==1||rows[0].id!==row.id)throw new Error("Idempotent batch/readback failed.");
    let collision=false;
    try{await adapter.putBatch("records",[{...row,envelope:{version:1,ciphertext:"different"}}]);}catch{collision=true;}
    if(!collision)throw new Error("Conflicting physical key was accepted.");
    let foreign=false;
    try{await adapter.putBatch("records",[{...row,id:"other::owner::record::abc",ownerUid:"other",profileId:"owner"}]);}catch{foreign=true;}
    if(!foreign)throw new Error("Unmanifested owner batch was accepted.");
    let foreignRead=false;
    try{await adapter.readRows("records");}catch{foreignRead=true;}
    if(!foreignRead)throw new Error("Unscoped readback was accepted.");
    const {createFamilyVaultOwnerScopedMigrationCoordinator}=await import("/family-vault-owner-scoped-migration-coordinator.mjs");
    const migrationOwner="coordinator-owner";
    const migrationNames=["records","preferences","outbox","inbox","clocks","cursors","tombstones"];
    const migrationDatasets=Object.fromEntries(migrationNames.map(name=>[name,[{
      id:migrationOwner+"::owner::"+name+"::row-1",ownerUid:migrationOwner,profileId:"owner",
      logicalId:"row-1",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"opaque-"+name}
    }]]));
    const sourceFingerprint="a".repeat(64);
    const coordinator=createFamilyVaultOwnerScopedMigrationCoordinator({
      source:{readSnapshot:async()=>({ownerUid:migrationOwner,profileIds:["owner"],sourceFingerprint})},
      staging:adapter,transformSnapshot:()=>migrationDatasets,
      verifyRows:async(name,rows,ownerUid)=>rows.every(row=>row.ownerUid===ownerUid&&row.envelope)?rows.length:0,
      batchSize:1
    });
    const verified=await coordinator.stageAndVerify();
    if(verified.status!=="verified"||migrationNames.some(name=>verified.cursors[name]!==1)) {
      throw new Error("Coordinator + durable IndexedDB staging did not complete all seven datasets.");
    }
    for(const name of migrationNames) {
      const rows=await adapter.readRows(name,migrationOwner);
      if(rows.length!==1||rows[0].id!==migrationDatasets[name][0].id) {
        throw new Error("Coordinator durable readback mismatch: "+name);
      }
    }
    await adapter.releaseLease("owner-uid",legacyLeaseToken);
    const leaseNow=Date.now(),leaseToken="lease-owner-1";
    await adapter.acquireLease("owner-uid",leaseToken,leaseNow,60000);
    await adapter.acquireLease("owner-uid",leaseToken,leaseNow+30000,60000);
    let competingLeaseRejected=false;
    try{await adapter.acquireLease("owner-uid","lease-owner-2",leaseNow+60001,60000);}catch{competingLeaseRejected=true;}
    if(!competingLeaseRejected)throw new Error("A second active owner lease was accepted.");
    const staleManifest={...manifest,cursors:{...manifest.cursors,records:1}};
    let staleCursorRejected=false;
    try{await adapter.commitBatchAndManifest("records",[],{manifest:staleManifest,expectedCursor:1,leaseToken,nowMs:leaseNow+2,leaseTtlMs:60000});}catch{staleCursorRejected=true;}
    if(!staleCursorRejected)throw new Error("A stale cursor commit was accepted.");
    const crossDatasetManifest={...manifest,cursors:{...manifest.cursors,preferences:1}};
    let crossDatasetAdvanceRejected=false;
    try{await adapter.commitBatchAndManifest("records",[],{manifest:crossDatasetManifest,expectedCursor:0,leaseToken,nowMs:leaseNow+2,leaseTtlMs:60000});}catch{crossDatasetAdvanceRejected=true;}
    if(!crossDatasetAdvanceRejected)throw new Error("A batch advanced a different dataset cursor.");
    const unchanged=await adapter.readManifest(manifest.id);
    if(unchanged.cursors.records!==0)throw new Error("Rejected stale cursor advanced durable manifest.");
    await adapter.releaseLease("owner-uid",leaseToken);
    let staleLeaseRejected=false;
    try{await adapter.finalizeVerifiedManifest({...manifest,status:"verified"},{leaseToken,nowMs:leaseNow+3});}catch{staleLeaseRejected=true;}
    if(!staleLeaseRejected)throw new Error("Finalization without a live lease was accepted.");
    const leaseTestManifest={version:1,id:"family-owner-migration:v1:lease-test-owner",ownerUid:"lease-test-owner",
      profileIds:["owner"],sourceFingerprint:"b".repeat(64),status:"staging",
      counts:{records:0,preferences:0,outbox:0,inbox:0,clocks:0,cursors:0,tombstones:0},
      cursors:{records:0,preferences:0,outbox:0,inbox:0,clocks:0,cursors:0,tombstones:0}};
    await adapter.writeManifest(leaseTestManifest);
    await adapter.acquireLease("lease-test-owner","lease-test-token",200000,60000);
    await adapter.releaseLease("lease-test-owner","lease-test-token");
    let releasedLeaseFinalizeRejected=false;
    try{await adapter.finalizeVerifiedManifest({...leaseTestManifest,status:"verified"},{leaseToken:"lease-test-token",nowMs:200001});}catch{releasedLeaseFinalizeRejected=true;}
    if(!releasedLeaseFinalizeRejected)throw new Error("A released lease finalized a verified manifest.");
    await adapter.acquireLease("lease-test-owner","lease-expired-token",300000,1000);
    await adapter.acquireLease("lease-test-owner","lease-replacement-token",301001,60000);
    await adapter.releaseLease("lease-test-owner","lease-replacement-token");
    const restored=await adapter.readManifest(manifest.id);
    if(restored.sourceFingerprint!==manifest.sourceFingerprint)throw new Error("Durable manifest readback failed.");
    const secondManifest={...manifest,id:"family-owner-migration:v1:other-uid",ownerUid:"other-uid",
      profileIds:["owner"],sourceFingerprint:"e".repeat(64)};
    await adapter.writeManifest(secondManifest);
    const secondRow={id:"other-uid::owner::record::abc",ownerUid:"other-uid",profileId:"owner",
      encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"other-owner-opaque"}};
    const secondOwnerLease="legacy-test-other-owner-lease";
    await adapter.acquireLease("other-uid",secondOwnerLease,Date.now(),60000);
    await adapter.putBatch("records",[secondRow]);
    await adapter.releaseLease("other-uid",secondOwnerLease);
    await adapter.releaseLease("owner-uid",legacyLeaseToken);
    const firstOwnerRows=await adapter.readRows("records","owner-uid");
    const secondOwnerRows=await adapter.readRows("records","other-uid");
    if(firstOwnerRows.length!==1||firstOwnerRows[0].ownerUid!=="owner-uid"||
       secondOwnerRows.length!==1||secondOwnerRows[0].ownerUid!=="other-uid") {
      throw new Error("Two-owner staging isolation failed.");
    }
    const tx=db.transaction("records","readwrite"),legacy=tx.objectStore("records");
    legacy.put({id:"legacy-untouched",plain:"preserved"});
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
    const targetTx=db.transaction("records","readonly"),targetReq=targetTx.objectStore("records").getAll();
    const legacyRows=await new Promise((resolve,reject)=>{targetReq.onsuccess=()=>resolve(targetReq.result);targetReq.onerror=()=>reject(targetReq.error);});
    await new Promise((resolve,reject)=>{targetTx.oncomplete=resolve;targetTx.onerror=()=>reject(targetTx.error);targetTx.onabort=()=>reject(targetTx.error);});
    if(legacyRows.length!==1||legacyRows[0].id!=="legacy-untouched")throw new Error("Legacy source was modified.");
    db.close();
    await new Promise((resolve,reject)=>{const del=indexedDB.deleteDatabase(dbName);del.onsuccess=resolve;del.onerror=()=>reject(del.error);del.onblocked=()=>reject(new Error("Cleanup blocked"));});
    return "Owner migration IndexedDB staging: coordinator integration, seven-dataset durable readback, idempotence, conflict rejection, manifest durability, two-owner isolation, source isolation PASS";
  });
  assert.match(result,/PASS$/);console.log(result);
}finally{
  await browser?.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
