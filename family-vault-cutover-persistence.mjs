/**
 * Durable, restartable persistence for a prepared family-vault cutover plan.
 * Writes only to dedicated profileVault* stores, encrypted again with the
 * family vault DEK. It never switches application readers or deletes sources.
 */
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
const kinds = Object.freeze([
  { name:"records", rows:plan=>plan.records },
  { name:"preferences", rows:plan=>plan.preferences },
  { name:"outbox", rows:plan=>plan.outbox }
]);
function assertContracts(repository,metaAdapter) {
  for (const method of ["put","getAll","clear"]) if (typeof repository?.[method] !== "function") throw new TypeError(`Repositorio sin ${method}().`);
  for (const method of ["readMeta","writeMeta"]) if (typeof metaAdapter?.[method] !== "function") throw new TypeError(`Metadatos sin ${method}().`);
}
function assertPlan(plan) {
  if (plan?.format !== "NIUMI-PROFILE-VAULT-REPOSITORY-V1" || plan.writesNothing !== true ||
      plan.activatesNothing !== true || !Array.isArray(plan.profileIds) || !plan.sourceFingerprint) {
    throw new Error("Plan de cutover inválido o incompatible.");
  }
  for (const kind of kinds) if (!Array.isArray(kind.rows(plan))) throw new Error(`Falta el conjunto ${kind.name}.`);
}
export async function persistFamilyVaultCutoverPlan({
  plan, repository, metaAdapter, batchSize=20, onProgress=()=>{}
}) {
  assertPlan(plan);
  assertContracts(repository,metaAdapter);
  if (!Number.isInteger(batchSize) || batchSize<1 || batchSize>100) throw new RangeError("Tamaño de lote inválido.");
  const previous=await metaAdapter.readMeta("familyVaultCutover");
  if (previous?.status==="active") throw new Error("El cutover ya fue activado; no se permite reescribir su destino.");
  if (previous?.sourceFingerprint && previous.sourceFingerprint!==plan.sourceFingerprint) {
    throw new Error("El origen del plan cambió desde que comenzó la persistencia. Se requiere una revisión explícita.");
  }
  if (previous?.profileIds && stable(previous.profileIds)!==stable(plan.profileIds)) {
    throw new Error("Los perfiles del plan cambiaron desde que comenzó la persistencia.");
  }
  const total=kinds.reduce((sum,kind)=>sum+kind.rows(plan).length,0);
  if (!previous) {
    for (const kind of kinds) await repository.clear(kind.name);
  } else if (!["staging","verified-not-activated"].includes(previous.status) || previous.version!==1) {
    throw new Error("Existe un estado de cutover incompatible; no se limpiará automáticamente.");
  }
  await metaAdapter.writeMeta("familyVaultCutover",{
    status:"staging",version:1,sourceFingerprint:plan.sourceFingerprint,
    profileIds:plan.profileIds,counts:plan.counts,total,completed:0,
    startedAt:previous?.startedAt||new Date().toISOString(),updatedAt:new Date().toISOString()
  });
  let completed=0;
  for (const kind of kinds) {
    const rows=kind.rows(plan);
    for (let offset=0;offset<rows.length;offset+=batchSize) {
      for (const row of rows.slice(offset,offset+batchSize)) {
        await repository.put(kind.name,row);
        completed++;
        await metaAdapter.writeMeta("familyVaultCutover",{
          status:"staging",version:1,sourceFingerprint:plan.sourceFingerprint,
          profileIds:plan.profileIds,counts:plan.counts,total,completed,
          startedAt:previous?.startedAt||new Date().toISOString(),updatedAt:new Date().toISOString()
        });
        onProgress({completed,total,store:kind.name});
      }
    }
  }
  const verified={};
  for (const kind of kinds) {
    const actual=await repository.getAll(kind.name);
    const expected=kind.rows(plan);
    if (actual.length!==expected.length) throw new Error(`Conteo de ${kind.name} no coincide en el destino cifrado.`);
    const byId=new Map(actual.map(row=>[kind.name==="preferences"?row.key:kind.name==="outbox"?row.opId:row.id,row]));
    for (const row of expected) {
      const id=kind.name==="preferences"?row.key:kind.name==="outbox"?row.opId:row.id;
      if (stable(byId.get(id))!==stable(row)) throw new Error(`La verificación de ${kind.name} falló para ${id}.`);
    }
    verified[kind.name]=actual.length;
  }
  const result={
    status:"verified-not-activated",version:1,sourceFingerprint:plan.sourceFingerprint,
    profileIds:plan.profileIds,counts:verified,total,plaintextRetained:true,
    stagingRetained:true,verifiedAt:new Date().toISOString()
  };
  await metaAdapter.writeMeta("familyVaultCutover",result);
  return result;
}

/** IndexedDB adapter for the new destination namespace, not the live vault. */
export function createIndexedDbFamilyVaultCutoverAdapter(db) {
  if (!db || typeof db.transaction!=="function") throw new TypeError("Se requiere IndexedDB abierta.");
  const stores={records:"profileVaultRecords",preferences:"profileVaultPreferences",outbox:"profileVaultOutbox"};
  const keys={records:"id",preferences:"id",outbox:"id"};
  const allowed=name=>{if(!stores[name])throw new Error("Almacén de cutover no permitido.");return stores[name];};
  const request=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error("Error IndexedDB."));});
  const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error("Transacción abortada."));tx.onerror=()=>reject(tx.error||new Error("Error de transacción."));});
  const adapter={
    async get(store,id){const name=allowed(store),tx=db.transaction(name,"readonly"),finished=done(tx);const row=await request(tx.objectStore(name).get(id));await finished;return row;},
    async getAll(store){const name=allowed(store),tx=db.transaction(name,"readonly"),finished=done(tx);const rows=await request(tx.objectStore(name).getAll());await finished;return rows||[];},
    async put(store,row){const name=allowed(store);if(row?.encrypted!==true||!row?.envelope)throw new Error("El destino solo acepta sobres cifrados por la bóveda.");const tx=db.transaction(name,"readwrite"),finished=done(tx);tx.objectStore(name).put(row);await finished;},
    async delete(store,id){const name=allowed(store),tx=db.transaction(name,"readwrite"),finished=done(tx);tx.objectStore(name).delete(id);await finished;},
    async clear(store){const name=allowed(store),tx=db.transaction(name,"readwrite"),finished=done(tx);tx.objectStore(name).clear();await finished;}
  };
  const metaAdapter={
    async readMeta(key){if(!["familyVaultCutover","familyVaultActive","familyVaultProfileTombstones"].includes(key))throw new Error("Metadato no permitido.");const tx=db.transaction("vaultMeta","readonly"),finished=done(tx);const row=await request(tx.objectStore("vaultMeta").get(key));await finished;return row?.value||null;},
    async writeMeta(key,value){if(key!=="familyVaultCutover")throw new Error("Metadato no permitido.");const tx=db.transaction("vaultMeta","readwrite"),finished=done(tx);tx.objectStore("vaultMeta").put({id:key,value});await finished;}
  };
  return {adapter,metaAdapter};
}
