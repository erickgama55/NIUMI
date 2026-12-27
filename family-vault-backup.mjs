/**
 * Portable, encrypted family-vault backup and restore preflight.
 *
 * Raw profile keys exist only inside the encrypted backup payload. Restore
 * re-wraps them under the destination family-vault DEK before returning a
 * write-free plan. This module deliberately does not activate or persist data.
 */
import { encryptBackupEnvelope, decryptBackupEnvelope } from "./backup-crypto.mjs";
import {
  decryptFamilyProfileValue,
  encryptFamilyProfileValue,
  exportFamilyProfileDataKeyMaterial,
  importFamilyProfileDataKeyMaterial
} from "./family-profile-crypto.mjs";

const FORMAT = "NIUMI-FAMILY-BACKUP";
const VERSION = 2;
const CAUSAL_VERSION = 1;
const MAX_INBOX = 20000;
const MAX_CLOCKS = 20000;
const MAX_FRONTIER = 256;
const MARKER = "__niumiFamilyEncryptedV1";
const MAX_ROWS = 20000;
const MAX_PREFERENCES = 5000;
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
function assertId(id) {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Error("Identificador de perfil inválido.");
}
function assertCredential(value, label) {
  if (!value || value.version !== 1 || value.algorithm !== "PBKDF2-SHA256" ||
      value.iterations !== 310000 || typeof value.salt !== "string" || typeof value.hash !== "string") {
    throw new Error(`La credencial ${label} no tiene un formato seguro compatible.`);
  }
}
function normalizeFamilyState(state) {
  if (!state || state.version !== 1 || !Array.isArray(state.profiles)) throw new Error("Estado familiar inválido.");
  assertCredential(state.masterPin, "maestra");
  const ids = new Set(["owner"]);
  const profiles = state.profiles.map(profile => {
    assertId(profile?.id);
    if (ids.has(profile.id)) throw new Error("Hay perfiles duplicados en el respaldo.");
    ids.add(profile.id);
    assertCredential(profile.pin, "de perfil");
    const { dataKey, ...safe } = profile;
    return structuredClone(safe);
  });
  const { ownerDataKey, ...safeState } = state;
  return { state: { ...structuredClone(safeState), profiles }, ids };
}
function physicalRecordId(profileId, logicalId) {
  return `${profileId}::${encodeURIComponent(logicalId)}`;
}
async function physicalOutboxId(profileId, logicalId) {
  const bytes = new TextEncoder().encode(`niumi-profile-outbox/v1/${profileId}/${logicalId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `outbox:${Array.from(digest, x => x.toString(16).padStart(2, "0")).join("")}`;
}
function assertArray(value, label, max) {
  if (!Array.isArray(value) || value.length > max) throw new Error(`La lista de ${label} no es válida o supera el límite.`);
}
async function validateEncryptedRows({ profileIds, records, preferences, outbox, keyResolver }) {
  assertArray(records, "registros", MAX_ROWS);
  assertArray(preferences, "preferencias", MAX_PREFERENCES);
  assertArray(outbox, "operaciones", MAX_ROWS);
  const recordIds = new Set();
  const recordsByProfileAndId = new Map();
  for (const row of records) {
    const profileId = row?.profileId;
    assertId(profileId);
    if (!profileIds.has(profileId) || row.familyEncrypted !== true || row.kind !== "family-encrypted-v1" ||
        typeof row.logicalId !== "string" || row.id !== physicalRecordId(profileId, row.logicalId) ||
        !row.data?.[MARKER]) throw new Error("El respaldo contiene un registro sin cifrado de perfil o mal asignado.");
    if (recordIds.has(row.id)) throw new Error("El respaldo contiene registros duplicados.");
    recordIds.add(row.id);
    const value = await decryptFamilyProfileValue(profileId, "records", row.logicalId, row.data[MARKER], keyResolver(profileId));
    if (!value || value.id !== row.logicalId || value.profileId !== profileId) throw new Error("Un registro no coincide con su identidad cifrada.");
    recordsByProfileAndId.set(profileId + ":" + row.logicalId, row);
  }
  const preferenceKeys = new Set();
  const preferencesByKey = new Map();
  for (const row of preferences) {
    const match = typeof row?.key === "string" && row.key.match(/^profile:([A-Za-z0-9_-]{1,128}):(.+)$/);
    if (!match || !profileIds.has(match[1]) || !row.value?.[MARKER] || !row.value.packet) {
      throw new Error("El respaldo contiene una preferencia interna, sin cifrar o de un perfil desconocido.");
    }
    if (preferenceKeys.has(row.key)) throw new Error("El respaldo contiene preferencias duplicadas.");
    preferenceKeys.add(row.key);
    await decryptFamilyProfileValue(match[1], "preferences", row.key, row.value.packet, keyResolver(match[1]));
    preferencesByKey.set(row.key, row);
  }
  const outboxIds = new Set();
  for (const row of outbox) {
    const profileId = row?.profileId;
    assertId(profileId);
    if (!profileIds.has(profileId) || row.kind !== "family-outbox-v1" || row.familyEncrypted !== true ||
        typeof row.opId !== "string" || !row.packet || outboxIds.has(row.opId)) {
      throw new Error("El respaldo contiene una operación outbox inválida o duplicada.");
    }
    outboxIds.add(row.opId);
    const operation = await decryptFamilyProfileValue(profileId, "outbox", row.opId, row.packet, keyResolver(profileId));
    if (!operation || operation.profileId !== profileId ||
        !["record", "preference"].includes(operation.entity) ||
        !["upsert", "delete"].includes(operation.action) ||
        typeof operation.id !== "string" || !operation.id.trim() ||
        !(
          operation.opId === `${operation.entity}:${operation.id}` ||
          /^mutation:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operation.opId)
        ) ||
        await physicalOutboxId(profileId, operation.opId) !== row.opId) {
      throw new Error("Una operación outbox no coincide con su identidad, entidad o acción.");
    }
    if (operation.entity === "preference") {
      const prefix = `profile:${profileId}:`;
      if (!operation.id.startsWith(prefix) || operation.id.length <= prefix.length ||
          operation.id.startsWith("_") || operation.id === "pendingDeletes" ||
          operation.id.endsWith(":fitoCloudConsent")) {
        throw new Error("La operación outbox contiene una preferencia interna o de otro perfil.");
      }
    }
    const snapshot = operation.entity === "record"
      ? recordsByProfileAndId.get(profileId + ":" + operation.id)
      : preferencesByKey.get(operation.id);
    if (operation.action === "delete") {
      if (snapshot) throw new Error("Una eliminación pendiente contradice un elemento que sigue presente en el respaldo familiar.");
    } else if (!snapshot) {
      throw new Error("Una actualización pendiente no tiene su elemento correspondiente en el respaldo familiar.");
    }
    if (operation.action === "upsert") {
      const payload = operation.payload;
      if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
          (payload.profileId && payload.profileId !== profileId)) {
        throw new Error("La operación outbox upsert no contiene un payload válido para su perfil.");
      }
      if (operation.entity === "record" &&
          (payload.familyEncrypted === true
            ? (payload.logicalId !== operation.id || payload.profileId !== profileId ||
               typeof payload.id !== "string" || !payload.data?.__niumiFamilyEncryptedV1)
            : (payload.id !== operation.id || typeof payload.kind !== "string" ||
               !payload.kind.trim() || !payload.data || typeof payload.data !== "object" ||
               Array.isArray(payload.data)))) {
        throw new Error("La operación outbox de registro no coincide con su payload.");
      }
      if (operation.entity === "preference" &&
          (payload.key !== operation.id || !Object.prototype.hasOwnProperty.call(payload, "value"))) {
        throw new Error("La operación outbox de preferencia no coincide con su payload.");
      }
      if (operation.entity === "record" && payload.familyEncrypted === true) {
        // Outbox entries are immutable mutation history: an earlier upsert may
        // legitimately differ from the latest snapshot after a later edit.
        // Authenticate the historical encrypted payload independently instead
        // of requiring byte-for-byte equality with the current record row.
        const payloadValue = await decryptFamilyProfileValue(
          profileId, "records", operation.id, payload.data[MARKER], keyResolver(profileId)
        );
        if (!payloadValue || payloadValue.id !== operation.id || payloadValue.profileId !== profileId) {
          throw new Error("El payload histórico outbox no coincide con la identidad cifrada del registro.");
        }
      } else if (stable(payload) !== stable(snapshot)) {
        throw new Error("La actualización pendiente no coincide con el elemento incluido en el respaldo familiar.");
      }
    } else if (Object.prototype.hasOwnProperty.call(operation, "payload")) {
      throw new Error("Una operación delete no debe incluir un payload de actualización.");
    }
    for (const field of ["createdAt", "updatedAt"]) {
      if (operation[field] !== undefined &&
          (typeof operation[field] !== "string" || !Number.isFinite(Date.parse(operation[field])))) {
        throw new Error("La operación outbox contiene una fecha inválida.");
      }
    }
  }
}

function assertCausalClock(clock) {
  if (!clock || typeof clock !== "object" || Array.isArray(clock)) throw new Error("Reloj causal inválido.");
  const entries = Object.entries(clock);
  if (!entries.length || entries.length > 64) throw new Error("El reloj causal está vacío o excede el límite.");
  for (const [deviceId, count] of entries) {
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(deviceId) || !Number.isSafeInteger(count) || count < 1) {
      throw new Error("Contador causal inválido.");
    }
  }
}
function assertCausalEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
      typeof entry.opId !== "string" || !entry.opId || entry.opId.length > 512 ||
      !["record", "preference"].includes(entry.entity) || !["upsert", "delete"].includes(entry.action)) {
    throw new Error("Entrada de frontera causal inválida.");
  }
  assertCausalClock(entry.clock);
}
async function validateCausalState(causalState, profileIds, keyResolver) {
  if (!causalState || causalState.version !== CAUSAL_VERSION) throw new Error("El respaldo no contiene un estado causal V2 compatible.");
  assertArray(causalState.inbox, "inbox causal", MAX_INBOX);
  assertArray(causalState.clocks, "relojes causales", MAX_CLOCKS);
  assertArray(causalState.cursors, "cursores causales", 129);
  assertArray(causalState.tombstones || [], "tombstones de perfiles", 128);
  const inboxIds = new Set();
  for (const row of causalState.inbox) {
    assertId(row?.profileId);
    if (!profileIds.has(row.profileId) || typeof row.opId !== "string" || !/^outbox:[a-f0-9]{64}$/.test(row.opId) ||
        row.kind !== "family-outbox-v1" || row.familyEncrypted !== true || !row.packet ||
        typeof row.packet !== "object" || Array.isArray(row.packet) ||
        !["pending", "applied", "ignored", "conflict"].includes(row.status)) {
      throw new Error("El inbox causal contiene una fila inválida, sin estado o de un perfil desconocido.");
    }
    const identity = row.profileId + "::" + row.opId;
    if (inboxIds.has(identity)) throw new Error("El inbox causal contiene operaciones duplicadas.");
    inboxIds.add(identity);
    const operation = await decryptFamilyProfileValue(row.profileId, "outbox", row.opId, row.packet, keyResolver(row.profileId));
    if (!operation || operation.profileId !== row.profileId ||
        !["record", "preference"].includes(operation.entity) || !["upsert", "delete"].includes(operation.action) ||
        typeof operation.id !== "string" || !operation.id.trim() || typeof operation.opId !== "string" ||
        await physicalOutboxId(row.profileId, operation.opId) !== row.opId) {
      throw new Error("Una operación del inbox causal no supera su autenticación o identidad.");
    }
    if (row.createdAt !== undefined && (typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt)))) {
      throw new Error("El inbox causal contiene una fecha inválida.");
    }
  }
  const clockIds = new Set();
  for (const row of causalState.clocks) {
    assertId(row?.profileId);
    if (!profileIds.has(row.profileId) || typeof row.id !== "string" || !/^clock:[a-f0-9]{64}$/.test(row.id) || row.version !== 1) {
      throw new Error("El respaldo contiene un reloj causal inválido o de un perfil desconocido.");
    }
    const identity = row.profileId + "::" + row.id;
    if (clockIds.has(identity)) throw new Error("El respaldo contiene relojes causales duplicados.");
    clockIds.add(identity);
    if (row.clock !== undefined) assertCausalClock(row.clock);
    if (row.frontier !== undefined && !Array.isArray(row.frontier)) throw new Error("La frontera causal persistida está dañada.");
    const frontier = row.frontier?.length ? row.frontier : row.lastApplied ? [row.lastApplied] : [];
    if (frontier.length > MAX_FRONTIER) throw new Error("La frontera causal excede el límite de operaciones.");
    for (const entry of frontier) assertCausalEntry(entry);
    if (row.lastApplied !== undefined) assertCausalEntry(row.lastApplied);
  }
  const cursorIds = new Set();
  for (const cursor of causalState.cursors) {
    assertId(cursor?.profileId);
    if (!profileIds.has(cursor.profileId) || !Object.prototype.hasOwnProperty.call(cursor, "value") ||
        (cursor.value !== null && (typeof cursor.value !== "string" || cursor.value.length > 2048))) {
      throw new Error("El cursor causal es inválido o pertenece a un perfil desconocido.");
    }
    if (cursorIds.has(cursor.profileId)) throw new Error("El respaldo contiene más de un cursor por perfil.");
    cursorIds.add(cursor.profileId);
  }
  const tombstoneIds = new Set();
  for (const row of causalState.tombstones || []) {
    if (!row || typeof row.profileId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(row.profileId) ||
        profileIds.has(row.profileId) ||
        (row.kind === "family-encrypted-tombstone-v1" ? !row.packet :
          (typeof row.removedAt !== "string" || !Number.isFinite(Date.parse(row.removedAt))))) {
      throw new Error("Tombstone inválido o contradictorio con un perfil activo.");
    }
    if (tombstoneIds.has(row.profileId)) throw new Error("El respaldo contiene tombstones duplicados.");
    tombstoneIds.add(row.profileId);
  }
  return structuredClone({ version: CAUSAL_VERSION, inbox: causalState.inbox, clocks: causalState.clocks,
    cursors: causalState.cursors, tombstones: causalState.tombstones || [] });
}

function descriptorMap(state) {
  const descriptors = { owner: state.ownerDataKey };
  for (const profile of state.profiles) descriptors[profile.id] = profile.dataKey;
  return descriptors;
}

/**
 * Create a portable family backup. The caller supplies profile-encrypted
 * repository rows and unlocked profile keys. The returned envelope is safe to
 * save/share only as an opaque encrypted file.
 */
export async function createFamilyVaultBackupEnvelope({
  familyAccessState, records, preferences, outbox, causalState, familyVaultKey, keyResolver, passphrase
}) {
  if (!familyVaultKey || typeof keyResolver !== "function") throw new TypeError("Se requieren la bóveda familiar y el resolvedor de claves.");
  const normalized = normalizeFamilyState(familyAccessState);
  const profileIds = normalized.ids;
  const descriptors = descriptorMap(familyAccessState);
  const profileKeys = [];
  for (const profileId of [...profileIds].sort()) {
    const descriptor = descriptors[profileId];
    if (!descriptor || descriptor.profileId !== profileId) throw new Error(`Falta la clave independiente de «${profileId}».`);
    if (!keyResolver(profileId)) throw new Error(`El perfil «${profileId}» no está desbloqueado.`);
    const keyMaterial = await exportFamilyProfileDataKeyMaterial(profileId, descriptor, familyVaultKey);
    profileKeys.push({ profileId, keyMaterial });
  }
  await validateEncryptedRows({ profileIds, records, preferences, outbox, keyResolver });
  const validatedCausalState = await validateCausalState(causalState, profileIds, keyResolver);
  for (const tombstone of validatedCausalState.tombstones) {
    const logicalId = `familyVaultProfileTombstone:${tombstone.profileId}`;
    tombstone.packet = await encryptFamilyProfileValue("owner", "tombstones", logicalId, tombstone, keyResolver("owner"));
    tombstone.kind = "family-encrypted-tombstone-v1";
    delete tombstone.removedAt;
  }
  const payload = {
    application: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    familyAccessState: normalized.state,
    profileKeys,
    records: structuredClone(records),
    preferences: structuredClone(preferences),
    outbox: structuredClone(outbox),
    causalState: validatedCausalState
  };
  try {
    return await encryptBackupEnvelope(payload, passphrase);
  } finally {
    // JavaScript strings cannot be reliably zeroized, but release references
    // immediately after the encrypted envelope has been produced.
    for (const entry of profileKeys) entry.keyMaterial = "";
  }
}

/**
 * Decrypt, validate and re-wrap a family backup for a destination vault.
 * Returns a preflight-only plan. It performs no IndexedDB writes and does not
 * change active profile, readers, migration markers or source data.
 */
export async function prepareFamilyVaultBackupRestore(envelope, passphrase, destinationFamilyVaultKey) {
  if (!destinationFamilyVaultKey) throw new TypeError("La bóveda familiar de destino debe estar desbloqueada.");
  const payload = await decryptBackupEnvelope(envelope, passphrase);
  if (!payload || payload.application !== FORMAT || payload.version !== VERSION) {
    throw new Error("El archivo no es un respaldo familiar NIÚMI compatible.");
  }
  const normalized = normalizeFamilyState(payload.familyAccessState);
  const profileIds = normalized.ids;
  assertArray(payload.profileKeys, "claves de perfil", 129);
  const supplied = new Map();
  for (const entry of payload.profileKeys) {
    assertId(entry?.profileId);
    if (!profileIds.has(entry.profileId) || supplied.has(entry.profileId) ||
        typeof entry.keyMaterial !== "string") throw new Error("El respaldo contiene claves de perfil duplicadas o desconocidas.");
    supplied.set(entry.profileId, entry.keyMaterial);
  }
  if (supplied.size !== profileIds.size || [...profileIds].some(id => !supplied.has(id))) {
    throw new Error("El respaldo no contiene exactamente una clave para cada perfil.");
  }
  const imported = new Map();
  const restoredState = structuredClone(normalized.state);
  const restoredProfiles = new Map(restoredState.profiles.map(profile => [profile.id, profile]));
  for (const profileId of [...profileIds].sort()) {
    const encodedMaterial = supplied.get(profileId);
    const result = await importFamilyProfileDataKeyMaterial(profileId, encodedMaterial, destinationFamilyVaultKey);
    supplied.delete(profileId);
    const sourceEntry = payload.profileKeys.find(item => item.profileId === profileId);
    if (sourceEntry) sourceEntry.keyMaterial = "";
    imported.set(profileId, result.key);
    if (profileId === "owner") restoredState.ownerDataKey = result.descriptor;
    else restoredProfiles.set(profileId, { ...restoredProfiles.get(profileId), dataKey: result.descriptor });
  }
  restoredState.profiles = [...restoredProfiles.values()];
  const keyResolver = id => imported.get(id);
  await validateEncryptedRows({
    profileIds,
    records: payload.records,
    preferences: payload.preferences,
    outbox: payload.outbox,
    keyResolver
  });
  const causalState = await validateCausalState(payload.causalState, profileIds, keyResolver);
  for (const tombstone of causalState.tombstones) {
    if (tombstone.kind !== "family-encrypted-tombstone-v1" || !tombstone.packet) throw new Error("Tombstone del respaldo sin cifrado de perfil.");
    const logicalId = `familyVaultProfileTombstone:${tombstone.profileId}`;
    const value = await decryptFamilyProfileValue("owner", "tombstones", logicalId, tombstone.packet, keyResolver("owner"));
    if (value?.profileId !== tombstone.profileId || typeof value?.removedAt !== "string" || !Number.isFinite(Date.parse(value.removedAt))) {
      throw new Error("La identidad del tombstone cifrado no coincide.");
    }
    tombstone.removedAt = value.removedAt;
  }
  const descriptors = descriptorMap(restoredState);
  if ([...profileIds].some(id => descriptors[id]?.profileId !== id)) throw new Error("No se pudieron reconstruir los descriptores de perfil.");
  return Object.freeze({
    format: "NIUMI-FAMILY-RESTORE-PLAN-V2",
    familyAccessState: restoredState,
    records: Object.freeze(structuredClone(payload.records)),
    preferences: Object.freeze(structuredClone(payload.preferences)),
    outbox: Object.freeze(structuredClone(payload.outbox)),
    causalState: Object.freeze(causalState),
    profileIds: Object.freeze([...profileIds].sort()),
    createdAt: payload.createdAt,
    counts: Object.freeze({ records: payload.records.length, preferences: payload.preferences.length, outbox: payload.outbox.length,
      inbox: causalState.inbox.length, clocks: causalState.clocks.length, cursors: causalState.cursors.length, tombstones: causalState.tombstones.length }),
    writesNothing: true,
    activatesNothing: true,
    mode: "preflight-only"
  });
}


/**
 * Convert a fully authenticated portable family restore plan into the
 * seven logical datasets consumed by the owner-scoped re-encryption bridge.
 * Plaintext exists only in the returned in-memory object; callers must pass
 * it directly to prepareFamilyOwnerScopedRestore and never persist it.
 */
export async function familyVaultRestorePlanToOwnerScopedDatasets(plan,{resolveProfileKey,resolveDestinationProfileKey}={}) {
  if(!plan||plan.format!=="NIUMI-FAMILY-RESTORE-PLAN-V2"||plan.writesNothing!==true||
     plan.activatesNothing!==true||!Array.isArray(plan.profileIds)||
     typeof resolveProfileKey!=="function"||typeof resolveDestinationProfileKey!=="function") {
    throw new TypeError("Se requiere un plan familiar autenticado y resolvedores de claves de origen y destino.");
  }
  const profileIds=new Set(plan.profileIds);
  const datasets={records:[],preferences:[],outbox:[],inbox:[],clocks:[],cursors:[],tombstones:[]};
  const keyFor=id=>{if(!profileIds.has(id))throw new Error("El dataset contiene un perfil desconocido.");const key=resolveProfileKey(id);if(!key)throw new Error("La clave de origen del perfil no está desbloqueada.");return key;};
  const destinationKeyFor=id=>{if(!profileIds.has(id))throw new Error("El dataset contiene un perfil desconocido.");const key=resolveDestinationProfileKey(id);if(!key)throw new Error("La clave de destino del perfil no está desbloqueada.");return key;};
  const profilePhysicalId=(profileId,logicalId)=>profileId+"::"+encodeURIComponent(logicalId);
  const profileOutboxPhysicalId=async(profileId,operationId)=>{
    const bytes=new TextEncoder().encode("niumi-profile-outbox/v1/"+profileId+"/"+operationId);
    const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
    return "outbox:"+Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
  };
  for(const row of plan.records){
    if(!profileIds.has(row?.profileId)||typeof row.logicalId!=="string"||!row.data?.[MARKER])throw new Error("Registro familiar inválido durante la conversión owner-scoped.");
    const value=await decryptFamilyProfileValue(row.profileId,"records",row.logicalId,row.data[MARKER],keyFor(row.profileId));
    if(!value||value.id!==row.logicalId||value.profileId!==row.profileId)throw new Error("Identidad de registro inconsistente durante la conversión owner-scoped.");
    const key=destinationKeyFor(row.profileId);
    const packet=await encryptFamilyProfileValue(row.profileId,"records",row.logicalId,value,key);
    const storedId=profilePhysicalId(row.profileId,row.logicalId);
    const stored={id:storedId,logicalId:row.logicalId,kind:"family-encrypted-v1",profileId:row.profileId,
      familyEncrypted:true,data:{[MARKER]:packet},createdAt:value.createdAt||new Date().toISOString(),
      updatedAt:value.updatedAt||value.createdAt||new Date().toISOString(),source:"profile-encrypted"};
    datasets.records.push({profileId:row.profileId,id:storedId,value:stored});
  }
  for(const row of plan.preferences){
    const match=typeof row?.key==="string"&&row.key.match(/^profile:([A-Za-z0-9_-]{1,128}):(.+)$/);
    if(!match||!profileIds.has(match[1])||row.value?.[MARKER]!==true||!row.value?.packet)throw new Error("Preferencia familiar inválida durante la conversión owner-scoped.");
    const value=await decryptFamilyProfileValue(match[1],"preferences",row.key,row.value.packet,keyFor(match[1]));
    const packet=await encryptFamilyProfileValue(match[1],"preferences",row.key,value,destinationKeyFor(match[1]));
    datasets.preferences.push({profileId:match[1],id:row.key,
      value:{key:row.key,value:{[MARKER]:true,packet},updatedAt:row.updatedAt||new Date().toISOString()}});
  }
  for(const row of plan.outbox){
    if(!profileIds.has(row?.profileId)||typeof row.opId!=="string"||!row.packet)throw new Error("Outbox familiar inválido durante la conversión owner-scoped.");
    const value=await decryptFamilyProfileValue(row.profileId,"outbox",row.opId,row.packet,keyFor(row.profileId));
    if(typeof value?.opId!=="string"||!value.opId.trim())throw new Error("Identidad lógica de outbox inválida durante la conversión owner-scoped.");
    const physicalId=await profileOutboxPhysicalId(row.profileId,value.opId);
    const packet=await encryptFamilyProfileValue(row.profileId,"outbox",physicalId,value,destinationKeyFor(row.profileId));
    datasets.outbox.push({profileId:row.profileId,id:physicalId,
      value:{opId:physicalId,profileId:row.profileId,kind:"family-outbox-v1",familyEncrypted:true,
        packet,createdAt:value.createdAt||new Date().toISOString()}});
  }
  for(const row of plan.causalState.inbox){
    if(!profileIds.has(row?.profileId)||typeof row.opId!=="string"||!row.packet)throw new Error("Inbox familiar inválido durante la conversión owner-scoped.");
    const value=await decryptFamilyProfileValue(row.profileId,"outbox",row.opId,row.packet,keyFor(row.profileId));
    const packet=await encryptFamilyProfileValue(row.profileId,"outbox",row.opId,value,destinationKeyFor(row.profileId));
    datasets.inbox.push({profileId:row.profileId,id:row.opId,value:{...row,packet,operation:value}});
  }
  for(const row of plan.causalState.clocks){
    if(!profileIds.has(row?.profileId)||typeof row.id!=="string")throw new Error("Reloj familiar inválido durante la conversión owner-scoped.");
    const {profileId,...value}=row;
    datasets.clocks.push({profileId,id:row.id,value});
  }
  for(const row of plan.causalState.cursors){
    if(!profileIds.has(row?.profileId))throw new Error("Cursor familiar inválido durante la conversión owner-scoped.");
    datasets.cursors.push({profileId:row.profileId,id:"familyVaultInboxCursor:"+row.profileId,value:{profileId:row.profileId,value:row.value??null}});
  }
  for(const row of plan.causalState.tombstones){
    if(!row||typeof row.profileId!=="string"||profileIds.has(row.profileId))throw new Error("Tombstone familiar inválido durante la conversión owner-scoped.");
    datasets.tombstones.push({profileId:"owner",id:"familyVaultProfileTombstone:"+row.profileId,value:{profileId:row.profileId,removedAt:row.removedAt}});
  }
  return Object.freeze(Object.fromEntries(Object.entries(datasets).map(([name,rows])=>[name,Object.freeze(rows)])));
}