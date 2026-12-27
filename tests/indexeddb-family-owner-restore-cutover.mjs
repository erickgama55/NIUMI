import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {chromium} from "playwright";
const root=resolve(process.cwd()),server=createServer(async(req,res)=>{try{const p=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);if(p==="/"){res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><title>Restore cutover test</title>");return;}const file=resolve(root,"."+p);if(!file.startsWith(root+sep)||extname(file)!==".mjs"){res.writeHead(403);res.end();return;}res.writeHead(200,{"content-type":"text/javascript"});res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
try{browser=await chromium.launch({headless:true});const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
const result=await page.evaluate(async()=>{
 const {activateFamilyOwnerRestore,rollbackFamilyOwnerRestore}=await import("/indexeddb-family-owner-restore-cutover.mjs");
 const dbName="niumi-restore-cutover-"+crypto.randomUUID(),open=indexedDB.open(dbName,1);
 const ds=["Records","Preferences","Outbox","Inbox","Clocks","Cursors","Tombstones"];
 open.onupgradeneeded=()=>{const db=open.result;db.createObjectStore("vaultMeta",{keyPath:"id"});for(const prefix of ["familyOwnerRestore","familyOwnerVault","familyOwnerRollback"])for(const n of ds)db.createObjectStore(prefix+n,{keyPath:"id"});};
 const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
 const uid="owner-A",fingerprint="d".repeat(64),profiles=["owner","paty"],datasets=["records","preferences","outbox","inbox","clocks","cursors","tombstones"];
 const put=(store,row)=>new Promise((resolve,reject)=>{const tx=db.transaction(store,"readwrite");tx.objectStore(store).put(row);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
 const getAll=store=>new Promise((resolve,reject)=>{const tx=db.transaction(store,"readonly"),q=tx.objectStore(store).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
 const oldMarker={version:1,status:"active",namespace:"familyOwnerVault",ownerUid:uid,sourceFingerprint:"a".repeat(64),profileIds:profiles,counts:Object.fromEntries(datasets.map(n=>[n,1])),activatedAt:"2026-01-01T00:00:00.000Z"};
 await put("vaultMeta",{id:"familyVaultOwnerActive:"+uid,value:oldMarker});
 for(const n of datasets){await put("familyOwnerVault"+n[0].toUpperCase()+n.slice(1),{id:"old-"+n,ownerUid:uid,profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{ciphertext:"old"}});await put("familyOwnerVault"+n[0].toUpperCase()+n.slice(1),{id:"foreign-"+n,ownerUid:"owner-B",profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{ciphertext:"foreign"}});await put("familyOwnerRestore"+n[0].toUpperCase()+n.slice(1),{id:"new-"+n,ownerUid:uid,profileId:"paty",encrypted:true,familyEncrypted:true,envelope:{ciphertext:"new"}});}
 await put("vaultMeta",{id:"familyVaultOwnerRestore:family-owner-restore:v1:"+uid,value:{version:1,id:"family-owner-restore:v1:"+uid,ownerUid:uid,status:"verified-not-activated",profileIds:profiles,sourceFingerprint:fingerprint,counts:Object.fromEntries(datasets.map(n=>[n,1]))}});
 let badFingerprintRejected=false;try{await activateFamilyOwnerRestore({db,ownerUid:uid,expectedFingerprint:"e".repeat(64)});}catch{badFingerprintRejected=true;}if(!badFingerprintRejected)throw new Error("Mismatched fingerprint accepted.");
 const marker=await activateFamilyOwnerRestore({db,ownerUid:uid,expectedFingerprint:fingerprint});
 if(marker.status!=="active"||marker.sourceFingerprint!==fingerprint)throw new Error("Restore marker not activated.");
 for(const n of datasets){const rows=await getAll("familyOwnerVault"+n[0].toUpperCase()+n.slice(1));if(rows.filter(r=>r.ownerUid===uid).length!==1||rows.find(r=>r.ownerUid===uid)?.id!=="new-"+n)throw new Error("New owner rows not promoted for "+n);if(!rows.some(r=>r.ownerUid==="owner-B"&&r.id==="foreign-"+n))throw new Error("Foreign owner row lost for "+n);const backup=await getAll("familyOwnerRollback"+n[0].toUpperCase()+n.slice(1));if(backup.filter(r=>r.ownerUid===uid).length!==1)throw new Error("Previous snapshot missing for "+n);}
 const rolled=await rollbackFamilyOwnerRestore({db,ownerUid:uid,expectedFingerprint:fingerprint});
 if(rolled.status!=="rolled-back")throw new Error("Rollback status missing.");
 for(const n of datasets){const rows=await getAll("familyOwnerVault"+n[0].toUpperCase()+n.slice(1));if(!rows.some(r=>r.ownerUid===uid&&r.id==="old-"+n))throw new Error("Previous owner row not restored for "+n);if(rows.some(r=>r.ownerUid===uid&&r.id==="new-"+n))throw new Error("New owner row survived rollback for "+n);if(!rows.some(r=>r.ownerUid==="owner-B"&&r.id==="foreign-"+n))throw new Error("Foreign owner row changed on rollback for "+n);}
 const tx=db.transaction("vaultMeta","readonly"),q=tx.objectStore("vaultMeta").get("familyVaultOwnerActive:"+uid),restored=await new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result?.value);q.onerror=()=>reject(q.error);});
 if(restored?.sourceFingerprint!==oldMarker.sourceFingerprint)throw new Error("Previous active marker was not restored.");
 let repeatRejected=false;try{await rollbackFamilyOwnerRestore({db,ownerUid:uid,expectedFingerprint:fingerprint});}catch{repeatRejected=true;}if(!repeatRejected)throw new Error("Rollback repeated without a pending snapshot.");
 return {ok:true,datasets:datasets.length,promotion:"atomic",rollback:"previous rows and marker restored",foreignOwner:"preserved"};
});
assert.equal(result.ok,true);console.log("indexeddb-family-owner-restore-cutover: OK (atomic seven-dataset promotion, durable rollback, foreign-owner isolation)");

 const stagingResult=await page.evaluate(async()=>{
  const {createIndexedDbFamilyOwnerRestoreStagingAdapter,stageFamilyOwnerScopedRestore}=await import("/indexeddb-family-owner-restore-staging.mjs");
  const names=["records","preferences","outbox","inbox","clocks","cursors","tombstones"],title=n=>n[0].toUpperCase()+n.slice(1);
  const uid="owner-resume-A",fingerprint="c".repeat(64),profiles=["owner","paty"],open=indexedDB.open("niumi-restore-stage-"+crypto.randomUUID(),1);
  open.onupgradeneeded=()=>{const db=open.result;db.createObjectStore("vaultMeta",{keyPath:"id"});for(const n of names)db.createObjectStore("familyOwnerRestore"+title(n),{keyPath:"id"});};
  const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  const datasets=Object.fromEntries(names.map(n=>[n,n==="records"?[
   {id:"records-1",ownerUid:uid,profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{ciphertext:"one"}},
   {id:"records-2",ownerUid:uid,profileId:"paty",encrypted:true,familyEncrypted:true,envelope:{ciphertext:"two"}}
  ]:[{id:n+"-1",ownerUid:uid,profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{ciphertext:n}}]]));
  const counts=Object.fromEntries(names.map(n=>[n,datasets[n].length]));
  const plan={version:1,status:"verified-not-activated",writesNothing:true,activatesNothing:true,ownerUid:uid,profileIds:profiles,sourceFingerprint:fingerprint,datasets,counts};
  const adapter=createIndexedDbFamilyOwnerRestoreStagingAdapter(db,{ownerUid:uid});
  await adapter.begin({profileIds:profiles,sourceFingerprint:fingerprint,counts});
  await adapter.commitBatch("records",[datasets.records[0]],{expectedCursor:0});
  let stale=false;try{await adapter.commitBatch("records",[datasets.records[0]],{expectedCursor:0});}catch{stale=true;}
  if(!stale)throw new Error("Stale restore cursor was accepted.");
  let failedReadback=false;try{await stageFamilyOwnerScopedRestore({adapter,plan,batchSize:1,verifyRows:async()=>0});}catch{failedReadback=true;}
  if(!failedReadback)throw new Error("Failed restore readback was accepted.");
  const partial=await adapter.readManifest();
  if(partial.status!=="staging"||names.some(n=>partial.cursors[n]!==counts[n]))throw new Error("Failed readback must preserve fully staged cursors without finalizing the manifest.");
  let calls=0;const verifyRows=async(_n,rows,owner)=>{calls++;return rows.every(row=>row.ownerUid===owner&&row.envelope?.ciphertext)?rows.length:0;};
  const verified=await stageFamilyOwnerScopedRestore({adapter,plan,batchSize:1,verifyRows});
  if(verified.status!=="verified-not-activated"||names.some(n=>verified.cursors[n]!==counts[n]))throw new Error("Restore did not resume and finalize all datasets.");
  if(calls!==names.length)throw new Error("Readback did not cover all seven datasets.");
  for(const n of names)if((await adapter.readDataset(n)).length!==counts[n])throw new Error("Resume duplicated/lost rows in "+n);
  const repeated=await stageFamilyOwnerScopedRestore({adapter,plan,batchSize:1,verifyRows:async(_n,rows)=>rows.length});
  if(repeated.status!=="verified-not-activated")throw new Error("Verified retry was not idempotent.");
  let changed=false;try{await stageFamilyOwnerScopedRestore({adapter,plan:{...plan,sourceFingerprint:"d".repeat(64)},batchSize:1,verifyRows});}catch{changed=true;}
  if(!changed)throw new Error("A different source snapshot replaced durable staging.");
  return {ok:true,datasets:names.length,resumedFromCursor:1,activation:"not performed"};
 });
 assert.equal(stagingResult.ok,true);
 console.log("indexeddb-family-owner-restore-staging: OK (durable resume, stale cursor rejection, authenticated finalization)");

}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
