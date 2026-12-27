/**
 * Restartable, adapter-driven owner-scoped migration coordinator.
 *
 * This coordinator only stages and verifies rows. It deliberately has no
 * routing/cutover API. The caller must provide a durable staging adapter and
 * an authenticated, read-only source provider.
 */
const DATASETS = Object.freeze(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
const stable = value => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
};
async function fingerprint(value) {
  const subtle=globalThis.crypto?.subtle;
  if(!subtle) throw new Error("WebCrypto seguro no está disponible para identificar el snapshot.");
  const bytes=new TextEncoder().encode(stable(value));
  const digest=new Uint8Array(await subtle.digest("SHA-256",bytes));
  return [...digest].map(byte=>byte.toString(16).padStart(2,"0")).join("");
}
function assertAdapter(source,staging) {
  if(typeof source?.readSnapshot!=="function") throw new TypeError("Falta el lector autenticado del snapshot de origen.");
  for(const method of ["readManifest","writeManifest","readRows","acquireLease","releaseLease","commitBatchAndManifest","finalizeVerifiedManifest"]) {
    if(typeof staging?.[method]!=="function") throw new TypeError(`Falta staging.${method}().`);
  }
}
function assertSnapshot(snapshot) {
  if(!snapshot||typeof snapshot.ownerUid!=="string"||!snapshot.ownerUid||
     !Array.isArray(snapshot.profileIds)||!snapshot.profileIds.includes("owner")||
     new Set(snapshot.profileIds).size!==snapshot.profileIds.length) {
    throw new Error("El snapshot de migración no contiene una identidad y perfiles válidos.");
  }
}
function assertDatasets(datasets) {
  if(!datasets||typeof datasets!=="object"||Array.isArray(datasets)) throw new Error("El transformador no devolvió conjuntos de datos.");
  for(const name of DATASETS) if(!Array.isArray(datasets[name])) throw new Error(`Falta el conjunto completo ${name}.`);
  for(const name of Object.keys(datasets)) if(!DATASETS.includes(name)) throw new Error(`Conjunto no permitido: ${name}.`);
}
function same(a,b){return stable(a)===stable(b);}
export function createFamilyVaultOwnerScopedMigrationCoordinator({
  source,staging,transformSnapshot,verifyRow,verifyRows,assertIdentity=()=>{},batchSize=50,now=()=>new Date().toISOString()
}={}) {
  assertAdapter(source,staging);
  if(typeof transformSnapshot!=="function"||(typeof verifyRow!=="function"&&typeof verifyRows!=="function")) throw new TypeError("Se requieren transformador y verificador criptográfico de filas.");
  if(!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>500) throw new RangeError("Tamaño de lote fuera de límites.");
  let running=false;
  return Object.freeze({
    async stageAndVerify() {
      if(running) throw new Error("Ya existe una migración en curso.");
      running=true;
      let lease=null;
      try {
        const snapshot=await source.readSnapshot();
        assertSnapshot(snapshot);
        await assertIdentity(snapshot.ownerUid,snapshot.profileIds);
        const sourceFingerprint=typeof snapshot.sourceFingerprint==="string"&&/^[a-f0-9]{64}$/.test(snapshot.sourceFingerprint)
          ?snapshot.sourceFingerprint:await fingerprint(snapshot);
        const manifestId=`family-owner-migration:v1:${snapshot.ownerUid}`;
        const leaseToken=globalThis.crypto?.randomUUID?.();
        if(typeof leaseToken!=="string"||!leaseToken) throw new Error("No hay generador seguro para el bloqueo de migración.");
        lease={ownerUid:snapshot.ownerUid,token:leaseToken};
        const leaseTtlMs=300000;
        await staging.acquireLease(snapshot.ownerUid,leaseToken,Date.now(),leaseTtlMs);
        const renewLease=()=>staging.acquireLease(snapshot.ownerUid,lease.token,Date.now(),leaseTtlMs);
        const datasets=await transformSnapshot(snapshot);
        assertDatasets(datasets);
        const counts=Object.fromEntries(DATASETS.map(name=>[name,datasets[name].length]));
        let manifest=await staging.readManifest(manifestId);
        if(manifest&&(!same(manifest.ownerUid,snapshot.ownerUid)||manifest.sourceFingerprint!==sourceFingerprint||
           !same(manifest.profileIds,snapshot.profileIds))) {
          throw new Error("El origen cambió o la identidad no coincide; se conserva el staging anterior y no se reanuda.");
        }
        if(manifest&&!same(manifest.counts,counts)) {
          throw new Error("Los conteos durables no coinciden con el snapshot transformado; se bloquea la reanudación.");
        }
        if(!manifest) {
          manifest={version:1,id:manifestId,ownerUid:snapshot.ownerUid,profileIds:[...snapshot.profileIds],
            sourceFingerprint,status:"staging",counts,cursors:Object.fromEntries(DATASETS.map(name=>[name,0])),updatedAt:now()};
          await staging.writeManifest(manifest);
        }
        if(!["staging","verified"].includes(manifest.status)) throw new Error("Estado durable de migración desconocido o no reanudable.");
        for(const name of DATASETS) {
          const rows=datasets[name],cursor=manifest.cursors?.[name];
          if(!Number.isSafeInteger(cursor)||cursor<0||cursor>rows.length) throw new Error("Cursor durable de staging inválido.");
          if(manifest.status==="verified"&&cursor!==rows.length) {
            throw new Error("El manifiesto verificado contiene cursores incompletos.");
          }
          if(manifest.status==="staging") {
            for(let offset=cursor;offset<rows.length;offset+=batchSize) {
              await assertIdentity(snapshot.ownerUid,snapshot.profileIds);
              await renewLease();
              const batch=rows.slice(offset,offset+batchSize);
              const next={...manifest,cursors:{...manifest.cursors,[name]:offset+batch.length},updatedAt:now()};
              await staging.commitBatchAndManifest(name,batch,{manifest:next,expectedCursor:offset,leaseToken:lease.token,nowMs:Date.now(),leaseTtlMs});
              manifest=next;
            }
          }
        }
        await assertIdentity(snapshot.ownerUid,snapshot.profileIds);
        for(const name of DATASETS) {
          await renewLease();
          const readback=await staging.readRows(name,snapshot.ownerUid);
          if(!Array.isArray(readback)||readback.length!==datasets[name].length) throw new Error(`Readback incompleto en ${name}; el namespace legacy sigue siendo autoritativo.`);
          const expected=new Map();
          for(const row of datasets[name]) {
            if(typeof row?.id!=="string"||!row.id||expected.has(row.id)) throw new Error(`Identidad física duplicada o inválida en ${name}.`);
            expected.set(row.id,row);
          }
          for(const row of readback) {
            const original=expected.get(row?.id);
            if(!original||!same(original,row)) {
              throw new Error(`Readback criptográfico o de identidad falló en ${name}; no se activa ningún namespace.`);
            }
            expected.delete(row.id);
          }
          if(expected.size) throw new Error(`Faltan filas durante readback de ${name}.`);
          if(typeof verifyRows==="function") {
            const verified=await verifyRows(name,readback,snapshot.ownerUid);
            if(verified!==readback.length) throw new Error(`Readback criptográfico incompleto en ${name}; no se activa ningún namespace.`);
          } else {
            for(const row of readback) if(!await verifyRow(name,row,snapshot.ownerUid)) {
              throw new Error(`Readback criptográfico falló en ${name}; no se activa ningún namespace.`);
            }
          }
        }
        const finalSnapshot=await source.readSnapshot();
        assertSnapshot(finalSnapshot);
        await assertIdentity(finalSnapshot.ownerUid,finalSnapshot.profileIds);
        const finalFingerprint=typeof finalSnapshot.sourceFingerprint==="string"&&/^[a-f0-9]{64}$/.test(finalSnapshot.sourceFingerprint)
          ?finalSnapshot.sourceFingerprint:await fingerprint(finalSnapshot);
        if(finalSnapshot.ownerUid!==snapshot.ownerUid||!same(finalSnapshot.profileIds,snapshot.profileIds)||finalFingerprint!==sourceFingerprint) {
          throw new Error("El origen cambió durante el staging; se requiere un nuevo snapshot antes de verificar.");
        }
        await renewLease();
        manifest={...manifest,status:"verified",verifiedAt:now(),updatedAt:now(),counts};
        await staging.finalizeVerifiedManifest(manifest,{leaseToken:lease.token,nowMs:Date.now()});
        return manifest;
      } finally {
        if(lease) await staging.releaseLease(lease.ownerUid,lease.token).catch(()=>{});
        running=false;
      }
    }
  });
}
export const FAMILY_VAULT_OWNER_MIGRATION_COORDINATOR=Object.freeze({
  version:1,datasets:DATASETS,requiresAuthenticatedSource:true,restartable:true,
  readbackRequired:true,sourceRecheckRequired:true,cutoverSupported:false
});
