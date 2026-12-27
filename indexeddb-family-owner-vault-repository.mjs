/**
 * Isolated owner-scoped active-namespace repository primitive.
 *
 * This adapter deliberately does not activate routing. It provides strict
 * owner-bound CRUD and atomic seven-dataset batches for a separately reviewed
 * cutover/runtime integration. Every transaction includes vaultMeta so an
 * activation marker can later be checked and updated atomically by its caller.
 */
const STORES=Object.freeze({
  records:"familyOwnerVaultRecords",
  preferences:"familyOwnerVaultPreferences",
  outbox:"familyOwnerVaultOutbox",
  inbox:"familyOwnerVaultInbox",
  clocks:"familyOwnerVaultClocks",
  cursors:"familyOwnerVaultCursors",
  tombstones:"familyOwnerVaultTombstones"
});
const DATASETS=Object.freeze(Object.keys(STORES));
const requestResult=request=>new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("Error de IndexedDB."));
});
const transactionDone=tx=>new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||new Error("Transacción IndexedDB abortada."));
  tx.onerror=()=>reject(tx.error||new Error("Error de transacción IndexedDB."));
});
const stable=value=>{
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
};
function assertOwner(ownerUid){
  if(typeof ownerUid!=="string"||!ownerUid.trim()||ownerUid.length>256)throw new TypeError("UID propietario inválido.");
}
function assertDataset(name){
  if(!Object.hasOwn(STORES,name))throw new Error("Conjunto owner-scoped no permitido.");
  return STORES[name];
}
function assertRow(row,ownerUid){
  if(!row||row.ownerUid!==ownerUid||typeof row.profileId!=="string"||!row.profileId||
     typeof row.id!=="string"||!row.id||row.encrypted!==true||row.familyEncrypted!==true||
     !row.envelope||typeof row.envelope!=="object"||Array.isArray(row.envelope)){
    throw new Error("La fila no pertenece al propietario o no contiene un sobre cifrado válido.");
  }
}
export function createIndexedDbFamilyOwnerVaultRepository(db,{ownerUid}={}){
  assertOwner(ownerUid);
  if(!db||typeof db.transaction!=="function"||!db.objectStoreNames?.contains?.("vaultMeta")||
     DATASETS.some(name=>!db.objectStoreNames.contains(STORES[name]))){
    throw new TypeError("Faltan almacenes IndexedDB del namespace owner-scoped.");
  }
  const ownerMetaId=`familyVaultOwnerActive:${ownerUid}`;
  const storeFor=name=>assertDataset(name);
  async function readMarker(){
    const tx=db.transaction("vaultMeta","readonly"),done=transactionDone(tx);
    const row=await requestResult(tx.objectStore("vaultMeta").get(ownerMetaId));await done;
    return row?.value||null;
  }
  async function assertActive(){
    const marker=await readMarker();
    if(marker?.status!=="active"||marker.ownerUid!==ownerUid||marker.namespace!=="familyOwnerVault"||
       !Array.isArray(marker.profileIds)||!marker.profileIds.includes("owner")||
       !marker.counts||DATASETS.some(name=>!Number.isSafeInteger(marker.counts[name])||marker.counts[name]<0)){
      throw new Error("El namespace owner-scoped no está activado y verificado.");
    }
    return marker;
  }
  async function getAll(name){
    const store=storeFor(name),tx=db.transaction(["vaultMeta",store],"readonly"),done=transactionDone(tx);
    const [markerRow,rows]=await Promise.all([requestResult(tx.objectStore("vaultMeta").get(ownerMetaId)),requestResult(tx.objectStore(store).getAll())]);
    await done;
    const marker=markerRow?.value;
    if(marker?.status!=="active"||marker.ownerUid!==ownerUid||marker.namespace!=="familyOwnerVault"||!Array.isArray(marker.profileIds)||!marker.profileIds.includes("owner")||!marker.counts||DATASETS.some(dataset=>!Number.isSafeInteger(marker.counts[dataset])||marker.counts[dataset]<0))throw new Error("El namespace owner-scoped no está activado y verificado.");
    const owned=(rows||[]).filter(row=>row?.ownerUid===ownerUid);
    if(owned.some(row=>!marker.profileIds.includes(row.profileId)))throw new Error("El namespace contiene una fila de perfil ajeno al manifiesto.");
    if(owned.some(row=>{try{assertRow(row,ownerUid);return false;}catch{return true;}}))throw new Error("El namespace contiene una fila dañada o no cifrada.");
    if(owned.length!==marker.counts[name])throw new Error("El conteo del conjunto owner-scoped no coincide con su marcador.");
    return owned;
  }
  async function get(name,id){
    if(typeof id!=="string"||!id)throw new TypeError("ID físico inválido.");
    const store=storeFor(name),tx=db.transaction(["vaultMeta",store],"readonly"),done=transactionDone(tx);
    const [markerRow,rows]=await Promise.all([requestResult(tx.objectStore("vaultMeta").get(ownerMetaId)),requestResult(tx.objectStore(store).getAll())]);
    await done;
    const marker=markerRow?.value;
    if(marker?.status!=="active"||marker.ownerUid!==ownerUid||marker.namespace!=="familyOwnerVault"||!Array.isArray(marker.profileIds)||!marker.profileIds.includes("owner")||!marker.counts||DATASETS.some(dataset=>!Number.isSafeInteger(marker.counts[dataset])||marker.counts[dataset]<0))throw new Error("El namespace owner-scoped no está activado y verificado.");
    const owned=(rows||[]).filter(item=>item?.ownerUid===ownerUid);
    if(owned.length!==marker.counts[name])throw new Error("El conteo del conjunto owner-scoped no coincide con su marcador.");
    if(owned.some(item=>{try{assertRow(item,ownerUid);return !marker.profileIds.includes(item.profileId);}catch{return true;}}))throw new Error("El conjunto owner-scoped contiene una fila dañada o fuera del manifiesto.");
    const row=owned.find(item=>item.id===id);
    return row;
  }
  async function applyBatch({puts=[],deletes=[],expects=[]}={}){
    if(!Array.isArray(expects))throw new TypeError("Precondiciones owner-scoped inválidas.");
    if(!Array.isArray(puts)||!Array.isArray(deletes))throw new TypeError("Lote owner-scoped inválido.");
    const normalizedPuts=puts.map(entry=>{
      const store=storeFor(entry?.dataset);assertRow(entry.row,ownerUid);return {store,row:entry.row};
    });
    const normalizedExpects=expects.map(entry=>{
      const store=storeFor(entry?.dataset);
      if(typeof entry.id!=="string"||!entry.id||!(entry.expected===null||entry.expected===undefined||
         (entry.expected&&typeof entry.expected==="object"&&!Array.isArray(entry.expected))))
        throw new Error("Precondición de fila owner-scoped inválida.");
      if(entry.expected!==null&&entry.expected!==undefined)assertRow(entry.expected,ownerUid);
      return {store,id:entry.id,expected:entry.expected??null};
    });
    const normalizedDeletes=deletes.map(entry=>{
      const store=storeFor(entry?.dataset);
      if(typeof entry.id!=="string"||!entry.id)throw new Error("ID de eliminación inválido.");
      return {store,id:entry.id};
    });
    const putKeys=normalizedPuts.map(({store,row})=>`${store}\u0000${row.id}`);
    if(new Set(putKeys).size!==putKeys.length)throw new Error("El lote contiene IDs físicos duplicados.");
    const deleteKeys=normalizedDeletes.map(({store,id})=>`${store}\u0000${id}`);
    if(new Set(deleteKeys).size!==deleteKeys.length||deleteKeys.some(key=>putKeys.includes(key)))throw new Error("El lote contiene operaciones contradictorias sobre una misma fila.");
    const expectationKeys=normalizedExpects.map(({store,id})=>JSON.stringify([store,id]));
    if(new Set(expectationKeys).size!==expectationKeys.length)throw new Error("Precondiciones duplicadas en lote owner-scoped.");
    const names=[...new Set([...normalizedPuts.map(x=>x.store),...normalizedDeletes.map(x=>x.store),
      ...normalizedExpects.map(x=>x.store),"vaultMeta"])];
    if(!names.length)return;
    const tx=db.transaction(names,"readwrite"),done=transactionDone(tx),meta=tx.objectStore("vaultMeta");
    try{
      const marker=(await requestResult(meta.get(ownerMetaId)))?.value;
      if(marker?.status!=="active"||marker.ownerUid!==ownerUid||marker.namespace!=="familyOwnerVault"||
         !Array.isArray(marker.profileIds)||!marker.profileIds.includes("owner"))throw new Error("Escritura rechazada: namespace owner-scoped no activo.");
      for(const {store,id,expected} of normalizedExpects){
        const current=(await requestResult(tx.objectStore(store).get(id)))??null;
        if(stable(current)!==stable(expected))throw new Error("Conflicto owner-scoped: la fila cambió desde su lectura; reintenta la mutación.");
      }
      for(const {store,row} of normalizedPuts){
        if(!marker.profileIds.includes(row.profileId))throw new Error("La fila pertenece a un perfil fuera del manifiesto activo.");
        const target=tx.objectStore(store),existing=await requestResult(target.get(row.id));
        if(existing&&existing.ownerUid!==ownerUid)throw new Error("Se rechazó sobrescribir una fila física de otro propietario.");
        target.put(structuredClone(row));
      }
      for(const {store,id} of normalizedDeletes){
        const target=tx.objectStore(store),existing=await requestResult(target.get(id));
        if(existing&&existing.ownerUid!==ownerUid)throw new Error("Se rechazó eliminar una fila de otro propietario.");
        target.delete(id);
      }
      const counts={...marker.counts};
      for(const name of DATASETS){
        if(!names.includes(STORES[name]))continue;
        const rows=await requestResult(tx.objectStore(STORES[name]).getAll());
        counts[name]=rows.filter(row=>row?.ownerUid===ownerUid).length;
      }
      meta.put({id:ownerMetaId,value:{...marker,counts,updatedAt:new Date().toISOString()}});
      await done;
    }catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
  }
  return Object.freeze({
    ownerUid,
    async get(name,id){return get(name,id);},
    async getAll(name){return getAll(name);},
    async put(name,row){return applyBatch({puts:[{dataset:name,row}]});},
    async delete(name,id){return applyBatch({deletes:[{dataset:name,id}]});},
    async applyBatch(batch){return applyBatch(batch);},
    async snapshot(){
      // Read the activation marker and all seven datasets in one readonly
      // transaction. A marker read in a prior transaction could otherwise be
      // paired with rows from a later activation or mutation.
      const names=["vaultMeta",...DATASETS.map(name=>STORES[name])];
      const tx=db.transaction(names,"readonly"),done=transactionDone(tx);
      const [markerRow,...values]=await Promise.all([
        requestResult(tx.objectStore("vaultMeta").get(ownerMetaId)),
        ...DATASETS.map(name=>requestResult(tx.objectStore(STORES[name]).getAll()))
      ]);
      await done;
      const marker=markerRow?.value;
      if(marker?.status!=="active"||marker.ownerUid!==ownerUid||marker.namespace!=="familyOwnerVault"||
         !Array.isArray(marker.profileIds)||!marker.profileIds.includes("owner")||!marker.counts||
         DATASETS.some(name=>!Number.isSafeInteger(marker.counts[name])||marker.counts[name]<0)){
        throw new Error("El namespace owner-scoped no está activado y verificado.");
      }
      const datasets=Object.fromEntries(DATASETS.map((name,index)=>{
        const rows=values[index].filter(row=>row?.ownerUid===ownerUid);
        if(rows.some(row=>!marker.profileIds.includes(row.profileId)))throw new Error("Fila de perfil desconocido en snapshot owner-scoped.");
        if(rows.some(row=>{try{assertRow(row,ownerUid);return false;}catch{return true;}})){
          throw new Error("El snapshot contiene una fila dañada o no cifrada.");
        }
        return [name,rows];
      }));
      const counts=Object.fromEntries(DATASETS.map(name=>[name,datasets[name].length]));
      if(stable(counts)!==stable(marker.counts))throw new Error("Los conteos activos owner-scoped no coinciden con el marcador.");
      return Object.freeze({ownerUid,profileIds:Object.freeze([...marker.profileIds]),counts:Object.freeze(counts),datasets:Object.freeze(datasets)});
    }
  });
}
export const FAMILY_OWNER_VAULT_REPOSITORY=Object.freeze({
  version:1,stores:STORES,datasets:DATASETS,ownerBound:true,encryptedRowsOnly:true,
  atomicBatch:true,activationManagedExternally:true,liveRoutingIntegrated:false
});
