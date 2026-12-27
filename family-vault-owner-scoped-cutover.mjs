/**
 * Owner-scoped seven-dataset cutover primitive.
 *
 * Preparation authenticates every staged dataset before any destination write.
 * Activation then re-reads the manifest and source rows in one IndexedDB
 * transaction, rejects drift/collisions, writes all seven stores and the
 * owner-active marker atomically. Legacy stores are never touched.
 */
const DATASETS=Object.freeze(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
const SOURCE=Object.freeze({
  records:"familyOwnerMigrationRecords",preferences:"familyOwnerMigrationPreferences",
  outbox:"familyOwnerMigrationOutbox",inbox:"familyOwnerMigrationInbox",
  clocks:"familyOwnerMigrationClocks",cursors:"familyOwnerMigrationCursors",
  tombstones:"familyOwnerMigrationTombstones"
});
const TARGET=Object.freeze({
  records:"familyOwnerVaultRecords",preferences:"familyOwnerVaultPreferences",
  outbox:"familyOwnerVaultOutbox",inbox:"familyOwnerVaultInbox",
  clocks:"familyOwnerVaultClocks",cursors:"familyOwnerVaultCursors",
  tombstones:"familyOwnerVaultTombstones"
});
const PREFIX="familyVaultOwnerMigration:";
const AUTHENTICATED_PLANS=new WeakSet();
const stable=value=>{
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
};
const manifestIdentity=value=>{
  if(!value||typeof value!=="object")return value;
  const {cutoverStatus,activatedAt,...identity}=value;
  return identity;
};
const requestResult=request=>new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("Error de IndexedDB."));
});
const transactionDone=tx=>new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||new Error("Transacción IndexedDB abortada."));
  tx.onerror=()=>reject(tx.error||new Error("Error de transacción IndexedDB."));
});
function assertDb(db){
  if(!db||typeof db.transaction!=="function"||!db.objectStoreNames?.contains?.("vaultMeta")||
     DATASETS.some(name=>!db.objectStoreNames.contains(SOURCE[name])||!db.objectStoreNames.contains(TARGET[name]))) {
    throw new TypeError("Faltan almacenes de staging o destino owner-scoped.");
  }
}
function assertOwner(ownerUid){
  if(typeof ownerUid!=="string"||!ownerUid.trim()||ownerUid.length>256)throw new TypeError("UID propietario inválido.");
}
function assertManifest(manifest,ownerUid){
  if(!manifest||manifest.version!==1||manifest.id!==`family-owner-migration:v1:${ownerUid}`||
     manifest.ownerUid!==ownerUid||manifest.status!=="verified"||
     !Array.isArray(manifest.profileIds)||!manifest.profileIds.includes("owner")||
     manifest.profileIds.some(id=>typeof id!=="string"||!id.trim()||id.length>128)||
     new Set(manifest.profileIds).size!==manifest.profileIds.length||
     typeof manifest.sourceFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(manifest.sourceFingerprint)||
     !manifest.counts||!manifest.cursors||
     DATASETS.some(name=>!Number.isSafeInteger(manifest.counts[name])||manifest.counts[name]<0||
       manifest.cursors[name]!==manifest.counts[name])) {
    throw new Error("El manifiesto owner-scoped no está completo, verificado o vinculado al propietario.");
  }
}
function canonicalRows(rows){return [...rows].sort((a,b)=>a.id.localeCompare(b.id));}
function assertRows(name,rows,ownerUid,profileIds){
  if(!Array.isArray(rows))throw new Error(`Dataset ${name} inválido.`);
  const ids=new Set();
  for(const row of rows){
    if(!row||row.ownerUid!==ownerUid||!profileIds.includes(row.profileId)||
       typeof row.id!=="string"||!row.id||ids.has(row.id)||
       row.encrypted!==true||row.familyEncrypted!==true||
       !row.envelope||typeof row.envelope!=="object"||Array.isArray(row.envelope)) {
      throw new Error(`Fila inválida, duplicada, no cifrada o ajena en ${name}.`);
    }
    ids.add(row.id);
  }
}
async function readManifest(db,ownerUid){
  const tx=db.transaction("vaultMeta","readonly"),done=transactionDone(tx);
  const row=await requestResult(tx.objectStore("vaultMeta").get(PREFIX+`family-owner-migration:v1:${ownerUid}`));
  await done;
  return row?.value||null;
}
async function readStaging(db,name){
  const tx=db.transaction(SOURCE[name],"readonly"),done=transactionDone(tx);
  const rows=await requestResult(tx.objectStore(SOURCE[name]).getAll());
  await done;
  return rows||[];
}

/**
 * Authenticates and freezes a complete cutover plan in memory. verifyRows must
 * be the runtime's authenticated cryptographic readback, returning the exact
 * number of rows authenticated for each dataset.
 */
export async function prepareFamilyOwnerScopedCutover({db,ownerUid,verifyRows}={}){
  assertDb(db);assertOwner(ownerUid);
  if(typeof verifyRows!=="function")throw new TypeError("Se requiere verificación criptográfica autenticada.");
  const manifest=await readManifest(db,ownerUid);
  assertManifest(manifest,ownerUid);
  const datasets={};
  for(const name of DATASETS){
    const allRows=await readStaging(db,name);
    const rows=allRows.filter(row=>row?.ownerUid===ownerUid);
    assertRows(name,rows,ownerUid,manifest.profileIds);
    if(rows.length!==manifest.counts[name])throw new Error(`Conteo staged inconsistente en ${name}.`);
    const verified=await verifyRows(name,rows,ownerUid);
    if(verified!==rows.length)throw new Error(`Autenticación criptográfica incompleta en ${name}.`);
    datasets[name]=rows;
  }
  const current=await readManifest(db,ownerUid);
  if(stable(current)!==stable(manifest))throw new Error("El manifiesto cambió durante la preparación del cutover.");
  const plan=Object.freeze({
    ownerUid,manifest:Object.freeze(structuredClone(manifest)),
    datasets:Object.freeze(Object.fromEntries(DATASETS.map(name=>[name,Object.freeze(datasets[name].map(row=>Object.freeze(structuredClone(row))))]))),
    counts:Object.freeze({...manifest.counts}),prepared:true
  });
  AUTHENTICATED_PLANS.add(plan);
  return plan;
}

/**
 * Commits all seven destination datasets and their activation marker in one
 * readwrite transaction. Destination stores must be empty for this owner;
 * a retry is accepted only when the existing owner rows match byte-for-byte.
 */
export async function activateFamilyOwnerScopedCutover({db,plan,assertCurrent=()=>{}}={}){
  assertDb(db);
  if(!plan||!AUTHENTICATED_PLANS.has(plan)||plan.prepared!==true||typeof plan.ownerUid!=="string"||!plan.manifest)
    throw new TypeError("Se requiere el plan autenticado producido por prepareFamilyOwnerScopedCutover en esta sesión.");
  if(typeof assertCurrent!=="function")throw new TypeError("Se requiere guardia de sesión para activar el namespace owner-scoped.");
  const {ownerUid,manifest}=plan;
  assertCurrent();assertOwner(ownerUid);assertManifest(manifest,ownerUid);
  for(const name of DATASETS){
    assertRows(name,plan.datasets?.[name],ownerUid,manifest.profileIds);
    if(plan.datasets[name].length!==manifest.counts[name])throw new Error(`Plan incompleto en ${name}.`);
  }
  const names=["vaultMeta",...DATASETS.flatMap(name=>[SOURCE[name],TARGET[name]])];
  const tx=db.transaction(names,"readwrite"),done=transactionDone(tx);
  const meta=tx.objectStore("vaultMeta");
  try{
    const key=PREFIX+`family-owner-migration:v1:${ownerUid}`;
    const current=(await requestResult(meta.get(key)))?.value;
    assertCurrent();
    if(stable(manifestIdentity(current))!==stable(manifestIdentity(manifest)))throw new Error("El staging cambió desde la preparación; activación cancelada.");
    const markerId=`familyVaultOwnerActive:${ownerUid}`;
    const previous=(await requestResult(meta.get(markerId)))?.value;
    assertCurrent();
    if(previous&&(previous.ownerUid!==ownerUid||previous.sourceFingerprint!==manifest.sourceFingerprint||stable(previous.profileIds)!==stable(manifest.profileIds)))throw new Error("El marcador existente pertenece a otra identidad o huella; se requiere una migración/reconciliación explícita.");
    for(const name of DATASETS){
      const source=tx.objectStore(SOURCE[name]),target=tx.objectStore(TARGET[name]);
      const [sourceRows,targetRows]=await Promise.all([requestResult(source.getAll()),requestResult(target.getAll())]);
      assertCurrent();
      const staged=(sourceRows||[]).filter(row=>row?.ownerUid===ownerUid);
      if(stable(canonicalRows(staged))!==stable(canonicalRows(plan.datasets[name])))throw new Error(`El staging ${name} cambió; activación cancelada.`);
      const existing=(targetRows||[]).filter(row=>row?.ownerUid===ownerUid);
      if(existing.length&&stable(canonicalRows(existing))!==stable(canonicalRows(plan.datasets[name])))throw new Error(`El destino ${name} contiene datos distintos; no se sobrescribe.`);
      for(const row of targetRows||[]){
        if(row?.ownerUid!==ownerUid&&plan.datasets[name].some(item=>item.id===row?.id))
          throw new Error(`Colisión física con otro propietario en ${name}.`);
      }
      assertCurrent();
      if(!existing.length)for(const row of plan.datasets[name])target.add(structuredClone(row));
    }
    assertCurrent();
    const activatedAt=previous?.activatedAt||new Date().toISOString();
    const marker={version:1,status:"active",namespace:"familyOwnerVault",ownerUid,
      sourceFingerprint:manifest.sourceFingerprint,profileIds:[...manifest.profileIds],
      counts:{...manifest.counts},activatedAt,updatedAt:new Date().toISOString()};
    meta.put({id:markerId,value:marker});
    meta.put({id:key,value:{...current,cutoverStatus:"active",activatedAt}});
    await done;
    return Object.freeze(marker);
  }catch(error){
    AUTHENTICATED_PLANS.delete(plan);
    try{tx.abort();}catch{}
    await done.catch(()=>{});
    throw error;
  }
}

/** Rollback is a marker-only atomic switch; data and legacy stores are retained. */
export async function rollbackFamilyOwnerScopedCutover({db,ownerUid,expectedFingerprint,assertCurrent=()=>{}}={}){
  assertDb(db);assertOwner(ownerUid);
  if(typeof expectedFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(expectedFingerprint))
    throw new TypeError("Huella de activación inválida.");
  if(typeof assertCurrent!=="function")throw new TypeError("Se requiere guardia de sesión para rollback owner-scoped.");
  assertCurrent();
  const tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),meta=tx.objectStore("vaultMeta");
  const markerId=`familyVaultOwnerActive:${ownerUid}`,manifestKey=PREFIX+`family-owner-migration:v1:${ownerUid}`;
  try{
    const marker=(await requestResult(meta.get(markerId)))?.value;
    const manifest=(await requestResult(meta.get(manifestKey)))?.value;
    assertCurrent();
    if(marker?.status!=="active"||marker.ownerUid!==ownerUid||marker.sourceFingerprint!==expectedFingerprint||
       manifest?.status!=="verified"||manifest.sourceFingerprint!==expectedFingerprint)
      throw new Error("Rollback rechazado: activación o manifiesto no coinciden.");
    assertCurrent();
    const rolledBackAt=new Date().toISOString();
    meta.put({id:markerId,value:{...marker,status:"rolled-back",rolledBackAt}});
    meta.put({id:manifestKey,value:{...manifest,cutoverStatus:"rolled-back",rolledBackAt}});
    await done;
    assertCurrent();
    return Object.freeze({status:"rolled-back",ownerUid,sourceFingerprint:expectedFingerprint});
  }catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
}
export const FAMILY_OWNER_SCOPED_CUTOVER=Object.freeze({
  version:1,datasets:DATASETS,atomicSevenDatasetActivation:true,
  authenticatedReadbackRequired:true,legacyStoresUntouched:true,
  rollbackRetainsData:true,liveRoutingIntegrated:false
});
