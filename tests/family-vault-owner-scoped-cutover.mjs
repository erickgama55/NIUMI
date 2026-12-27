import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {chromium} from "playwright";

const root=resolve(process.cwd());
const server=createServer(async(req,res)=>{
  try{const path=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    if(path==="/"){res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><title>Owner cutover test</title>");return;}
    const file=resolve(root,"."+path);
    if(!file.startsWith(root+sep)||extname(file)!==".mjs"){res.writeHead(403);res.end();return;}
    res.writeHead(200,{"content-type":"text/javascript","cache-control":"no-store"});res.end(await readFile(file));
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolveListen=>server.listen(0,"127.0.0.1",resolveListen));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
 const result=await page.evaluate(async()=>{
  const {prepareFamilyOwnerScopedCutover,activateFamilyOwnerScopedCutover,rollbackFamilyOwnerScopedCutover}=await import("/family-vault-owner-scoped-cutover.mjs");
  const names=["records","preferences","outbox","inbox","clocks","cursors","tombstones"];
  const source=Object.fromEntries(names.map(n=>[n,"familyOwnerMigration"+n[0].toUpperCase()+n.slice(1)]));
  const target=Object.fromEntries(names.map(n=>[n,"familyOwnerVault"+n[0].toUpperCase()+n.slice(1)]));
  const dbName="niumi-owner-cutover-"+crypto.randomUUID(),open=indexedDB.open(dbName,1);
  open.onupgradeneeded=()=>{const db=open.result;db.createObjectStore("vaultMeta",{keyPath:"id"});db.createObjectStore("legacyRecords",{keyPath:"id"});for(const n of [...Object.values(source),...Object.values(target)])db.createObjectStore(n,{keyPath:"id"});};
  const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  const ownerUid="owner-cutover",profiles=["owner","paty"],fingerprint="a".repeat(64);
  const counts=Object.fromEntries(names.map(n=>[n,1])),cursors={...counts};
  const manifest={version:1,id:"family-owner-migration:v1:"+ownerUid,ownerUid,status:"verified",sourceFingerprint:fingerprint,profileIds:profiles,counts,cursors};
  const tx=db.transaction(["vaultMeta","legacyRecords",...Object.values(source)],"readwrite");
  tx.objectStore("legacyRecords").put({id:"legacy-keep",payload:"must-remain"});
  tx.objectStore("vaultMeta").put({id:"familyVaultOwnerMigration:"+manifest.id,value:manifest});
  for(const n of names)tx.objectStore(source[n]).put({id:n+"-1",ownerUid,profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"cipher-"+n}});
  // Another owner's independent staging row must not invalidate this owner's cutover.
  tx.objectStore(source.records).put({id:"foreign-1",ownerUid:"other-owner",profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"foreign"}});
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
  const verifyRows=async(_name,rows,uid)=>rows.every(r=>r.ownerUid===uid&&r.envelope.ciphertext.startsWith("cipher-"))?rows.length:0;
  let cryptoMismatchRejected=false;
  try{await prepareFamilyOwnerScopedCutover({db,ownerUid,verifyRows:async()=>0});}catch{cryptoMismatchRejected=true;}
  if(!cryptoMismatchRejected)throw new Error("Cryptographic readback mismatch was accepted.");
  let forgedPlanRejected=false;
  try{await activateFamilyOwnerScopedCutover({db,plan:{prepared:true,ownerUid,manifest,datasets:Object.fromEntries(names.map(n=>[n,[]]))}});}catch{forgedPlanRejected=true;}
  if(!forgedPlanRejected)throw new Error("A forged cutover plan bypassed authenticated preparation.");
  const read=async(store)=>{const t=db.transaction(store,"readonly");const rows=await new Promise((resolve,reject)=>{const q=t.objectStore(store).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});await new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onerror=()=>reject(t.error);});return rows;};
  const plan=await prepareFamilyOwnerScopedCutover({db,ownerUid,verifyRows});
  // A staged mutation after preparation must abort activation without partial destination writes.
  const driftTx=db.transaction(source.records,"readwrite");driftTx.objectStore(source.records).put({id:"late-row",ownerUid,profileId:"owner",logicalId:"late",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"late"}});
  await new Promise((resolve,reject)=>{driftTx.oncomplete=resolve;driftTx.onerror=()=>reject(driftTx.error);driftTx.onabort=()=>reject(driftTx.error);});
  let driftRejected=false;try{await activateFamilyOwnerScopedCutover({db,plan});}catch{driftRejected=true;}
  if(!driftRejected)throw new Error("Staging drift after preparation was accepted.");
  for(const n of names)if((await read(target[n])).length!==0)throw new Error("Drift failure partially wrote destination "+n);
  const cleanTx=db.transaction(source.records,"readwrite");cleanTx.objectStore(source.records).delete("late-row");
  await new Promise((resolve,reject)=>{cleanTx.oncomplete=resolve;cleanTx.onerror=()=>reject(cleanTx.error);cleanTx.onabort=()=>reject(cleanTx.error);});
  // A plan invalidated by drift is never reused, even if the staged rows are restored.
  let stalePlanRejected=false;try{await activateFamilyOwnerScopedCutover({db,plan});}catch{stalePlanRejected=true;}
  if(!stalePlanRejected)throw new Error("A plan rejected for staging drift was reusable after restoration.");
  const cleanPlan=await prepareFamilyOwnerScopedCutover({db,ownerUid,verifyRows});
  let incompleteRejected=false;
  try{await prepareFamilyOwnerScopedCutover({db,ownerUid,verifyRows:async(_name,rows)=>rows.length===1?0:rows.length});}catch{incompleteRejected=true;}
  if(!incompleteRejected)throw new Error("Incomplete cryptographic dataset was accepted.");
  const marker=await activateFamilyOwnerScopedCutover({db,plan:cleanPlan});
  if(marker.status!=="active")throw new Error("Activation marker missing.");
  for(const n of names){const rows=await read(target[n]);if(rows.filter(r=>r.ownerUid===ownerUid).length!==1)throw new Error("Dataset was not atomically copied: "+n);}
  if((await read(source.records)).length!==2)throw new Error("Foreign staging row was lost.");
  // Replaying the same prepared plan must be idempotent and preserve row counts.
  const retried=await activateFamilyOwnerScopedCutover({db,plan:cleanPlan});
  if(retried.status!=="active")throw new Error("Identical cutover retry was not idempotent.");
  for(const n of names){const rows=await read(target[n]);if(rows.filter(r=>r.ownerUid===ownerUid).length!==1)throw new Error("Retry duplicated dataset "+n);}
  const rolled=await rollbackFamilyOwnerScopedCutover({db,ownerUid,expectedFingerprint:fingerprint});
  if(rolled.status!=="rolled-back")throw new Error("Rollback failed.");
  const metaTx=db.transaction("vaultMeta","readonly");
  const active=await new Promise((resolve,reject)=>{const q=metaTx.objectStore("vaultMeta").get("familyVaultOwnerActive:"+ownerUid);q.onsuccess=()=>resolve(q.result?.value);q.onerror=()=>reject(q.error);});
  await new Promise((resolve,reject)=>{metaTx.oncomplete=resolve;metaTx.onerror=()=>reject(metaTx.error);});
  if(active.status!=="rolled-back")throw new Error("Rollback marker not persisted.");
  const legacy=await read("legacyRecords");if(legacy.length!==1||legacy[0].payload!=="must-remain")throw new Error("Rollback changed legacy data.");
  for(const n of names)if((await read(target[n])).filter(row=>row.ownerUid===ownerUid).length!==1)throw new Error("Rollback deleted destination data.");
  let badRollback=false;try{await rollbackFamilyOwnerScopedCutover({db,ownerUid,expectedFingerprint:"b".repeat(64)});}catch{badRollback=true;}
  if(!badRollback)throw new Error("Mismatched rollback fingerprint was accepted.");
  return {ok:true,datasets:names.length,rollback:active.status};
 });
 assert.equal(result.ok,true);console.log("family-vault-owner-scoped-cutover: OK (7 datasets, owner isolation, atomic activation, rollback)");
}finally{if(browser)await browser.close();await new Promise(resolveClose=>server.close(resolveClose));}
