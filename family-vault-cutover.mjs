/**
 * Converts verified family-vault staging rows into the exact domain-row
 * contract consumed by ProfileEncryptedStorage and EncryptedVaultRepository.
 *
 * This is a pure preparation step: it writes nothing, activates nothing, and
 * never deletes legacy or staging data. A later cutover can persist the plan
 * into separate versioned repository stores and atomically switch readers.
 */
import { decryptVaultValue } from "./vault-crypto.mjs";
import { encryptFamilyProfileValue, decryptFamilyProfileValue } from "./family-profile-crypto.mjs";

const MARKER = "__niumiFamilyEncryptedV1";
const physical = (profileId, logicalId) => `${profileId}::${encodeURIComponent(logicalId)}`;
async function outboxPhysicalId(profileId,operationId) {
  const bytes=new TextEncoder().encode(`niumi-profile-outbox/v1/${profileId}/${operationId}`);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return `outbox:${Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")}`;
}
const preferenceProfile = key => {
  const match = typeof key === "string" && key.match(/^profile:([A-Za-z0-9_-]{1,128}):(.+)$/);
  return match?.[1] || null;
};
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
function assertProfiles(profiles) {
  if (!Array.isArray(profiles) || !profiles.length) throw new Error("No hay perfiles para preparar el cutover.");
  const ids = new Set();
  for (const p of profiles) {
    if (!p || typeof p.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(p.id) || ids.has(p.id)) throw new Error("Perfiles inválidos o duplicados.");
    ids.add(p.id);
  }
  return ids;
}
function assertStaging(meta, ids) {
  if (!meta || meta.status !== "verified-not-activated" || meta.version !== 1 || meta.plaintextRetained !== true) {
    throw new Error("El staging familiar no tiene una verificación vigente y no activada.");
  }
  if (stable(meta.profileIds) !== stable([...ids].sort())) throw new Error("Los perfiles no coinciden con el manifiesto verificado.");
}
function assertUnique(rows, key, label) {
  const seen = new Set();
  for (const row of rows) {
    const id = row?.[key];
    if (typeof id !== "string" || !id || seen.has(id)) throw new Error(`Identificador duplicado o inválido en ${label}: ${id}`);
    seen.add(id);
  }
}
async function decryptStaged(store, row, keyResolver, familyVaultKey) {
  if (!row || row.familyEncrypted !== true) throw new Error("Se encontró una fila staged sin cifrado.");
  if (row.kind === "family-admin-v1" && store === "prefs") {
    return decryptVaultValue(familyVaultKey,row.envelope,`family-admin-preference/${row.id}`);
  }
  const key = await keyResolver(row.profileId);
  if (!key) throw new Error(`La clave de «${row.profileId}» no está desbloqueada.`);
  const targetStore = store === "records" ? "records" : store === "prefs" ? "preferences" : "outbox";
  return decryptFamilyProfileValue(row.profileId,targetStore,row.logicalId,row.packet,key);
}
function recordRow(record, profileId, logicalId, packet) {
  if (!record || record.id !== logicalId || record.profileId !== profileId || !record.data || typeof record.data !== "object" || Array.isArray(record.data)) {
    throw new Error("Un registro staged no coincide con su perfil o identificador.");
  }
  return {
    id: physical(profileId,logicalId), logicalId, kind: "family-encrypted-v1",
    profileId, familyEncrypted: true, data: { [MARKER]: packet },
    createdAt: record.createdAt || new Date().toISOString(),
    updatedAt: record.updatedAt || new Date().toISOString(),
    source: "profile-encrypted"
  };
}
function preferenceRow(pref, profileId, packet) {
  if (!pref || typeof pref.key !== "string" || preferenceProfile(pref.key) !== profileId ||
      !Object.prototype.hasOwnProperty.call(pref,"value")) throw new Error("Preferencia staged sin namespace o valor válido.");
  return { key: pref.key, value: { [MARKER]: true, packet }, updatedAt: pref.updatedAt || new Date().toISOString() };
}
function namespacedPreferenceKey(key, profileId) {
  if (preferenceProfile(key) === profileId) return key;
  if (key.startsWith("profile:")) throw new Error("La preferencia apunta a un perfil distinto del propietario staged.");
  return `profile:${profileId}:${key}`;
}
async function convertOutbox(op, profileId, keyResolver) {
  if (!op || op.profileId !== profileId || typeof op.opId !== "string") throw new Error("Operación outbox sin perfil explícito.");
  if (op.entity === "record" && op.action === "upsert") {
    const source=op.payload;
    if(!source||source.id!==op.id||(source.profileId&&source.profileId!==profileId)) throw new Error("Upsert outbox de registro inconsistente.");
    const key=await keyResolver(profileId), logicalId=source.id, value={...source,profileId};
    const packet=await encryptFamilyProfileValue(profileId,"records",logicalId,value,key);
    const payload=recordRow(value,profileId,logicalId,packet);
    op={...op,id:logicalId,payload};
  } else if(op.entity==="record"&&op.action==="delete") {
    if(typeof op.id!=="string"||!op.id) throw new Error("Borrado outbox sin ID lógico.");
  } else if(op.entity==="preference"&&op.action==="upsert") {
    const key=namespacedPreferenceKey(op.id||op.payload?.key,profileId), value=op.payload?.value;
    const cryptoKey=await keyResolver(profileId);
    if(!cryptoKey||!op.payload||!Object.prototype.hasOwnProperty.call(op.payload,"value")) throw new Error("Preferencia outbox incompleta.");
    const packet=await encryptFamilyProfileValue(profileId,"preferences",key,value,cryptoKey);
    op={...op,id:key,payload:{key,value:{[MARKER]:true,packet},updatedAt:op.payload.updatedAt||op.updatedAt}};
  } else throw new Error(`Operación outbox no soportada: ${op.entity||"?"}/${op.action||"?"}`);
  const profileKey=await keyResolver(profileId);
  if(!profileKey) throw new Error("No hay clave de perfil para cifrar outbox.");
  const opId=await outboxPhysicalId(profileId,op.opId);
  const packet=await encryptFamilyProfileValue(profileId,"outbox",opId,op,profileKey);
  return {opId,profileId,kind:"family-outbox-v1",familyEncrypted:true,packet,createdAt:op.createdAt||new Date().toISOString()};
}

/**
 * Read and authenticate all staged rows, then return rows compatible with the
 * existing profile facade and encrypted repository. The caller must persist
 * into a separate target namespace; these rows are not live app data yet.
 */
export async function buildFamilyVaultCutoverPlan({
  adapter, profiles, keyResolver, familyVaultKey
}) {
  if (!adapter || typeof adapter.readAll !== "function" || typeof adapter.readMeta !== "function") throw new TypeError("Adaptador de staging incompleto.");
  if (typeof keyResolver !== "function" || !familyVaultKey) throw new TypeError("Se requieren claves desbloqueadas.");
  const ids = assertProfiles(profiles);
  const meta = await adapter.readMeta("familyVaultMigration");
  assertStaging(meta,ids);
  const [stagedRecords,stagedPreferences,stagedOutbox] = await Promise.all([
    adapter.readAll("familyVaultRecords"),adapter.readAll("familyVaultPreferences"),adapter.readAll("familyVaultOutbox")
  ]);
  const expected = meta.counts || {};
  if (stagedRecords.length !== expected.records || stagedPreferences.length !== expected.prefs || stagedOutbox.length !== expected.outbox) {
    throw new Error("Los conteos staged ya no coinciden con el manifiesto; no se prepara el cutover.");
  }
  const records=[],preferences=[],outbox=[];
  for (const row of stagedRecords) {
    const value = await decryptStaged("records",row,keyResolver,familyVaultKey);
    if (!ids.has(row.profileId) || row.logicalId !== value.id || value.profileId !== row.profileId) throw new Error("Identidad de registro staged inválida.");
    const key = await keyResolver(row.profileId);
    const packet = await encryptFamilyProfileValue(row.profileId,"records",row.logicalId,value,key);
    records.push(recordRow(value,row.profileId,row.logicalId,packet));
  }
  for (const row of stagedPreferences) {
    const value = await decryptStaged("prefs",row,keyResolver,familyVaultKey);
    if (row.kind === "family-admin-v1") {
      if (row.profileId !== "admin" || !row.id.startsWith("_") || value.key !== row.id) throw new Error("Preferencia administrativa staged inválida.");
      preferences.push(value);
      continue;
    }
    if (!ids.has(row.profileId) || row.logicalId !== value.key) throw new Error("Identidad de preferencia staged inválida.");
    const key = await keyResolver(row.profileId);
    const packet = await encryptFamilyProfileValue(row.profileId,"preferences",row.logicalId,value.value,key);
    preferences.push(preferenceRow(value,row.profileId,packet));
  }
  for (const row of stagedOutbox) {
    const value = await decryptStaged("outbox",row,keyResolver,familyVaultKey);
    if (!ids.has(row.profileId) || row.logicalId !== value.opId) throw new Error("Identidad de operación staged inválida.");
    outbox.push(await convertOutbox(value,row.profileId,keyResolver));
  }
  assertUnique(records,"id","registros");
  assertUnique(preferences,"key","preferencias");
  assertUnique(outbox,"opId","outbox");
  // Prove every emitted profile packet can be authenticated using the facade's
  // exact AAD tuple before allowing a later writer to persist this plan.
  for (const row of records) {
    const key = await keyResolver(row.profileId);
    const recovered = await decryptFamilyProfileValue(row.profileId,"records",row.logicalId,row.data[MARKER],key);
    if (stable(recovered) !== stable({ ...(await decryptStaged("records",stagedRecords.find(x=>x.profileId===row.profileId&&x.logicalId===row.logicalId),keyResolver,familyVaultKey)) })) {
      throw new Error("Falló la verificación final de un registro convertido.");
    }
  }
  for (const row of preferences) {
    if (row.key.startsWith("_")) continue;
    const profileId = preferenceProfile(row.key), key = await keyResolver(profileId);
    const recovered = await decryptFamilyProfileValue(profileId,"preferences",row.key,row.value.packet,key);
    const staged = stagedPreferences.find(x=>x.profileId===profileId&&x.logicalId===row.key);
    const original = await decryptStaged("prefs",staged,keyResolver,familyVaultKey);
    if (stable(recovered) !== stable(original.value)) throw new Error("Falló la verificación final de una preferencia convertida.");
  }
  return {
    format: "NIUMI-PROFILE-VAULT-REPOSITORY-V1",
    sourceFingerprint: meta.sourceFingerprint,
    profileIds: [...ids].sort(),
    counts: { records: records.length, preferences: preferences.length, outbox: outbox.length },
    records, preferences, outbox,
    writesNothing: true,
    activatesNothing: true
  };
}
