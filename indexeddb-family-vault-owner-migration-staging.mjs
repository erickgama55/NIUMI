/**
 * Durable, isolated IndexedDB adapter for owner-scoped Family Vault migration.
 * It writes only dedicated staging stores and a namespaced vaultMeta manifest.
 * No active profileVault/vault stores are read, cleared, or routed here.
 */
const STORES=Object.freeze({
  records:"familyOwnerMigrationRecords",
  preferences:"familyOwnerMigrationPreferences",
  outbox:"familyOwnerMigrationOutbox",
  inbox:"familyOwnerMigrationInbox",
  clocks:"familyOwnerMigrationClocks",
  cursors:"familyOwnerMigrationCursors",
  tombstones:"familyOwnerMigrationTombstones"
});
const META_PREFIX="familyVaultOwnerMigration:";
const DATASETS=Object.freeze(Object.keys(STORES));
const stable=value=>{
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
};
function assertStore(name,db){
  const store=STORES[name];
  if(!store)throw new Error("Dataset de migración no permitido.");
  if(!db.objectStoreNames.contains(store))throw new Error(`Falta el almacén aislado ${store}; requiere actualización de IndexedDB.`);
  return store;
}
function requestResult(request){return new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("Error de lectura IndexedDB."));
});}
function transactionDone(tx){return new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||new Error("Transacción IndexedDB abortada."));
  tx.onerror=()=>reject(tx.error||new Error("Error de transacción IndexedDB."));
});}
function assertOpaqueOwnerRow(row){
  if(!row||typeof row.id!=="string"||!row.id||row.id.length>1024||
     row.encrypted!==true||row.familyEncrypted!==true||!row.envelope||
     typeof row.envelope!=="object"||Array.isArray(row.envelope)||
     typeof row.ownerUid!=="string"||!row.ownerUid||
     typeof row.profileId!=="string"||!row.profileId) {
    throw new Error("El staging owner-scoped solo acepta sobres cifrados con owner y perfil explícitos.");
  }
}
export function createIndexedDbFamilyVaultOwnerMigrationStagingAdapter(db){
  if(!db||typeof db.transaction!=="function"||!db.objectStoreNames?.contains?.("vaultMeta")) {
    throw new TypeError("Se requiere IndexedDB abierta con vaultMeta.");
  }
  const manifestKey=id=>{
    if(typeof id!=="string"||!id.startsWith("family-owner-migration:v1:")||id.length>512) {
      throw new Error("ID de manifiesto owner-scoped inválido.");
    }
    return META_PREFIX+id;
  };
  return Object.freeze({
    async readManifest(id){
      const tx=db.transaction("vaultMeta","readonly"),done=transactionDone(tx);
      const row=await requestResult(tx.objectStore("vaultMeta").get(manifestKey(id)));
      await done;
      return row?.value||null;
    },
    async writeManifest(manifest){
      if(!manifest||manifest.version!==1||typeof manifest.id!=="string"||
         !["staging","verified"].includes(manifest.status)||typeof manifest.ownerUid!=="string"||
         !manifest.sourceFingerprint||!manifest.cursors||!manifest.counts) {
        throw new Error("Manifiesto durable de migración inválido.");
      }
      if(manifest.id!==`family-owner-migration:v1:${manifest.ownerUid}`) {
        throw new Error("La identidad del manifiesto no coincide con el UID propietario.");
      }
      if(!Array.isArray(manifest.profileIds)||!manifest.profileIds.includes("owner")||
         new Set(manifest.profileIds).size!==manifest.profileIds.length||
         manifest.profileIds.some(id=>typeof id!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(id))||
         typeof manifest.sourceFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(manifest.sourceFingerprint)) {
        throw new Error("Identidad, perfiles o huella del manifiesto inválidos.");
      }
      for(const name of DATASETS) {
        const count=manifest.counts[name],cursor=manifest.cursors[name];
        if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(cursor)||cursor<0||cursor>count) {
          throw new Error("Conteos o cursores fuera de límites en el manifiesto.");
        }
      }
      if(Object.keys(manifest.counts).some(name=>!DATASETS.includes(name))||
         Object.keys(manifest.cursors).some(name=>!DATASETS.includes(name))) {
        throw new Error("El manifiesto contiene conjuntos de datos desconocidos.");
      }
      if(manifest.status==="verified"&&DATASETS.some(name=>manifest.cursors[name]!==manifest.counts[name])) {
        throw new Error("No se puede verificar un manifiesto con lotes pendientes.");
      }
      const key=manifestKey(manifest.id);
      const tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),store=tx.objectStore("vaultMeta");
      try {
        const previous=(await requestResult(store.get(key)))?.value;
        if(previous) {
          if(previous.ownerUid!==manifest.ownerUid||previous.sourceFingerprint!==manifest.sourceFingerprint||
             stable(previous.profileIds)!==stable(manifest.profileIds)||stable(previous.counts)!==stable(manifest.counts)) {
            tx.abort();
            throw new Error("El manifiesto no puede cambiar de propietario, origen, perfiles o conteos.");
          }
          if(previous.status!=="staging"||manifest.status!=="staging") {
            tx.abort();
            throw new Error("writeManifest solo puede conservar el manifiesto inicial en estado staging; la verificación requiere finalizeVerifiedManifest.");
          }
          for(const name of DATASETS) {
            if(manifest.cursors[name]!==previous.cursors?.[name]) {
              tx.abort();
              throw new Error("writeManifest no puede avanzar cursores; los lotes deben confirmarse atómicamente con commitBatchAndManifest.");
            }
          }
        }
        store.put({id:key,value:structuredClone(manifest)});
        await done;
      } catch(error) {
        try { tx.abort(); } catch {}
        await done.catch(()=>{});
        throw error;
      }
    },
    async acquireLease(ownerUid,token,nowMs,ttlMs){
      if(typeof ownerUid!=="string"||!ownerUid||typeof token!=="string"||!token||!Number.isSafeInteger(nowMs)||!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>300000)throw new Error("Solicitud de lease de migración inválida.");
      const id=META_PREFIX+"lease:"+ownerUid,tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),store=tx.objectStore("vaultMeta");
      try{const current=await requestResult(store.get(id)),lease=current?.value;if(lease&&lease.expiresAt>nowMs&&lease.token!==token)throw new Error("Ya existe otro coordinador activo para este propietario.");store.put({id,value:{ownerUid,token,expiresAt:nowMs+ttlMs}});await done;}
      catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
    },
    async releaseLease(ownerUid,token){
      const id=META_PREFIX+"lease:"+ownerUid,tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),store=tx.objectStore("vaultMeta");
      try{const current=await requestResult(store.get(id));if(current?.value?.ownerUid===ownerUid&&current.value.token===token)store.delete(id);await done;}
      catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
    },
    async commitBatchAndManifest(name,rows,options){
      const {manifest,expectedCursor,leaseToken,nowMs,leaseTtlMs}=options||{};
      if(!Array.isArray(rows)||rows.length>500||!Number.isSafeInteger(expectedCursor)||expectedCursor<0||typeof leaseToken!=="string"||!Number.isSafeInteger(nowMs)||!Number.isSafeInteger(leaseTtlMs)||leaseTtlMs<1000||leaseTtlMs>300000)throw new Error("Commit atómico de migración inválido.");
      const physical=assertStore(name,db),ownerUid=manifest?.ownerUid;if(typeof ownerUid!=="string"||!ownerUid)throw new Error("Falta propietario del commit.");
      const seen=new Set();for(const row of rows){assertOpaqueOwnerRow(row);if(row.ownerUid!==ownerUid||seen.has(row.id))throw new Error("Lote inválido o mezclado.");seen.add(row.id);}
      const leaseId=META_PREFIX+"lease:"+ownerUid,key=manifestKey(manifest.id),tx=db.transaction(["vaultMeta",physical],"readwrite"),done=transactionDone(tx),meta=tx.objectStore("vaultMeta"),store=tx.objectStore(physical);
      try{const leaseRow=await requestResult(meta.get(leaseId));const manifestRow=await requestResult(meta.get(key));const lease=leaseRow?.value,current=manifestRow?.value;
        if(!lease||lease.ownerUid!==ownerUid||lease.token!==leaseToken||lease.expiresAt<=nowMs)throw new Error("Lease ausente, vencido o ajeno; commit rechazado.");
        if(!current||current.status!=="staging"||current.ownerUid!==ownerUid||current.sourceFingerprint!==manifest.sourceFingerprint||stable(current.profileIds)!==stable(manifest.profileIds)||stable(current.counts)!==stable(manifest.counts)||current.cursors?.[name]!==expectedCursor||manifest.cursors?.[name]!==expectedCursor+rows.length)throw new Error("Cursor/manifiesto obsoleto; lote no aplicado.");
        if(DATASETS.some(dataset=>{
          const next=manifest.cursors?.[dataset],previous=current.cursors?.[dataset],count=current.counts?.[dataset];
          return !Number.isSafeInteger(next)||next<0||next>count||
            (dataset===name?next!==expectedCursor+rows.length:next!==previous);
        })||Object.keys(manifest.cursors||{}).some(dataset=>!DATASETS.includes(dataset))) {
          throw new Error("El commit solo puede avanzar el cursor del conjunto de datos activo.");
        }
        if(rows.some(row=>!current.profileIds.includes(row.profileId)))throw new Error("Perfil ajeno al manifiesto.");
        const existingRows=await requestResult(store.getAll()),byId=new Map(existingRows.map(row=>[row.id,row]));
        for(const row of rows){const previous=byId.get(row.id);if(previous!==undefined&&stable(previous)!==stable(row))throw new Error("Colisión de clave física.");}
        for(const row of rows)if(!byId.has(row.id))store.add(structuredClone(row));
        meta.put({id:key,value:structuredClone(manifest)});meta.put({id:leaseId,value:{...lease,expiresAt:nowMs+leaseTtlMs}});await done;
      }catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
    },
    async finalizeVerifiedManifest(manifest,{leaseToken,nowMs}){
      if(!manifest||manifest.status!=="verified"||typeof leaseToken!=="string"||!Number.isSafeInteger(nowMs))throw new Error("Finalización verificada inválida.");
      const ownerUid=manifest.ownerUid,key=manifestKey(manifest.id),leaseId=META_PREFIX+"lease:"+ownerUid;
      if(manifest.id!=="family-owner-migration:v1:"+ownerUid||DATASETS.some(name=>manifest.cursors?.[name]!==manifest.counts?.[name]))throw new Error("No se puede finalizar un manifiesto incompleto.");
      const tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),meta=tx.objectStore("vaultMeta");
      try{
        const lease=(await requestResult(meta.get(leaseId)))?.value,current=(await requestResult(meta.get(key)))?.value;
        if(!lease||lease.ownerUid!==ownerUid||lease.token!==leaseToken||lease.expiresAt<=nowMs)throw new Error("Lease vencido o ajeno; finalización rechazada.");
        if(!current||current.status!=="staging"||current.ownerUid!==ownerUid||current.sourceFingerprint!==manifest.sourceFingerprint||stable(current.profileIds)!==stable(manifest.profileIds)||stable(current.counts)!==stable(manifest.counts)||DATASETS.some(name=>current.cursors?.[name]!==manifest.cursors?.[name]))throw new Error("Manifiesto obsoleto; finalización rechazada.");
        meta.put({id:key,value:structuredClone(manifest)});await done;
      }catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
    },
    async readRows(name,ownerUid){
      if(typeof ownerUid!=="string"||!ownerUid)throw new Error("La lectura de staging requiere UID propietario explícito.");
      const physical=assertStore(name,db),tx=db.transaction(physical,"readonly"),done=transactionDone(tx);
      const rows=await requestResult(tx.objectStore(physical).getAll());
      await done;
      return (rows||[]).filter(row=>row?.ownerUid===ownerUid);
    },
    async putBatch(name,rows){
      if(!Array.isArray(rows)||rows.length>500)throw new RangeError("Lote de migración inválido.");
      const physical=assertStore(name,db),seen=new Set();
      for(const row of rows){
        assertOpaqueOwnerRow(row);
        if(seen.has(row.id))throw new Error("El lote contiene IDs físicos duplicados.");
        seen.add(row.id);
      }
      if(!rows.length)return;
      const ownerUid=rows[0].ownerUid;
      if(rows.some(row=>row.ownerUid!==ownerUid))throw new Error("Un lote no puede mezclar propietarios.");
      const tx=db.transaction(["vaultMeta",physical],"readwrite"),done=transactionDone(tx);
      const meta=tx.objectStore("vaultMeta"),store=tx.objectStore(physical);
      try{
        const manifestId="family-owner-migration:v1:"+ownerUid;
        const manifestRow=await requestResult(meta.get(manifestKey(manifestId)));
        const manifest=manifestRow?.value;
        const leaseRow=await requestResult(meta.get(META_PREFIX+"lease:"+ownerUid));
        const lease=leaseRow?.value;
        if(!lease||lease.ownerUid!==ownerUid||lease.expiresAt<=Date.now()) {
          throw new Error("putBatch requiere un lease vigente del propietario.");
        }
        if(!manifest||manifest.status!=="staging"||manifest.ownerUid!==ownerUid||
           !Array.isArray(manifest.profileIds)) {
          throw new Error("No existe manifiesto staging autorizado para el propietario.");
        }
        if(rows.some(row=>!manifest.profileIds.includes(row.profileId))) {
          throw new Error("El lote contiene un perfil ajeno al manifiesto del propietario.");
        }
        const existingRows=await requestResult(store.getAll());
        const existingById=new Map(existingRows.map(row=>[row.id,row]));
        for(const row of rows){
          const existing=existingById.get(row.id);
          if(existing!==undefined&&stable(existing)!==stable(row)) {
            throw new Error("Colisión de clave física: el staging existente no coincide con el lote.");
          }
        }
        for(const row of rows)if(!existingById.has(row.id))store.add(structuredClone(row));
        await done;
      }catch(error){
        try{tx.abort();}catch{}
        await done.catch(()=>{});
        throw error;
      }
    }
  });
}
export const FAMILY_VAULT_OWNER_MIGRATION_INDEXEDDB=Object.freeze({
  version:1,stores:Object.freeze(Object.values(STORES)),isolated:true,
  activeStoresTouched:false,liveRoutingActivated:false,productionSyncActivated:false
});
