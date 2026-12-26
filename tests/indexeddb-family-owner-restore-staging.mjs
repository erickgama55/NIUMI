import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {chromium} from "playwright";
const root=resolve(process.cwd());
const server=createServer(async(req,res)=>{try{const path=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);if(path==="/"){res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><title>Owner restore staging test</title>");return;}const file=resolve(root,"."+path);if(!file.startsWith(root+sep)||extname(file)!==".mjs"){res.writeHead(403);res.end();return;}res.writeHead(200,{"content-type":"text/javascript"});res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
await new Promise(resolveListen=>server.listen(0,"127.0.0.1",resolveListen));let browser;
try{browser=await chromium.launch({headless:true});const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
const result=await page.evaluate(async()=>{
 const {createIndexedDbFamilyOwnerRestoreStagingAdapter,stageFamilyOwnerScopedRestore,FAMILY_OWNER_RESTORE_DATASETS}=await import("/indexeddb-family-owner-restore-staging.mjs");
 const dbName="niumi-owner-restore-"+crypto.randomUUID(),open=indexedDB.open(dbName,1);
 open.onupgradeneeded=()=>{const db=open.result;db.createObjectStore("vaultMeta",{keyPath:"id"});for(const name of ["records","preferences","outbox","inbox","clocks","cursors","tombstones"])db.createObjectStore("familyOwnerRestore"+name[0].toUpperCase()+name.slice(1),{keyPath:"id"});};
 const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
 const ownerUid="restore-owner",profiles=["owner","paty"],counts=Object.fromEntries(FAMILY_OWNER_RESTORE_DATASETS.map(n=>[n,2])),fingerprint="c".repeat(64);
 const adapter=createIndexedDbFamilyOwnerRestoreStagingAdapter(db,{ownerUid});
 let foreignPlanRejected=false;try{await stageFamilyOwnerScopedRestore({adapter,plan:{version:1,ownerUid:"foreign-owner",status:"verified-not-activated",writesNothing:true,activatesNothing:true,profileIds:profiles,datasets:Object.fromEntries(FAMILY_OWNER_RESTORE_DATASETS.map(n=>[n,[]])),counts:Object.fromEntries(FAMILY_OWNER_RESTORE_DATASETS.map(n=>[n,0])),sourceFingerprint:fingerprint},verifyRows:async()=>0});}catch{foreignPlanRejected=true;}if(!foreignPlanRejected)throw new Error("Restore plan from another owner was accepted.");
 const first=await adapter.begin({profileIds:profiles,sourceFingerprint:fingerprint,counts});
 if(first.status!=="staging")throw new Error("Restore did not begin in staging.");
 for(const dataset of FAMILY_OWNER_RESTORE_DATASETS){const rows=[0,1].map(i=>({id:dataset+"-"+i,ownerUid,profileId:i?"paty":"owner",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"opaque-"+dataset+"-"+i}}));await adapter.commitBatch(dataset,rows.slice(0,1),{expectedCursor:0});}
 const resumed=createIndexedDbFamilyOwnerRestoreStagingAdapter(db,{ownerUid});
 const manifest=await resumed.readManifest();if(manifest.cursors.records!==1)throw new Error("Durable cursor did not survive adapter recreation.");
 let staleRejected=false;try{await resumed.commitBatch("records",[],{expectedCursor:0});}catch{staleRejected=true;}if(!staleRejected)throw new Error("Stale cursor was accepted.");
 for(const dataset of FAMILY_OWNER_RESTORE_DATASETS){const rows=[{id:dataset+"-1",ownerUid,profileId:"paty",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"opaque-"+dataset+"-1"}}];await resumed.commitBatch(dataset,rows,{expectedCursor:1});}
 const foreign={id:"foreign-owner-row",ownerUid:"foreign-owner",profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"foreign"}};const foreignTx=db.transaction("familyOwnerRestoreRecords","readwrite");foreignTx.objectStore("familyOwnerRestoreRecords").put(foreign);await new Promise((resolve,reject)=>{foreignTx.oncomplete=resolve;foreignTx.onerror=()=>reject(foreignTx.error);foreignTx.onabort=()=>reject(foreignTx.error);});let foreignRowRejected=false;try{await resumed.readDataset("records");}catch{foreignRowRejected=true;}if(!foreignRowRejected)throw new Error("Foreign-owner restore row was silently ignored.");let finalizeForeignRejected=false;try{await resumed.finalize({verifyRows:async(_dataset,rows)=>rows.length});}catch{finalizeForeignRejected=true;}if(!finalizeForeignRejected)throw new Error("Finalize accepted foreign-owner staging data.");const cleanupTx=db.transaction("familyOwnerRestoreRecords","readwrite");cleanupTx.objectStore("familyOwnerRestoreRecords").delete(foreign.id);await new Promise((resolve,reject)=>{cleanupTx.oncomplete=resolve;cleanupTx.onerror=()=>reject(cleanupTx.error);cleanupTx.onabort=()=>reject(cleanupTx.error);});
 const verified=await resumed.finalize({verifyRows:async(_dataset,rows,uid)=>rows.every(row=>row.ownerUid===uid&&row.envelope.ciphertext.startsWith("opaque-"))?rows.length:0});
 if(verified.status!=="verified-not-activated")throw new Error("Restore did not finalize as inactive.");
 if(verified.counts.records!==2||FAMILY_OWNER_RESTORE_DATASETS.length!==7)throw new Error("Seven-dataset restore counts mismatch.");
 const metaTx=db.transaction("vaultMeta","readonly");const active=await new Promise((resolve,reject)=>{const q=metaTx.objectStore("vaultMeta").get("familyVaultOwnerActive:"+ownerUid);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});await new Promise((resolve,reject)=>{metaTx.oncomplete=resolve;metaTx.onerror=()=>reject(metaTx.error);});
 if(active)throw new Error("Restore staging changed the active namespace marker.");
 let otherOwnerRejected=false;try{await createIndexedDbFamilyOwnerRestoreStagingAdapter(db,{ownerUid:"other-owner"}).finalize({verifyRows:async()=>0});}catch{otherOwnerRejected=true;}if(!otherOwnerRejected)throw new Error("Another owner accessed restore staging.");
 return {ok:true,datasets:FAMILY_OWNER_RESTORE_DATASETS.length,status:verified.status,cursors:verified.cursors};
});
assert.equal(result.ok,true);console.log("indexeddb-family-owner-restore-staging: OK (7 datasets, durable cursors, resume, owner isolation, inactive finalize)");
}finally{if(browser)await browser.close();await new Promise(resolveClose=>server.close(resolveClose));}
