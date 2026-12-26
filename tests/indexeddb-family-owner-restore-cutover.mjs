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
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
