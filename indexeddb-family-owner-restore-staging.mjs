/**
 * Durable, isolated owner-scoped restore staging.
 * Restore rows never share migration stores and never touch active vault stores.
 */
const DATASETS=Object.freeze(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
const STORES=Object.freeze(Object.fromEntries(DATASETS.map(name=>[name,"familyOwnerRestore"+name[0].toUpperCase()+name.slice(1)])));
const PREFIX="familyVaultOwnerRestore:";
const stable=value=>value===null||typeof value!=="object"?JSON.stringify(value):Array.isArray(value)?`[${value.map(stable).join(",")}]`:`{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
const requestResult=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error("IndexedDB request failed."));});
const transactionDone=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted."));tx.onerror=()=>reject(tx.error||new Error("IndexedDB transaction failed."));});
function assertOwner(uid){if(typeof uid!=="string"||!uid.trim()||uid.length>256)throw new TypeError("Invalid restore owner.");}
function assertRow(row,uid,profiles){if(!row||row.ownerUid!==uid||!profiles.includes(row.profileId)||typeof row.id!=="string"||!row.id||row.encrypted!==true||row.familyEncrypted!==true||!row.envelope||typeof row.envelope!=="object"||Array.isArray(row.envelope))throw new Error("Restore row is invalid, plaintext, or belongs to another owner/profile.");}
function assertManifest(m,uid){if(!m||m.version!==1||m.id!==`family-owner-restore:v1:${uid}`||m.ownerUid!==uid||!["staging","verified-not-activated"].includes(m.status)||!Array.isArray(m.profileIds)||!m.profileIds.includes("owner")||new Set(m.profileIds).size!==m.profileIds.length||m.profileIds.some(x=>typeof x!=="string"||!x.trim())||typeof m.sourceFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(m.sourceFingerprint)||!m.counts||!m.cursors||DATASETS.some(n=>!Number.isSafeInteger(m.counts[n])||m.counts[n]<0||!Number.isSafeInteger(m.cursors[n])||m.cursors[n]<0||m.cursors[n]>m.counts[n]))throw new Error("Invalid owner restore manifest.");}
export function createIndexedDbFamilyOwnerRestoreStagingAdapter(db,{ownerUid}={}){
 assertOwner(ownerUid);
 if(!db||!db.objectStoreNames?.contains?.("vaultMeta")||DATASETS.some(n=>!db.objectStoreNames.contains(STORES[n])))throw new TypeError("IndexedDB owner restore stores are missing; upgrade the database first.");
 const key=`${PREFIX}family-owner-restore:v1:${ownerUid}`;
 async function readManifest(){const tx=db.transaction("vaultMeta","readonly"),done=transactionDone(tx);const row=await requestResult(tx.objectStore("vaultMeta").get(key));await done;return row?.value||null;}
 return Object.freeze({
  ownerUid,
  async readManifest(){return readManifest();},
  async begin({profileIds,sourceFingerprint,counts}={}){
   const manifest={version:1,id:`family-owner-restore:v1:${ownerUid}`,ownerUid,status:"staging",profileIds:[...profileIds],sourceFingerprint,counts:{...counts},cursors:Object.fromEntries(DATASETS.map(n=>[n,0])),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
   assertManifest(manifest,ownerUid);
   const tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),meta=tx.objectStore("vaultMeta");
   try{const old=(await requestResult(meta.get(key)))?.value;if(old){assertManifest(old,ownerUid);if(old.sourceFingerprint!==sourceFingerprint||stable(old.profileIds)!==stable(manifest.profileIds)||stable(old.counts)!==stable(manifest.counts))throw new Error("A different restore is already staged; explicit cleanup is required.");await done;return old;}meta.put({id:key,value:manifest});await done;return manifest;}catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
  },
  async commitBatch(dataset,rows,{expectedCursor}={}){
   if(!DATASETS.includes(dataset)||!Array.isArray(rows)||rows.length>500||!Number.isSafeInteger(expectedCursor)||expectedCursor<0)throw new Error("Invalid restore batch.");
   const physical=STORES[dataset],tx=db.transaction(["vaultMeta",physical],"readwrite"),done=transactionDone(tx),meta=tx.objectStore("vaultMeta"),store=tx.objectStore(physical);
   try{const current=(await requestResult(meta.get(key)))?.value;assertManifest(current,ownerUid);if(current.status!=="staging"||current.cursors[dataset]!==expectedCursor||expectedCursor+rows.length>current.counts[dataset])throw new Error("Stale restore cursor or completed manifest.");const ids=new Set();for(const row of rows){assertRow(row,ownerUid,current.profileIds);if(ids.has(row.id))throw new Error("Duplicate restore row id.");ids.add(row.id);const existing=await requestResult(store.get(row.id));if(existing&&stable(existing)!==stable(row))throw new Error("Restore row collision.");}for(const row of rows){const existing=await requestResult(store.get(row.id));if(!existing)store.add(structuredClone(row));}const next={...current,cursors:{...current.cursors,[dataset]:expectedCursor+rows.length},updatedAt:new Date().toISOString()};meta.put({id:key,value:next});await done;return next;}catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
  },
  async readDataset(dataset){if(!DATASETS.includes(dataset))throw new Error("Unknown restore dataset.");const tx=db.transaction(STORES[dataset],"readonly"),done=transactionDone(tx);const rows=await requestResult(tx.objectStore(STORES[dataset]).getAll());await done;if(rows.some(row=>row?.ownerUid!==ownerUid))throw new Error("Restore staging contains a row owned by another account: "+dataset);return rows;},
  async finalize({verifyRows}={}){
   if(typeof verifyRows!=="function")throw new TypeError("Authenticated cryptographic readback is required.");
   const manifest=await readManifest();assertManifest(manifest,ownerUid);if(manifest.status!=="staging"||DATASETS.some(n=>manifest.cursors[n]!==manifest.counts[n]))throw new Error("Restore staging is incomplete.");
   const verifiedDatasets={};for(const n of DATASETS){const rows=await this.readDataset(n);if(rows.length!==manifest.counts[n]||rows.some(row=>{try{assertRow(row,ownerUid,manifest.profileIds);return false;}catch{return true;}}))throw new Error("Restore dataset count or ownership mismatch: "+n);if(await verifyRows(n,rows,ownerUid)!==rows.length)throw new Error("Authenticated restore readback failed: "+n);verifiedDatasets[n]=rows;}
   const names=["vaultMeta",...DATASETS.map(n=>STORES[n])],tx=db.transaction(names,"readwrite"),done=transactionDone(tx),meta=tx.objectStore("vaultMeta");try{const current=(await requestResult(meta.get(key)))?.value;if(stable(current)!==stable(manifest))throw new Error("Restore manifest changed during verification.");for(const name of DATASETS){const rows=await requestResult(tx.objectStore(STORES[name]).getAll());if(rows.some(row=>row?.ownerUid!==ownerUid))throw new Error("Restore staging contains a foreign-owner row during finalization: "+name);if(stable(rows)!==stable(verifiedDatasets[name]))throw new Error("Restore rows changed during finalization: "+name);}const result={...manifest,status:"verified-not-activated",verifiedAt:new Date().toISOString()};meta.put({id:key,value:result});await done;return result;}catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
  }
 });
}
export const FAMILY_OWNER_RESTORE_DATASETS=DATASETS;
export const FAMILY_OWNER_RESTORE_STORES=STORES;

/**
 * Persists the encrypted output of prepareFamilyOwnerScopedRestore in durable
 * batches and resumes from committed per-dataset cursors after interruption.
 */
export async function stageFamilyOwnerScopedRestore({adapter,plan,batchSize=100,verifyRows}={}){
 if(!adapter||typeof adapter.begin!=="function"||typeof adapter.readManifest!=="function"||typeof adapter.commitBatch!=="function"||typeof adapter.finalize!=="function")throw new TypeError("Durable owner restore adapter is required.");
 if(!plan||plan.version!==1||plan.status!=="verified-not-activated"||plan.writesNothing!==true||plan.activatesNothing!==true||!Array.isArray(plan.profileIds)||!plan.datasets||!plan.counts||typeof plan.sourceFingerprint!=="string")throw new Error("Encrypted owner restore plan is invalid.");
 if(typeof adapter.ownerUid!=="string"||!adapter.ownerUid||plan.ownerUid!==adapter.ownerUid)throw new Error("Restore plan owner does not match the destination owner.");
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>500)throw new RangeError("Restore batch size is invalid.");
 if(typeof verifyRows!=="function")throw new TypeError("Authenticated destination-key verification is required.");
 const names=DATASETS;
 for(const name of names)if(!Array.isArray(plan.datasets[name])||plan.datasets[name].length!==plan.counts[name])throw new Error("Restore plan dataset/count mismatch: "+name);
 await adapter.begin({profileIds:plan.profileIds,sourceFingerprint:plan.sourceFingerprint,counts:plan.counts});
 let manifest=await adapter.readManifest();
 if(manifest?.status==="verified-not-activated"){
  if(names.some(name=>manifest.cursors?.[name]!==manifest.counts?.[name]))throw new Error("Verified restore manifest has incomplete cursors.");
  return manifest;
 }
 if(manifest?.status!=="staging")throw new Error("Restore manifest is not in a resumable staging state.");
 for(const name of names){
  const rows=plan.datasets[name];
  if(manifest.cursors[name]>rows.length)throw new Error("Restore cursor exceeds source dataset.");
  for(let offset=manifest.cursors[name];offset<rows.length;offset+=batchSize){
   const batch=rows.slice(offset,offset+batchSize);
   manifest=await adapter.commitBatch(name,batch,{expectedCursor:offset});
  }
 }
 return adapter.finalize({verifyRows});
}
