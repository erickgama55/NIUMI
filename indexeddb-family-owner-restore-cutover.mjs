/** Atomic owner-scoped restore promotion with durable previous-state rollback. */
const DATASETS=Object.freeze(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
const RESTORE=Object.freeze(Object.fromEntries(DATASETS.map(n=>[n,"familyOwnerRestore"+n[0].toUpperCase()+n.slice(1)])));
const TARGET=Object.freeze(Object.fromEntries(DATASETS.map(n=>[n,"familyOwnerVault"+n[0].toUpperCase()+n.slice(1)])));
const ROLLBACK=Object.freeze(Object.fromEntries(DATASETS.map(n=>[n,"familyOwnerRollback"+n[0].toUpperCase()+n.slice(1)])));
const PREFIX="familyVaultOwnerRestoreRollback:";
const stable=v=>v===null||typeof v!=="object"?JSON.stringify(v):Array.isArray(v)?`[${v.map(stable).join(",")}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||new Error("IndexedDB request failed."));});
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted."));tx.onerror=()=>reject(tx.error||new Error("IndexedDB transaction failed."));});
function assertOwner(uid){if(typeof uid!=="string"||!uid.trim()||uid.length>256)throw new TypeError("Invalid owner UID.");}
function assertDb(db){if(!db||!db.objectStoreNames?.contains?.("vaultMeta")||[...Object.values(RESTORE),...Object.values(TARGET),...Object.values(ROLLBACK)].some(n=>!db.objectStoreNames.contains(n)))throw new TypeError("Owner restore cutover stores are missing; database upgrade required.");}
function assertRows(rows,uid,profiles,name){if(!Array.isArray(rows))throw new Error("Invalid restore dataset "+name);const ids=new Set();for(const row of rows){if(!row||row.ownerUid!==uid||!profiles.includes(row.profileId)||typeof row.id!=="string"||!row.id||ids.has(row.id)||row.encrypted!==true||row.familyEncrypted!==true||!row.envelope||typeof row.envelope!=="object"||Array.isArray(row.envelope))throw new Error("Invalid, duplicate, foreign or unencrypted row in "+name);ids.add(row.id);}}
function canonical(rows){return [...rows].sort((a,b)=>a.id.localeCompare(b.id));}
export async function activateFamilyOwnerRestore({db,ownerUid,expectedFingerprint,assertCurrent=()=>{}}={}){
 assertDb(db);assertOwner(ownerUid);if(typeof expectedFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(expectedFingerprint))throw new TypeError("Invalid restore fingerprint.");if(typeof assertCurrent!=="function")throw new TypeError("Session guard required.");
 const names=["vaultMeta",...DATASETS.flatMap(n=>[RESTORE[n],TARGET[n],ROLLBACK[n]])],tx=db.transaction(names,"readwrite"),finished=done(tx),meta=tx.objectStore("vaultMeta"),manifestKey="familyVaultOwnerRestore:family-owner-restore:v1:"+ownerUid,markerKey="familyVaultOwnerActive:"+ownerUid,rollbackKey=PREFIX+ownerUid;
 try{
  assertCurrent();const manifest=(await req(meta.get(manifestKey)))?.value;if(!manifest||manifest.version!==1||manifest.ownerUid!==ownerUid||manifest.id!=="family-owner-restore:v1:"+ownerUid||manifest.status!=="verified-not-activated"||manifest.sourceFingerprint!==expectedFingerprint||!Array.isArray(manifest.profileIds)||!manifest.profileIds.includes("owner"))throw new Error("Verified restore manifest mismatch.");
  const previous=(await req(meta.get(markerKey)))?.value,backupMeta=(await req(meta.get(rollbackKey)))?.value;
  if(previous&&previous.ownerUid!==ownerUid)throw new Error("Existing active marker belongs to another owner.");
  if(previous?.status==="active"&&previous.ownerUid===ownerUid&&previous.sourceFingerprint===expectedFingerprint&&previous.restoreCutover===true){await finished;return Object.freeze(previous);}
  if(backupMeta?.status==="rollback-available")throw new Error("A previous restore rollback is still pending; rollback or explicitly retire it first.");
  const counts={};
  for(const name of DATASETS){
   const source=tx.objectStore(RESTORE[name]),target=tx.objectStore(TARGET[name]),backup=tx.objectStore(ROLLBACK[name]);
   const [sourceRows,targetRows,backupRows]=await Promise.all([req(source.getAll()),req(target.getAll()),req(backup.getAll())]);
   assertCurrent();const staged=sourceRows.filter(r=>r?.ownerUid===ownerUid),existing=targetRows.filter(r=>r?.ownerUid===ownerUid);
   assertRows(staged,ownerUid,manifest.profileIds,name);
   if(staged.length!==manifest.counts?.[name])throw new Error("Staged count mismatch in "+name);
   if(previous?.status==="active") {if(previous.namespace!=="familyOwnerVault"||!Array.isArray(previous.profileIds)||!previous.profileIds.includes("owner")||!Number.isSafeInteger(previous.counts?.[name])||previous.counts[name]!==existing.length)throw new Error("Existing active namespace marker/count mismatch in "+name);assertRows(existing,ownerUid,previous.profileIds,name);} else if(existing.length) throw new Error("Owner rows exist without an active marker in "+name+"; refusing destructive promotion.");
   if(backupRows.some(r=>r?.ownerUid===ownerUid))throw new Error("Stale rollback rows exist in "+name);
   for(const row of targetRows)if(row?.ownerUid!==ownerUid&&staged.some(next=>next.id===row?.id))throw new Error("Physical ID collision with another owner in "+name);
   for(const row of existing)backup.add({...structuredClone(row),id:ownerUid+"::"+row.id,restoreOriginalId:row.id});
   for(const row of existing)target.delete(row.id);
   for(const row of staged)target.put(structuredClone(row));
   counts[name]=staged.length;
  }
  assertCurrent();const activatedAt=new Date().toISOString();
  const marker={version:1,status:"active",namespace:"familyOwnerVault",ownerUid,sourceFingerprint:expectedFingerprint,profileIds:[...manifest.profileIds],counts,activatedAt,updatedAt:activatedAt,restoreCutover:true};
  meta.put({id:rollbackKey,value:{version:1,status:"rollback-available",ownerUid,restoreFingerprint:expectedFingerprint,previousMarker:previous?structuredClone(previous):null,hadPreviousMarker:Boolean(previous),createdAt:activatedAt}});
  meta.put({id:markerKey,value:marker});meta.put({id:manifestKey,value:{...manifest,cutoverStatus:"active",activatedAt}});
  await finished;return Object.freeze(marker);
 }catch(error){try{tx.abort();}catch{}await finished.catch(()=>{});throw error;}
}
export async function rollbackFamilyOwnerRestore({db,ownerUid,expectedFingerprint,assertCurrent=()=>{}}={}){
 assertDb(db);assertOwner(ownerUid);if(typeof expectedFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(expectedFingerprint))throw new TypeError("Invalid restore fingerprint.");if(typeof assertCurrent!=="function")throw new TypeError("Session guard required.");
 const names=["vaultMeta",...DATASETS.flatMap(n=>[TARGET[n],ROLLBACK[n]])],tx=db.transaction(names,"readwrite"),finished=done(tx),meta=tx.objectStore("vaultMeta"),markerKey="familyVaultOwnerActive:"+ownerUid,rollbackKey=PREFIX+ownerUid;
 try{
  assertCurrent();const backup=(await req(meta.get(rollbackKey)))?.value,marker=(await req(meta.get(markerKey)))?.value;
  if(backup?.status!=="rollback-available"||backup.ownerUid!==ownerUid||backup.restoreFingerprint!==expectedFingerprint||marker?.status!=="active"||marker.ownerUid!==ownerUid||marker.sourceFingerprint!==expectedFingerprint||marker.restoreCutover!==true)throw new Error("Rollback rejected: active restore does not match durable rollback snapshot.");
  for(const name of DATASETS){const target=tx.objectStore(TARGET[name]),store=tx.objectStore(ROLLBACK[name]),[current,saved]=await Promise.all([req(target.getAll()),req(store.getAll())]);assertCurrent();const owned=current.filter(r=>r?.ownerUid===ownerUid),previous=saved.filter(r=>r?.ownerUid===ownerUid);for(const row of owned)target.delete(row.id);for(const row of previous){const restored={...structuredClone(row),id:row.restoreOriginalId};delete restored.restoreOriginalId;target.put(restored);}for(const row of previous)store.delete(row.id);}
  if(backup.hadPreviousMarker)meta.put({id:markerKey,value:structuredClone(backup.previousMarker)});else meta.delete(markerKey);
  meta.put({id:rollbackKey,value:{...backup,status:"rolled-back",rolledBackAt:new Date().toISOString()}});
  const manifestKey="familyVaultOwnerRestore:family-owner-restore:v1:"+ownerUid,manifest=(await req(meta.get(manifestKey)))?.value;
  if(manifest?.ownerUid===ownerUid&&manifest.sourceFingerprint===expectedFingerprint)meta.put({id:manifestKey,value:{...manifest,cutoverStatus:"rolled-back",rolledBackAt:new Date().toISOString()}});
  await finished;return Object.freeze({status:"rolled-back",ownerUid,restoreFingerprint:expectedFingerprint});
 }catch(error){try{tx.abort();}catch{}await finished.catch(()=>{});throw error;}
}
export const FAMILY_OWNER_RESTORE_CUTOVER=Object.freeze({version:1,datasets:DATASETS,atomicPromotion:true,durablePreviousSnapshot:true,rollbackRestoresPreviousRows:true,liveRoutingIntegrated:false});
