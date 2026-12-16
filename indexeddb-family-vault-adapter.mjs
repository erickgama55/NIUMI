/** Dedicated side-by-side IndexedDB stores for per-profile vault migration.
 * These stores are staging-only. The active application runtime does not read
 * them until a separately reviewed atomic cutover is implemented.
 */
const SOURCES=Object.freeze({records:"records",prefs:"prefs",outbox:"outbox"});
const TARGET_NAMES=Object.freeze(Object.fromEntries(["familyVaultRecords","familyVaultPreferences","familyVaultOutbox"].map(name=>[name,name])));
const STORES=Object.freeze({
  records:"familyVaultRecords",
  prefs:"familyVaultPreferences",
  outbox:"familyVaultOutbox"
});
function assertName(name,allowed){
  if(!Object.prototype.hasOwnProperty.call(allowed,name)) throw new Error("Almacén no permitido: "+name);
  return allowed[name];
}
function requestResult(request){
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error("Error de IndexedDB."));
  });
}
function transactionDone(tx){
  return new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error||new Error("Transacción IndexedDB abortada."));
    tx.onerror=()=>reject(tx.error||new Error("Error de transacción IndexedDB."));
  });
}
export function createIndexedDbFamilyVaultMigrationAdapter(db){
  if(!db||typeof db.transaction!=="function") throw new TypeError("Se requiere una conexión IndexedDB abierta.");
  return {
    async readAll(name){
      const store=assertName(name,{...SOURCES,...STORES,...Object.fromEntries(Object.values(STORES).map(x=>[x,x]))});
      const tx=db.transaction(store,"readonly"),done=transactionDone(tx);
      const rows=await requestResult(tx.objectStore(store).getAll());
      await done;
      return rows||[];
    },
    async clear(name){
      const store=assertName(name,{...STORES,...TARGET_NAMES}),tx=db.transaction(store,"readwrite"),done=transactionDone(tx);
      tx.objectStore(store).clear();
      await done;
    },
    async put(name,row){
      const store=assertName(name,{...STORES,...TARGET_NAMES});
      if(!row||row.familyEncrypted!==true||!row.id||!row.profileId) throw new Error("Solo se aceptan filas cifradas con perfil explícito.");
      const tx=db.transaction(store,"readwrite"),done=transactionDone(tx);
      tx.objectStore(store).put(row);
      await done;
    },
    async writeMeta(key,value){
      if(key!=="familyVaultMigration") throw new Error("Metadato no permitido.");
      const tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx);
      tx.objectStore("vaultMeta").put({id:key,value});
      await done;
    },
    async readMeta(key){
      if(key!=="familyVaultMigration") throw new Error("Metadato no permitido.");
      const tx=db.transaction("vaultMeta","readonly"),done=transactionDone(tx);
      const row=await requestResult(tx.objectStore("vaultMeta").get(key));
      await done;
      return row?.value||null;
    }
  };
}
export const FAMILY_VAULT_MIGRATION_INDEXEDDB_STORES=STORES;
