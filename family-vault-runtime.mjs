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
import { rewrapFamilyProfileDataKeyDescriptor, rotateFamilyProfileDataKey, encryptFamilyProfileValue, decryptFamilyProfileValue } from "./family-profile-crypto.mjs";
import { prepareFamilyProfileRotation } from "./family-profile-rotation.mjs";
import { createIndexedDbFamilyVaultRestoreRepository } from "./family-vault-restore-persistence.mjs";
import { createFamilyRecipientKeyPair } from "./family-profile-key-envelope.mjs";
import { createIndexedDbFamilyRecipientKeyStore } from "./family-recipient-key-store.mjs";
import { createFamilyVaultOwnerBinding, assertFamilyVaultOwnerBinding } from "./family-vault-owner-identity.mjs";
import { encryptFamilySharedProfileValue, decryptFamilySharedProfileValue } from "./family-vault-shared-profile-namespace.mjs";
import { createIndexedDbFamilyOwnerVaultRepository } from "./indexeddb-family-owner-vault-repository.mjs";
import { createFamilyOwnerScopedEncryptedAdapter } from "./family-vault-owner-scoped-encrypted-adapter.mjs";
import { prepareFamilyOwnerScopedRestore } from "./family-vault-owner-scoped-encrypted-adapter.mjs";
import { familyVaultRestorePlanToOwnerScopedDatasets } from "./family-vault-backup.mjs";
import { createIndexedDbFamilyOwnerRestoreStagingAdapter, stageFamilyOwnerScopedRestore } from "./indexeddb-family-owner-restore-staging.mjs";
import { activateFamilyOwnerRestore, rollbackFamilyOwnerRestore } from "./indexeddb-family-owner-restore-cutover.mjs";
import { createOwnerScopedProfileStorageBase } from "./family-vault-owner-profile-storage-base.mjs";
import { createFamilyVaultOwnerScopedMigration } from "./family-vault-owner-scoped-migration.mjs";
import { prepareFamilyOwnerScopedCutover, activateFamilyOwnerScopedCutover, rollbackFamilyOwnerScopedCutover } from "./family-vault-owner-scoped-cutover.mjs";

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
  // Request errors bubble to the transaction before its abort event. Wait
  // for abort/complete so callers can reliably observe the final atomic outcome.
  tx.onabort = () => reject(tx.error || new Error("Transacción IndexedDB abortada."));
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
            clocks.put({...causalRow,id:causalKey,profileId:operation.profileId,version:1,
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
    async applyBatchWithInbox({puts=[],deletes=[],inboxUpdate,causalStateUpdate}={}) {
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
      const stores=[...new Set([...mappedPuts.map(x=>x.store),...mappedDeletes.map(x=>x.store),"profileVaultInbox",
        ...markerStores,
        ...(causalStateUpdate?["profileVaultClocks"]:[])])];
      const tx=db.transaction(stores,"readwrite");
      const done=transactionDone(tx),inbox=tx.objectStore("profileVaultInbox");
      try {
        const row=await requestValue(inbox.get(inboxUpdate.id));
        if(!row||row.opId!==inboxUpdate.expectedOpId||row.id!==inboxUpdate.id||row.profileId!==inboxUpdate.expectedProfileId||row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||stable(row.packet)!==inboxUpdate.expectedPacketFingerprint) throw new Error("La fila de inbox no existe o cambió de identidad, perfil o contenido.");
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
            clocks.put({...causalRow,id:causalStateUpdate.id,profileId:causalStateUpdate.profileId,version:1,clock:mergeClocks(incoming.clock),
              lastApplied:appliedEntry,frontier:[appliedEntry]});
          } else if(finalStatus==="conflict") {
            const retained=frontier.filter(entry=>compare(incoming.clock,entry.clock)!=="after");
            if(!retained.some(entry=>entry.opId===incoming.opId)) retained.push(appliedEntry);
            if(retained.length>256) throw new Error("La frontera causal excede el límite de operaciones.");
            clocks.put({...causalRow,id:causalStateUpdate.id,profileId:causalStateUpdate.profileId,version:1,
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
    /** Atomically swaps every encrypted vault row and the primary descriptor.
     * The old device-unlock record is deleted in the same transaction. This is
     * intentionally a low-level primitive; callers must authenticate and stage
     * every replacement envelope before invoking it.
     */
    async applyVaultRotation({puts=[],descriptor,expected,profileId=null,inboxPuts=[],inboxExpected=null,causalExpected=null,ownerScopedRotation=null}={}) {
      inboxPuts=inboxPuts??[];
      inboxExpected=inboxExpected??[];
      causalExpected=causalExpected??{clocks:[],cursors:[]};
      if(!Array.isArray(puts)||!expected||typeof expected!=="object"||
         !descriptor||descriptor.application!=="NIUMI-VAULT"||
         descriptor.cipher!=="AES-256-GCM"||descriptor.version!==1||
         !Array.isArray(inboxPuts)||!Array.isArray(inboxExpected)||!causalExpected||
         !Array.isArray(causalExpected.clocks)||!Array.isArray(causalExpected.cursors)||
         (profileId!==null&&!/^[A-Za-z0-9_-]{1,128}$/.test(profileId))) {
        throw new Error("Paquete de rotación de bóveda inválido.");
      }
      if(profileId===null&&(inboxPuts.length||inboxExpected.length||causalExpected.clocks.length||causalExpected.cursors.length)) {
        throw new Error("El estado causal requiere una rotación de perfil identificada.");
      }
      if(profileId!==null) {
        const expectedIds=new Set(inboxExpected.filter(row=>row?.profileId===profileId).map(row=>row.id));
        const replacementIds=new Set(inboxPuts.filter(row=>row?.profileId===profileId).map(row=>row.id));
        if(expectedIds.size!==inboxExpected.filter(row=>row?.profileId===profileId).length||
           replacementIds.size!==inboxPuts.length||replacementIds.size!==expectedIds.size||
           [...expectedIds].some(id=>!replacementIds.has(id))||
           inboxPuts.some(row=>row?.profileId!==profileId||typeof row.id!=="string"||
             row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||!row.packet)) {
          throw new Error("La rotación de perfil no sustituye exactamente sus paquetes inbox.");
        }
      }
      // Repository names are logical (vaultRecords); the transaction uses
      // physical profile namespace names (profileVaultRecords). Accept either
      // form for this low-level adapter so its direct atomicity tests remain valid.
      const logicalNames=Object.keys(storeMap);
      const storeNames=logicalNames.map(name=>physical(name));
      const expectedRows={};
      for(let i=0;i<logicalNames.length;i++) {
        const logical=logicalNames[i],physicalName=storeNames[i];
        const rows=expected[logical]??expected[physicalName];
        if(!Array.isArray(rows)) throw new Error("La instantánea de rotación está incompleta.");
        expectedRows[physicalName]=rows;
      }
      const mappedPuts=puts.map(entry=>{
        const target=storeMap[entry?.store]||entry?.store;
        if(!storeNames.includes(target)||entry?.row?.encrypted!==true||
           typeof entry.row.id!=="string"||!entry.row.id||!entry.row.envelope) {
          throw new Error("La rotación solo admite sobres cifrados válidos.");
        }
        return {store:target,row:entry.row};
      });
      const seen=new Map(storeNames.map(name=>[name,new Set()]));
      for(const entry of mappedPuts) {
        if(seen.get(entry.store).has(entry.row.id)) throw new Error("La rotación contiene identificadores duplicados.");
        seen.get(entry.store).add(entry.row.id);
      }
      for(const storeName of storeNames) {
        const expectedIds=new Set(expectedRows[storeName].map(row=>row?.id));
        if(expectedIds.size!==expectedRows[storeName].length||
           (profileId===null&&(seen.get(storeName).size!==expectedIds.size||
             [...expectedIds].some(id=>!seen.get(storeName).has(id))))||
           (profileId!==null&&[...seen.get(storeName)].some(id=>!expectedIds.has(id)))) {
          throw new Error("La rotación no contiene un conjunto válido de sustituciones.");
        }
      }
      const ownerStoreMap={records:"familyOwnerVaultRecords",preferences:"familyOwnerVaultPreferences",
        outbox:"familyOwnerVaultOutbox",inbox:"familyOwnerVaultInbox",clocks:"familyOwnerVaultClocks",
        cursors:"familyOwnerVaultCursors",tombstones:"familyOwnerVaultTombstones"};
      const ownerDatasets=Object.keys(ownerStoreMap);
      if(ownerScopedRotation!==null) {
        if(profileId===null||typeof ownerScopedRotation.ownerUid!=="string"||
           !ownerScopedRotation.expectedMarker||!ownerScopedRotation.expectedDatasets||
           !Array.isArray(ownerScopedRotation.puts)||
           ownerDatasets.some(name=>!Array.isArray(ownerScopedRotation.expectedDatasets[name]))||
           ownerScopedRotation.expectedMarker.ownerUid!==ownerScopedRotation.ownerUid||
           ownerScopedRotation.expectedMarker.status!=="active"||
           ownerScopedRotation.expectedMarker.namespace!=="familyOwnerVault") {
          throw new Error("Snapshot de rotación owner-scoped inválido.");
        }
        for(const entry of ownerScopedRotation.puts) {
          if(!ownerStoreMap[entry?.dataset]||entry.row?.ownerUid!==ownerScopedRotation.ownerUid||
             entry.row.profileId!==profileId||entry.row.encrypted!==true||entry.row.familyEncrypted!==true||
             !entry.row.envelope||typeof entry.row.id!=="string") {
            throw new Error("La rotación owner-scoped contiene una fila no cifrada o fuera del perfil.");
          }
        }
        for(const name of ownerDatasets) if(!db.objectStoreNames.contains(ownerStoreMap[name])) {
          throw new Error("Falta un almacén owner-scoped requerido para la rotación.");
        }
      }
      const txStores=[...storeNames,"vaultMeta",
        ...(profileId!==null?["profileVaultInbox","profileVaultClocks"]:[]),
        ...(ownerScopedRotation?ownerDatasets.map(name=>ownerStoreMap[name]):[])];
      const tx=db.transaction([...new Set(txStores)],"readwrite"),done=transactionDone(tx);
      try {
        const currentRows=await Promise.all(storeNames.map(storeName=>
          requestValue(tx.objectStore(storeName).getAll())));
        for(let index=0;index<storeNames.length;index++) {
          const storeName=storeNames[index];
          if(stable(currentRows[index])!==stable(expectedRows[storeName])) {
            throw new Error("La bóveda cambió durante la rotación; se canceló sin reemplazar datos.");
          }
        }
        if(ownerScopedRotation) {
          const ownerMetaId="familyVaultOwnerActive:"+ownerScopedRotation.ownerUid;
          const [markerRow,...ownerRows]=await Promise.all([
            requestValue(tx.objectStore("vaultMeta").get(ownerMetaId)),
            ...ownerDatasets.map(name=>requestValue(tx.objectStore(ownerStoreMap[name]).getAll()))
          ]);
          if(stable(markerRow?.value)!==stable(ownerScopedRotation.expectedMarker)) {
            throw new Error("El marcador owner-scoped cambió durante la rotación; se canceló sin reemplazar datos.");
          }
          for(let index=0;index<ownerDatasets.length;index++) {
            const name=ownerDatasets[index];
            const owned=(ownerRows[index]||[]).filter(row=>row?.ownerUid===ownerScopedRotation.ownerUid);
            if(stable(owned)!==stable(ownerScopedRotation.expectedDatasets[name])) {
              throw new Error("El namespace owner-scoped cambió durante la rotación; no se modificó ningún dato.");
            }
            const expectedProfileIds=new Set(owned.filter(row=>row.profileId===profileId).map(row=>row.id));
            const replacements=ownerScopedRotation.puts.filter(entry=>entry.dataset===name);
            const replacementIds=new Set(replacements.map(entry=>entry.row.id));
            if(expectedProfileIds.size!==replacementIds.size||
               [...expectedProfileIds].some(id=>!replacementIds.has(id))) {
              throw new Error("La rotación owner-scoped no sustituye exactamente las filas del perfil.");
            }
          }
        }
        if(profileId!==null) {
          const [currentInbox,currentClocks,currentMeta]=await Promise.all([
            requestValue(tx.objectStore("profileVaultInbox").getAll()),
            requestValue(tx.objectStore("profileVaultClocks").getAll()),
            requestValue(tx.objectStore("vaultMeta").getAll())
          ]);
          const currentCursors=currentMeta.filter(row=>typeof row?.id==="string"&&row.id.startsWith("familyVaultInboxCursor:"));
          if(stable(currentInbox)!==stable(inboxExpected)||
             stable(currentClocks)!==stable(causalExpected.clocks)||
             stable(currentCursors)!==stable(causalExpected.cursors)) {
            throw new Error("El inbox o el estado causal cambió durante la rotación; no se modificó ningún dato.");
          }
        }
        for(const storeName of storeNames) {
          const store=tx.objectStore(storeName);
          if(profileId===null) store.clear();
          for(const entry of mappedPuts) if(entry.store===storeName) store.put(entry.row);
        }
        if(profileId!==null) {
          const inbox=tx.objectStore("profileVaultInbox");
          for(const row of inboxPuts) inbox.put(row);
          // Vector clocks and inbox cursors are intentionally read and compared
          // inside this transaction but never rewritten by key rotation.
        }
        if(ownerScopedRotation) {
          for(const entry of ownerScopedRotation.puts) {
            tx.objectStore(ownerStoreMap[entry.dataset]).put(entry.row);
          }
        }
        const meta=tx.objectStore("vaultMeta");
        meta.put({id:"descriptor",value:descriptor});
        meta.delete("deviceUnlock");
        await done;
      } catch(error) {
        try{tx.abort();}catch{}
        try{await done;}catch{}
        throw error;
      }
    },
    async applyBatchWithMeta({puts=[],deletes=[],metaPuts=[],purgeProfileId=null}={}) {
      if(!Array.isArray(metaPuts)||metaPuts.some(entry=>!["familyVaultCutover","familyVaultActive","familyVaultProfileTombstones"].includes(entry?.id)||!entry.value)) {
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
      const names=[...new Set([...mappedPuts.map(x=>x.store),...mappedDeletes.map(x=>x.store),"vaultMeta",
        ...(purgeProfileId?["profileVaultInbox","profileVaultClocks"]:[])])];
      const tx=db.transaction(names,"readwrite"),done=transactionDone(tx);
      try {
        for(const entry of mappedPuts) tx.objectStore(entry.store).put(entry.row);
        for(const entry of mappedDeletes) tx.objectStore(entry.store).delete(entry.id);
        for(const entry of metaPuts) tx.objectStore("vaultMeta").put(entry);
        if(purgeProfileId) {
          // Same transaction: a removed profile leaves no inbox packets,
          // causal clocks or inbox cursor that could resurrect it on a
          // later sync. Clock rows written before profile tagging existed
          // carry no profileId and cannot be attributed safely; they are
          // metadata-only and remain until a dedicated migration.
          tx.objectStore("vaultMeta").delete("familyVaultInboxCursor:"+purgeProfileId);
          for(const storeName of ["profileVaultInbox","profileVaultClocks"]) {
            const store=tx.objectStore(storeName);
            const rows=await requestValue(store.getAll());
            for(const row of rows) {
              if(row?.profileId===purgeProfileId||String(row?.id||"").startsWith(purgeProfileId+"::")) store.delete(row.id);
            }
          }
        }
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
  constructor({db,deviceId}) {
    if(!db||typeof db.transaction!=="function") throw new TypeError("Se requiere IndexedDB abierta.");
    if(typeof deviceId!=="string"||!/^[A-Za-z0-9_-]{8,128}$/.test(deviceId)) throw new TypeError("Se requiere un identificador estable del dispositivo.");
    this.db=db;
    this.deviceId=deviceId;
    this.authenticatedInboxOps=new Map();
    this.sessionGeneration=0;
    this.repository=null;
    this.base=null;
    this.keyring=null;
    this.storage=null;
    this.ownerScopedStorage=null;
    this.activeProfileId=null;
    this.familyVaultKey=null;
    this.state="locked";
  }
  /** Local recipient identity only; this never publishes a public key or grants access. */
  async createRecipientKeyIdentity({recipientUid,keyId}={}) {
    if(this.state!=="ready") throw new Error("Desbloquea Family Vault antes de crear una identidad de destinatario.");
    const generation=this.sessionGeneration;
    const store=createIndexedDbFamilyRecipientKeyStore(this.db);
    if(await store.get({recipientUid,keyId})) {
      throw new Error("Esta identidad de dispositivo ya existe; no se reemplaza una clave que podría tener concesiones activas.");
    }
    if(this.state!=="ready"||this.sessionGeneration!==generation) throw new Error("La sesión cambió durante la creación de la identidad.");
    const keyPair=await createFamilyRecipientKeyPair();
    if(this.state!=="ready"||this.sessionGeneration!==generation) throw new Error("La sesión se bloqueó durante la creación de la identidad.");
    return store.save({recipientUid,keyId,keyPair});
  }
  async getRecipientKeyIdentity({recipientUid,keyId}={}) {
    if(this.state!=="ready") throw new Error("Desbloquea Family Vault para consultar una identidad local.");
    return createIndexedDbFamilyRecipientKeyStore(this.db).get({recipientUid,keyId});
  }
  async listRecipientKeyIdentities(recipientUid) {
    if(this.state!=="ready") throw new Error("Desbloquea Family Vault para consultar identidades locales.");
    return createIndexedDbFamilyRecipientKeyStore(this.db).list(recipientUid);
  }
  async removeRecipientKeyIdentity({recipientUid,keyId}={}) {
    if(this.state!=="ready") throw new Error("Desbloquea Family Vault para eliminar una identidad local.");
    return createIndexedDbFamilyRecipientKeyStore(this.db).remove({recipientUid,keyId});
  }
  async #prepare(familyVaultKey, storeMap=STORE_MAP) {
    if(!familyVaultKey) throw new TypeError("La clave de la bóveda familiar es obligatoria.");
    const adapter=createProfileNamespaceAdapter(this.db,storeMap);
    const repository=new EncryptedVaultRepository({adapter,key:familyVaultKey});
    const base=new VaultStorageService(repository);
    const [records,preferences,outbox]=await Promise.all([base.allRecords(),base.allPreferences(),base.allOutbox()]);
    const familyAccessState=await base.getPreference("_familyAccessState");
    if(!familyAccessState||!Array.isArray(familyAccessState.profiles)||!familyAccessState.ownerDataKey) {
      repository.dispose(); throw new Error("Falta el manifiesto de acceso familiar cifrado.");
    }
    const descriptors=familyProfileDescriptorsFromState(familyAccessState);
    const profileIds=Object.keys(descriptors).sort();
    if(!profileIds.includes("owner")||new Set(profileIds).size!==profileIds.length) {
      repository.dispose(); throw new Error("El manifiesto de perfiles es inválido.");
    }
    return {repository,base,records,preferences,outbox,familyAccessState,descriptors,profileIds,
      keyring:new FamilyProfileKeyring({familyVaultKey,descriptors})};
  }
  async activate({familyVaultKey,masterPin,profileId="owner",pin,authenticatedUid}) {
    this.lock();
    const status=await readMeta(this.db,META_CUTOVER);
    if(status?.status!=="verified-not-activated"&&status?.status!=="active") {
      throw new Error("El cutover familiar no está verificado; no se puede activar.");
    }
    const prepared=await this.#prepare(familyVaultKey);
    try {
      if(authenticatedUid!==undefined&&prepared.familyAccessState.ownerIdentity) {
        assertFamilyVaultOwnerBinding(prepared.familyAccessState.ownerIdentity,authenticatedUid);
      }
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
      const marker=await commitActivation(this.db,status);
      if(marker?.status!=="active"||marker.sourceFingerprint!==status.sourceFingerprint) throw new Error("No se pudo confirmar el marcador de activación.");
      this.#install(prepared,profileId);
      return {state:this.state,profileId,counts};
    } catch(error) { prepared.keyring.dispose(); prepared.repository.dispose(); throw error; }
  }
  async unlockProfile({familyVaultKey,profileId,pin,authenticatedUid}) {
    // A pending unlock must never install a session after an explicit lock.
    // Capture the lifecycle generation before the first asynchronous read and
    // re-check it after every await that could otherwise outlive the lock.
    const sessionGeneration=this.sessionGeneration;
    const assertSessionCurrent=()=>{
      if(this.sessionGeneration!==sessionGeneration) {
        throw new Error("La sesión cambió durante el desbloqueo; vuelve a intentarlo.");
      }
    };
    const marker=await readMeta(this.db,META_ACTIVE);
    assertSessionCurrent();
    const status=await readMeta(this.db,META_CUTOVER);
    assertSessionCurrent();
    if(marker?.status!=="active"||marker.namespace!=="profileVault"||
       status?.status!=="active"||marker.sourceFingerprint!==status.sourceFingerprint||
       stable(marker.profileIds)!==stable(status.profileIds) ||
       stable(marker.counts)!==stable(status.counts)) {
      throw new Error("La bóveda familiar no tiene una activación íntegra. Acceso bloqueado.");
    }
    const prepared=await this.#prepare(familyVaultKey);
    try {
      assertSessionCurrent();
      // When the caller has a live Firebase identity, compare it with the
      // encrypted owner binding before authenticating or installing the owner
      // session. Offline unlocks may omit authenticatedUid; they never infer it.
      if(profileId==="owner"&&authenticatedUid!==undefined&&prepared.familyAccessState.ownerIdentity) {
        assertFamilyVaultOwnerBinding(prepared.familyAccessState.ownerIdentity,authenticatedUid);
      }
      const actualCounts={records:prepared.records.length,preferences:prepared.preferences.length,outbox:prepared.outbox.length};
      if(stable(actualCounts)!==stable(marker.counts)) throw new Error("Los conteos del namespace activo cambiaron; acceso bloqueado.");
      if(stable(prepared.profileIds)!==stable([...marker.profileIds].sort())) throw new Error("El manifiesto activo no coincide con las claves disponibles.");
      if(!prepared.profileIds.includes(profileId)) throw new Error("El perfil solicitado no existe en la bóveda familiar.");
      const access=profileId==="owner"
        ? await authenticateFamilyAdmin(prepared.familyAccessState,pin)
        : await authenticateFamilyProfile(prepared.familyAccessState,profileId,pin);
      assertSessionCurrent();
      await prepared.base.setPreference("_familyAccessState",access.state);
      assertSessionCurrent();
      if(!access.authenticated) throw new Error(access.reason==="locked"?"Acceso temporalmente bloqueado.":"PIN incorrecto.");
      prepared.familyAccessState=access.state;
      await prepared.keyring.unlockProfile(profileId);
      assertSessionCurrent();
      this.lock();
      this.#install(prepared,profileId);
      return {state:this.state,profileId};
    } catch(error) { prepared.keyring.dispose(); prepared.repository.dispose(); throw error; }
  }
  #install(prepared,profileId) {
    this.sessionGeneration++;
    this.authenticatedInboxOps.clear();
    this.repository=prepared.repository; this.base=prepared.base; this.keyring=prepared.keyring;
    this.familyVaultKey=prepared.keyring.familyVaultKey; this.activeProfileId=profileId;
    this.profiles=[{id:"owner",name:"Perfil principal"},...prepared.familyAccessState.profiles.map(profile=>({id:profile.id,name:profile.name}))];
    this.ownerScopedStorage=null;
    this.storage=new ProfileEncryptedStorage({base:this.base,activeProfileId:()=>this.activeProfileId,
      keyResolver:id=>this.keyring.getKey(id),canReadInternalPreference:()=>this.activeProfileId==="owner",
      deviceId:this.deviceId,clockResolver:(profileId,entityId,deviceId,observedClock)=>this.reserveMutationClock(profileId,entityId,deviceId,observedClock)});
    this.state="ready";
  }

  /**
   * Claims the canonical owner UID inside the encrypted family access state.
   * The caller must pass the UID from its live Firebase Auth session; this
   * method deliberately has no fallback to email, profile ID or local prefs.
   */
  async claimOwnerIdentity({authenticatedUid,online=false,confirmed=false,masterPin,assertAuthenticatedContext}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.base) {
      throw new Error("Desbloquea el perfil principal antes de vincular la identidad del propietario.");
    }
    if(online!==true) throw new Error("El claim de propietario requiere conexión y validación online.");
    if(confirmed!==true) throw new Error("Se requiere confirmación explícita del propietario.");
    const sessionGeneration=this.sessionGeneration;
    const assertSession=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||
         this.sessionGeneration!==sessionGeneration) {
        throw new Error("La sesión cambió durante el claim de propietario; no se instaló el vínculo.");
      }
    };
    const assertContext=()=>{assertSession();if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();};
    assertContext();
    const currentState=await this.base.getPreference("_familyAccessState");
    assertContext();
    if(!currentState||!Array.isArray(currentState.profiles)) {
      throw new Error("No se pudo leer el estado cifrado de acceso familiar.");
    }
    const authorization=await authenticateFamilyAdmin(currentState,masterPin);
    assertContext();
    if(!authorization.authenticated) {
      assertContext();
      await this.base.setPreference("_familyAccessState",authorization.state,new Date().toISOString());
      assertContext();
      throw new Error(authorization.reason==="locked"
        ?"Administrador bloqueado temporalmente."
        :"PIN maestro incorrecto; el claim fue rechazado.");
    }
    const existing=authorization.state.ownerIdentity;
    if(existing) {
      try { assertFamilyVaultOwnerBinding(existing,authenticatedUid); }
      catch(error) {
        if(existing?.uid!==authenticatedUid) {
          throw new Error("La cuenta autenticada no coincide con el propietario ya vinculado. No se reemplazó la identidad.");
        }
        throw error;
      }
      assertContext();
      await this.base.setPreference("_familyAccessState",authorization.state,new Date().toISOString());
      assertContext();
      return Object.freeze({status:"already-claimed",binding:existing});
    }
    const binding=createFamilyVaultOwnerBinding(authenticatedUid);
    assertContext();
    const nextState={...authorization.state,ownerIdentity:binding};
    await this.base.setPreference("_familyAccessState",nextState,new Date().toISOString());
    assertContext();
    return Object.freeze({status:"claimed",binding});
  }

  /** Revalidates the canonical owner binding before account-scoped operations. */
  async assertOwnerIdentity(authenticatedUid) {
    if(this.state!=="ready"||!this.base) {
      throw new Error("La bóveda familiar debe estar desbloqueada para validar la identidad.");
    }
    const generation=this.sessionGeneration;
    const state=await this.base.getPreference("_familyAccessState");
    if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation) {
      throw new Error("La sesión cambió durante la verificación de identidad del propietario.");
    }
    if(!state?.ownerIdentity) throw new Error("La bóveda aún no tiene una identidad propietaria vinculada.");
    return assertFamilyVaultOwnerBinding(state.ownerIdentity,authenticatedUid);
  }

  /**
   * Performs a complete family-vault DEK rotation while the owner profile is
   * unlocked. Every outer repository envelope and every profile-key wrapper
   * is staged before one IndexedDB transaction replaces the namespace.
   */
  async rotateDataEncryptionKey({newFamilyVaultKey,newVaultDescriptor}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring||!this.repository) {
      throw new Error("La rotación de la clave maestra requiere el perfil principal desbloqueado.");
    }
    const sessionGeneration=this.sessionGeneration;
    const assertSessionCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||
         this.sessionGeneration!==sessionGeneration) {
        throw new Error("La sesión cambió durante la rotación; la bóveda permanece bloqueada.");
      }
    };
    if(!newFamilyVaultKey||!newVaultDescriptor||newVaultDescriptor.application!=="NIUMI-VAULT"||
       newVaultDescriptor.cipher!=="AES-256-GCM"||newVaultDescriptor.version!==1) {
      throw new Error("La nueva clave o el descriptor de bóveda no son válidos.");
    }
    const previousDescriptor=await readMeta(this.db,"descriptor");
    assertSessionCurrent();
    if(!previousDescriptor||previousDescriptor.createdAt===newVaultDescriptor.createdAt) {
      throw new Error("El descriptor nuevo debe identificar una DEK distinta.");
    }
    const accessItem=await this.repository.get("preferences","_familyAccessState");
    assertSessionCurrent();
    const currentState=accessItem?.value;
    if(!currentState||!Array.isArray(currentState.profiles)) {
      throw new Error("No se pudo autenticar el manifiesto de perfiles para rotación.");
    }
    const currentDescriptors=familyProfileDescriptorsFromState(currentState);
    const nextDescriptors={};
    for(const [profileId,descriptor] of Object.entries(currentDescriptors)) {
      nextDescriptors[profileId]=await rewrapFamilyProfileDataKeyDescriptor(
        profileId,descriptor,this.familyVaultKey,newFamilyVaultKey);
      assertSessionCurrent();
    }
    const nextState={...currentState,
      ownerDataKey:nextDescriptors.owner,
      profiles:currentState.profiles.map(profile=>({...profile,dataKey:nextDescriptors[profile.id]}))};
    if(!nextDescriptors.owner||currentState.profiles.some(profile=>!nextDescriptors[profile.id])) {
      throw new Error("No se pudieron reenvolver todas las claves de perfil; rotación cancelada.");
    }
    const nextKeyring=new FamilyProfileKeyring({familyVaultKey:newFamilyVaultKey,descriptors:nextDescriptors});
    try {
      await nextKeyring.unlockProfile("owner");
      assertSessionCurrent();
      const nextAccessItem={...accessItem,value:nextState,updatedAt:new Date().toISOString()};
      const counts=await this.repository.rotateAll({
        newKey:newFamilyVaultKey,descriptor:newVaultDescriptor,
        replacements:[{kind:"preferences",expected:accessItem,item:nextAccessItem}]
      });
      // The IndexedDB commit may finish after an explicit lock. In that case
      // the new descriptor and envelopes are durable, but no key material is
      // reinstalled into the invalidated runtime session. A fresh unlock uses
      // the newly committed descriptor and credential.
      assertSessionCurrent();
      const previousKeyring=this.keyring;
      previousKeyring.dispose();
      this.keyring=nextKeyring;
      this.familyVaultKey=newFamilyVaultKey;
      this.authenticatedInboxOps.clear();
      return {rotated:true,profileId:"owner",counts};
    } catch(error) {
      nextKeyring.dispose();
      throw error;
    }
  }
  /**
   * Rotates one profile's independent DEK. Every profile-owned envelope,
   * including pending/terminal inbox packets, and the descriptor are staged
   * before a single CAS-protected IndexedDB transaction. Causal clocks and
   * cursors are compared in that transaction and are never rewritten.
   */
  async rotateProfileDataEncryptionKey({profileId,masterPin}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring||!this.repository) {
      throw new Error("La rotación de una clave individual requiere el perfil principal desbloqueado.");
    }
    if(typeof profileId!=="string"||!this.keyring.getDescriptor(profileId)) {
      throw new Error("El perfil solicitado no tiene un descriptor de clave independiente.");
    }
    const sessionGeneration=this.sessionGeneration;
    const assertSessionCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==sessionGeneration) {
        throw new Error("La sesión cambió durante la rotación individual; no se reinstalaron claves.");
      }
    };
    const state=await this.#adminState(masterPin);
    assertSessionCurrent();
    const oldKeyring=this.keyring;
    let nextKeyring=null;
    try {
      await oldKeyring.unlockAllForAdministrator();
      assertSessionCurrent();
      const oldKey=oldKeyring.getKey(profileId);
      const previousDescriptor=oldKeyring.getDescriptor(profileId);
      const created=await rotateFamilyProfileDataKey(profileId,previousDescriptor,this.familyVaultKey);
      assertSessionCurrent();
      const descriptors={...familyProfileDescriptorsFromState(state),[profileId]:created.descriptor};
      const nextState={...state,
        ownerDataKey:profileId==="owner"?created.descriptor:state.ownerDataKey,
        profiles:state.profiles.map(profile=>profile.id===profileId
          ? {...profile,dataKey:created.descriptor} : profile)};
      if(profileId!=="owner"&&!state.profiles.some(profile=>profile.id===profileId)) {
        throw new Error("El perfil solicitado no existe en el manifiesto familiar.");
      }
      const [records,preferences,outbox]=await Promise.all([
        this.base.allRecords(),this.base.allPreferences(),this.base.allOutbox()
      ]);
      assertSessionCurrent();
      const causalTx=this.db.transaction(["profileVaultInbox","profileVaultClocks","vaultMeta"],"readonly");
      const causalDone=transactionDone(causalTx);
      const [inboxExpected,clocks,metaRows]=await Promise.all([
        requestValue(causalTx.objectStore("profileVaultInbox").getAll()),
        requestValue(causalTx.objectStore("profileVaultClocks").getAll()),
        requestValue(causalTx.objectStore("vaultMeta").getAll())
      ]);
      await causalDone;
      assertSessionCurrent();
      const cursors=metaRows.filter(row=>typeof row?.id==="string"&&row.id.startsWith("familyVaultInboxCursor:"));
      const staged=await prepareFamilyProfileRotation({
        profileId,oldKey,newKey:created.key,records,preferences,outbox,inbox:inboxExpected
      });
      assertSessionCurrent();
      const recordById=new Map(records.map(row=>[row.id,row]));
      const preferenceByKey=new Map(preferences.map(row=>[row.key,row]));
      const outboxById=new Map(outbox.map(row=>[row.opId,row]));
      const replacements=[
        ...staged.records.map(item=>({kind:"records",expected:recordById.get(item.id),item})),
        ...staged.preferences.map(item=>({kind:"preferences",expected:preferenceByKey.get(item.key),item})),
        ...staged.outbox.map(item=>({kind:"outbox",expected:outboxById.get(item.opId),item})),
        {kind:"preferences",expected:preferences.find(row=>row.key==="_familyAccessState"),
          item:{key:"_familyAccessState",value:nextState,updatedAt:new Date().toISOString()}}
      ];
      if(replacements.some(entry=>!entry.expected)) {
        throw new Error("La rotación perdió una fila durante la preparación; no se escribió ningún cambio.");
      }
      const familyDescriptor=await readMeta(this.db,"descriptor");
      assertSessionCurrent();
      if(!familyDescriptor||familyDescriptor.application!=="NIUMI-VAULT") {
        throw new Error("No se encontró el descriptor maestro vigente; rotación cancelada.");
      }
      nextKeyring=new FamilyProfileKeyring({familyVaultKey:this.familyVaultKey,descriptors});
      await nextKeyring.unlockProfile("owner");
      assertSessionCurrent();
      let ownerScopedRotation=null;
      const ownerUid=state.ownerIdentity?.uid;
      if(ownerUid) {
        const ownerMarker=await readMeta(this.db,"familyVaultOwnerActive:"+ownerUid);
        assertSessionCurrent();
        if(ownerMarker?.status==="active"&&ownerMarker.namespace==="familyOwnerVault"&&ownerMarker.ownerUid===ownerUid) {
          const ownerRepository=createIndexedDbFamilyOwnerVaultRepository(this.db,{ownerUid});
          const ownerSnapshot=await ownerRepository.snapshot();
          assertSessionCurrent();
          const ownerScopedPuts=[];
          for(const dataset of ["records","preferences","outbox","inbox","clocks","cursors","tombstones"]) {
            for(const row of ownerSnapshot.datasets[dataset]) {
              if(row.profileId!==profileId) continue;
              let value=await decryptFamilySharedProfileValue(ownerUid,profileId,dataset,row.logicalId,row.envelope,oldKey);
              assertSessionCurrent();
              // Owner-scoped domain rows contain a second, profile-level envelope.
              // Rotate both layers; otherwise the outer row authenticates with the
              // new key while ProfileEncryptedStorage still cannot open its payload.
              if(dataset==="records") {
                const marker="__niumiFamilyEncryptedV1",packet=value?.data?.[marker],logicalId=value?.logicalId;
                if(!packet||typeof logicalId!=="string"||!logicalId.trim()||
                   value.id!==profileId+"::"+encodeURIComponent(logicalId)) {
                  throw new Error("Registro owner-scoped sin identidad o sobre de perfil válido durante la rotación.");
                }
                const plain=await decryptFamilyProfileValue(profileId,"records",logicalId,packet,oldKey);
                value={...value,data:{...value.data,[marker]:await encryptFamilyProfileValue(profileId,"records",logicalId,plain,created.key)}};
              } else if(dataset==="preferences"&&value?.value?.__niumiFamilyEncryptedV1===true) {
                const plain=await decryptFamilyProfileValue(profileId,"preferences",row.logicalId,value.value.packet,oldKey);
                value={...value,value:{...value.value,packet:await encryptFamilyProfileValue(profileId,"preferences",row.logicalId,plain,created.key)}};
              } else if((dataset==="outbox"||dataset==="inbox")&&value?.packet) {
                const plain=await decryptFamilyProfileValue(profileId,"outbox",row.logicalId,value.packet,oldKey);
                value={...value,packet:await encryptFamilyProfileValue(profileId,"outbox",row.logicalId,plain,created.key)};
              }
              assertSessionCurrent();
              const envelope=await encryptFamilySharedProfileValue(ownerUid,profileId,dataset,row.logicalId,value,created.key);
              assertSessionCurrent();
              ownerScopedPuts.push({dataset,row:{...row,envelope}});
            }
          }
          ownerScopedRotation={ownerUid,expectedMarker:ownerMarker,expectedDatasets:ownerSnapshot.datasets,puts:ownerScopedPuts};
        }
      }
      const counts=await this.repository.rotateAll({
        newKey:this.familyVaultKey,descriptor:familyDescriptor,replacements,
        profileId,inboxPuts:staged.inbox,inboxExpected,
        causalExpected:{clocks,cursors},ownerScopedRotation
      });
      assertSessionCurrent();
      oldKeyring.dispose();
      this.keyring=nextKeyring;
      nextKeyring=null;
      this.authenticatedInboxOps.clear();
      return {rotated:true,profileId,counts:{
        ...counts,profileRecords:staged.records.length,profilePreferences:staged.preferences.length,
        profileOutbox:staged.outbox.length,profileInbox:staged.inbox.length
      }};
    } catch(error) {
      nextKeyring?.dispose();
      if(this.state==="ready"&&this.sessionGeneration===sessionGeneration&&this.keyring===oldKeyring) {
        try { await oldKeyring.unlockProfile("owner"); } catch { this.lock(); }
      }
      throw error;
    }
  }

  /**
   * Atomically replace the active family namespace with a fully staged,
   * authenticated family restore. Restore staging remains intact for audit.
   */
  async activateRestore({familyVaultKey,authorizationPin,masterPin,profileId="owner",pin,authenticatedUid}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner") throw new Error("La restauración requiere la bóveda activa y autorización del perfil principal.");
    const sessionGeneration=this.sessionGeneration;
    const assertSessionCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==sessionGeneration) {
        throw new Error("La sesión cambió durante la restauración; la bóveda no se reactivó.");
      }
    };
    const currentState=await this.base.getPreference("_familyAccessState");
    assertSessionCurrent();
    if(authenticatedUid!==undefined&&currentState?.ownerIdentity) {
      assertFamilyVaultOwnerBinding(currentState.ownerIdentity,authenticatedUid);
    }
    const authorization=await authenticateFamilyAdmin(currentState,authorizationPin);
    assertSessionCurrent();
    if(!authorization.authenticated) {
      await this.base.setPreference("_familyAccessState",authorization.state);
      assertSessionCurrent();
      throw new Error(authorization.reason==="locked"?"Administrador bloqueado temporalmente.":"El PIN maestro de la bóveda actual es incorrecto.");
    }
    const txRead=this.db.transaction("vaultMeta","readonly");
    const readDone=transactionDone(txRead);
    const restoreRequest=txRead.objectStore("vaultMeta").get("familyVaultRestore");
    const tombstoneRequest=txRead.objectStore("vaultMeta").get("familyVaultProfileTombstones");
    const [restoreMeta,tombstoneMeta]=await Promise.all([requestValue(restoreRequest),requestValue(tombstoneRequest)]);
    await readDone;
    assertSessionCurrent();
    const staged=restoreMeta?.value;
    const tombstones=tombstoneMeta?.value;
    if(tombstones!==undefined&&tombstones!==null&&(tombstones.version!==1||!Array.isArray(tombstones.profiles)||
       tombstones.profiles.some(item=>typeof item?.profileId!=="string"||!item.profileId))) {
      throw new Error("Registro local de perfiles eliminados inválido; restauración bloqueada.");
    }
    const tombstonedIds=new Set((tombstones?.profiles||[]).map(item=>item.profileId));
    const resurrected=(staged?.profileIds||[]).filter(id=>tombstonedIds.has(id));
    if(resurrected.length) throw new Error("Restauración bloqueada: el respaldo contiene perfiles eliminados en este dispositivo. La restauración no puede reactivar esos perfiles.");
    if(staged?.status!=="verified-not-activated"||staged.version!==1||!staged.sourceFingerprint) {
      throw new Error("No existe una restauración familiar verificada y pendiente de activación.");
    }
    const prepared=await this.#prepare(familyVaultKey,RESTORE_STORE_MAP);
    try {
      assertSessionCurrent();
      if(authenticatedUid!==undefined) {
        if(currentState?.ownerIdentity&&!prepared.familyAccessState.ownerIdentity) {
          throw new Error("El respaldo no conserva la identidad del propietario vinculada; restauración bloqueada.");
        }
        if(prepared.familyAccessState.ownerIdentity) {
          assertFamilyVaultOwnerBinding(prepared.familyAccessState.ownerIdentity,authenticatedUid);
        }
      }
      const counts={records:prepared.records.length,preferences:prepared.preferences.length,outbox:prepared.outbox.length};
      const stagedCausalCounts={inbox:staged.counts?.inbox??0,clocks:staged.counts?.clocks??0,cursors:staged.counts?.cursors??0,tombstones:staged.counts?.tombstones??0};
      if(Object.values(stagedCausalCounts).some(count=>!Number.isInteger(count)||count<0)) {
        throw new Error("Los conteos causales del staging son inválidos; restauración bloqueada.");
      }
      const verifiedCounts={...counts,...stagedCausalCounts};
      if(stable(verifiedCounts)!==stable(staged.counts)||stable(prepared.profileIds)!==stable([...staged.profileIds].sort())) {
        throw new Error("El staging familiar cambió después de su verificación. No se reemplazó la bóveda activa.");
      }
      const admin=await authenticateFamilyAdmin(prepared.familyAccessState,masterPin);
      assertSessionCurrent();
      await prepared.base.setPreference("_familyAccessState",admin.state);
      assertSessionCurrent();
      if(!admin.authenticated) throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto; restauración rechazada.");
      prepared.familyAccessState=admin.state;
      await prepared.keyring.unlockAllForAdministrator();
      for(const id of prepared.profileIds) {
        const facade=new ProfileEncryptedStorage({base:prepared.base,activeProfileId:()=>id,
          keyResolver:key=>prepared.keyring.getKey(key),canReadInternalPreference:()=>id==="owner",deviceId:this.deviceId,
          clockResolver:async()=>{throw new Error("La fachada de validación no admite mutaciones.");}});
        await facade.allRecords(); await facade.allPreferences(); await facade.allOutbox();
        assertSessionCurrent();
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
      assertSessionCurrent();
      await prepared.base.setPreference("_familyAccessState",access.state);
      assertSessionCurrent();
      if(!access.authenticated) throw new Error(access.reason==="locked"?"Acceso temporalmente bloqueado.":"PIN del perfil restaurado incorrecto; no se reemplazó la bóveda activa.");
      prepared.familyAccessState=access.state;
      await prepared.keyring.unlockProfile(profileId);
      assertSessionCurrent();
      // Portable backups do not carry the local inbox/frontier history. Replacing
      // domain rows while retaining that history (or clearing it) can make later
      // remote replays stale, resurrect deletes, or reuse causal history. Until
      // restore has an explicit causal-epoch handoff protocol, fail closed.
      const causalTx=this.db.transaction(["profileVaultInbox","profileVaultClocks","vaultMeta"],"readonly");
      const causalDone=transactionDone(causalTx);
      const [causalInbox,causalClocks,causalMeta]=await Promise.all([
        requestValue(causalTx.objectStore("profileVaultInbox").getAll()),
        requestValue(causalTx.objectStore("profileVaultClocks").getAll()),
        requestValue(causalTx.objectStore("vaultMeta").getAll())
      ]);
      await causalDone;
      assertSessionCurrent();
      // A cursor is causal state too: retaining it after replacing domain data
      // could skip remote operations even when inbox and clock stores are empty.
      const causalCursors=causalMeta.filter(row=>
        typeof row?.id==="string"&&row.id.startsWith("familyVaultInboxCursor:"));
      if(causalInbox.length||causalClocks.length||causalCursors.length) {
        throw new Error("Restauración bloqueada: existe historial causal local. Se requiere un protocolo de época causal antes de reemplazar la bóveda.");
      }
      const names=[...Object.values(STORE_MAP),"vaultMeta"];
      const restoreCausalStoreMap=Object.freeze({
        inbox:"familyRestoreVaultInbox",clocks:"familyRestoreVaultClocks",cursors:"familyRestoreVaultCursors",
        tombstones:"familyRestoreVaultTombstones"
      });
      const readStores=[...Object.values(RESTORE_STORE_MAP),...Object.values(restoreCausalStoreMap)];
      const readTx=this.db.transaction(readStores,"readonly"),readFinished=transactionDone(readTx);
      const raw={},rawCausal={};
      for(const [logical,physical] of Object.entries(RESTORE_STORE_MAP)) {
        raw[logical]=await requestValue(readTx.objectStore(physical).getAll());
        if(raw[logical].some(row=>row?.encrypted!==true||!row.envelope)) throw new Error("El staging contiene filas no cifradas; restauración cancelada.");
      }
      for(const [logical,physical] of Object.entries(restoreCausalStoreMap)) {
        rawCausal[logical]=await requestValue(readTx.objectStore(physical).getAll());
        if(rawCausal[logical].some(row=>row?.encrypted!==true||!row.envelope||typeof row.id!=="string")) {
          throw new Error("El staging causal contiene filas no cifradas o sin identidad; restauración cancelada.");
        }
        if(rawCausal[logical].length!==stagedCausalCounts[logical]) {
          throw new Error(`El conteo de ${logical} en staging causal cambió después de la verificación; restauración cancelada.`);
        }
      }
      await readFinished;
      assertSessionCurrent();
      const causalRestore=createIndexedDbFamilyVaultRestoreRepository(this.db,familyVaultKey);
      let causalRows;
      try {
        causalRows={
          inbox:await causalRestore.causalRepository.getAll("inbox"),
          clocks:await causalRestore.causalRepository.getAll("clocks"),
          cursors:await causalRestore.causalRepository.getAll("cursors"),
          tombstones:await causalRestore.causalRepository.getAll("tombstones")
        };
      } finally { causalRestore.repository.dispose(); }
      const knownProfiles=new Set(prepared.profileIds);
      const inboxRows=causalRows.inbox.map(row=>{
        if(!row||!knownProfiles.has(row.profileId)||typeof row.opId!=="string"||
           !/^outbox:[a-f0-9]{64}$/.test(row.opId)||row.id!==row.profileId+"::"+row.opId||
           row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||!row.packet||
           typeof row.packet!=="object"||Array.isArray(row.packet)||
           ![undefined,"pending","applied","ignored","conflict"].includes(row.status)) {
          throw new Error("El inbox causal staged no coincide con su identidad o perfil; restauración cancelada.");
        }
        return row;
      });
      const clockRows=causalRows.clocks.map(row=>{
        if(!row||!knownProfiles.has(row.profileId)||typeof row.id!=="string"||
           !/^clock:[a-f0-9]{64}$/.test(row.id)||row.version!==1) {
          throw new Error("El reloj causal staged no coincide con su identidad o perfil; restauración cancelada.");
        }
        persistedFrontier(row);
        return row;
      });
      const cursorRows=causalRows.cursors.map(row=>{
        if(!row||!knownProfiles.has(row.profileId)||row.id!=="familyVaultInboxCursor:"+row.profileId||
           (row.value!==null&&(typeof row.value!=="string"||row.value.length>2048))) {
          throw new Error("El cursor causal staged no coincide con su identidad o perfil; restauración cancelada.");
        }
        return row;
      });
      if(inboxRows.length!==stagedCausalCounts.inbox||clockRows.length!==stagedCausalCounts.clocks||
         cursorRows.length!==stagedCausalCounts.cursors||causalRows.tombstones.length!==stagedCausalCounts.tombstones) {
        throw new Error("Los conteos causales descifrados no coinciden con el manifiesto staged.");
      }
      const promotionStores=[...new Set([...names,"profileVaultInbox","profileVaultClocks",
        ...Object.values(restoreCausalStoreMap)])];
      const writeTx=this.db.transaction(promotionStores,"readwrite"),writeFinished=transactionDone(writeTx);
      try {
        const [liveInbox,liveClocks,liveMeta,stagedInboxNow,stagedClocksNow,stagedCursorsNow,stagedTombstonesNow]=await Promise.all([
          requestValue(writeTx.objectStore("profileVaultInbox").getAll()),
          requestValue(writeTx.objectStore("profileVaultClocks").getAll()),
          requestValue(writeTx.objectStore("vaultMeta").getAll()),
          requestValue(writeTx.objectStore(restoreCausalStoreMap.inbox).getAll()),
          requestValue(writeTx.objectStore(restoreCausalStoreMap.clocks).getAll()),
          requestValue(writeTx.objectStore(restoreCausalStoreMap.cursors).getAll()),
          requestValue(writeTx.objectStore(restoreCausalStoreMap.tombstones).getAll())
        ]);
        const liveCursors=liveMeta.filter(row=>typeof row?.id==="string"&&row.id.startsWith("familyVaultInboxCursor:"));
        if(liveInbox.length||liveClocks.length||liveCursors.length) {
          throw new Error("Restauración bloqueada: apareció historial causal local durante la activación.");
        }
        if(stable(stagedInboxNow)!==stable(rawCausal.inbox)||
           stable(stagedClocksNow)!==stable(rawCausal.clocks)||
           stable(stagedCursorsNow)!==stable(rawCausal.cursors)||
           stable(stagedTombstonesNow)!==stable(rawCausal.tombstones)) {
          throw new Error("El staging causal cambió durante la promoción; restauración cancelada.");
        }
        for(const [target,physical] of Object.entries(STORE_MAP)) {
          const store=writeTx.objectStore(physical); store.clear();
          for(const row of raw[target] ?? []) store.put(row);
        }
        const activeInbox=writeTx.objectStore("profileVaultInbox"); activeInbox.clear();
        for(const row of inboxRows) activeInbox.put(row);
        const activeClocks=writeTx.objectStore("profileVaultClocks"); activeClocks.clear();
        for(const row of clockRows) activeClocks.put(row);
        const meta=writeTx.objectStore("vaultMeta");
        for(const row of cursorRows) meta.put(row);
        meta.put({id:"familyVaultProfileTombstones",value:{version:1,profiles:causalRows.tombstones.map(row=>({profileId:row.profileId,removedAt:row.removedAt}))}});
        const active={version:1,status:"active",namespace:"profileVault",sourceFingerprint:staged.sourceFingerprint,
          profileIds:staged.profileIds,counts,causalCounts:stagedCausalCounts,
          activatedAt:new Date().toISOString(),restored:true};
        meta.put({id:"familyVaultActive",value:active});
        meta.put({id:"familyVaultCutover",value:{status:"active",version:1,
          sourceFingerprint:staged.sourceFingerprint,profileIds:staged.profileIds,counts,causalCounts:stagedCausalCounts,total:staged.total,
          activatedAt:active.activatedAt,restored:true}});
        meta.put({id:"familyVaultRestore",value:{...staged,status:"active",
          activatedAt:active.activatedAt,activeStoresReplaced:true}});
        await writeFinished;
      } catch(error) {
        try{writeTx.abort();}catch{}
        try{await writeFinished;}catch{}
        throw error;
      }
      // The IndexedDB promotion is already atomic. If the user locked while
      // that transaction was committing, leave the runtime locked rather than
      // installing keys into a session that no longer exists.
      assertSessionCurrent();
      // The verified staging repository is read-only input for promotion. Once
      // active stores have been replaced, discard that staging-bound runtime
      // and reopen the newly promoted profileVault namespace before installing.
      prepared.keyring.dispose();
      prepared.repository.dispose();
      const activePrepared=await this.#prepare(familyVaultKey,STORE_MAP);
      try {
        assertSessionCurrent();
        await activePrepared.keyring.unlockProfile(profileId);
        assertSessionCurrent();
        this.lock();
        this.#install(activePrepared,profileId);
      } catch(error) {
        activePrepared.keyring.dispose();
        activePrepared.repository.dispose();
        throw error;
      }
      return {state:this.state,profileId,counts,restored:true};
    } catch(error) { prepared.keyring.dispose(); prepared.repository.dispose(); throw error; }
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
      this.lock();
      throw new Error("La bóveda activa no tiene metadatos íntegros; no se puede ampliar el grupo.");
    }
    const updatedAt=new Date().toISOString();
    await this.repository.applyBatch({
      puts:[{kind:"preferences",item:{key:"_familyAccessState",value:next,updatedAt}}],
      metaPuts:[
        {id:META_CUTOVER,value:{...cutover,profileIds,updatedAt}},
        {id:META_ACTIVE,value:{...active,profileIds,updatedAt}}
      ]
    });
    const familyVaultKey=this.familyVaultKey;
    this.lock();
    const prepared=await this.#prepare(familyVaultKey);
    await prepared.keyring.unlockProfile("owner");
    this.#install(prepared,"owner");
    return {id:next.profiles[next.profiles.length-1].id,name:String(name).trim(),profileIds};
  }
  async #adminState(masterPin) {
    if(this.state!=="ready"||this.activeProfileId!=="owner") throw new Error("Solo el perfil principal puede administrar integrantes.");
    const state=await this.base.getPreference("_familyAccessState");
    const admin=await authenticateFamilyAdmin(state,masterPin);
    if(!admin.authenticated) { await this.base.setPreference("_familyAccessState",admin.state); throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto."); }
    return admin.state;
  }
  async #reinstallOwner() {
    const familyVaultKey=this.familyVaultKey;
    this.lock();
    const prepared=await this.#prepare(familyVaultKey);
    await prepared.keyring.unlockProfile("owner");
    this.#install(prepared,"owner");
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
    const [records,preferences,outbox,cutover,active,tombstones]=await Promise.all([
      this.base.allRecords(),this.base.allPreferences(),this.base.allOutbox(),
      readMeta(this.db,META_CUTOVER),readMeta(this.db,META_ACTIVE),
      readMeta(this.db,"familyVaultProfileTombstones")]);
    if(tombstones!==null&&(tombstones.version!==1||
       !Array.isArray(tombstones.profiles)||tombstones.profiles.some(item=>
         typeof item?.profileId!=="string"||!item.profileId||
         typeof item.removedAt!=="string"||!item.removedAt))) {
      throw new Error("Registro local de perfiles eliminados inválido; no se puede eliminar otro perfil.");
    }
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
    const profileIds=["owner",...result.state.profiles.map(profile=>profile.id)].sort();
    const updatedAt=new Date().toISOString();
    await this.repository.applyBatch({
      puts:[{kind:"preferences",item:{key:"_familyAccessState",value:result.state,updatedAt}}],
      deletes,
      purgeProfileId:profileId,
      metaPuts:[
        {id:META_CUTOVER,value:{...cutover,profileIds,counts,updatedAt}},
        {id:META_ACTIVE,value:{...active,profileIds,counts,updatedAt}},
        {id:"familyVaultProfileTombstones",value:{version:1,profiles:[
          ...((tombstones?.profiles)||[]).filter(item=>item.profileId!==profileId),
          {profileId,removedAt:updatedAt}
        ]}}
      ]
    });
    await this.#reinstallOwner();
    return {id:profileId,removed:true,deletedRows:deletes.length,profileIds};
  }
  async rollbackActivation() {
    const marker=await readMeta(this.db,META_ACTIVE);
    if(marker?.status!=="active"||!marker.sourceFingerprint) throw new Error("No hay una activación familiar vigente que revertir.");
    const result=await commitRollback(this.db,marker.sourceFingerprint);
    this.lock();
    return result;
  }
  lock() {
    this.sessionGeneration++;
    // Terminal: stale keyring/repository/storage references held by callers
    // must not revive keys or data after this boundary. The soft keyring
    // lock is reserved for in-flight PIN-authenticated transitions.
    this.keyring?.dispose(); this.repository?.dispose();
    this.authenticatedInboxOps.clear();
    this.repository=null; this.base=null; this.keyring=null; this.storage=null; this.ownerScopedStorage=null;
    this.familyVaultKey=null; this.activeProfileId=null; this.profiles=[]; this.state="locked";
  }
  listProfiles() {
    if(this.state!=="ready") throw new Error("La bóveda familiar está bloqueada.");
    return this.profiles.map(profile=>({...profile}));
  }
  /**
   * Exports the complete authenticated legacy source for owner-scoped migration.
   * The administrator session is revalidated before and after every async read.
   * Profile data is decrypted only in memory and the keyring is returned to the
   * owner-only state before this method resolves.
   */
  async exportOwnerScopedMigrationSnapshot({authenticatedUid}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring||!this.base) {
      throw new Error("La exportación integral requiere el perfil principal desbloqueado.");
    }
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation) {
        throw new Error("La sesión cambió durante la exportación integral; vuelve a autenticarte.");
      }
    };
    await this.assertOwnerIdentity(authenticatedUid);
    assertCurrent();
    const ownerUid=authenticatedUid;
    const profileIds=this.profiles.map(profile=>profile.id).sort();
    if(!profileIds.includes("owner")||new Set(profileIds).size!==profileIds.length) {
      throw new Error("El manifiesto de perfiles de la bóveda no es válido.");
    }
    const profileData=[];
    // Never let the profile facade silently omit legacy rows whose ownership
    // cannot be established. Unassigned data is a hard migration blocker.
    const [rawRecords,rawPreferences,rawOutbox]=await Promise.all([
      this.base.allRecords(),this.base.allPreferences(),this.base.allOutbox()
    ]);
    assertCurrent();
    const knownProfiles=new Set(profileIds);
    if(rawRecords.some(row=>!row||!knownProfiles.has(row.profileId))||
       rawOutbox.some(row=>!row||!knownProfiles.has(row.profileId))||
       rawPreferences.some(row=>typeof row?.key!=="string"||
         (!row.key.startsWith("_")&&!knownProfiles.has(/^profile:([A-Za-z0-9_-]{1,128}):/.exec(row.key)?.[1])))) {
      throw new Error("Hay datos heredados sin perfil atribuible; la migración se detiene sin omitirlos.");
    }
    try {
      await this.keyring.unlockAllForAdministrator();
      assertCurrent();
      for(const profileId of profileIds) {
        const facade=new ProfileEncryptedStorage({
          base:this.base,
          activeProfileId:()=>profileId,
          keyResolver:id=>this.keyring.getKey(id),
          canReadInternalPreference:()=>profileId==="owner",
          deviceId:this.deviceId,
          clockResolver:async()=>{throw new Error("La exportación de migración no admite mutaciones.");}
        });
        const [records,preferences,outbox]=await Promise.all([
          facade.allRecords(),facade.allPreferences(),facade.allOutbox()
        ]);
        assertCurrent();
        profileData.push({
          profileId,
          records,
          preferences:preferences.filter(row=>typeof row?.key==="string"&&row.key.startsWith(`profile:${profileId}:`)),
          outbox
        });
      }
      const causal=await this.exportCausalStateSnapshot();
      assertCurrent();
      return Object.freeze({
        format:"NIUMI-FAMILY-OWNER-MIGRATION-SNAPSHOT",
        version:1,ownerUid,profileIds:Object.freeze(profileIds),
        profiles:Object.freeze(profileData.map(item=>Object.freeze({
          ...item,records:Object.freeze(item.records),preferences:Object.freeze(item.preferences),outbox:Object.freeze(item.outbox)
        }))),
        causal
      });
    } finally {
      if(this.state==="ready"&&this.activeProfileId==="owner"&&this.sessionGeneration===generation) {
        await this.keyring.unlockProfile("owner");
      }
    }
  }

  /**
   * Read-only, owner-authenticated migration snapshot. The administrator PIN
   * authorizes temporary access to every profile key; the Firebase UID must
   * match the immutable encrypted owner binding. No rows or routing markers
   * are changed by this export.
   */
  async exportOwnerScopedMigrationSnapshot({authenticatedUid,masterPin,assertAuthenticatedContext,transformSnapshot}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring||!this.base) {
      throw new Error("La migración requiere el perfil propietario desbloqueado.");
    }
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation) {
        throw new Error("La sesión cambió durante la exportación; no se produjo un snapshot.");
      }
      if(typeof assertAuthenticatedContext==="function") assertAuthenticatedContext();
    };
    assertCurrent();
    await this.assertOwnerIdentity(authenticatedUid);
    assertCurrent();
    const state=await this.base.getPreference("_familyAccessState");
    assertCurrent();
    if(!state||!state.ownerIdentity||!Array.isArray(state.profiles)) {
      throw new Error("El estado cifrado de acceso familiar no contiene identidad y perfiles válidos.");
    }
    const authorization=await authenticateFamilyAdmin(state,masterPin);
    assertCurrent();
    await this.base.setPreference("_familyAccessState",authorization.state);
    assertCurrent();
    if(!authorization.authenticated) {
      throw new Error(authorization.reason==="locked"
        ?"Administrador bloqueado temporalmente."
        :"PIN maestro incorrecto; la exportación fue rechazada.");
    }
    await this.keyring.unlockAllForAdministrator();
    try {
      assertCurrent();
      const profileIds=this.profiles.map(profile=>profile.id).sort();
      if(!profileIds.includes("owner")||new Set(profileIds).size!==profileIds.length) {
        throw new Error("El manifiesto de perfiles activos es inválido.");
      }
      const profiles=[];
      for(const profileId of profileIds) {
        assertCurrent();
        const facade=new ProfileEncryptedStorage({
          base:this.base,activeProfileId:()=>profileId,
          keyResolver:id=>this.keyring.getKey(id),
          canReadInternalPreference:()=>profileId==="owner",
          deviceId:this.deviceId,
          clockResolver:async()=>{throw new Error("El snapshot de migración es de solo lectura.");}
        });
        const [records,preferences,outbox]=await Promise.all([
          facade.allRecords(),facade.allPreferences(),facade.allOutbox()
        ]);
        assertCurrent();
        profiles.push(Object.freeze({profileId,records:Object.freeze(records),
          preferences:Object.freeze(preferences.filter(item=>typeof item?.key==="string"&&item.key.startsWith(`profile:${profileId}:`))),
          outbox:Object.freeze(outbox)}));
      }
      const causal=await this.exportCausalStateSnapshot();
      assertCurrent();
      if(stable(causal.profileIds)!==stable(profileIds)) {
        throw new Error("Los perfiles del snapshot de datos y del estado causal no coinciden.");
      }
      const snapshot=Object.freeze({
        format:"NIUMI-FAMILY-OWNER-MIGRATION-SNAPSHOT",version:1,
        ownerUid:authenticatedUid,profileIds:Object.freeze(profileIds),
        profiles:Object.freeze(profiles),causal
      });
      const digest=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(stable(snapshot)));
      const sourceFingerprint=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
      assertCurrent();
      if(transformSnapshot!==undefined) {
        if(typeof transformSnapshot!=="function") throw new TypeError("El transformador de migración debe ser una función.");
        const datasets=await transformSnapshot(snapshot,id=>this.keyring.getKey(id));
        assertCurrent();
        return Object.freeze({format:snapshot.format,version:snapshot.version,
          ownerUid:snapshot.ownerUid,profileIds:snapshot.profileIds,sourceFingerprint,datasets});
      }
      return snapshot;
    } finally {
      if(this.state==="ready"&&this.activeProfileId==="owner"&&this.sessionGeneration===generation) {
        await this.keyring.unlockProfile("owner");
      }
    }
  }

  /**
   * Authenticates a complete staged dataset while profile keys are temporarily
   * unlocked. Plaintext never leaves this method; callers receive only a count.
   */
  async verifyOwnerScopedMigrationRows({authenticatedUid,masterPin,assertAuthenticatedContext,dataset,rows,resolveProfileKey}={}) {
    const allowed=new Set(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
    if(!allowed.has(dataset)||!Array.isArray(rows)) throw new Error("Conjunto de readback owner-scoped inválido.");
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring) throw new Error("La verificación requiere la sesión propietaria desbloqueada.");
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation) throw new Error("La sesión cambió durante la verificación criptográfica.");
      if(typeof assertAuthenticatedContext==="function") assertAuthenticatedContext();
    };
    assertCurrent();
    await this.assertOwnerIdentity(authenticatedUid);
    assertCurrent();
    const state=await this.base.getPreference("_familyAccessState");
    assertCurrent();
    const authorization=await authenticateFamilyAdmin(state,masterPin);
    assertCurrent();
    await this.base.setPreference("_familyAccessState",authorization.state);
    if(!authorization.authenticated) throw new Error("PIN maestro incorrecto; readback criptográfico rechazado.");
    await this.keyring.unlockAllForAdministrator();
    try {
      const seen=new Set();
      for(const row of rows) {
        assertCurrent();
        const logicalId=row?.logicalId??row?.key??row?.opId;
        if(!row||row.ownerUid!==authenticatedUid||typeof row.profileId!=="string"||
           typeof logicalId!=="string"||!logicalId||typeof row.id!=="string"||seen.has(row.id)||
           row.encrypted!==true||row.familyEncrypted!==true||!row.envelope) throw new Error("Fila staging inválida o de otro propietario.");
        seen.add(row.id);
        const keyProfile=dataset==="tombstones"?"owner":row.profileId;
        const key=resolveProfileKey?resolveProfileKey(keyProfile):this.keyring.getKey(keyProfile);
        if(!key) throw new Error("No se pudo desbloquear la clave del perfil para verificar staging.");
        const value=await decryptFamilySharedProfileValue(authenticatedUid,keyProfile,dataset,logicalId,row.envelope,key);
        assertCurrent();
        if(dataset==="records"&&value?.id!==logicalId) throw new Error("Identidad lógica de registro no coincide.");
        if(dataset==="preferences"&&row.key!==logicalId) throw new Error("Identidad lógica de preferencia no coincide.");
        if(dataset==="outbox"&&value?.opId!==logicalId) throw new Error("Identidad lógica de outbox no coincide.");
        if(dataset==="inbox"&&value?.opId!==logicalId) throw new Error("Identidad lógica de inbox no coincide.");
        if(dataset==="clocks"&&value?.id!==logicalId) throw new Error("Identidad lógica de reloj no coincide.");
        if(dataset==="cursors"&&value?.profileId!==row.profileId) throw new Error("Identidad lógica de cursor no coincide.");
        if(dataset==="tombstones"&&(value?.profileId!==logicalId.replace(/^familyVaultProfileTombstone:/,""))) throw new Error("Identidad lógica de tombstone no coincide.");
      }
      return rows.length;
    } finally {
      if(this.state==="ready"&&this.activeProfileId==="owner"&&this.sessionGeneration===generation) await this.keyring.unlockProfile("owner");
    }
  }

  /**
   * Read-only, administrator-authorized snapshot of portable causal metadata.
   * Encrypted inbox packets remain opaque; no profile keys or domain values
   * are returned. The snapshot is deliberately not connected to backup V1.
   */
  async exportCausalStateSnapshot() {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring) {
      throw new Error("La exportación causal requiere la sesión del administrador principal.");
    }
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation) {
        throw new Error("La sesión cambió durante la lectura causal; vuelve a intentarlo.");
      }
    };
    const profileIds=this.profiles.map(profile=>profile.id).sort();
    if(!profileIds.length||profileIds[0]!=="owner"||new Set(profileIds).size!==profileIds.length) {
      throw new Error("El manifiesto de perfiles activos es inválido.");
    }
    const tx=this.db.transaction(["profileVaultInbox","profileVaultClocks","vaultMeta"],"readonly");
    const done=transactionDone(tx);
    const [inboxRows,clockRows,metaRows]=await Promise.all([
      requestValue(tx.objectStore("profileVaultInbox").getAll()),
      requestValue(tx.objectStore("profileVaultClocks").getAll()),
      requestValue(tx.objectStore("vaultMeta").getAll())
    ]);
    await done;
    assertCurrent();
    const known=new Set(profileIds);
    const inbox=inboxRows.map(row=>{
      if(!row||!known.has(row.profileId)||typeof row.opId!=="string"||
         !/^outbox:[a-f0-9]{64}$/.test(row.opId)||row.kind!=="family-outbox-v1"||
         row.familyEncrypted!==true||!row.packet||typeof row.packet!=="object"||
         Array.isArray(row.packet)||!["pending","applied","ignored","conflict",undefined].includes(row.status)) {
        throw new Error("El inbox causal contiene una fila inválida o de un perfil desconocido.");
      }
      return {profileId:row.profileId,opId:row.opId,kind:row.kind,
        familyEncrypted:true,packet:structuredClone(row.packet),
        ...(row.status===undefined?{}:{status:row.status}),
        ...(row.createdAt===undefined?{}:{createdAt:row.createdAt})};
    }).sort((a,b)=>a.profileId.localeCompare(b.profileId)||a.opId.localeCompare(b.opId));
    const clocks=clockRows.map(row=>{
      if(!row||typeof row.id!=="string"||!row.id.startsWith("clock:")||
         !known.has(row.profileId)||row.version!==1) {
        throw new Error("El almacén causal contiene un reloj sin perfil verificable o inválido.");
      }
      if(row.clock!==undefined) assertCausalClock(row.clock);
      const frontier=persistedFrontier(row);
      return {id:row.id,profileId:row.profileId,
        ...(row.clock===undefined?{}:{clock:structuredClone(row.clock)}),
        ...(row.lastApplied===undefined?{}:{lastApplied:structuredClone(row.lastApplied)}),
        frontier:structuredClone(frontier),version:1};
    }).sort((a,b)=>a.profileId.localeCompare(b.profileId)||a.id.localeCompare(b.id));
    const tombstoneMeta=metaRows.find(row=>row?.id==="familyVaultProfileTombstones");
    const tombstoneValue=tombstoneMeta?.value;
    if(tombstoneValue!==undefined&&tombstoneValue!==null&&(tombstoneValue.version!==1||
       !Array.isArray(tombstoneValue.profiles)||tombstoneValue.profiles.some(item=>
         typeof item?.profileId!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(item.profileId)||
         typeof item.removedAt!=="string"||!item.removedAt||!Number.isFinite(Date.parse(item.removedAt))))) {
      throw new Error("Registro de perfiles eliminados inválido durante la exportación causal.");
    }
    const tombstones=(tombstoneValue?.profiles||[]).map(item=>({profileId:item.profileId,removedAt:item.removedAt}))
      .sort((a,b)=>a.profileId.localeCompare(b.profileId));
    if(new Set(tombstones.map(item=>item.profileId)).size!==tombstones.length||tombstones.some(item=>known.has(item.profileId))) {
      throw new Error("Registro de perfiles eliminados duplicado o contradictorio con perfiles activos.");
    }
    const cursors=[];
    for(const row of metaRows) {
      if(typeof row?.id!=="string"||!row.id.startsWith("familyVaultInboxCursor:")) continue;
      const profileId=row.id.slice("familyVaultInboxCursor:".length);
      if(!known.has(profileId)||!("value" in row)||
         (row.value!==null&&(typeof row.value!=="string"||row.value.length>2048))) {
        throw new Error("El cursor causal persistido es inválido o pertenece a un perfil desconocido.");
      }
      cursors.push({profileId,value:row.value});
    }
    cursors.sort((a,b)=>a.profileId.localeCompare(b.profileId));
    assertCurrent();
    return Object.freeze({format:"NIUMI-FAMILY-CAUSAL-SNAPSHOT",version:1,
      profileIds:Object.freeze(profileIds),inbox:Object.freeze(inbox),
      clocks:Object.freeze(clocks),cursors:Object.freeze(cursors),tombstones:Object.freeze(tombstones)});
  }
  /**
   * Returns an inbox adapter bound to the currently unlocked profile.
   * Callers cannot use this runtime instance to read or write another profile.
   */
  getInboxAdapter() {
    if(this.state!=="ready"||!this.activeProfileId) throw new Error("Desbloquea primero la bóveda familiar.");
    const profileId=this.activeProfileId;
    const sessionGeneration=this.sessionGeneration;
    const adapter=createIndexedDbFamilyVaultInboxAdapter(this.db);
    const assertActive=()=> {
      if(this.state!=="ready"||this.activeProfileId!==profileId||this.sessionGeneration!==sessionGeneration) {
        throw new Error("La sesión del perfil cambió; vuelve a obtener el adaptador de inbox.");
      }
    };
    return Object.freeze({
      getInboxCursor:async requestedProfileId=>{assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");return adapter.getInboxCursor(profileId);},
      acceptInboxAndCursor:async(requestedProfileId,rows,cursor,expectedCursor)=>{assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");return adapter.acceptInboxAndCursor(profileId,rows,cursor,expectedCursor);},
      listInbox:async(requestedProfileId,limit)=>{assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");return adapter.listInbox(profileId,limit);},
      listPendingInbox:async(requestedProfileId,limit)=>{assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");return adapter.listPendingInbox(profileId,limit);},
      commitInboxMutation:async(requestedProfileId,{puts=[],deletes=[],opId,status}={})=>{
        assertActive();
        if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        const capability=this.authenticatedInboxOps.get(profileId+"::"+opId);
        if(typeof opId!=="string"||!["applied","ignored","conflict"].includes(status)||
           !capability||capability.sessionGeneration!==sessionGeneration) {
          throw new Error("La operación no fue autenticada por esta sesión de perfil.");
        }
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
        const causalStateUpdate={id:await familyVaultClockKey(profileId,operation.entity+":"+operation.id),profileId,operation};
        assertActive();
        const result=await this.base.applyProfileMutationWithInbox({puts,deletes,inboxUpdate:{id:profileId+"::"+opId,expectedOpId:opId,expectedProfileId:profileId,expectedPacketFingerprint:capability.fingerprint,status},causalStateUpdate});
        assertActive();
        return result;
      }
    });
  }
  async reserveMutationClock(requestedProfileId,entityId,deviceId,observedClock=null) {
    if(this.state!=="ready"||!this.activeProfileId) throw new Error("Desbloquea primero la bóveda familiar.");
    if(requestedProfileId!==this.activeProfileId||deviceId!==this.deviceId) throw new Error("No se puede reservar un reloj para otro perfil o dispositivo.");
    const profileId=this.activeProfileId;
    const clock=await reserveFamilyVaultVectorClock(this.db,{profileId,entityId,deviceId,observedClock});
    if(this.state!=="ready"||this.activeProfileId!==profileId) throw new Error("El perfil activo cambió durante la reserva del reloj.");
    return clock;
  }

  /**
   * Creates the restartable seven-dataset migration coordinator. Running the
   * returned coordinator stages and cryptographically verifies data only;
   * it does not activate the owner namespace or change app routing.
   */
  async createOwnerScopedMigrationCoordinator({authenticatedUid,masterPin,assertAuthenticatedContext,batchSize=50}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner")throw new Error("La migración requiere el perfil propietario desbloqueado.");
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió durante la preparación de migración.");
      if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    };
    assertCurrent();await this.assertOwnerIdentity(authenticatedUid);assertCurrent();
    return createFamilyVaultOwnerScopedMigration({db:this.db,runtime:this,authenticatedUid,masterPin,assertAuthenticatedContext,batchSize});
  }
  /** Builds an in-memory authenticated cutover plan without writing destination stores. */
  async prepareOwnerScopedCutover({authenticatedUid,masterPin,assertAuthenticatedContext}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner")throw new Error("La preparación del cutover requiere el perfil propietario desbloqueado.");
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió durante la preparación del cutover.");
      if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    };
    assertCurrent();await this.assertOwnerIdentity(authenticatedUid);assertCurrent();
    const plan=await prepareFamilyOwnerScopedCutover({db:this.db,ownerUid:authenticatedUid,
      verifyRows:(dataset,rows,ownerUid)=>this.verifyOwnerScopedMigrationRows({
        authenticatedUid:ownerUid,masterPin,assertAuthenticatedContext,dataset,rows
      })});
    assertCurrent();return plan;
  }
  /**
   * Re-encrypts a portable seven-dataset owner snapshot with destination profile
   * keys and durably stages it. The source fingerprint is computed before
   * randomized encryption, so a fresh process can regenerate the plan and
   * resume from IndexedDB cursors without rewriting committed prefixes.
   * This method never activates or changes routing.
   */
  async prepareOwnerScopedRestore({authenticatedUid,masterPin,assertAuthenticatedContext,
    profileIds,datasets,batchSize=100,resolveProfileKey}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring||!this.base) {
      throw new Error("La restauración owner-scoped requiere el perfil propietario desbloqueado.");
    }
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation) {
        throw new Error("La sesión cambió durante la restauración owner-scoped.");
      }
      if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    };
    assertCurrent();await this.assertOwnerIdentity(authenticatedUid);assertCurrent();
    const state=await this.base.getPreference("_familyAccessState");assertCurrent();
    const authorization=await authenticateFamilyAdmin(state,masterPin);assertCurrent();
    await this.base.setPreference("_familyAccessState",authorization.state);assertCurrent();
    if(!authorization.authenticated)throw new Error("PIN maestro incorrecto; restauración rechazada.");
    await this.keyring.unlockAllForAdministrator();assertCurrent();
    try {
      const plan=await prepareFamilyOwnerScopedRestore({
        ownerUid:authenticatedUid,profileIds,datasets,
        resolveProfileKey:resolveProfileKey||((id)=>this.keyring.getKey(id))
      });
      assertCurrent();
      const adapter=createIndexedDbFamilyOwnerRestoreStagingAdapter(this.db,{ownerUid:authenticatedUid});
      const previousManifest=await adapter.readManifest();assertCurrent();
      const result=await stageFamilyOwnerScopedRestore({
        adapter,plan,batchSize,
        verifyRows:(dataset,rows,ownerUid)=>this.verifyOwnerScopedMigrationRows({
          authenticatedUid:ownerUid,masterPin,assertAuthenticatedContext,dataset,rows,resolveProfileKey
        })
      });
      assertCurrent();
      return Object.freeze({status:result.status,sourceFingerprint:result.sourceFingerprint,
        profileIds:result.profileIds,counts:result.counts,cursors:result.cursors,
        resumed:Boolean(previousManifest&&previousManifest.sourceFingerprint===plan.sourceFingerprint),
        activatesNothing:true});
    } finally {
      if(this.state==="ready"&&this.activeProfileId==="owner"&&this.sessionGeneration===generation) {
        await this.keyring.unlockProfile("owner");
      }
    }
  }
  /** Rebuilds the randomized encrypted plan and resumes the durable staging cursor. */
  async resumeOwnerScopedRestore(options={}) {
    return this.prepareOwnerScopedRestore(options);
  }

  /** Authenticates and atomically promotes a cryptographically re-verified staged restore. */
  async activateOwnerScopedRestore({authenticatedUid,masterPin,assertAuthenticatedContext}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring)throw new Error("La activación de restauración requiere el perfil propietario desbloqueado.");
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió durante la activación de restauración.");if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();};
    assertCurrent();await this.assertOwnerIdentity(authenticatedUid);assertCurrent();
    const adapter=createIndexedDbFamilyOwnerRestoreStagingAdapter(this.db,{ownerUid:authenticatedUid});
    const manifest=await adapter.readManifest();assertCurrent();
    if(manifest?.status!=="verified-not-activated")throw new Error("La restauración debe estar verificada y pendiente de activación.");
    for(const dataset of ["records","preferences","outbox","inbox","clocks","cursors","tombstones"]){
      const rows=await adapter.readDataset(dataset);assertCurrent();
      const verified=await this.verifyOwnerScopedMigrationRows({authenticatedUid,masterPin,assertAuthenticatedContext,dataset,rows});
      assertCurrent();if(verified!==manifest.counts[dataset])throw new Error("Readback criptográfico incompleto antes de promover "+dataset+".");
    }
    assertCurrent();
    return activateFamilyOwnerRestore({db:this.db,ownerUid:authenticatedUid,expectedFingerprint:manifest.sourceFingerprint,assertCurrent});
  }
  /** Restores the previous seven-dataset namespace and its marker atomically. */
  async rollbackOwnerScopedRestore({authenticatedUid,masterPin,assertAuthenticatedContext,expectedFingerprint}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring)throw new Error("El rollback requiere el perfil propietario desbloqueado.");
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió durante el rollback de restauración.");if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();};
    assertCurrent();await this.assertOwnerIdentity(authenticatedUid);assertCurrent();
    const state=await this.base.getPreference("_familyAccessState");assertCurrent();
    const authorization=await authenticateFamilyAdmin(state,masterPin);assertCurrent();
    await this.base.setPreference("_familyAccessState",authorization.state);assertCurrent();
    if(!authorization.authenticated)throw new Error("PIN maestro incorrecto; rollback rechazado.");
    return rollbackFamilyOwnerRestore({db:this.db,ownerUid:authenticatedUid,expectedFingerprint,assertCurrent});
  }

  /**
   * Converts an already authenticated portable family backup into owner-scoped
   * encrypted staging. No active namespace or routing is changed here.
   */
  async prepareOwnerScopedRestoreFromBackupPlan({authenticatedUid,masterPin,backupMasterPin=masterPin,assertAuthenticatedContext,
    familyPlan,batchSize=100}={}) {
    if(!familyPlan||familyPlan.format!=="NIUMI-FAMILY-RESTORE-PLAN-V2"||
       familyPlan.writesNothing!==true||familyPlan.activatesNothing!==true) {
      throw new Error("Primero valida un respaldo familiar compatible.");
    }
    if(this.state!=="ready"||this.activeProfileId!=="owner"||!this.keyring) {
      throw new Error("La restauración owner-scoped requiere el perfil propietario desbloqueado.");
    }
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation) {
        throw new Error("La sesión cambió durante la conversión del respaldo owner-scoped.");
      }
      if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    };
    assertCurrent();await this.assertOwnerIdentity(authenticatedUid);assertCurrent();
    if(!familyPlan.familyAccessState?.ownerIdentity)throw new Error("El respaldo no contiene una identidad propietaria verificable; restauración owner-scoped rechazada.");
    assertFamilyVaultOwnerBinding(familyPlan.familyAccessState.ownerIdentity,authenticatedUid);
    assertCurrent();
    const state=await this.base.getPreference("_familyAccessState");assertCurrent();
    const authorization=await authenticateFamilyAdmin(state,masterPin);assertCurrent();
    if(!authorization.authenticated)throw new Error("PIN maestro incorrecto; restauración owner-scoped rechazada.");
    await this.base.setPreference("_familyAccessState",authorization.state);assertCurrent();
    const restoreKeyring=new FamilyProfileKeyring({
      familyVaultKey:this.familyVaultKey,
      descriptors:familyProfileDescriptorsFromState(familyPlan.familyAccessState)
    });
    try {
      const restoreAdmin=await authenticateFamilyAdmin(familyPlan.familyAccessState,backupMasterPin);
      assertCurrent();
      if(!restoreAdmin.authenticated)throw new Error("PIN maestro del respaldo incorrecto; restauración owner-scoped rechazada.");
      await restoreKeyring.unlockAllForAdministrator();assertCurrent();
      // Both keyrings are required: the backup key authenticates source rows,
      // while the live destination keyring re-wraps ProfileEncryptedStorage's
      // inner record/preference/outbox envelopes before owner-scoped encryption.
      await this.keyring.unlockAllForAdministrator();assertCurrent();
      const datasets=await familyVaultRestorePlanToOwnerScopedDatasets(familyPlan,{
        resolveProfileKey:id=>restoreKeyring.getKey(id),
        resolveDestinationProfileKey:id=>this.keyring.getKey(id)
      });
      assertCurrent();
      // Authenticate the inner per-profile envelopes with the live destination
      // keys before durable staging; outer owner encryption alone is insufficient.
      for(const item of datasets.records) {
        const stored=item.value;
        if(stored?.kind!=="family-encrypted-v1"||stored.profileId!==item.profileId||
           !stored.data?.__niumiFamilyEncryptedV1) throw new Error("Envoltura interna de registro restaurado inválida.");
        const record=await decryptFamilyProfileValue(item.profileId,"records",stored.logicalId,
          stored.data.__niumiFamilyEncryptedV1,this.keyring.getKey(item.profileId));
        assertCurrent();
        if(record?.id!==stored.logicalId||record?.profileId!==item.profileId) {
          throw new Error("El registro restaurado no autentica con la clave de destino del perfil.");
        }
      }
      for(const item of datasets.preferences) {
        const packet=item.value?.value?.packet;
        if(!packet) throw new Error("Envoltura interna de preferencia restaurada inválida.");
        await decryptFamilyProfileValue(item.profileId,"preferences",item.id,packet,this.keyring.getKey(item.profileId));
        assertCurrent();
      }
      for(const item of datasets.outbox) {
        const operation=await decryptFamilyProfileValue(item.profileId,"outbox",item.id,item.value.packet,
          this.keyring.getKey(item.profileId));
        assertCurrent();
        if(operation?.profileId!==item.profileId) throw new Error("El outbox restaurado no autentica con la clave de destino del perfil.");
      }
      for(const item of datasets.inbox) {
        const operation=await decryptFamilyProfileValue(item.profileId,"outbox",item.id,item.value.packet,
          this.keyring.getKey(item.profileId));
        assertCurrent();
        if(stable(operation)!==stable(item.value.operation)) throw new Error("El inbox restaurado no coincide con su paquete cifrado de destino.");
      }
      // The backup keyring is source-only: it authenticates and decrypts the
      // portable backup above. Staging must be re-encrypted with the currently
      // unlocked destination keyring, otherwise destroying restoreKeyring below
      // would make the staged rows unreadable after activation.
      const destinationProfileIds=this.profiles.map(profile=>profile.id).sort();
      const sourceProfileIds=[...familyPlan.profileIds].sort();
      if(stable(destinationProfileIds)!==stable(sourceProfileIds)) {
        throw new Error("Los perfiles del respaldo no coinciden con los perfiles actuales. La reconciliación de altas, bajas y perfiles con identidad distinta debe completarse antes de re-cifrar.");
      }
      const result=await this.prepareOwnerScopedRestore({
        authenticatedUid,masterPin,assertAuthenticatedContext,
        profileIds:destinationProfileIds,datasets,batchSize
      });
      assertCurrent();
      return Object.freeze({...result,sourceFormat:familyPlan.format,
        sourceCounts:familyPlan.counts,ownerScopedRestore:true});
    } finally {
      restoreKeyring.dispose();
      if(this.state==="ready"&&this.activeProfileId==="owner"&&this.sessionGeneration===generation) {
        await this.keyring.unlockProfile("owner");
      }
    }
  }

  /** Explicit owner-scoped activation; never called by startup or normal routing. */
  async activateOwnerScopedCutover({authenticatedUid,masterPin,assertAuthenticatedContext}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner")throw new Error("La activación requiere el perfil propietario desbloqueado.");
    const generation=this.sessionGeneration;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió durante la activación owner-scoped.");
      if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    };
    assertCurrent();await this.assertOwnerIdentity(authenticatedUid);assertCurrent();
    const plan=await this.prepareOwnerScopedCutover({authenticatedUid,masterPin,assertAuthenticatedContext});
    assertCurrent();
    const marker=await activateFamilyOwnerScopedCutover({db:this.db,plan,assertCurrent});
    assertCurrent();return marker;
  }
  /** Marker-only rollback; encrypted owner-scoped rows are retained. */
  async rollbackOwnerScopedCutover({authenticatedUid,expectedFingerprint,assertAuthenticatedContext}={}) {
    if(this.state!=="ready"||this.activeProfileId!=="owner")throw new Error("El rollback requiere el perfil propietario desbloqueado.");
    const generation=this.sessionGeneration;
    if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    await this.assertOwnerIdentity(authenticatedUid);
    if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió antes del rollback owner-scoped.");
    const result=await rollbackFamilyOwnerScopedCutover({db:this.db,ownerUid:authenticatedUid,expectedFingerprint,assertCurrent:()=>{
      if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió durante el rollback owner-scoped.");
      if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    }});
    if(this.state!=="ready"||this.activeProfileId!=="owner"||this.sessionGeneration!==generation)throw new Error("La sesión cambió durante el rollback owner-scoped.");
    if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    return result;
  }

  /**
   * Creates the owner-scoped encrypted adapter only after the authenticated
   * owner binding and active namespace marker have both been verified.
   * This is an explicit integration seam; it does not switch live app routing.
   */
  async createOwnerScopedEncryptedAdapter({authenticatedUid,assertAuthenticatedContext}={}) {
    if(this.state!=="ready"||!this.activeProfileId||!this.keyring) {
      throw new Error("Desbloquea primero Family Vault.");
    }
    const generation=this.sessionGeneration,profileId=this.activeProfileId;
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.sessionGeneration!==generation||this.activeProfileId!==profileId) {
        throw new Error("La sesión cambió al preparar el adaptador owner-scoped.");
      }
      if(typeof assertAuthenticatedContext==="function") assertAuthenticatedContext();
    };
    assertCurrent();
    // Owner binding is family-global. Validate it without requiring the owner
    // profile to be the currently selected profile; child sessions must be
    // able to use their own owner-scoped rows without switching profiles.
    const ownerState=await this.base.getPreference("_familyAccessState");
    assertCurrent();
    if(!ownerState?.ownerIdentity)throw new Error("La bóveda aún no tiene una identidad propietaria vinculada.");
    assertFamilyVaultOwnerBinding(ownerState.ownerIdentity,authenticatedUid);
    assertCurrent();
    const repository=createIndexedDbFamilyOwnerVaultRepository(this.db,{ownerUid:authenticatedUid});
    const adapter=createFamilyOwnerScopedEncryptedAdapter({
      repository,ownerUid:authenticatedUid,
      resolveProfileKey:id=>this.keyring.getKey(id),
      activeProfileId:()=>this.activeProfileId
    });
    assertCurrent();
    return adapter;
  }
  /**
   * Builds the complete ProfileEncryptedStorage facade over the owner-scoped
   * namespace. This remains opt-in: callers must explicitly request it after
   * the owner namespace has been activated and verified.
   */
  async createOwnerScopedEncryptedStorage({authenticatedUid,assertAuthenticatedContext}={}) {
    const generation=this.sessionGeneration,profileId=this.activeProfileId;
    if(this.state!=="ready"||!profileId||!this.keyring)throw new Error("Desbloquea primero el perfil para crear el almacenamiento owner-scoped.");
    if(!this.keyring.getKey(profileId))throw new Error("La clave del perfil activo no está desbloqueada para el almacenamiento owner-scoped.");
    const adapter=await this.createOwnerScopedEncryptedAdapter({authenticatedUid,assertAuthenticatedContext});
    const assertCurrent=()=>{
      if(this.state!=="ready"||this.sessionGeneration!==generation||this.activeProfileId!==profileId) {
        throw new Error("La sesión cambió al construir el almacenamiento owner-scoped.");
      }
      if(typeof assertAuthenticatedContext==="function") assertAuthenticatedContext();
    };
    assertCurrent();
    const base=createOwnerScopedProfileStorageBase(adapter,{activeProfileId:()=>this.activeProfileId,internalPreferenceBase:this.base});
    const storage=new ProfileEncryptedStorage({
      base,activeProfileId:()=>this.activeProfileId,
      keyResolver:id=>this.keyring.getKey(id),
      canReadInternalPreference:()=>this.activeProfileId==="owner",
      deviceId:this.deviceId,
      clockResolver:async(_requestedProfileId,entityId,deviceId,observedClock)=>{
        assertCurrent();
        const clock=await adapter.reserveMutationClock(entityId,deviceId,observedClock);
        assertCurrent();
        return clock;
      }
    });
    assertCurrent();
    return storage;
  }
  /**
   * Opt-in inbox adapter backed entirely by the authenticated owner namespace.
   * It mirrors the legacy inbox contract while keeping page acceptance,
   * cursor advancement, domain mutation and terminal acknowledgement in the
   * owner-scoped encrypted repository.
   */
  async getOwnerScopedInboxAdapter({authenticatedUid,assertAuthenticatedContext}={}) {
    const generation=this.sessionGeneration,profileId=this.activeProfileId;
    const adapter=await this.createOwnerScopedEncryptedAdapter({authenticatedUid,assertAuthenticatedContext});
    const assertActive=()=>{
      if(this.state!=="ready"||this.sessionGeneration!==generation||this.activeProfileId!==profileId) {
        throw new Error("La sesión cambió; vuelve a obtener el inbox owner-scoped.");
      }
      if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    };
    const cursorKey="familyVaultInboxCursor:"+profileId;
    const readCursor=async()=>{assertActive();const value=await adapter.get("cursors",cursorKey);assertActive();return value?.value??null;};
    return Object.freeze({
      getInboxCursor:async requestedProfileId=>{
        assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        return readCursor();
      },
      acceptInboxAndCursor:async(requestedProfileId,rows,cursor,expectedCursor)=>{
        assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        const result=await adapter.acceptInboxPage(rows,cursor,expectedCursor);assertActive();return result;
      },
      listInbox:async(requestedProfileId,limit=50)=>{
        assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        if(!Number.isInteger(limit)||limit<1||limit>100)throw new RangeError("El límite del inbox debe estar entre 1 y 100.");
        return (await adapter.list("inbox")).sort((a,b)=>a.opId.localeCompare(b.opId)).slice(0,limit);
      },
      listPendingInbox:async(requestedProfileId,limit=50)=>{
        assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        if(!Number.isInteger(limit)||limit<1||limit>100)throw new RangeError("El límite del inbox debe estar entre 1 y 100.");
        return (await adapter.list("inbox")).filter(row=>!row.status||row.status==="pending")
          .sort((a,b)=>a.opId.localeCompare(b.opId)).slice(0,limit);
      },
      authenticateInboxRows:async(requestedProfileId,rows)=>{
        assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        const result=await this.authenticateInboxRows(rows);assertActive();return result;
      },
      commitInboxMutation:async(requestedProfileId,{puts=[],deletes=[],opId,status}={})=>{
        assertActive();if(requestedProfileId!==profileId)throw new Error("Acceso al inbox de otro perfil bloqueado.");
        const capability=this.authenticatedInboxOps.get(profileId+"::"+opId);
        if(typeof opId!=="string"||!["applied","ignored","conflict"].includes(status)||
           !capability||capability.sessionGeneration!==generation)throw new Error("La operación no fue autenticada por esta sesión de perfil.");
        if(!Array.isArray(puts)||!Array.isArray(deletes))throw new TypeError("Mutación de inbox inválida.");
        const operation=capability.operation,expectedKind=operation.entity==="record"?"records":"preferences";
        const expectedId=operation.entity==="record"?profileId+"::"+encodeURIComponent(operation.id):operation.id;
        if(status!=="applied"&&(puts.length||deletes.length))throw new Error("Una operación ignorada o en conflicto no puede modificar datos de perfil.");
        if(status==="applied"){
          if(operation.action==="upsert"){
            if(puts.length!==1||deletes.length||puts[0]?.kind!==expectedKind||stable(puts[0]?.item)!==stable(operation.payload))throw new Error("La escritura no coincide exactamente con la operación autenticada.");
            if(operation.entity==="record"&&operation.payload.id!==expectedId)throw new Error("El registro autenticado tiene un ID físico inválido.");
          }else if(puts.length||deletes.length!==1||deletes[0]?.kind!==expectedKind||deletes[0]?.id!==expectedId){
            throw new Error("La eliminación no coincide exactamente con la operación autenticada.");
          }
        }
        const normalizedPuts=puts.map(entry=>({dataset:expectedKind,logicalId:operation.id,value:entry.item,profileId}));
        const normalizedDeletes=deletes.map(()=>({dataset:expectedKind,logicalId:operation.id}));
        const result=await adapter.applyAuthenticatedInboxOperation({
          opId,packetFingerprint:capability.fingerprint,operation,
          puts:normalizedPuts,deletes:normalizedDeletes,causalId:operation.entity+":"+operation.id
        });
        assertActive();return result;
      }
    });
  }
  /**
   * Explicitly opts the current unlocked profile into the verified owner
   * namespace. Startup and ordinary unlock never call this automatically.
   */
  async enableOwnerScopedRouting({authenticatedUid,assertAuthenticatedContext}={}) {
    if(this.state!=="ready"||!this.activeProfileId)throw new Error("Desbloquea primero Family Vault.");
    const generation=this.sessionGeneration,profileId=this.activeProfileId;
    const storage=await this.createOwnerScopedEncryptedStorage({authenticatedUid,assertAuthenticatedContext});
    if(this.state!=="ready"||this.sessionGeneration!==generation||this.activeProfileId!==profileId) {
      throw new Error("La sesión cambió antes de activar el enrutamiento owner-scoped.");
    }
    // Read all three domain datasets to force marker/count validation and
    // authenticated profile-envelope verification before routing any writes.
    await storage.allRecords();await storage.allPreferences();await storage.allOutbox();
    if(this.state!=="ready"||this.sessionGeneration!==generation||this.activeProfileId!==profileId) {
      throw new Error("La sesión cambió durante la validación del enrutamiento owner-scoped.");
    }
    if(typeof assertAuthenticatedContext==="function")assertAuthenticatedContext();
    this.ownerScopedStorage=storage;
    return Object.freeze({enabled:true,profileId,namespace:"familyOwnerVault"});
  }
  disableOwnerScopedRouting() {
    this.ownerScopedStorage=null;
    return Object.freeze({enabled:false,profileId:this.activeProfileId});
  }

  /**
   * Authenticates opaque inbox rows with the active profile's independent key.
   * Returns plaintext only in memory; it does not apply or acknowledge rows.
   */
  async authenticateInboxRows(rows) {
    if(this.state!=="ready"||!this.activeProfileId||!this.keyring) throw new Error("Desbloquea primero la bóveda familiar.");
    const profileId=this.activeProfileId;
    const sessionGeneration=this.sessionGeneration;
    const profileKey=this.keyring.getKey(profileId);
    const result=await authenticateFamilyVaultInboxRows({profileId,rows,profileKey});
    if(this.state!=="ready"||this.activeProfileId!==profileId||this.sessionGeneration!==sessionGeneration) {
      throw new Error("La sesión del perfil cambió durante la autenticación.");
    }
    const byId=new Map(rows.map(row=>[row.opId,row]));
    for(const item of result)this.authenticatedInboxOps.set(profileId+"::"+item.inboxOpId,{
      fingerprint:stable(byId.get(item.inboxOpId)?.packet),operation:item.operation,sessionGeneration
    });
    return result;
  }
  getStorage() {
    if(this.state!=="ready"||!this.storage) throw new Error("La bóveda familiar está bloqueada.");
    return this.ownerScopedStorage||this.storage;
  }
}