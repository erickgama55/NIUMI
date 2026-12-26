import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {chromium} from "playwright";

const root=resolve(process.cwd());
const server=createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    if(path==="/"){res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><title>Owner vault repository test</title>");return;}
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
    const {createIndexedDbFamilyOwnerVaultRepository}=await import("/indexeddb-family-owner-vault-repository.mjs");
    const datasets=["records","preferences","outbox","inbox","clocks","cursors","tombstones"];
    const stores=Object.fromEntries(datasets.map(name=>[name,"familyOwnerVault"+name[0].toUpperCase()+name.slice(1)]));
    const dbName="niumi-owner-vault-repository-"+crypto.randomUUID(),open=indexedDB.open(dbName,1);
    open.onupgradeneeded=()=>{
      const db=open.result;db.createObjectStore("vaultMeta",{keyPath:"id"});
      for(const store of Object.values(stores))db.createObjectStore(store,{keyPath:"id"});
    };
    const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
    const ownerUid="owner-1",metaId="familyVaultOwnerActive:"+ownerUid;
    const counts=Object.fromEntries(datasets.map(name=>[name,0]));
    const tx=db.transaction("vaultMeta","readwrite");
    tx.objectStore("vaultMeta").put({id:metaId,value:{version:1,status:"active",namespace:"familyOwnerVault",ownerUid,profileIds:["owner","paty"],counts}});
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
    const repo=createIndexedDbFamilyOwnerVaultRepository(db,{ownerUid});
    const row=(dataset,id,profileId="owner")=>({id,ownerUid,profileId,encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"opaque-"+id}});
    await repo.applyBatch({puts:[
      {dataset:"records",row:row("records","r1")},
      {dataset:"preferences",row:row("preferences","p1","paty")},
      {dataset:"inbox",row:row("inbox","i1")}
    ]});
    const snapshot=await repo.snapshot();
    if(snapshot.counts.records!==1||snapshot.counts.preferences!==1||snapshot.counts.inbox!==1)throw new Error("Atomic batch counts were not reflected in marker.");
    if((await repo.getAll("records")).length!==1)throw new Error("Owner-scoped read failed.");
    const stale=await repo.get("records","r1");
    const changed=row("records","r1");
    changed.envelope={version:1,ciphertext:"newer-version"};
    await repo.put("records",changed);
    let staleCasRejected=false;
    try{await repo.applyBatch({expects:[{dataset:"records",id:"r1",expected:stale}],
      puts:[{dataset:"records",row:{...row("records","r1"),envelope:{version:1,ciphertext:"stale-write"}}}]});}
    catch(error){staleCasRejected=/cambió desde su lectura/.test(error.message);}
    if(!staleCasRejected)throw new Error("Stale owner-scoped compare-and-swap write was accepted.");
    if((await repo.get("records","r1")).envelope.ciphertext!=="newer-version")
      throw new Error("Rejected stale CAS changed the newer row.");

    if(await repo.get("records","foreign-row")!==undefined)throw new Error("Foreign row became visible.");
    let foreignWriteRejected=false;
    try{await repo.put("records",row("records","bad","unknown-profile"));}catch{foreignWriteRejected=true;}
    if(!foreignWriteRejected)throw new Error("Foreign profile write was accepted.");
    let plaintextRejected=false;
    try{await repo.put("records",{id:"plain",ownerUid,profileId:"owner",encrypted:false,familyEncrypted:false});}catch{plaintextRejected=true;}
    if(!plaintextRejected)throw new Error("Plaintext row was accepted.");
    const collisionTx=db.transaction(stores.records,"readwrite");
    collisionTx.objectStore(stores.records).put({id:"shared-physical-id",ownerUid:"other-owner",profileId:"owner",encrypted:true,familyEncrypted:true,envelope:{version:1,ciphertext:"foreign"}});
    await new Promise((resolve,reject)=>{collisionTx.oncomplete=resolve;collisionTx.onerror=()=>reject(collisionTx.error);collisionTx.onabort=()=>reject(collisionTx.error);});
    let collisionRejected=false;
    try{await repo.put("records",row("records","shared-physical-id"));}catch{collisionRejected=true;}
    if(!collisionRejected)throw new Error("Cross-owner physical id collision was overwritten.");
    const checkTx=db.transaction(stores.records,"readonly");
    const preserved=await new Promise((resolve,reject)=>{const request=checkTx.objectStore(stores.records).get("shared-physical-id");request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    await new Promise((resolve,reject)=>{checkTx.oncomplete=resolve;checkTx.onerror=()=>reject(checkTx.error);});
    if(preserved?.ownerUid!=="other-owner"||preserved?.envelope?.ciphertext!=="foreign")throw new Error("Foreign row changed after collision rejection.");
    let duplicateRejected=false;
    try{await repo.applyBatch({puts:[{dataset:"records",row:row("records","duplicate")},{dataset:"records",row:row("records","duplicate")}]});}catch{duplicateRejected=true;}
    if(!duplicateRejected)throw new Error("Duplicate physical IDs in a batch were accepted.");
    await repo.delete("records","r1");
    if((await repo.snapshot()).counts.records!==0)throw new Error("Atomic delete count did not update.");
    let contradictoryBatchRejected=false;
    try{await repo.applyBatch({puts:[{dataset:"records",row:row("records","same-id")}],deletes:[{dataset:"records",id:"same-id"}]});}catch{contradictoryBatchRejected=true;}
    if(!contradictoryBatchRejected)throw new Error("Contradictory put/delete batch was accepted.");
    const tamperTx=db.transaction("vaultMeta","readwrite");
    const markerRow=await new Promise((resolve,reject)=>{const request=tamperTx.objectStore("vaultMeta").get(metaId);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    tamperTx.objectStore("vaultMeta").put({...markerRow,value:{...markerRow.value,counts:{...markerRow.value.counts,records:9}}});
    await new Promise((resolve,reject)=>{tamperTx.oncomplete=resolve;tamperTx.onerror=()=>reject(tamperTx.error);tamperTx.onabort=()=>reject(tamperTx.error);});
    let countMismatchRejected=false;
    try{await repo.getAll("records");}catch{countMismatchRejected=true;}
    if(!countMismatchRejected)throw new Error("Owner-scoped read ignored a marker count mismatch.");
    let pointReadCountMismatchRejected=false;
    try{await repo.get("records","r1");}catch{pointReadCountMismatchRejected=true;}
    if(!pointReadCountMismatchRejected)throw new Error("Owner-scoped point read ignored a marker count mismatch.");
    const restoreMarkerTx=db.transaction("vaultMeta","readwrite");
    restoreMarkerTx.objectStore("vaultMeta").put({...markerRow,value:{...markerRow.value,counts:{...markerRow.value.counts,records:0}}});
    await new Promise((resolve,reject)=>{restoreMarkerTx.oncomplete=resolve;restoreMarkerTx.onerror=()=>reject(restoreMarkerTx.error);restoreMarkerTx.onabort=()=>reject(restoreMarkerTx.error);});
    // A snapshot must reject malformed owner rows, even when the marker count
    // is internally consistent. Point reads and getAll already enforce this.
    const malformedTx=db.transaction([stores.records,"vaultMeta"],"readwrite");
    malformedTx.objectStore(stores.records).put({id:"malformed-owner-row",ownerUid,profileId:"owner",encrypted:false,familyEncrypted:false});
    const malformedMarker=await new Promise((resolve,reject)=>{const request=malformedTx.objectStore("vaultMeta").get(metaId);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    malformedTx.objectStore("vaultMeta").put({...malformedMarker,value:{...malformedMarker.value,counts:{...malformedMarker.value.counts,records:1}}});
    await new Promise((resolve,reject)=>{malformedTx.oncomplete=resolve;malformedTx.onerror=()=>reject(malformedTx.error);malformedTx.onabort=()=>reject(malformedTx.error);});
    let malformedSnapshotRejected=false;
    try{await repo.snapshot();}catch{malformedSnapshotRejected=true;}
    if(!malformedSnapshotRejected)throw new Error("Snapshot accepted an unencrypted owner row.");
    // Remove the deliberate corruption so the final healthy snapshot assertion
    // below validates the restored fixture rather than the negative test data.
    const cleanupTx=db.transaction([stores.records,"vaultMeta"],"readwrite");
    cleanupTx.objectStore(stores.records).delete("malformed-owner-row");
    const cleanupMarker=await new Promise((resolve,reject)=>{const request=cleanupTx.objectStore("vaultMeta").get(metaId);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    cleanupTx.objectStore("vaultMeta").put({...cleanupMarker,value:{...cleanupMarker.value,counts:{...cleanupMarker.value.counts,records:0}}});
    await new Promise((resolve,reject)=>{cleanupTx.oncomplete=resolve;cleanupTx.onerror=()=>reject(cleanupTx.error);cleanupTx.onabort=()=>reject(cleanupTx.error);});
    const other=createIndexedDbFamilyOwnerVaultRepository(db,{ownerUid:"other-owner"});
    let inactiveRejected=false;
    try{await other.getAll("records");}catch{inactiveRejected=true;}
    if(!inactiveRejected)throw new Error("A different owner accessed this active namespace.");
    return {ok:true,counts:(await repo.snapshot()).counts};
  });
  if(!result?.ok)throw new Error("Owner vault repository test failed.");
  console.log("indexeddb-family-owner-vault-repository: OK");
  await browser.close();browser=null;
}finally{
  if(browser)await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
