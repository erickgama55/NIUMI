/**
 * Base-storage compatibility layer for the owner-scoped encrypted adapter.
 *
 * It preserves ProfileEncryptedStorage's contract while mapping every row to
 * the owner-scoped datasets. Domain rows, outbox rows, and causal frontiers
 * are committed together through applyAtomic; this module does not activate
 * the namespace or change application routing.
 */
const DATASET_BY_KIND = Object.freeze({
  records: "records",
  preferences: "preferences",
  outbox: "outbox"
});
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
function mergeClocks(...clocks) {
  const merged = new Map();
  for (const clock of clocks) for (const [device,count] of Object.entries(clock || {})) {
    merged.set(device, Math.max(merged.get(device) || 0, count));
  }
  if (merged.size > 64) throw new Error("La unión causal excede el límite de dispositivos.");
  return Object.fromEntries([...merged].sort(([a],[b]) => a.localeCompare(b)));
}
function compareClocks(a,b) {
  const ids = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  let ahead=false, behind=false;
  for (const id of ids) {
    const x=Object.hasOwn(a || {},id)?a[id]:0;
    const y=Object.hasOwn(b || {},id)?b[id]:0;
    if (x>y) ahead=true;
    if (x<y) behind=true;
  }
  return ahead&&behind?"concurrent":ahead?"after":behind?"before":"equal";
}
function assertAdapter(adapter) {
  if (!adapter || typeof adapter.get!=="function" || typeof adapter.list!=="function" ||
      typeof adapter.applyAtomic!=="function" || typeof adapter.reserveMutationClock!=="function") {
    throw new TypeError("Adaptador owner-scoped incompleto para almacenamiento de perfil.");
  }
}
function identity(kind,item) {
  if (kind==="records" && typeof item?.id==="string") return item.id;
  if (kind==="preferences" && typeof item?.key==="string") return item.key;
  if (kind==="outbox" && typeof item?.opId==="string") return item.opId;
  throw new Error("Fila owner-scoped sin identidad lógica válida.");
}
function clockId(operation) {
  if (!operation || typeof operation.profileId!=="string" ||
      !["record","preference"].includes(operation.entity) ||
      typeof operation.id!=="string" || typeof operation.opId!=="string" ||
      !["upsert","delete"].includes(operation.action) ||
      !operation.clock || typeof operation.clock!=="object" || Array.isArray(operation.clock)) {
    throw new Error("Actualización causal local inválida.");
  }
  return "vector:" + operation.entity + ":" + operation.id;
}
export function createOwnerScopedProfileStorageBase(adapter,{activeProfileId,internalPreferenceBase=null}={}) {
  assertAdapter(adapter);
  if (typeof activeProfileId!=="function") throw new TypeError("Se requiere el perfil activo del runtime.");
  const currentProfile = () => activeProfileId();
  if(internalPreferenceBase!==null&&(!internalPreferenceBase||typeof internalPreferenceBase.getPreference!=="function"||typeof internalPreferenceBase.setPreference!=="function"||typeof internalPreferenceBase.getPreferenceMeta!=="function"||typeof internalPreferenceBase.allPreferences!=="function")) throw new TypeError("La base familiar de preferencias internas está incompleta.");
  const internalBase=()=>{if(!internalPreferenceBase)throw new Error("Las preferencias administrativas requieren la base familiar original.");return internalPreferenceBase;};
  async function applyProfileMutation({puts=[],deletes=[],localCausalUpdate=null,localCausalUpdates=null}={}) {
    if (!Array.isArray(puts) || !Array.isArray(deletes) ||
        (localCausalUpdates!==null && !Array.isArray(localCausalUpdates))) {
      throw new TypeError("Mutación owner-scoped inválida.");
    }
    const causal=[...(localCausalUpdate?[localCausalUpdate]:[]),...(localCausalUpdates||[])];
    const normalizedPuts=[], normalizedDeletes=[], expects=[];
    const seen=new Set();
    for (const entry of puts) {
      const dataset=DATASET_BY_KIND[entry?.kind];
      if (!dataset) throw new Error("Dataset owner-scoped no permitido.");
      const logicalId=identity(dataset,entry.item), key=dataset+"\\0"+logicalId;
      if (seen.has(key)) throw new Error("Mutación owner-scoped duplicada.");
      seen.add(key);
      normalizedPuts.push({dataset,logicalId,value:entry.item,
        ...(entry.item?.profileId?{profileId:entry.item.profileId}:{})});
    }
    for (const entry of deletes) {
      const dataset=DATASET_BY_KIND[entry?.kind];
      if (!dataset || typeof entry.id!=="string" || !entry.id) throw new Error("Eliminación owner-scoped inválida.");
      const key=dataset+"\\0"+entry.id;
      if (seen.has(key)) throw new Error("Mutación owner-scoped contradictoria.");
      seen.add(key); normalizedDeletes.push({dataset,logicalId:entry.id});
    }
    for (const operation of causal) {
      const id=clockId(operation), dataset="clocks";
      if (operation.profileId!==currentProfile()) throw new Error("Actualización causal de otro perfil rechazada.");
      const current=await adapter.get(dataset,id);
      const frontier=Array.isArray(current?.frontier)?current.frontier:
        (current?.lastApplied?[current.lastApplied]:[]);
      const local={opId:operation.opId,action:operation.action,entity:operation.entity,
        clock:operation.clock,appliedAt:new Date().toISOString()};
      const retained=frontier.filter(entry=>entry.opId!==local.opId &&
        (compareClocks(local.clock,entry.clock)!=="after" || entry.opId!==current?.lastApplied?.opId));
      retained.push(local);
      if (retained.length>256) throw new Error("La frontera causal excede el límite de operaciones.");
      const next={profileId:operation.profileId,clock:mergeClocks(current?.clock,local.clock),
        lastApplied:local,frontier:retained};
      expects.push({dataset,logicalId:id,expectedValue:current});
      normalizedPuts.push({dataset,logicalId:id,value:next,profileId:operation.profileId});
    }
    if (!normalizedPuts.length && !normalizedDeletes.length) return;
    return adapter.applyAtomic({puts:normalizedPuts,deletes:normalizedDeletes,expects});
  }
  return Object.freeze({
    async saveRecord() { throw new Error("Usa ProfileEncryptedStorage para guardar registros owner-scoped."); },
    async deleteRecord() { throw new Error("Usa ProfileEncryptedStorage para eliminar registros owner-scoped."); },
    async setPreference(key,value,updatedAt=new Date().toISOString()) {
      if (typeof key!=="string" || !key.trim()) throw new Error("Clave de preferencia inválida.");
      if(key.startsWith("_")) return internalBase().setPreference(key,value,updatedAt);
      const row={key,value,updatedAt};
      await adapter.put("preferences",key,row);
      return row;
    },
    async getRecord(id) { return adapter.get("records",id); },
    async allRecords() { return adapter.list("records"); },
    async getPreference(key) { if(typeof key==="string"&&key.startsWith("_"))return internalBase().getPreference(key);const row=await adapter.get("preferences",key);return row?.value??""; },
    async getPreferenceMeta(key) { if(typeof key==="string"&&key.startsWith("_"))return internalBase().getPreferenceMeta(key);const row=await adapter.get("preferences",key);return row?.updatedAt||""; },
    async allPreferences() { const rows=await adapter.list("preferences");if(!internalPreferenceBase)return rows;const internal=(await internalBase().allPreferences()).filter(row=>typeof row?.key==="string"&&row.key.startsWith("_"));return [...rows,...internal]; },
    async allOutbox() { return adapter.list("outbox"); },
    async removeOutbox(opId) { return adapter.remove("outbox",opId); },
    async putOutbox(operation) { return adapter.put("outbox",operation.opId,operation); },
    async applyProfileMutation(batch) { return applyProfileMutation(batch); },
    async applyProfileMutationWithInbox({puts=[],deletes=[],inboxUpdate,causalStateUpdate}={}) {
      if (!inboxUpdate || !causalStateUpdate?.operation) {
        throw new Error("Confirmación owner-scoped de inbox incompleta.");
      }
      const operation=causalStateUpdate.operation;
      if (causalStateUpdate.profileId!==currentProfile() ||
          typeof causalStateUpdate.id!=="string" || !causalStateUpdate.id ||
          inboxUpdate.expectedProfileId!==currentProfile()) {
        throw new Error("La confirmación de inbox no pertenece al perfil activo.");
      }
      const datasetFor=kind=>DATASET_BY_KIND[kind];
      const normalizedPuts=puts.map(entry=>{
        const dataset=datasetFor(entry?.kind);
        if (!dataset) throw new Error("Dataset de inbox no permitido.");
        const logicalId=dataset==="records"?operation.id:entry.item?.key;
        if (dataset==="records" && entry.item?.logicalId!==operation.id) {
          throw new Error("El registro de inbox no coincide con la operación autenticada.");
        }
        if (dataset==="preferences" && entry.item?.key!==operation.id) {
          throw new Error("La preferencia de inbox no coincide con la operación autenticada.");
        }
        return {dataset,logicalId,value:entry.item,profileId:currentProfile()};
      });
      const normalizedDeletes=deletes.map(entry=>{
        const dataset=datasetFor(entry?.kind);
        if (!dataset) throw new Error("Dataset de eliminación de inbox no permitido.");
        const logicalId=dataset==="records"?operation.id:operation.id;
        return {dataset,logicalId};
      });
      return adapter.applyAuthenticatedInboxOperation({
        opId:inboxUpdate.expectedOpId,
        packetFingerprint:inboxUpdate.expectedPacketFingerprint,
        operation,
        puts:normalizedPuts,
        deletes:normalizedDeletes,
        causalId:operation.entity+":"+operation.id
      });
    },
    async clearLocalData() {
      throw new Error("El borrado total owner-scoped requiere una autorización explícita y un plan de purga verificado.");
    }
  });
}
