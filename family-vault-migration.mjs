/**
 * Restartable, side-by-side migration from the legacy family-wide vault to
 * independently encrypted profile stores. This module is intentionally not
 * wired into the active app/runtime: activation requires a separate atomic
 * cutover after every application path, backup and sync path is integrated.
 */
import { encryptVaultValue, decryptVaultValue } from "./vault-crypto.mjs";
import { encryptFamilyProfileValue, decryptFamilyProfileValue } from "./family-profile-crypto.mjs";

const SOURCES = Object.freeze([
  { source: "records", target: "familyVaultRecords", key: row => row?.id },
  { source: "prefs", target: "familyVaultPreferences", key: row => row?.key },
  { source: "outbox", target: "familyVaultOutbox", key: row => row?.opId }
]);
const MARKER = "__niumiFamilyEncryptedV1";
const validId = value => typeof value === "string" && value.trim().length > 0 && value.length <= 512;
const physical = (profileId, logicalId) => `${profileId}::${encodeURIComponent(logicalId)}`;
const preferenceProfile = key => {
  const match = typeof key === "string" && key.match(/^profile:([A-Za-z0-9_-]{1,128}):(.+)$/);
  return match?.[1] || null;
};
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
async function fingerprint(snapshot) {
  const bytes = new TextEncoder().encode(stable(snapshot));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2,"0")).join("");
}
function assertAdapter(adapter) {
  for (const method of ["readAll","put","clear","writeMeta","readMeta"]) {
    if (typeof adapter?.[method] !== "function") throw new TypeError(`Falta adapter.${method}().`);
  }
}
function profileSet(profiles) {
  if (!Array.isArray(profiles) || !profiles.length) throw new Error("No hay perfiles familiares configurados.");
  const ids = new Set();
  for (const profile of profiles) {
    if (!profile || typeof profile.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(profile.id) || ids.has(profile.id)) {
      throw new Error("La lista de perfiles contiene identificadores inválidos o duplicados.");
    }
    ids.add(profile.id);
  }
  return ids;
}
function resolveRecordProfile(row, ids, allowLegacyOwner) {
  const id = row?.profileId || (allowLegacyOwner && ids.size === 1 && ids.has("owner") ? "owner" : null);
  if (!id || !ids.has(id)) throw new Error(`Registro «${row?.id || "(sin ID)"}» sin perfil verificable; se requiere resolución explícita.`);
  return id;
}
function resolvePreferenceProfile(row, ids, allowLegacyOwner) {
  const key = row?.key;
  if (typeof key !== "string" || !key) throw new Error("Preferencia sin clave válida.");
  if (key.startsWith("_")) return "admin";
  if (key === "pendingDeletes") throw new Error("La preferencia pendingDeletes requiere migración específica; no se reasignará automáticamente.");
  const explicit = preferenceProfile(key);
  const id = explicit || (allowLegacyOwner && ids.size === 1 && ids.has("owner") ? "owner" : null);
  if (!id || !ids.has(id)) throw new Error(`Preferencia «${key}» sin perfil verificable.`);
  return id;
}
function resolveOutboxProfile(op, ids, allowLegacyOwner) {
  if (op?.entity === "record" && op.action === "upsert") {
    const id = op.payload?.profileId || op.profileId || null;
    if (!id || !ids.has(id)) throw new Error(`Upsert «${op?.opId || "(sin ID)"}» sin perfil verificable.`);
    return id;
  }
  if (op?.entity === "record" && op.action === "delete") {
    if (!op.profileId || !ids.has(op.profileId)) throw new Error(`Borrado «${op?.opId || "(sin ID)"}» sin perfil explícito; requiere resolución manual.`);
    return op.profileId;
  }
  if (op?.entity === "preference" && op.action === "upsert") {
    const id = preferenceProfile(op.id || op.payload?.key);
    if (!id || !ids.has(id)) throw new Error(`Operación de preferencia «${op?.opId || "(sin ID)"}» sin perfil explícito.`);
    return id;
  }
  throw new Error(`Operación outbox no reconocida «${op?.opId || "(sin ID)"}»; requiere migrador específico.`);
}
function validateSnapshot(snapshot, ids, allowLegacyOwner) {
  for (const row of snapshot.records) {
    if (!validId(row?.id) || !row?.data || typeof row.data !== "object" || Array.isArray(row.data)) throw new Error("Registro heredado inválido.");
    resolveRecordProfile(row,ids,allowLegacyOwner);
  }
  for (const row of snapshot.prefs) resolvePreferenceProfile(row,ids,allowLegacyOwner);
  for (const op of snapshot.outbox) {
    if (!validId(op?.opId)) throw new Error("Operación outbox sin identificador válido.");
    resolveOutboxProfile(op,ids,allowLegacyOwner);
  }
}
function expectedId(store, row, profileId) {
  if (store === "records") return physical(profileId,row.id);
  if (store === "prefs") return row.key.startsWith("_") ? row.key : physical(profileId,row.key);
  return physical(profileId,row.opId);
}
async function encryptRow(store, row, profileId, keyResolver, familyVaultKey) {
  if (store === "prefs" && profileId === "admin") {
    return { id: row.key, profileId: "admin", familyEncrypted: true, kind: "family-admin-v1",
      envelope: await encryptVaultValue(familyVaultKey,row,`family-admin-preference/${row.key}`) };
  }
  const key = await keyResolver(profileId);
  if (!key) throw new Error(`La clave independiente del perfil «${profileId}» no está desbloqueada.`);
  const logicalId = store === "records" ? row.id : store === "prefs" ? row.key : row.opId;
  const packet = await encryptFamilyProfileValue(profileId,store === "records" ? "records" : store === "prefs" ? "preferences" : "outbox",logicalId,row,key);
  return { id: expectedId(store,row,profileId), logicalId, profileId, familyEncrypted: true,
    kind: MARKER, packet };
}
async function decryptStaged(store, row, keyResolver, familyVaultKey) {
  if (!row || row.familyEncrypted !== true) throw new Error("El staging contiene una fila sin cifrado.");
  if (row.kind === "family-admin-v1" && store === "prefs") {
    return decryptVaultValue(familyVaultKey,row.envelope,`family-admin-preference/${row.id}`);
  }
  const key = await keyResolver(row.profileId);
  if (!key) throw new Error(`No se pudo desbloquear la clave de «${row.profileId}» durante la verificación.`);
  const packet = row.packet;
  return decryptFamilyProfileValue(row.profileId,store === "records" ? "records" : store === "prefs" ? "preferences" : "outbox",row.logicalId,packet,key);
}

/**
 * Source data is never modified. Re-running with the same source fingerprint
 * resumes idempotently; changed sources require an explicit staging reset.
 * The adapter's target stores must be dedicated family-vault stores.
 */
export async function migrateLegacyDataToFamilyVault({
  adapter, profiles, keyResolver, familyVaultKey, allowLegacyOwner = false,
  pendingDeletesProfileId = null, batchSize = 20, onProgress = () => {}
}) {
  assertAdapter(adapter);
  const ids = profileSet(profiles);
  if (typeof keyResolver !== "function" || !familyVaultKey) throw new TypeError("Se requieren las claves de perfil y la bóveda familiar desbloqueada.");
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) throw new RangeError("Tamaño de lote inválido.");
  const snapshot = {};
  for (const entry of SOURCES) {
    const rows = await adapter.readAll(entry.source);
    if (!Array.isArray(rows)) throw new Error(`No se pudo leer ${entry.source}.`);
    snapshot[entry.source] = rows;
  }
  // The old pendingDeletes preference has no profile namespace. Never guess
  // ownership: require the caller to resolve it explicitly, then convert each
  // logical ID into an encrypted, profile-scoped outbox delete operation.
  const sourceFingerprint = await fingerprint(snapshot);
  const legacyDeletes = snapshot.prefs.filter(row=>row?.key==="pendingDeletes");
  if (legacyDeletes.length > 1) throw new Error("Hay varias listas pendingDeletes heredadas; se requiere conciliación manual.");
  if (legacyDeletes.length) {
    if (!Array.isArray(legacyDeletes[0].value) ||
        !pendingDeletesProfileId || !ids.has(pendingDeletesProfileId)) {
      throw new Error("pendingDeletes requiere un perfil propietario explícito y una lista válida.");
    }
    const seenDeleteIds = new Set();
    for (const id of legacyDeletes[0].value) {
      if (!validId(id) || seenDeleteIds.has(id)) {
        throw new Error("pendingDeletes contiene identificadores inválidos o duplicados; se requiere conciliación manual.");
      }
      seenDeleteIds.add(id);
      const opId = `record:${id}`;
      if (snapshot.outbox.some(op=>op?.opId===opId ||
          (op?.entity==="record" && op?.action==="delete" && op?.id===id))) {
        throw new Error(`pendingDeletes duplica una operación de borrado existente: ${id}`);
      }
      snapshot.outbox.push({
        opId, entity:"record", action:"delete", id,
        profileId:pendingDeletesProfileId,
        createdAt:legacyDeletes[0].updatedAt || new Date().toISOString()
      });
    }
    snapshot.prefs = snapshot.prefs.filter(row=>row?.key!=="pendingDeletes");
  }
  validateSnapshot(snapshot,ids,allowLegacyOwner);
  // Canonicalize legacy ownership only after every row has passed explicit
  // resolution. The encrypted payload always carries its resolved profile ID.
  snapshot.records = snapshot.records.map(row=>({...row,profileId:resolveRecordProfile(row,ids,allowLegacyOwner)}));
  snapshot.prefs = snapshot.prefs.map(row=>{
    const profileId = resolvePreferenceProfile(row,ids,allowLegacyOwner);
    if(profileId === "admin") return row;
    const key = row.key.startsWith("profile:") ? row.key : `profile:${profileId}:${row.key}`;
    return {...row,key};
  });
  snapshot.outbox = snapshot.outbox.map(op=>{
    const profileId = resolveOutboxProfile(op,ids,allowLegacyOwner);
    const next = {...op,profileId};
    if(op.entity === "record" && op.action === "upsert") next.payload = {...op.payload,profileId};
    if(op.entity === "preference" && op.action === "upsert") {
      const key = op.id.startsWith("profile:") ? op.id : `profile:${profileId}:${op.id}`;
      next.id = key;
      next.opId = `preference:${key}`;
      next.payload = {...op.payload,key};
    }
    return next;
  });
  for (const entry of SOURCES) {
    const seen = new Set();
    for (const row of snapshot[entry.source]) {
      const profileId = entry.source === "records" ? resolveRecordProfile(row,ids,allowLegacyOwner)
        : entry.source === "prefs" ? resolvePreferenceProfile(row,ids,allowLegacyOwner)
        : resolveOutboxProfile(row,ids,allowLegacyOwner);
      const id = expectedId(entry.source,row,profileId);
      if (seen.has(id)) throw new Error(`Colisión de identificador en ${entry.target}: ${id}`);
      seen.add(id);
    }
  }
  let previous = await adapter.readMeta("familyVaultMigration");
  if (previous?.profileIds && stable(previous.profileIds) !== stable([...ids].sort())) {
    throw new Error("La lista de perfiles cambió desde que comenzó el staging.");
  }
  if (previous?.sourceFingerprint && previous.sourceFingerprint !== sourceFingerprint) {
    throw new Error("Los datos de origen cambiaron desde que comenzó el staging. Conserva el staging y solicita un reinicio explícito.");
  }
  if (previous?.status === "active") throw new Error("El formato ya fue activado; no se permite volver a ejecutar el migrador de staging.");
  if (previous?.status === "verified-not-activated") {
    previous = {...previous,status:"staging",revalidating:true,updatedAt:new Date().toISOString()};
    await adapter.writeMeta("familyVaultMigration",previous);
  }
  if (!previous) {
    for (const entry of SOURCES) await adapter.clear(entry.target);
    await adapter.writeMeta("familyVaultMigration", {
      status:"staging", version:1, sourceFingerprint, profileIds:[...ids].sort(),
      counts:Object.fromEntries(SOURCES.map(x=>[x.source,snapshot[x.source].length])),
      startedAt:new Date().toISOString(), completed:0
    });
  } else if (previous.status !== "staging" || previous.version !== 1) {
    throw new Error("Existe un staging incompatible. No se sobrescribirá automáticamente.");
  }

  const total = SOURCES.reduce((sum,entry)=>sum+snapshot[entry.source].length,0);
  let completed = 0;
  for (const entry of SOURCES) {
    for (let offset=0; offset<snapshot[entry.source].length; offset+=batchSize) {
      const batch = snapshot[entry.source].slice(offset,offset+batchSize);
      for (const row of batch) {
        const profileId = entry.source === "records" ? resolveRecordProfile(row,ids,allowLegacyOwner)
          : entry.source === "prefs" ? resolvePreferenceProfile(row,ids,allowLegacyOwner)
          : resolveOutboxProfile(row,ids,allowLegacyOwner);
        const encrypted = await encryptRow(entry.source,row,profileId,keyResolver,familyVaultKey);
        await adapter.put(entry.target,encrypted);
        completed++;
        await adapter.writeMeta("familyVaultMigration",{
          ...(await adapter.readMeta("familyVaultMigration")),completed,updatedAt:new Date().toISOString()
        });
        onProgress({completed,total,store:entry.source,profileId});
      }
    }
  }

  const verifiedCounts = {};
  for (const entry of SOURCES) {
    const rows = await adapter.readAll(entry.target);
    const expected = snapshot[entry.source];
    if (rows.length !== expected.length) throw new Error(`Conteo incorrecto en ${entry.target}.`);
    const byId = new Map(rows.map(row=>[row.id,row]));
    for (const original of expected) {
      const profileId = entry.source === "records" ? resolveRecordProfile(original,ids,allowLegacyOwner)
        : entry.source === "prefs" ? resolvePreferenceProfile(original,ids,allowLegacyOwner)
        : resolveOutboxProfile(original,ids,allowLegacyOwner);
      const id = expectedId(entry.source,original,profileId);
      const staged = byId.get(id);
      if (!staged || staged.profileId !== profileId || staged.familyEncrypted !== true) throw new Error(`Falta el elemento cifrado «${id}».`);
      const recovered = await decryptStaged(entry.source,staged,keyResolver,familyVaultKey);
      if (stable(recovered) !== stable(original)) throw new Error(`Falló la verificación autenticada de «${id}».`);
    }
    verifiedCounts[entry.source] = rows.length;
  }
  const result = {
    status:"verified-not-activated",version:1,sourceFingerprint,profileIds:[...ids].sort(),
    counts:verifiedCounts,total,plaintextRetained:true,
    verifiedAt:new Date().toISOString()
  };
  await adapter.writeMeta("familyVaultMigration",result);
  return result;
}

export const FAMILY_VAULT_MIGRATION_STORES = SOURCES;
