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
import { createIndexedDbFamilyVaultInboxAdapter } from "./indexeddb-family-vault-inbox-adapter.mjs";
import { authenticateFamilyVaultInboxRows } from "./family-vault-inbox-authentication.mjs";
import { reserveFamilyVaultVectorClock, familyVaultClockKey } from "./family-vault-vector-clock-store.mjs";
import { FamilyProfileKeyring, familyProfileDescriptorsFromState, addFamilyProfileWithDataKey } from "./family-profile-keyring.mjs";
import { authenticateFamilyAdmin, authenticateFamilyProfile, renameFamilyProfile, rotateFamilyMasterPin, removeFamilyProfileFromState } from "./family-profiles.mjs";
import {
  readAuthenticatedFamilyVaultEpoch, createGenesisFamilyVaultEpoch,
  buildNextFamilyVaultEpoch, buildFamilyVaultEpochProfileGrowth,
  FAMILY_VAULT_EPOCH_META_ID
} from "./family-vault-epoch-store.mjs";
import { signFamilyVaultEpochOperation, verifyFamilyVaultEpochOperation } from "./family-vault-epoch-crypto.mjs";

const META_CUTOVER = "familyVaultCutover";
const META_ACTIVE = "familyVaultActive";
const STORE_MAP = Object.freeze({
  vaultRecords: "profileVaultRecords",
  vaultPreferences: "profileVaultPreferences",
  vaultOutbox: "profileVaultOutbox"
});
const RESTORE_STORE_MAP = Object.freeze({
  vaultRecords: "familyRestoreVaultRecords",
  vaultPreferences: "familyRestoreVaultPreferences",
  vaultOutbox: "familyRestoreVaultOutbox"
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
const CAUSAL_DEVICE_ID=/^[A-Za-z0-9_-]{8,128}$/;
function assertCausalClock(clock) {
  if(!clock||typeof clock!=="object"||Array.isArray(clock)) throw new Error("Reloj causal inválido.");
  const entries=Object.entries(clock);
  if(entries.length<1) throw new Error("El reloj causal debe incluir al menos un dispositivo.");
  if(entries.length>64) throw new Error("El reloj causal excede el límite de dispositivos.");
  for(const [deviceId,count] of entries) {
    if(!CAUSAL_DEVICE_ID.test(deviceId)||!Number.isSafeInteger(count)||count<1) {
      throw new Error("Contador causal inválido.");
    }
  }
}
function assertCausalEntry(entry) {
  if(!entry||typeof entry!=="object"||Array.isArray(entry)||
     typeof entry.opId!=="string"||!entry.opId||entry.opId.length>512||
     !["record","preference"].includes(entry.entity)||!["upsert","delete"].includes(entry.action)) {
    throw new Error("Entrada de frontera causal inválida.");
  }
  assertCausalClock(entry.clock);
}
// Device IDs such as "__proto__", "constructor" or "toString" are valid
// causal identities, so counters must be read as own properties only;
// inherited Object.prototype members must never count as causal history.
function compareCausalClocks(left,right) {
  const ids=new Set([...Object.keys(left||{}),...Object.keys(right||{})]);
  let ahead=false,behind=false;
  for(const id of ids) {
    const a=left&&Object.hasOwn(left,id)?left[id]:0;
    const b=right&&Object.hasOwn(right,id)?right[id]:0;
    if(a>b)ahead=true;
    if(a<b)behind=true;
  }
  return ahead&&behind?"concurrent":ahead?"after":behind?"before":"equal";
}
function mergeCausalClocks(base,...clocks) {
  const merged=new Map(Object.entries(base||{}));
  for(const clock of clocks) for(const [deviceId,count] of Object.entries(clock||{})) {
    merged.set(deviceId,Math.max(merged.get(deviceId)||0,count));
  }
  if(merged.size>64) throw new Error("La unión de relojes causales excede el límite de dispositivos.");
  return Object.fromEntries([...merged.entries()].sort(([a],[b])=>a.localeCompare(b)));
}
function persistedFrontier(causalRow) {
  if(causalRow?.frontier!==undefined&&!Array.isArray(causalRow.frontier)) {
    throw new Error("La frontera causal persistida está dañada.");
  }
  if(causalRow?.clock!==undefined) assertCausalClock(causalRow.clock);
  const frontier=Array.isArray(causalRow?.frontier)&&causalRow.frontier.length
    ? causalRow.frontier
    : causalRow?.lastApplied?[causalRow.lastApplied]:[];
  if(frontier.length>256) throw new Error("La frontera causal excede el límite de operaciones.");
  for(const entry of frontier) assertCausalEntry(entry);
  return frontier;
}
const transactionDone = tx => new Promise((resolve,reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Transacción IndexedDB abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error de transacción IndexedDB."));
});

export function createProfileNamespaceAdapter(db, storeMap=STORE_MAP) {
  const physical = name => {
    const store = storeMap[name];
    if (!store || !db.objectStoreNames?.contains?.(store)) throw new Error("El namespace familiar no está disponible en esta versión de IndexedDB.");
    return store;
  };
  const isActiveNamespace = storeMap === STORE_MAP;
  // Live mutations change row counts; the activation markers must follow in
  // the same transaction or the next unlockProfile would reject its own
  // namespace as tampered after the first saved record.
  const refreshMarkerCounts = async tx => {
    for (let i = 0; i < 20 && !tx.error; i++) await Promise.resolve();
    if (tx.error) throw tx.error;
    if (!isActiveNamespace || !markerStores.length) return;
    const meta = tx.objectStore("vaultMeta");
    const [cutoverRow, activeRow] = await Promise.all([
      requestValue(meta.get(META_CUTOVER)), requestValue(meta.get(META_ACTIVE))]);
    const cutover = cutoverRow?.value, active = activeRow?.value;
    if (cutover?.status !== "active" || active?.status !== "active" ||
        active.namespace !== "profileVault" ||
        cutover.sourceFingerprint !== active.sourceFingerprint) return;
    const [records, preferences, outbox] = await Promise.all([
      requestValue(tx.objectStore(STORE_MAP.vaultRecords).getAll()),
      requestValue(tx.objectStore(STORE_MAP.vaultPreferences).getAll()),
      requestValue(tx.objectStore(STORE_MAP.vaultOutbox).getAll())]);
    const counts = { records: records.length, preferences: preferences.length, outbox: outbox.length };
    const updatedAt = new Date().toISOString();
    meta.put({ id: META_CUTOVER, value: { ...cutover, counts, updatedAt } });
    meta.put({ id: META_ACTIVE, value: { ...active, counts, updatedAt } });
  };
  const markerStores = isActiveNamespace &&
      db.objectStoreNames?.contains?.("vaultMeta") &&
      Object.values(STORE_MAP).every(store => db.objectStoreNames?.contains?.(store))
    ? [...Object.values(STORE_MAP), "vaultMeta"] : [];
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
      const tx=db.transaction([...new Set([store,...markerStores])],"readwrite"),done=transactionDone(tx);
      try { tx.objectStore(store).put(row); await refreshMarkerCounts(tx); await done; }
      catch(error){ try{tx.abort();}catch{} try{await done;}catch{} throw error; }
    },
    async delete(name,id) {
      const store=physical(name);
      const tx=db.transaction([...new Set([store,...markerStores])],"readwrite"),done=transactionDone(tx);
      try { tx.objectStore(store).delete(id); await refreshMarkerCounts(tx); await done; }
      catch(error){ try{tx.abort();}catch{} try{await done;}catch{} throw error; }
    },
    async clear(name) {
      const store=physical(name);
      const tx=db.transaction([...new Set([store,...markerStores])],"readwrite"),done=transactionDone(tx);
      try { tx.objectStore(store).clear(); await refreshMarkerCounts(tx); await done; }
      catch(error){ try{tx.abort();}catch{} try{await done;}catch{} throw error; }
    },
    supportsLocalCausalUpdate:true,
    async applyBatch({puts=[],deletes=[],localCausalUpdate=null,localCausalUpdates=null}={}) {
      if(!Array.isArray(puts)||!Array.isArray(deletes)) throw new TypeError("Lote familiar inválido.");
      const causalUpdates=[...(localCausalUpdate?[localCausalUpdate]:[]),
        ...(localCausalUpdates||[])];
      if(localCausalUpdates!==null&&!Array.isArray(localCausalUpdates)) {
        throw new Error("Estado causal local inválido.");
      }
      const mappedPuts=puts.map(entry=>{
        const store=physical(entry.store);
        if(entry.row?.encrypted!==true||!entry.row.envelope||typeof entry.row.id!=="string") throw new Error("El lote solo admite sobres cifrados.");
        return {store,row:entry.row};
      });
      const mappedDeletes=deletes.map(entry=>({store:physical(entry.store),id:entry.id}));
      if(mappedDeletes.some(entry=>typeof entry.id!=="string"||!entry.id)) throw new Error("ID de eliminación inválido.");
      const causalEntries=[];
      for(const operation of causalUpdates) {
        if(!operation||typeof operation.profileId!=="string"||!operation.profileId||
           typeof operation.id!=="string"||!operation.id||operation.id.length>512||
           !["record","preference"].includes(operation.entity)||!["upsert","delete"].includes(operation.action)||
           typeof operation.opId!=="string"||!operation.opId||operation.opId.length>512) {
          throw new Error("Estado causal local inválido.");
        }
        assertCausalClock(operation.clock);
        causalEntries.push({operation,
          key:await familyVaultClockKey(operation.profileId,operation.entity+":"+operation.id)});
      }
      const names=[...new Set([...mappedPuts.map(x=>x.store),...mappedDeletes.map(x=>x.store),
        ...markerStores,
        ...(causalEntries.length?["profileVaultClocks"]:[])])];
      if(!names.length) return;
      const tx=db.transaction(names,"readwrite"),done=transactionDone(tx);
      try {
        if(causalEntries.length) {
          // Each local edit joins the causal frontier in the same transaction
          // as its domain row and outbox entry, so a remote operation that is
          // concurrent with it is later detected as a conflict instead of
          // silently overwriting it. Branches the local clock does not
          // dominate (e.g. a remote commit that landed after the local clock
          // was reserved) stay in the frontier. An unresolved conflict branch
          // also stays even when the reserved local clock dominates it: the
          // clock inherits the frontier union, but the user never saw that
          // branch's value, so a plain local edit is not its resolution.
          const clocks=tx.objectStore("profileVaultClocks");
          for(const {operation,key:causalKey} of causalEntries) {
            const causalRow=await requestValue(clocks.get(causalKey));
            const frontier=persistedFrontier(causalRow);
            const localEntry={opId:operation.opId,action:operation.action,
              entity:operation.entity,clock:operation.clock,
              appliedAt:new Date().toISOString()};
            const retained=frontier.filter(entry=>
              entry.opId!==localEntry.opId&&
              (compareCausalClocks(localEntry.clock,entry.clock)!=="after"||
               entry.opId!==causalRow?.lastApplied?.opId));
            retained.push(localEntry);
            if(retained.length>256) throw new Error("La frontera causal excede el límite de operaciones.");
            clocks.put({...causalRow,id:causalKey,version:1,
              clock:mergeCausalClocks(causalRow?.clock,localEntry.clock),
              lastApplied:localEntry,frontier:retained});
          }
        }
        for(const entry of mappedPuts) tx.objectStore(entry.store).put(entry.row);
        for(const entry of mappedDeletes) tx.objectStore(entry.store).delete(entry.id);
        await refreshMarkerCounts(tx);
        await done;
      } catch(error) {
        try{tx.abort();}catch{}
        let doneError=null; try{await done;}catch(e){doneError=e;}
        throw (error&&error.message!=="Transaction aborted")?error:((doneError&&doneError.message!=="Transaction aborted")?doneError:(tx.error||error));
      }
    },
    async applyBatchWithInbox({puts=[],deletes=[],inboxUpdate,causalStateUpdate,expectedEpoch=null}={}) {
      if(!Array.isArray(puts)||!Array.isArray(deletes)||!inboxUpdate||
         typeof inboxUpdate.id!=="string"||typeof inboxUpdate.expectedOpId!=="string"||typeof inboxUpdate.expectedPacketFingerprint!=="string"||
         !["applied","ignored","conflict"].includes(inboxUpdate.status)) {
        throw new Error("Confirmación atómica del inbox inválida.");
      }
      const mappedPuts=puts.map(entry=>{
        const store=physical(entry.store);
        if(entry.row?.encrypted!==true||!entry.row.envelope||typeof entry.row.id!=="string") throw new Error("El lote solo admite sobres cifrados.");
        return {store,row:entry.row};
      });
      const mappedDeletes=deletes.map(entry=>{
        const store=physical(entry.store);
        if(typeof entry.id!=="string"||!entry.id) throw new Error("ID de eliminación inválido.");
        return {store,id:entry.id};
      });
      if(causalStateUpdate) {
        const operation=causalStateUpdate.operation;
        if(typeof causalStateUpdate.id!=="string"||causalStateUpdate.profileId!==inboxUpdate.expectedProfileId||
           !operation||typeof operation.id!=="string"||!operation.id||operation.id.length>512||
           !["record","preference"].includes(operation.entity)||!["upsert","delete"].includes(operation.action)||
           typeof operation.opId!=="string"||!operation.opId||operation.opId.length>512) {
          throw new Error("Estado causal de inbox inválido.");
        }
        assertCausalClock(operation.clock);
      }
      if(expectedEpoch!==null&&(!/^[0-9a-f]{64}$/.test(expectedEpoch.epochId||"")||
         !/^[0-9a-f]{64}$/.test(expectedEpoch.fingerprint||""))) {
        throw new Error("Época esperada inválida para la aplicación atómica.");
      }
      const stores=[...new Set([...mappedPuts.map(x=>x.store),...mappedDeletes.map(x=>x.store),"profileVaultInbox",
        ...markerStores,
        ...(causalStateUpdate?["profileVaultClocks"]:[]),...(expectedEpoch?["vaultMeta"]:[])])];
      const tx=db.transaction(stores,"readwrite");
      const done=transactionDone(tx),inbox=tx.objectStore("profileVaultInbox");
      try {
        if(expectedEpoch) {
          // Re-check the authenticated epoch inside the same transaction
          // that mutates domain rows: closes the auth-to-apply race where
          // a restore advances the epoch between the two steps.
          const epochRecord=await requestValue(tx.objectStore("vaultMeta").get(FAMILY_VAULT_EPOCH_META_ID));
          if(epochRecord?.value?.manifest?.epochId!==expectedEpoch.epochId||
             epochRecord?.value?.fingerprint!==expectedEpoch.fingerprint) {
            throw new Error("La época activa cambió antes de aplicar; operación antigua rechazada.");
          }
        }
        const row=await requestValue(inbox.get(inboxUpdate.id));
        if(!row||row.opId!==inboxUpdate.expectedOpId||row.id!==inboxUpdate.id||row.profileId!==inboxUpdate.expectedProfileId||row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||stable(row.packet)!==inboxUpdate.expectedPacketFingerprint) throw new Error("La fila de inbox no existe o cambió de identidad, perfil o contenido.");
        if(expectedEpoch&&row.epochId!==expectedEpoch.epochId) throw new Error("La fila de inbox pertenece a una época antigua; rechazada.");
        if(row.status&&row.status!=="pending") {
          if(["applied","ignored","conflict"].includes(row.status)) {
            await done;
            return {status:row.status,idempotent:true};
          }
          throw new Error("La fila del inbox ya tiene un estado terminal inválido.");
        }
        let finalStatus=inboxUpdate.status;
        let causalRow=null;
        if(causalStateUpdate) {
          const clocks=tx.objectStore("profileVaultClocks");
          causalRow=await requestValue(clocks.get(causalStateUpdate.id));
          if(causalRow&&(causalRow.epochId??null)!==(expectedEpoch?.epochId??null)) {
            throw new Error("La frontera causal persistida pertenece a otra época.");
          }
          const incoming=causalStateUpdate.operation;
          const appliedEntry={
            opId:incoming.opId,action:incoming.action,entity:incoming.entity,
            clock:incoming.clock,appliedAt:new Date().toISOString()
          };
          const frontier=persistedFrontier(causalRow);
          const mergeClocks=(...clocks)=>mergeCausalClocks(causalRow?.clock,...clocks);
          const compare=compareCausalClocks;
          // The terminal status is derived from the frontier inside this
          // transaction, never trusted from the caller: a caller-supplied
          // "ignored" must not silently drop a dominating operation, and a
          // caller-supplied "conflict" must not retain a stale branch.
          let derivedStatus="applied";
          if(frontier.some(entry=>entry.opId===incoming.opId)) derivedStatus="ignored";
          else if(frontier.length) {
            const relations=frontier.map(entry=>compare(incoming.clock,entry.clock));
            if(relations.includes("before")) derivedStatus="ignored";
            else if(relations.includes("concurrent")||relations.includes("equal")) derivedStatus="conflict";
          }
          if(derivedStatus==="applied"&&finalStatus!=="applied") {
            // The caller withheld the domain write for an operation that
            // must apply; fail closed so the inbox row stays pending and
            // retryable instead of becoming a terminal loss.
            throw new Error("La operación domina la frontera causal y debe aplicarse; no puede marcarse ignorada ni en conflicto.");
          }
          finalStatus=derivedStatus;
          if(finalStatus==="applied") {
            clocks.put({...causalRow,id:causalStateUpdate.id,version:expectedEpoch?2:1,
              ...(expectedEpoch?{epochId:expectedEpoch.epochId}:{}),clock:mergeClocks(incoming.clock),
              lastApplied:appliedEntry,frontier:[appliedEntry]});
          } else if(finalStatus==="conflict") {
            const retained=frontier.filter(entry=>compare(incoming.clock,entry.clock)!=="after");
            if(!retained.some(entry=>entry.opId===incoming.opId)) retained.push(appliedEntry);
            if(retained.length>256) throw new Error("La frontera causal excede el límite de operaciones.");
            clocks.put({...causalRow,id:causalStateUpdate.id,version:expectedEpoch?2:1,
              ...(expectedEpoch?{epochId:expectedEpoch.epochId}:{}),
              clock:mergeClocks(...retained.map(entry=>entry.clock)),frontier:retained});
          }
        }
        if(finalStatus==="applied") {
          for(const entry of mappedPuts) tx.objectStore(entry.store).put(entry.row);
          for(const entry of mappedDeletes) tx.objectStore(entry.store).delete(entry.id);
        }
        inbox.put({...row,status:finalStatus,processedAt:new Date().toISOString()});
        await refreshMarkerCounts(tx);
        await done;
        return {status:finalStatus,idempotent:false};
      } catch(error) {
        try{tx.abort();}catch{}
        let doneError=null; try{await done;}catch(e){doneError=e;}
        throw (error&&error.message!=="Transaction aborted")?error:((doneError&&doneError.message!=="Transaction aborted")?doneError:(tx.error||error));
      }
    },
    async applyBatchWithMeta({puts=[],deletes=[],metaPuts=[],purgeProfileId=null,purgeClockKeys=[],expectedEpochFingerprint=null}={}) {
      if(!Array.isArray(metaPuts)||metaPuts.some(entry=>!["familyVaultCutover","familyVaultActive",FAMILY_VAULT_EPOCH_META_ID].includes(entry?.id)||!entry.value)) {
        throw new Error("Metadatos familiares no permitidos.");
      }
      const mappedPuts=puts.map(entry=>{
        const store=physical(entry.store);
        if(entry.row?.encrypted!==true||!entry.row.envelope||typeof entry.row.id!=="string") throw new Error("El lote solo admite sobres cifrados.");
        return {store,row:entry.row};
      });
      const mappedDeletes=deletes.map(entry=>({store:physical(entry.store),id:entry.id}));
      if(mappedDeletes.some(entry=>typeof entry.id!=="string"||!entry.id)) throw new Error("ID de eliminación inválido.");
      if(purgeProfileId!==null&&!/^[A-Za-z0-9_-]{1,128}$/.test(purgeProfileId)) throw new Error("Perfil a purgar inválido.");
      if(!Array.isArray(purgeClockKeys)||purgeClockKeys.length>40000||purgeClockKeys.some(key=>typeof key!=="string"||!/^clock:[0-9a-f]{64}$/.test(key))) throw new Error("Claves de reloj a purgar inválidas.");
      const names=[...new Set([...mappedPuts.map(x=>x.store),...mappedDeletes.map(x=>x.store),"vaultMeta",
        ...(purgeProfileId?["profileVaultInbox","profileVaultClocks"]:[])])];
      const tx=db.transaction(names,"readwrite"),done=transactionDone(tx);
      try {
        if(expectedEpochFingerprint!==null) {
          // Epoch CAS inside the same transaction: a concurrent restore or
          // profile change in another tab must not be overwritten by a
          // manifest built from a stale epoch (fork/downgrade). "" expects
          // that no epoch has been persisted yet.
          const epochRecord=await requestValue(tx.objectStore("vaultMeta").get(FAMILY_VAULT_EPOCH_META_ID));
          if((epochRecord?.value?.fingerprint??"")!==expectedEpochFingerprint) {
            throw new Error("La época activa cambió antes de confirmar; operación cancelada para no bifurcarla.");
          }
        }
        for(const entry of mappedPuts) tx.objectStore(entry.store).put(entry.row);
        for(const entry of mappedDeletes) tx.objectStore(entry.store).delete(entry.id);
        for(const entry of metaPuts) tx.objectStore("vaultMeta").put(entry);
        if(purgeProfileId) {
          // Same transaction: a removed profile leaves no inbox packets or
          // causal clocks that could resurrect it on a later sync.
          for(const storeName of ["profileVaultInbox","profileVaultClocks"]) {
            const store=tx.objectStore(storeName);
            const rows=await requestValue(store.getAll());
            for(const row of rows) {
              if(row?.profileId===purgeProfileId||String(row?.id||"").startsWith(purgeProfileId+"::")) store.delete(row.id);
            }
          }
        }
        if(purgeProfileId) { const clockStore=tx.objectStore("profileVaultClocks"); for(const key of purgeClockKeys) clockStore.delete(key); }
        await done;
      } catch(error) {
        try{tx.abort();}catch{}
        try{await done;}catch{}
        throw error;
      }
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
  constructor({db,deviceId,epochKeyMaterial=null,vaultId=null}) {
    if(!db||typeof db.transaction!=="function") throw new TypeError("Se requiere IndexedDB abierta.");
    if(typeof deviceId!=="string"||!/^[A-Za-z0-9_-]{8,128}$/.test(deviceId)) throw new TypeError("Se requiere un identificador estable del dispositivo.");
    this.db=db;
    this.deviceId=deviceId;
    this.authenticatedInboxOps=new Map();
    this.repository=null;
    this.base=null;
    this.keyring=null;
    this.storage=null;
    this.activeProfileId=null;
    this.familyVaultKey=null;
    this.epochKeyMaterial=epochKeyMaterial;
    this.vaultId=vaultId;
    this.epoch=null;
    this.state="locked";
  }
  async #prepare(familyVaultKey, storeMap=STORE_MAP) {
    if(!familyVaultKey) throw new TypeError("La clave de la bóveda familiar es obligatoria.");
    const adapter=createProfileNamespaceAdapter(this.db,storeMap);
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
  /**
   * Authenticate the persisted epoch, or run the genesis migration for a
   * legacy vault once the caller has authenticated. A persisted manifest
   * that cannot be verified (or a session without epoch material) fails
   * closed. Legacy sessions without material keep the pre-epoch behavior
   * only while no manifest exists; sync remains disabled either way.
   */
  async #resolveEpoch(profileIds,sourceFingerprint) {
    const existing=await readAuthenticatedFamilyVaultEpoch(this.db,{
      epochKeyMaterial:this.epochKeyMaterial||undefined,
      expectedVaultId:this.vaultId||undefined,
      expectedProfileIds:profileIds
    });
    if(existing) return existing;
    if(!this.epochKeyMaterial||!this.vaultId) return null;
    return createGenesisFamilyVaultEpoch(this.db,{
      epochKeyMaterial:this.epochKeyMaterial,vaultId:this.vaultId,
      profileIds,restoreFingerprint:sourceFingerprint
    });
  }
  /**
   * Return a freshly re-authenticated snapshot of the active family epoch.
   * Never trust the mutable in-memory `this.epoch` reference as the
   * coordinator's authority: re-read the persisted manifest with session
   * key material, bind it to the unlocked profile set, and detect epoch or
   * profile changes while verification is in flight.
   */
  async getAuthenticatedEpochForSync() {
    if(this.state!=="ready"||!this.activeProfileId||!this.keyring) {
      throw new Error("Desbloquea primero la bóveda familiar.");
    }
    if(!this.epoch||!this.epochKeyMaterial||!this.vaultId) {
      throw new Error("La bóveda no tiene una época autenticada disponible para sincronizar.");
    }
    const profileId=this.activeProfileId;
    const expectedFingerprint=this.epoch.fingerprint;
    const profileIds=this.profiles.map(profile=>profile.id).sort();
    const verified=await readAuthenticatedFamilyVaultEpoch(this.db,{
      epochKeyMaterial:this.epochKeyMaterial,
      expectedVaultId:this.vaultId,
      expectedProfileIds:profileIds
    });
    if(!verified||verified.fingerprint!==expectedFingerprint||
       !verified.manifest.profileIds.includes(profileId)) {
      throw new Error("La época persistida cambió o no incluye el perfil activo; sincronización bloqueada.");
    }
    if(this.state!=="ready"||this.activeProfileId!==profileId||
       this.epoch?.fingerprint!==expectedFingerprint) {
      throw new Error("El perfil o la época activa cambió durante la autenticación.");
    }
    return verified;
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
        const facade=new ProfileEncryptedStorage({base:prepared.base,activeProfileId:()=>id,keyResolver:key=>prepared.keyring.getKey(key),canReadInternalPreference:()=>id==="owner",deviceId:this.deviceId,clockResolver:async()=>{throw new Error("La fachada de validación no admite mutaciones.");}});
        await facade.allRecords(); await facade.allPreferences(); await facade.allOutbox();
      }
      if(!prepared.profileIds.includes(profileId)) throw new Error("El perfil solicitado no existe en la bóveda familiar.");
      // Authenticate and unlock the destination before committing activation metadata.
      // A wrong individual PIN must leave the verified staging and legacy namespace untouched.
      prepared.keyring.lock();
      const access=profileId==="owner"
        ? await authenticateFamilyAdmin(prepared.familyAccessState,pin)
        : await authenticateFamilyProfile(prepared.familyAccessState,profileId,pin);
      await prepared.base.setPreference("_familyAccessState",access.state);
      if(!access.authenticated) throw new Error(access.reason==="locked"?"Acceso temporalmente bloqueado.":"PIN del perfil incorrecto; la bóveda familiar no fue activada.");
      prepared.familyAccessState=access.state;
      await prepared.keyring.unlockProfile(profileId);
      const epoch=await this.#resolveEpoch(prepared.profileIds,status.sourceFingerprint);
      const marker=await commitActivation(this.db,status);
      if(marker?.status!=="active"||marker.sourceFingerprint!==status.sourceFingerprint) throw new Error("No se pudo confirmar el marcador de activación.");
      this.#install(prepared,profileId,epoch);
      return {state:this.state,profileId,counts,epochId:epoch?.manifest.epochId??null,epochSequence:epoch?.manifest.epochSequence??null};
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
      const epoch=await this.#resolveEpoch(prepared.profileIds,marker.sourceFingerprint);
      this.lock();
      this.#install(prepared,profileId,epoch);
      return {state:this.state,profileId,epochId:epoch?.manifest.epochId??null,epochSequence:epoch?.manifest.epochSequence??null};
    } catch(error) { prepared.keyring.lock(); prepared.repository.lock(); throw error; }
  }
  #install(prepared,profileId,epoch=this.epoch) {
    this.repository=prepared.repository; this.base=prepared.base; this.keyring=prepared.keyring;
    this.familyVaultKey=prepared.keyring.familyVaultKey; this.activeProfileId=profileId;
    this.profiles=[{id:"owner",name:"Perfil principal"},...prepared.familyAccessState.profiles.map(profile=>({id:profile.id,name:profile.name}))];
    this.epoch=epoch;
    this.storage=new ProfileEncryptedStorage({base:this.base,activeProfileId:()=>this.activeProfileId,
      keyResolver:id=>this.keyring.getKey(id),canReadInternalPreference:()=>this.activeProfileId==="owner",
      deviceId:this.deviceId,clockResolver:(profileId,entityId,deviceId,observedClock)=>this.reserveMutationClock(profileId,entityId,deviceId,observedClock),
      epochId:epoch?.manifest.epochId??null,
      epochOperationSigner:epoch?operation=>signFamilyVaultEpochOperation(operation,{epochKeyMaterial:this.epochKeyMaterial}):null});
    this.state="ready";
  }
  /**
   * Atomically replace the active family namespace with a fully staged,
   * authenticated family restore. Restore staging remains intact for audit.
   */
  async activateRestore({familyVaultKey,authorizationPin,masterPin,profileId="owner",pin}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner") throw new Error("La restauración requiere la bóveda activa y autorización del perfil principal.");
    const currentState=await this.base.getPreference("_familyAccessState");
    const authorization=await authenticateFamilyAdmin(currentState,authorizationPin);
    if(!authorization.authenticated) {
      await this.base.setPreference("_familyAccessState",authorization.state);
      throw new Error(authorization.reason==="locked"?"Administrador bloqueado temporalmente.":"El PIN maestro de la bóveda actual es incorrecto.");
    }
    const txRead=this.db.transaction("vaultMeta","readonly");
    const readDone=transactionDone(txRead);
    const restoreRequest=txRead.objectStore("vaultMeta").get("familyVaultRestore");
    const restoreMeta=await requestValue(restoreRequest); await readDone;
    const staged=restoreMeta?.value;
    if(staged?.status!=="verified-not-activated"||staged.version!==1||!staged.sourceFingerprint) {
      throw new Error("No existe una restauración familiar verificada y pendiente de activación.");
    }
    const prepared=await this.#prepare(familyVaultKey,RESTORE_STORE_MAP);
    try {
      const counts={records:prepared.records.length,preferences:prepared.preferences.length,outbox:prepared.outbox.length};
      if(stable(counts)!==stable(staged.counts)||stable(prepared.profileIds)!==stable([...staged.profileIds].sort())) {
        throw new Error("El staging familiar cambió después de su verificación. No se reemplazó la bóveda activa.");
      }
      const admin=await authenticateFamilyAdmin(prepared.familyAccessState,masterPin);
      await prepared.base.setPreference("_familyAccessState",admin.state);
      if(!admin.authenticated) throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto; restauración rechazada.");
      prepared.familyAccessState=admin.state;
      await prepared.keyring.unlockAllForAdministrator();
      for(const id of prepared.profileIds) {
        const facade=new ProfileEncryptedStorage({base:prepared.base,activeProfileId:()=>id,
          keyResolver:key=>prepared.keyring.getKey(key),canReadInternalPreference:()=>id==="owner",deviceId:this.deviceId,
          clockResolver:async()=>{throw new Error("La fachada de validación no admite mutaciones.");}});
        await facade.allRecords(); await facade.allPreferences(); await facade.allOutbox();
      }
      if(!prepared.profileIds.includes(profileId)) {
        throw new Error("El perfil de destino no existe en el respaldo; restauración cancelada.");
      }
      // Authenticate the destination profile before touching the active namespace.
      // A wrong individual PIN must never leave the old vault replaced.
      prepared.keyring.lock();
      const access=profileId==="owner"
        ? await authenticateFamilyAdmin(prepared.familyAccessState,pin)
        : await authenticateFamilyProfile(prepared.familyAccessState,profileId,pin);
      await prepared.base.setPreference("_familyAccessState",access.state);
      if(!access.authenticated) throw new Error(access.reason==="locked"?"Acceso temporalmente bloqueado.":"PIN del perfil restaurado incorrecto; no se reemplazó la bóveda activa.");
      prepared.familyAccessState=access.state;
      await prepared.keyring.unlockProfile(profileId);
      // Epoch handoff: with session epoch material, the restore advances
      // to a fresh authenticated epoch bound to exactly the staged
      // profile set. Prior inbox/clock rows are retained in quarantine:
      // epoch fencing rejects them at inbox/auth/apply and causal clocks
      // are epoch-namespaced, so they cannot overwrite or resurrect data.
      // Without epoch material the legacy fail-closed rule still applies.
      let nextEpoch=null,currentEpochFingerprint=null;
      if(this.epochKeyMaterial&&this.vaultId) {
        const currentEpoch=await readAuthenticatedFamilyVaultEpoch(this.db,{
          epochKeyMaterial:this.epochKeyMaterial,expectedVaultId:this.vaultId
        });
        if(this.epoch&&currentEpoch?.fingerprint!==this.epoch.fingerprint) {
          throw new Error("La época activa cambió durante la restauración; se canceló.");
        }
        currentEpochFingerprint=currentEpoch?.fingerprint??null;
        nextEpoch=await buildNextFamilyVaultEpoch(currentEpoch,{
          epochKeyMaterial:this.epochKeyMaterial,vaultId:this.vaultId,
          profileIds:prepared.profileIds,restoreFingerprint:staged.sourceFingerprint
        });
      } else {
        // A persisted epoch without session material must fail closed.
        await readAuthenticatedFamilyVaultEpoch(this.db,{});
      }
      const causalTx=this.db.transaction(["profileVaultInbox","profileVaultClocks"],"readonly");
      const causalDone=transactionDone(causalTx);
      const [causalInbox,causalClocks]=await Promise.all([
        requestValue(causalTx.objectStore("profileVaultInbox").getAll()),
        requestValue(causalTx.objectStore("profileVaultClocks").getAll())
      ]);
      await causalDone;
      if(!nextEpoch&&(causalInbox.length||causalClocks.length)) {
        throw new Error("Restauración bloqueada: existe historial causal local. Se requiere un protocolo de época causal antes de reemplazar la bóveda.");
      }
      const names=[...Object.values(STORE_MAP),"vaultMeta"];
      const readStores=[...Object.values(RESTORE_STORE_MAP)];
      const readTx=this.db.transaction(readStores,"readonly"),readFinished=transactionDone(readTx);
      const raw={};
      for(const [logical,physical] of Object.entries(RESTORE_STORE_MAP)) {
        raw[logical]=await requestValue(readTx.objectStore(physical).getAll());
        if(raw[logical].some(row=>row?.encrypted!==true||!row.envelope)) throw new Error("El staging contiene filas no cifradas; restauración cancelada.");
      }
      await readFinished;
      const writeTx=this.db.transaction(names,"readwrite"),writeFinished=transactionDone(writeTx);
      // Epoch CAS inside the replacement transaction, before clearing any
      // store: if another tab advanced the epoch after it was read above,
      // abort instead of overwriting it with a fork built from a stale
      // predecessor. Without epoch material, no epoch may appear either.
      const epochRecord=await requestValue(writeTx.objectStore("vaultMeta").get(FAMILY_VAULT_EPOCH_META_ID));
      if((epochRecord?.value?.fingerprint??null)!==currentEpochFingerprint) {
        try{writeTx.abort();}catch{}
        try{await writeFinished;}catch{}
        throw new Error("La época activa cambió durante la restauración; se canceló sin reemplazar datos.");
      }
      for(const [target,physical] of Object.entries(STORE_MAP)) {
        const store=writeTx.objectStore(physical); store.clear();
        for(const row of raw[target] ?? []) store.put(row);
      }
      const active={version:1,status:"active",namespace:"profileVault",sourceFingerprint:staged.sourceFingerprint,
        profileIds:staged.profileIds,counts,activatedAt:new Date().toISOString(),restored:true};
      writeTx.objectStore("vaultMeta").put({id:"familyVaultActive",value:active});
      writeTx.objectStore("vaultMeta").put({id:"familyVaultCutover",value:{status:"active",version:1,
        sourceFingerprint:staged.sourceFingerprint,profileIds:staged.profileIds,counts,total:staged.total,
        activatedAt:active.activatedAt,restored:true}});
      writeTx.objectStore("vaultMeta").put({id:"familyVaultRestore",value:{...staged,status:"active",
        activatedAt:active.activatedAt,activeStoresReplaced:true}});
      if(nextEpoch) {
        // Same transaction as the domain-store replacement: the new
        // epoch and the restored data become visible atomically.
        const {authenticated,...epochManifest}=nextEpoch.manifest;
        writeTx.objectStore("vaultMeta").put({id:FAMILY_VAULT_EPOCH_META_ID,
          value:{manifest:epochManifest,fingerprint:nextEpoch.fingerprint}});
      }
      await writeFinished;
      const installedEpoch=nextEpoch?{manifest:{...nextEpoch.manifest,authenticated:true},fingerprint:nextEpoch.fingerprint}:this.epoch;
      this.lock();
      this.#install(prepared,profileId,installedEpoch);
      return {state:this.state,profileId,counts,restored:true,
        epochId:installedEpoch?.manifest.epochId??null,
        epochSequence:installedEpoch?.manifest.epochSequence??null,
        quarantinedCausalRows:nextEpoch?causalInbox.length+causalClocks.length:0};
    } catch(error) { prepared.keyring.lock(); prepared.repository.lock(); throw error; }
  }
  async addProfile({name,pin,masterPin}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner") throw new Error("Solo el perfil principal puede incorporar integrantes.");
    const state=await this.base.getPreference("_familyAccessState");
    const admin=await authenticateFamilyAdmin(state,masterPin);
    if(!admin.authenticated) { await this.base.setPreference("_familyAccessState",admin.state); throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto."); }
    const next=await addFamilyProfileWithDataKey(admin.state,{name,pin},this.keyring);
    const profileIds=["owner",...next.profiles.map(profile=>profile.id)].sort();
    const [cutover,active]=await Promise.all([readMeta(this.db,META_CUTOVER),readMeta(this.db,META_ACTIVE)]);
    if(cutover?.status!=="active"||active?.status!=="active"||active.namespace!=="profileVault"||
       cutover.sourceFingerprint!==active.sourceFingerprint||stable(cutover.profileIds)!==stable(active.profileIds)) {
      this.keyring.lock();
      throw new Error("La bóveda activa no tiene metadatos íntegros; no se puede ampliar el grupo.");
    }
    const updatedAt=new Date().toISOString();
    let grownEpoch=null;
    if(this.epoch) {
      if(!this.epochKeyMaterial) throw new Error("La época activa requiere material de sesión para ampliar perfiles.");
      grownEpoch=await buildFamilyVaultEpochProfileGrowth(this.epoch,{
        epochKeyMaterial:this.epochKeyMaterial,profileIds
      });
    }
    await this.repository.applyBatch({
      puts:[{kind:"preferences",item:{key:"_familyAccessState",value:next,updatedAt}}],
      expectedEpochFingerprint:this.epoch?this.epoch.fingerprint:"",
      metaPuts:[
        {id:META_CUTOVER,value:{...cutover,profileIds,updatedAt}},
        {id:META_ACTIVE,value:{...active,profileIds,updatedAt}},
        ...(grownEpoch?[{id:FAMILY_VAULT_EPOCH_META_ID,value:{
          manifest:(({authenticated,...manifest})=>manifest)(grownEpoch.manifest),
          fingerprint:grownEpoch.fingerprint}}]:[])
      ]
    });
    const familyVaultKey=this.familyVaultKey;
    const installedEpoch=grownEpoch?{manifest:{...grownEpoch.manifest,authenticated:true},fingerprint:grownEpoch.fingerprint}:this.epoch;
    this.lock();
    const prepared=await this.#prepare(familyVaultKey);
    await prepared.keyring.unlockProfile("owner");
    this.#install(prepared,"owner",installedEpoch);
    return {id:next.profiles[next.profiles.length-1].id,name:String(name).trim(),profileIds,
      epochId:installedEpoch?.manifest.epochId??null};
  }
  async #adminState(masterPin) {
    if(this.state!=="ready"||this.activeProfileId!=="owner") throw new Error("Solo el perfil principal puede administrar integrantes.");
    const state=await this.base.getPreference("_familyAccessState");
    const admin=await authenticateFamilyAdmin(state,masterPin);
    if(!admin.authenticated) { await this.base.setPreference("_familyAccessState",admin.state); throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto."); }
    return admin.state;
  }
  async #reinstallOwner(epoch=this.epoch) {
    const familyVaultKey=this.familyVaultKey;
    this.lock();
    const prepared=await this.#prepare(familyVaultKey);
    await prepared.keyring.unlockProfile("owner");
    this.#install(prepared,"owner",epoch);
  }
  async renameProfile({profileId,name,masterPin}) {
    const state=await this.#adminState(masterPin);
    const result=await renameFamilyProfile(state,profileId,masterPin,name);
    if(!result.renamed) { await this.base.setPreference("_familyAccessState",result.state); throw new Error("PIN maestro incorrecto."); }
    await this.base.setPreference("_familyAccessState",result.state);
    this.profiles=[{id:"owner",name:"Perfil principal"},...result.state.profiles.map(profile=>({id:profile.id,name:profile.name}))];
    return {id:profileId,name:String(name).trim()};
  }
  async rotateMasterPin({currentMasterPin,newMasterPin}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner") throw new Error("Solo el perfil principal puede cambiar el PIN maestro.");
    const state=await this.base.getPreference("_familyAccessState");
    const result=await rotateFamilyMasterPin(state,currentMasterPin,newMasterPin);
    await this.base.setPreference("_familyAccessState",result.state);
    if(!result.rotated) throw new Error(result.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro actual incorrecto.");
    return {rotated:true};
  }
  async removeProfile({profileId,masterPin}) {
    if(profileId==="owner") throw new Error("El perfil principal no se puede eliminar.");
    if(profileId===this.activeProfileId) throw new Error("Cambia primero al perfil principal antes de eliminar este perfil.");
    const state=await this.#adminState(masterPin);
    const result=await removeFamilyProfileFromState(state,profileId,masterPin);
    if(!result.removed) { await this.base.setPreference("_familyAccessState",result.state); throw new Error("PIN maestro incorrecto."); }
    const [records,preferences,outbox,cutover,active]=await Promise.all([
      this.base.allRecords(),this.base.allPreferences(),this.base.allOutbox(),
      readMeta(this.db,META_CUTOVER),readMeta(this.db,META_ACTIVE)]);
    if(cutover?.status!=="active"||active?.status!=="active"||active.namespace!=="profileVault"||
       cutover.sourceFingerprint!==active.sourceFingerprint||stable(cutover.profileIds)!==stable(active.profileIds)) {
      throw new Error("La bóveda activa no tiene metadatos íntegros; no se puede eliminar el perfil.");
    }
    const deletes=[
      ...records.filter(row=>row?.profileId===profileId||String(row?.id||"").startsWith(profileId+"::"))
        .map(row=>({kind:"records",id:row.id})),
      ...preferences.filter(row=>String(row?.key||"").startsWith("profile:"+profileId+":"))
        .map(row=>({kind:"preferences",id:row.key})),
      ...outbox.filter(row=>row?.profileId===profileId).map(row=>({kind:"outbox",id:row.opId}))
    ];
    const counts={records:records.length-deletes.filter(d=>d.kind==="records").length,
      preferences:preferences.length-deletes.filter(d=>d.kind==="preferences").length,
      outbox:outbox.length-deletes.filter(d=>d.kind==="outbox").length};
    const purgeClockKeys=await Promise.all([...records.filter(row=>row?.profileId===profileId&&typeof row.logicalId==="string").map(row=>familyVaultClockKey(profileId,"record:"+row.logicalId)),...preferences.filter(row=>String(row?.key||"").startsWith("profile:"+profileId+":")).map(row=>familyVaultClockKey(profileId,"preference:"+row.key))]);
    const profileIds=["owner",...result.state.profiles.map(profile=>profile.id)].sort();
    const updatedAt=new Date().toISOString();
    // Removing a profile shrinks the manifest set, which the protocol only
    // allows in a NEW epoch: advance atomically with the purge. Without
    // this, the persisted manifest would keep naming the removed profile
    // and the next unlock would fail closed on the profile-set mismatch,
    // and the removed profile's old operations would stay epoch-valid.
    let nextEpoch=null;
    if(this.epoch) {
      if(!this.epochKeyMaterial||!this.vaultId) {
        throw new Error("La época activa requiere material de sesión para eliminar perfiles.");
      }
      nextEpoch=await buildNextFamilyVaultEpoch(this.epoch,{
        epochKeyMaterial:this.epochKeyMaterial,vaultId:this.vaultId,
        profileIds,restoreFingerprint:`profile-removed:${profileId}:${active.sourceFingerprint}`
      });
    }
    await this.repository.applyBatch({
      puts:[{kind:"preferences",item:{key:"_familyAccessState",value:result.state,updatedAt}}],
      deletes,
      purgeProfileId:profileId,
      purgeClockKeys,
      expectedEpochFingerprint:this.epoch?this.epoch.fingerprint:"",
      metaPuts:[
        {id:META_CUTOVER,value:{...cutover,profileIds,counts,updatedAt}},
        {id:META_ACTIVE,value:{...active,profileIds,counts,updatedAt}},
        ...(nextEpoch?[{id:FAMILY_VAULT_EPOCH_META_ID,value:{
          manifest:(({authenticated,...manifest})=>manifest)(nextEpoch.manifest),
          fingerprint:nextEpoch.fingerprint}}]:[])
      ]
    });
    const installedEpoch=nextEpoch?{manifest:{...nextEpoch.manifest,authenticated:true},fingerprint:nextEpoch.fingerprint}:this.epoch;
    await this.#reinstallOwner(installedEpoch);
    return {id:profileId,removed:true,deletedRows:deletes.length,profileIds,
      epochId:installedEpoch?.manifest.epochId??null,
      epochSequence:installedEpoch?.manifest.epochSequence??null};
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
    this.authenticatedInboxOps.clear();
    this.repository=null; this.base=null; this.keyring=null; this.storage=null;
    this.familyVaultKey=null; this.activeProfileId=null; this.profiles=[]; this.epoch=null; this.state="locked";
  }
  listProfiles() {
    if(this.state!=="ready") throw new Error("La bóveda familiar está bloqueada.");
    return this.profiles.map(profile=>({...profile}));
  }
  /**
   * Returns an inbox adapter bound to the currently unlocked profile.
   * Callers cannot use this runtime instance to read or write another profile.
   */
  getInboxAdapter() {
    if(this.state!=="ready"||!this.activeProfileId) throw new Error("Desbloquea primero la bóveda familiar.");
    const profileId=this.activeProfileId;
    const adapter=createIndexedDbFamilyVaultInboxAdapter(this.db);
    const assertActive=()=> {
      if(this.state!=="ready"||this.activeProfileId!==profileId) throw new Error("El perfil activo cambió; vuelve a desbloquear la bóveda.");
    };
    return Object.freeze({
      getInboxCursor:async requestedProfileId=>{assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");return adapter.getInboxCursor(profileId);},
      acceptInboxAndCursor:async(requestedProfileId,rows,cursor,expectedCursor)=>{assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");return adapter.acceptInboxAndCursor(profileId,rows,cursor,expectedCursor,this.epoch?.manifest.epochId??null);},
      listInbox:async(requestedProfileId,limit)=>{assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");return adapter.listInbox(profileId,limit);},
      commitInboxMutation:async(requestedProfileId,{puts=[],deletes=[],opId,status}={})=>{
        assertActive();
        if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        const capability=this.authenticatedInboxOps.get(profileId+"::"+opId);
        if(typeof opId!=="string"||!["applied","ignored","conflict"].includes(status)||!capability)throw new Error("La operación no fue autenticada por esta sesión de perfil.");
        if(!Array.isArray(puts)||!Array.isArray(deletes))throw new TypeError("Mutación de inbox inválida.");
        const operation=capability.operation;
        const expectedKind=operation.entity==="record"?"records":"preferences";
        const expectedId=operation.entity==="record"?profileId+"::"+encodeURIComponent(operation.id):operation.id;
        if(status!=="applied"&&(puts.length||deletes.length))throw new Error("Una operación ignorada o en conflicto no puede modificar datos de perfil.");
        if(status==="applied"){
          if(operation.action==="upsert"){
            if(puts.length!==1||deletes.length!==0||puts[0]?.kind!==expectedKind||stable(puts[0]?.item)!==stable(operation.payload))throw new Error("La escritura no coincide exactamente con la operación autenticada.");
            if(operation.entity==="record"&&operation.payload.id!==expectedId)throw new Error("El registro autenticado tiene un ID físico inválido.");
          }else if(puts.length!==0||deletes.length!==1||deletes[0]?.kind!==expectedKind||deletes[0]?.id!==expectedId){
            throw new Error("La eliminación no coincide exactamente con la operación autenticada.");
          }
        }
        if(this.epoch&&(capability.epochId!==this.epoch.manifest.epochId||capability.epochFingerprint!==this.epoch.fingerprint)) {
          throw new Error("La operación fue autenticada bajo otra época; rechazada.");
        }
        const causalStateUpdate={id:await familyVaultClockKey(profileId,operation.entity+":"+operation.id,this.epoch?.manifest.epochId??null),profileId,operation};
        const result=await this.base.applyProfileMutationWithInbox({puts,deletes,inboxUpdate:{id:profileId+"::"+opId,expectedOpId:opId,expectedProfileId:profileId,expectedPacketFingerprint:capability.fingerprint,status},causalStateUpdate,
          expectedEpoch:this.epoch?{epochId:this.epoch.manifest.epochId,fingerprint:this.epoch.fingerprint}:null});
        return result;
      }
    });
  }
  async reserveMutationClock(requestedProfileId,entityId,deviceId,observedClock=null) {
    if(this.state!=="ready"||!this.activeProfileId) throw new Error("Desbloquea primero la bóveda familiar.");
    if(requestedProfileId!==this.activeProfileId||deviceId!==this.deviceId) throw new Error("No se puede reservar un reloj para otro perfil o dispositivo.");
    const profileId=this.activeProfileId;
    const clock=await reserveFamilyVaultVectorClock(this.db,{profileId,entityId,deviceId,observedClock,epochId:this.epoch?.manifest.epochId??null});
    if(this.state!=="ready"||this.activeProfileId!==profileId) throw new Error("El perfil activo cambió durante la reserva del reloj.");
    return clock;
  }
  /**
   * Authenticates opaque inbox rows with the active profile's independent key.
   * Returns plaintext only in memory; it does not apply or acknowledge rows.
   */
  async authenticateInboxRows(rows) {
    if(this.state!=="ready"||!this.activeProfileId||!this.keyring) throw new Error("Desbloquea primero la bóveda familiar.");
    const profileId=this.activeProfileId;
    const profileKey=this.keyring.getKey(profileId);
    const epoch=this.epoch;
    const result=await authenticateFamilyVaultInboxRows({profileId,rows,profileKey,
      activeEpoch:epoch,
      epochOperationVerifier:epoch?operation=>verifyFamilyVaultEpochOperation(operation,{epochKeyMaterial:this.epochKeyMaterial}):null});
    if(this.state!=="ready"||this.activeProfileId!==profileId||this.epoch?.fingerprint!==epoch?.fingerprint) throw new Error("El perfil o la época activa cambió durante la autenticación.");
    const byId=new Map(rows.map(row=>[row.opId,row]));
    for(const item of result)this.authenticatedInboxOps.set(profileId+"::"+item.inboxOpId,{fingerprint:stable(byId.get(item.inboxOpId)?.packet),operation:item.operation,
      epochId:epoch?.manifest.epochId??null,epochFingerprint:epoch?.fingerprint??null});
    return result;
  }
  getStorage() {
    if(this.state!=="ready"||!this.storage) throw new Error("La bóveda familiar está bloqueada.");
    return this.storage;
  }
}
