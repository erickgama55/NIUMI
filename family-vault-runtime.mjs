/**
 * Family profile vault runtime.
 *
 * The family cutover namespace remains isolated until every staged row has
 * been authenticated with the family DEK and every profile payload has been
 * authenticated with its own data key. Activation is a single IndexedDB
 * transaction which writes the cutover status and the active namespace marker.
 * Legacy stores and restore staging are never modified.
 */
import { EncryptedVaultRepository } from "./vault-repository.mjs";
import { VaultStorageService } from "./vault-storage.mjs";
import { ProfileEncryptedStorage } from "./profile-encrypted-storage.mjs";
import { FamilyProfileKeyring, familyProfileDescriptorsFromState } from "./family-profile-keyring.mjs";
import { authenticateFamilyAdmin, authenticateFamilyProfile } from "./family-profiles.mjs";

const META_CUTOVER = "familyVaultCutover";
const META_ACTIVE = "familyVaultActive";
const STORE_MAP = Object.freeze({
  vaultRecords: "profileVaultRecords",
  vaultPreferences: "profileVaultPreferences",
  vaultOutbox: "profileVaultOutbox"
});
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
const requestValue = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Error de IndexedDB."));
});
const transactionDone = tx => new Promise((resolve,reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Transacción IndexedDB abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error de transacción IndexedDB."));
});

function createProfileNamespaceAdapter(db) {
  const physical = name => {
    const store = STORE_MAP[name];
    if (!store || !db.objectStoreNames?.contains?.(store)) throw new Error("El namespace familiar no está disponible en esta versión de IndexedDB.");
    return store;
  };
  return {
    async get(name,id) {
      const store=physical(name),tx=db.transaction(store,"readonly"),done=transactionDone(tx);
      const row=await requestValue(tx.objectStore(store).get(id)); await done; return row;
    },
    async getAll(name) {
      const store=physical(name),tx=db.transaction(store,"readonly"),done=transactionDone(tx);
      const rows=await requestValue(tx.objectStore(store).getAll()); await done; return rows||[];
    },
    async put(name,row) {
      const store=physical(name);
      if(row?.encrypted!==true||!row.envelope||typeof row.id!=="string") throw new Error("El namespace familiar solo admite sobres cifrados.");
      const tx=db.transaction(store,"readwrite"),done=transactionDone(tx);
      tx.objectStore(store).put(row); await done;
    },
    async delete(name,id) {
      const store=physical(name),tx=db.transaction(store,"readwrite"),done=transactionDone(tx);
      tx.objectStore(store).delete(id); await done;
    },
    async clear(name) {
      const store=physical(name),tx=db.transaction(store,"readwrite"),done=transactionDone(tx);
      tx.objectStore(store).clear(); await done;
    },
    async applyBatch({puts=[],deletes=[]}={}) {
      if(!Array.isArray(puts)||!Array.isArray(deletes)) throw new TypeError("Lote familiar inválido.");
      const mappedPuts=puts.map(entry=>{
        const store=physical(entry.store);
        if(entry.row?.encrypted!==true||!entry.row.envelope||typeof entry.row.id!=="string") throw new Error("El lote solo admite sobres cifrados.");
        return {store,row:entry.row};
      });
      const mappedDeletes=deletes.map(entry=>({store:physical(entry.store),id:entry.id}));
      if(mappedDeletes.some(entry=>typeof entry.id!=="string"||!entry.id)) throw new Error("ID de eliminación inválido.");
      const names=[...new Set([...mappedPuts.map(x=>x.store),...mappedDeletes.map(x=>x.store)])];
      if(!names.length) return;
      const tx=db.transaction(names,"readwrite"),done=transactionDone(tx);
      for(const entry of mappedPuts) tx.objectStore(entry.store).put(entry.row);
      for(const entry of mappedDeletes) tx.objectStore(entry.store).delete(entry.id);
      await done;
    }
  };
}

async function readMeta(db,id) {
  const tx=db.transaction("vaultMeta","readonly"),done=transactionDone(tx);
  const row=await requestValue(tx.objectStore("vaultMeta").get(id)); await done;
  return row?.value || null;
}

/**
 * Commit activation only if the verified staging fingerprint is unchanged.
 * Both metadata records are written in one readwrite transaction.
 */
async function commitActivation(db,status) {
  const tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),store=tx.objectStore("vaultMeta");
  const currentRequest=store.get(META_CUTOVER);
  currentRequest.onsuccess=()=>{
    const current=currentRequest.result?.value;
    if(!current || !["verified-not-activated","active"].includes(current.status) ||
       current.sourceFingerprint!==status.sourceFingerprint ||
       stable(current.profileIds)!==stable(status.profileIds) ||
       stable(current.counts)!==stable(status.counts)) {
      try { tx.abort(); } catch {}
      return;
    }
    const markerRequest=store.get(META_ACTIVE);
    markerRequest.onsuccess=()=>{
      const marker=markerRequest.result?.value;
      if(marker && (marker.sourceFingerprint!==status.sourceFingerprint ||
          stable(marker.profileIds)!==stable(status.profileIds))) {
        try { tx.abort(); } catch {}
        return;
      }
      const activatedAt=marker?.activatedAt || new Date().toISOString();
      const active={version:1,status:"active",namespace:"profileVault",sourceFingerprint:status.sourceFingerprint,
        profileIds:status.profileIds,counts:status.counts,activatedAt};
      store.put({id:META_ACTIVE,value:active});
      store.put({id:META_CUTOVER,value:{...current,status:"active",activatedAt}});
    };
  };
  await done;
  return readMeta(db,META_ACTIVE);
}

async function commitRollback(db,expectedFingerprint) {
  const tx=db.transaction("vaultMeta","readwrite"),done=transactionDone(tx),store=tx.objectStore("vaultMeta");
  const currentRequest=store.get(META_CUTOVER);
  currentRequest.onsuccess=()=>{
    const current=currentRequest.result?.value;
    const markerRequest=store.get(META_ACTIVE);
    markerRequest.onsuccess=()=>{
      const marker=markerRequest.result?.value;
      if(current?.status!=="active"||marker?.status!=="active"||
         current.sourceFingerprint!==expectedFingerprint||marker.sourceFingerprint!==expectedFingerprint) {
        try { tx.abort(); } catch {}
        return;
      }
      const rolledBackAt=new Date().toISOString();
      store.put({id:META_CUTOVER,value:{...current,status:"verified-not-activated",rolledBackAt}});
      store.put({id:META_ACTIVE,value:{...marker,status:"rolled-back",rolledBackAt}});
    };
  };
  await done;
  return {status:"rolled-back",sourceFingerprint:expectedFingerprint};
}

export class FamilyVaultRuntime {
  constructor({db}) {
    if(!db||typeof db.transaction!=="function") throw new TypeError("Se requiere IndexedDB abierta.");
    this.db=db;
    this.repository=null;
    this.base=null;
    this.keyring=null;
    this.storage=null;
    this.activeProfileId=null;
    this.familyVaultKey=null;
    this.state="locked";
  }
  async #prepare(familyVaultKey) {
    if(!familyVaultKey) throw new TypeError("La clave de la bóveda familiar es obligatoria.");
    const adapter=createProfileNamespaceAdapter(this.db);
    const repository=new EncryptedVaultRepository({adapter,key:familyVaultKey});
    const base=new VaultStorageService(repository);
    const [records,preferences,outbox]=await Promise.all([base.allRecords(),base.allPreferences(),base.allOutbox()]);
    const familyAccessState=await base.getPreference("_familyAccessState");
    if(!familyAccessState||!Array.isArray(familyAccessState.profiles)||!familyAccessState.ownerDataKey) {
      repository.lock(); throw new Error("Falta el manifiesto de acceso familiar cifrado.");
    }
    const descriptors=familyProfileDescriptorsFromState(familyAccessState);
    const profileIds=Object.keys(descriptors).sort();
    if(!profileIds.includes("owner")||new Set(profileIds).size!==profileIds.length) {
      repository.lock(); throw new Error("El manifiesto de perfiles es inválido.");
    }
    return {repository,base,records,preferences,outbox,familyAccessState,descriptors,profileIds,
      keyring:new FamilyProfileKeyring({familyVaultKey,descriptors})};
  }
  async activate({familyVaultKey,masterPin,profileId="owner",pin}) {
    this.lock();
    const status=await readMeta(this.db,META_CUTOVER);
    if(status?.status!=="verified-not-activated"&&status?.status!=="active") {
      throw new Error("El cutover familiar no está verificado; no se puede activar.");
    }
    const prepared=await this.#prepare(familyVaultKey);
    try {
      if(stable(prepared.profileIds)!==stable([...status.profileIds].sort())) throw new Error("Los perfiles del manifiesto no coinciden con el staging.");
      const counts={records:prepared.records.length,preferences:prepared.preferences.length,outbox:prepared.outbox.length};
      if(stable(counts)!==stable(status.counts)) throw new Error("Los conteos del namespace familiar no coinciden con el staging verificado.");
      const admin=await authenticateFamilyAdmin(prepared.familyAccessState,masterPin);
      await prepared.base.setPreference("_familyAccessState",admin.state);
      if(!admin.authenticated) throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto; la activación familiar fue rechazada.");
      prepared.familyAccessState=admin.state;
      await prepared.keyring.unlockAllForAdministrator();
      // Authenticate every profile envelope before the marker can be committed.
      for(const id of prepared.profileIds) {
        const facade=new ProfileEncryptedStorage({base:prepared.base,activeProfileId:()=>id,keyResolver:key=>prepared.keyring.getKey(key),canReadInternalPreference:()=>id==="owner"});
        await facade.allRecords(); await facade.allPreferences(); await facade.allOutbox();
      }
      prepared.keyring.lock();
      const marker=await commitActivation(this.db,status);
      if(marker?.status!=="active"||marker.sourceFingerprint!==status.sourceFingerprint) throw new Error("No se pudo confirmar el marcador de activación.");
      const access=profileId==="owner"
        ? await authenticateFamilyAdmin(prepared.familyAccessState,pin)
        : await authenticateFamilyProfile(prepared.familyAccessState,profileId,pin);
      await prepared.base.setPreference("_familyAccessState",access.state);
      if(!access.authenticated) throw new Error(access.reason==="locked"?"Acceso temporalmente bloqueado.":"PIN del perfil incorrecto.");
      prepared.familyAccessState=access.state;
      await prepared.keyring.unlockProfile(profileId);
      this.#install(prepared,profileId);
      return {state:this.state,profileId,counts};
    } catch(error) { prepared.keyring.lock(); prepared.repository.lock(); throw error; }
  }
  async unlockProfile({familyVaultKey,profileId,pin}) {
    const marker=await readMeta(this.db,META_ACTIVE);
    const status=await readMeta(this.db,META_CUTOVER);
    if(marker?.status!=="active"||marker.namespace!=="profileVault"||
       status?.status!=="active"||marker.sourceFingerprint!==status.sourceFingerprint||
       stable(marker.profileIds)!==stable(status.profileIds) ||
       stable(marker.counts)!==stable(status.counts)) {
      throw new Error("La bóveda familiar no tiene una activación íntegra. Acceso bloqueado.");
    }
    const prepared=await this.#prepare(familyVaultKey);
    try {
      const actualCounts={records:prepared.records.length,preferences:prepared.preferences.length,outbox:prepared.outbox.length};
      if(stable(actualCounts)!==stable(marker.counts)) throw new Error("Los conteos del namespace activo cambiaron; acceso bloqueado.");
      if(stable(prepared.profileIds)!==stable([...marker.profileIds].sort())) throw new Error("El manifiesto activo no coincide con las claves disponibles.");
      if(!prepared.profileIds.includes(profileId)) throw new Error("El perfil solicitado no existe en la bóveda familiar.");
      const access=profileId==="owner"
        ? await authenticateFamilyAdmin(prepared.familyAccessState,pin)
        : await authenticateFamilyProfile(prepared.familyAccessState,profileId,pin);
      await prepared.base.setPreference("_familyAccessState",access.state);
      if(!access.authenticated) throw new Error(access.reason==="locked"?"Acceso temporalmente bloqueado.":"PIN incorrecto.");
      prepared.familyAccessState=access.state;
      await prepared.keyring.unlockProfile(profileId);
      this.lock();
      this.#install(prepared,profileId);
      return {state:this.state,profileId};
    } catch(error) { prepared.keyring.lock(); prepared.repository.lock(); throw error; }
  }
  #install(prepared,profileId) {
    this.repository=prepared.repository; this.base=prepared.base; this.keyring=prepared.keyring;
    this.familyVaultKey=prepared.keyring.familyVaultKey; this.activeProfileId=profileId;
    this.profiles=[{id:"owner",name:"Perfil principal"},...prepared.familyAccessState.profiles.map(profile=>({id:profile.id,name:profile.name}))];
    this.storage=new ProfileEncryptedStorage({base:this.base,activeProfileId:()=>this.activeProfileId,
      keyResolver:id=>this.keyring.getKey(id),canReadInternalPreference:()=>this.activeProfileId==="owner"});
    this.state="ready";
  }
  async rollbackActivation() {
    const marker=await readMeta(this.db,META_ACTIVE);
    if(marker?.status!=="active"||!marker.sourceFingerprint) throw new Error("No hay una activación familiar vigente que revertir.");
    const result=await commitRollback(this.db,marker.sourceFingerprint);
    this.lock();
    return result;
  }
  lock() {
    this.keyring?.lock(); this.repository?.lock();
    this.repository=null; this.base=null; this.keyring=null; this.storage=null;
    this.familyVaultKey=null; this.activeProfileId=null; this.profiles=[]; this.state="locked";
  }
  listProfiles() {
    if(this.state!=="ready") throw new Error("La bóveda familiar está bloqueada.");
    return this.profiles.map(profile=>({...profile}));
  }
  getStorage() {
    if(this.state!=="ready"||!this.storage) throw new Error("La bóveda familiar está bloqueada.");
    return this.storage;
  }
}
