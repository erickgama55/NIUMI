
// The recipient uses the same authenticated packet codec as the owner runtime.
import { authenticateFamilyVaultInboxRows } from "./family-vault-inbox-authentication.mjs";
/**
 * Recipient-local encrypted namespace for explicitly granted shared profiles.
 *
 * Rows live in vaultMeta as opaque envelopes, under a recipient-specific
 * physical key. This avoids collisions with the recipient's own vault and
 * does not require activating the owner's Family Vault namespace.
 */
import { createFamilyOwnerScopedEncryptedAdapter } from "./family-vault-owner-scoped-encrypted-adapter.mjs";

const DATASETS = new Set(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
const PREFIX = "familyRecipientSharedData:v1:";
const requestResult = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Error de almacenamiento compartido local."));
});
const transactionDone = tx => new Promise((resolve,reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Transacción compartida abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error en transacción compartida."));
});
const stable = value => {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + stable(value[k])).join(",") + "}";
  return JSON.stringify(value);
};
function assertUid(value,label) {
  if (typeof value !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(value)) throw new Error(label + " inválido.");
}
function assertProfile(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new Error("Perfil compartido inválido.");
}
function storageId(recipientUid,ownerUid,profileId,dataset,id) {
  return PREFIX + encodeURIComponent(recipientUid) + ":" + encodeURIComponent(ownerUid) + ":" +
    profileId + ":" + dataset + ":" + encodeURIComponent(id);
}
export function createIndexedDbFamilyRecipientSharedRepository(db,{recipientUid,ownerUid,profileId}={}) {
  if (!db || typeof db.transaction !== "function" || !db.objectStoreNames?.contains?.("vaultMeta")) {
    throw new TypeError("El almacenamiento local de NIÚMI no está disponible.");
  }
  assertUid(recipientUid,"UID destinatario"); assertUid(ownerUid,"UID propietario"); assertProfile(profileId);
  if (recipientUid === ownerUid) throw new Error("El namespace destinatario no puede sustituir al namespace propietario.");
  const keyFor = (dataset,id) => {
    if (!DATASETS.has(dataset) || typeof id !== "string" || !id.trim() || id.length > 512) {
      throw new Error("Identidad de fila compartida inválida.");
    }
    return storageId(recipientUid,ownerUid,profileId,dataset,id);
  };
  const assertRow = (dataset,row) => {
    if (!row || row.ownerUid !== ownerUid || row.profileId !== profileId ||
        row.dataset !== dataset || row.encrypted !== true || row.familyEncrypted !== true ||
        typeof row.id !== "string" || !row.id || typeof row.logicalId !== "string" || !row.envelope) {
      throw new Error("Fila compartida ajena o no cifrada rechazada.");
    }
    // Preserve the encrypted adapter's authenticated physical row id.
    return keyFor(dataset,row.id);
  };
  async function getAll(dataset) {
    if (!DATASETS.has(dataset)) throw new Error("Dataset compartido no permitido.");
    const tx = db.transaction("vaultMeta","readonly"), done = transactionDone(tx);
    const rows = await requestResult(tx.objectStore("vaultMeta").getAll());
    await done;
    return (rows || []).filter(row => row?.kind === "family-recipient-shared-row-v1" &&
      row.recipientUid === recipientUid && row.ownerUid === ownerUid &&
      row.profileId === profileId && row.dataset === dataset).map(row => {
        if (row.id !== keyFor(dataset,row.value?.id)) throw new Error("Clave física compartida inconsistente.");
        assertRow(dataset,row.value);
        return structuredClone(row.value);
      });
  }
  async function get(dataset,id) {
    const physical = keyFor(dataset,id);
    const tx = db.transaction("vaultMeta","readonly"), done = transactionDone(tx);
    const row = await requestResult(tx.objectStore("vaultMeta").get(physical));
    await done;
    if (!row) return undefined;
    if (row.kind !== "family-recipient-shared-row-v1" || row.recipientUid !== recipientUid ||
        row.ownerUid !== ownerUid || row.profileId !== profileId || row.dataset !== dataset ||
        row.id !== physical || row.value?.id !== id) throw new Error("La fila compartida no pertenece a este destinatario.");
    assertRow(dataset,row.value);
    return structuredClone(row.value);
  }
  async function applyBatch({puts=[],deletes=[],expects=[]}={}) {
    if (!Array.isArray(puts) || !Array.isArray(deletes) || !Array.isArray(expects)) {
      throw new TypeError("Lote compartido inválido.");
    }
    const normalizedPuts = puts.map(({dataset,row}) => {
      const id = assertRow(dataset,row);
      return {dataset,id,value:structuredClone(row)};
    });
    const normalizedDeletes = deletes.map(({dataset,id}) => ({dataset,id:keyFor(dataset,id)}));
    const normalizedExpects = expects.map(({dataset,id,expected}) => {
      if (!DATASETS.has(dataset)) throw new Error("Dataset de precondición no permitido.");
      return {dataset,id:keyFor(dataset,id),expected:expected ?? null};
    });
    const identities = [...normalizedPuts.map(x=>x.dataset+":"+x.id),...normalizedDeletes.map(x=>x.dataset+":"+x.id)];
    if (new Set(identities).size !== identities.length) throw new Error("Lote compartido duplicado o contradictorio.");
    const expectationIds = normalizedExpects.map(x=>x.dataset+":"+x.id);
    if (new Set(expectationIds).size !== expectationIds.length) throw new Error("Precondiciones compartidas duplicadas.");
    const tx = db.transaction("vaultMeta","readwrite"), done = transactionDone(tx), store = tx.objectStore("vaultMeta");
    try {
      for (const entry of normalizedExpects) {
        const current = await requestResult(store.get(entry.id));
        const actual = current?.value ?? null;
        if (stable(actual) !== stable(entry.expected)) throw new Error("Conflicto destinatario: la fila compartida cambió antes de confirmar.");
        if (current && (current.recipientUid !== recipientUid || current.ownerUid !== ownerUid ||
            current.profileId !== profileId || current.dataset !== entry.dataset)) {
          throw new Error("Precondición fuera del namespace destinatario.");
        }
      }
      for (const entry of normalizedPuts) {
        const current = await requestResult(store.get(entry.id));
        if (current && (current.kind !== "family-recipient-shared-row-v1" ||
            current.recipientUid !== recipientUid || current.ownerUid !== ownerUid ||
            current.profileId !== profileId || current.dataset !== entry.dataset)) {
          throw new Error("Se rechazó sobrescribir datos de otro namespace.");
        }
        store.put({id:entry.id,kind:"family-recipient-shared-row-v1",recipientUid,ownerUid,
          profileId,dataset:entry.dataset,value:entry.value});
      }
      for (const entry of normalizedDeletes) {
        const current = await requestResult(store.get(entry.id));
        if (current && (current.kind !== "family-recipient-shared-row-v1" ||
            current.recipientUid !== recipientUid || current.ownerUid !== ownerUid ||
            current.profileId !== profileId || current.dataset !== entry.dataset)) {
          throw new Error("Se rechazó eliminar datos de otro namespace.");
        }
        store.delete(entry.id);
      }
      await done;
    } catch (error) {
      try { tx.abort(); } catch {}
      await done.catch(()=>{});
      throw error;
    }
  }
  return Object.freeze({ownerUid,recipientUid,profileId,get,getAll,applyBatch});
}
export function createFamilyVaultRecipientSharedProfileStorage({
  db,recipientUid,ownerUid,profileId,profileKey,isSessionReady
}={}) {
  if (typeof isSessionReady !== "function") throw new TypeError("Se requiere un guard de sesión destinataria.");
  const repository = createIndexedDbFamilyRecipientSharedRepository(db,{recipientUid,ownerUid,profileId});
  const assertReady = () => {
    if (!isSessionReady()) throw new Error("La sesión destinataria está bloqueada; vuelve a desbloquear la bóveda local.");
    if (!profileKey) throw new Error("La clave compartida no está desbloqueada.");
    return profileKey;
  };
  const adapter = createFamilyOwnerScopedEncryptedAdapter({
    repository,ownerUid,resolveProfileKey:requestedProfile => {
      if (requestedProfile !== profileId) throw new Error("Perfil fuera de la concesión destinataria.");
      return assertReady();
    },
    activeProfileId:() => { assertReady(); return profileId; }
  });
  return Object.freeze({ownerUid,recipientUid,profileId,adapter,\n    authenticateInboxRows:rows=>{assertReady();return authenticateFamilyVaultInboxRows({profileId,rows,profileKey:assertReady()});},
    getRecord:id=>adapter.get("records",id),
    allRecords:()=>adapter.list("records"),
    saveRecord:record=>{
      if (!record || typeof record.id !== "string" || record.profileId !== undefined && record.profileId !== profileId) {
        throw new Error("Registro no válido para el perfil compartido.");
      }
      return adapter.put("records",record.id,{...record,profileId});
    },
    deleteRecord:id=>adapter.remove("records",id),
    getPreference:key=>adapter.get("preferences",key).then(row=>row?.value ?? ""),
    setPreference:(key,value)=>adapter.put("preferences",key,{key,value,profileId,updatedAt:new Date().toISOString()}),
    allPreferences:()=>adapter.list("preferences")
  });
}
export const FAMILY_VAULT_RECIPIENT_SHARED_STORAGE = Object.freeze({
  version:1,recipientScoped:true,ownerAndProfileScoped:true,encryptedRowsOnly:true,
  usesVaultMetaWithoutSchemaUpgrade:true,automaticSyncEnabled:false,productionSyncEnabled:false
});
