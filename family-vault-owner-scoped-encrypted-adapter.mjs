/**
 * Owner-scoped encrypted repository and restore bridge.
 *
 * This module is deliberately opt-in: it does not change the application
 * router or activate synchronization. All seven datasets use the independent
 * profile key and owner-bound authenticated encryption. Multi-dataset writes
 * are committed through the repository's single IndexedDB transaction.
 */
import { encryptFamilySharedProfileValue, decryptFamilySharedProfileValue } from "./family-vault-shared-profile-namespace.mjs";
import { familySharedProfilePhysicalKey, familySharedProfileOutboxKey } from "./family-vault-shared-profile-physical-keys.mjs";

const DATASETS = Object.freeze(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]);
const PROFILE = /^[A-Za-z0-9_-]{1,128}$/;
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
function assertProfile(profileId) {
  if (typeof profileId !== "string" || !PROFILE.test(profileId)) throw new Error("Perfil owner-scoped inválido.");
}
function assertOwner(ownerUid) {
  if (typeof ownerUid !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(ownerUid)) throw new Error("UID propietario inválido.");
}
function assertDataset(dataset) {
  if (!DATASETS.includes(dataset)) throw new Error("Dataset owner-scoped no permitido.");
}
function assertLogicalId(id) {
  if (typeof id !== "string" || !id.trim() || id.length > 512) throw new Error("Identificador lógico inválido.");
}
function assertKeyResolver(resolveProfileKey) {
  if (typeof resolveProfileKey !== "function") throw new TypeError("Se requiere el resolvedor de claves independientes por perfil.");
}
function rowId(ownerUid, profileId, dataset, logicalId) {
  if (dataset === "outbox") return familySharedProfileOutboxKey(ownerUid, profileId, logicalId);
  return familySharedProfilePhysicalKey(ownerUid, profileId, dataset, logicalId);
}
async function encodeRow(ownerUid, profileId, dataset, logicalId, value, key) {
  const id = await rowId(ownerUid, profileId, dataset, logicalId);
  const envelope = await encryptFamilySharedProfileValue(ownerUid, profileId, dataset, logicalId, value, key);
  return { id, ownerUid, profileId, logicalId, dataset, kind: `family-owner-${dataset}-v1`,
    encrypted: true, familyEncrypted: true, envelope };
}
async function decodeRow(ownerUid, row, resolveProfileKey) {
  if (!row || row.ownerUid !== ownerUid || !PROFILE.test(row.profileId) ||
      !DATASETS.includes(row.dataset) || row.encrypted !== true || row.familyEncrypted !== true ||
      typeof row.logicalId !== "string" || !row.envelope) throw new Error("Fila owner-scoped dañada o ajena.");
  const expected = await rowId(ownerUid, row.profileId, row.dataset, row.logicalId);
  if (expected !== row.id || row.kind !== `family-owner-${row.dataset}-v1`) throw new Error("Identidad física owner-scoped inconsistente.");
  const key = await resolveProfileKey(row.profileId);
  if (!key) throw new Error("La clave independiente del perfil no está desbloqueada.");
  return decryptFamilySharedProfileValue(ownerUid, row.profileId, row.dataset, row.logicalId, row.envelope, key);
}

/**
 * Adapter for a repository created by createIndexedDbFamilyOwnerVaultRepository.
 * The repository itself enforces active marker, owner isolation, counts and
 * atomic writes. This layer enforces profile-key encryption and logical IDs.
 */
export function createFamilyOwnerScopedEncryptedAdapter({ repository, ownerUid, resolveProfileKey, activeProfileId }) {
  assertOwner(ownerUid); assertKeyResolver(resolveProfileKey);
  if (!repository || repository.ownerUid !== ownerUid || typeof repository.getAll !== "function" ||
      typeof repository.applyBatch !== "function" || typeof activeProfileId !== "function") {
    throw new TypeError("Repositorio owner-scoped incompatible.");
  }
  const currentProfile = () => {
    const profileId = activeProfileId(); assertProfile(profileId); return profileId;
  };
  // A profile switch while WebCrypto is awaiting must never redirect a
  // prepared write into the newly active profile's session.
  const assertSession = profileId => {
    if (currentProfile() !== profileId) throw new Error("La sesión cambió durante la operación owner-scoped; no se escribió nada.");
  };
  async function list(dataset) {
    assertDataset(dataset);
    const profileId = currentProfile();
    const rows = await repository.getAll(dataset);
    const result = [];
    for (const row of rows) if (row.profileId === profileId) result.push(await decodeRow(ownerUid,row,resolveProfileKey));
    assertSession(profileId);
    return result;
  }
  async function get(dataset, logicalId) {
    assertDataset(dataset); assertLogicalId(logicalId);
    const profileId = currentProfile(), id = await rowId(ownerUid,profileId,dataset,logicalId);
    const row = await repository.get(dataset,id);
    const value = row ? await decodeRow(ownerUid,row,resolveProfileKey) : undefined;
    assertSession(profileId);
    return value;
  }
  async function put(dataset, logicalId, value) {
    assertDataset(dataset); assertLogicalId(logicalId);
    const profileId = currentProfile(), key = await resolveProfileKey(profileId);
    if (!key) throw new Error("El perfil debe estar desbloqueado para escribir.");
    if (value && typeof value === "object" && !Array.isArray(value) &&
        value.profileId !== undefined && value.profileId !== profileId) {
      throw new Error("El contenido pertenece a otro perfil; escritura rechazada.");
    }
    const row = await encodeRow(ownerUid,profileId,dataset,logicalId,value,key);
    assertSession(profileId);
    await repository.applyBatch({puts:[{dataset,row}]});
    assertSession(profileId);
    return logicalId;
  }
  async function remove(dataset, logicalId) {
    assertDataset(dataset); assertLogicalId(logicalId);
    const profileId = currentProfile(), id = await rowId(ownerUid,profileId,dataset,logicalId);
    const existing = await repository.get(dataset,id);
    assertSession(profileId);
    if (!existing) return false;
    if (existing.ownerUid !== ownerUid || existing.profileId !== profileId) throw new Error("Eliminación fuera del perfil activo rechazada.");
    assertSession(profileId);
    await repository.applyBatch({deletes:[{dataset,id}]});
    assertSession(profileId);
    return true;
  }
  /**
   * A domain mutation and its causal metadata/outbox/inbox changes are supplied
   * as one batch. All rows are encrypted before opening the IndexedDB write
   * transaction; no plaintext enters the repository.
   */
  async function applyAtomic({ puts = [], deletes = [], expects = [] } = {}) {
    if (!Array.isArray(puts) || !Array.isArray(deletes) || !Array.isArray(expects)) throw new TypeError("Mutación causal inválida.");
    const profileId = currentProfile(), key = await resolveProfileKey(profileId);
    if (!key) throw new Error("El perfil debe estar desbloqueado para aplicar mutaciones.");
    const normalized = [], seen = new Set();
    for (const entry of puts) {
      assertDataset(entry?.dataset); assertLogicalId(entry?.logicalId);
      if (entry.profileId !== undefined && entry.profileId !== profileId) throw new Error("Mutación de otro perfil rechazada.");
      const id = await rowId(ownerUid,profileId,entry.dataset,entry.logicalId);
      if (seen.has(entry.dataset + "\\0" + id)) throw new Error("Mutación duplicada o contradictoria.");
      seen.add(entry.dataset + "\\0" + id);
      normalized.push({dataset:entry.dataset,row:await encodeRow(ownerUid,profileId,entry.dataset,entry.logicalId,entry.value,key)});
    }
    const removed = [];
    for (const entry of deletes) {
      assertDataset(entry?.dataset); assertLogicalId(entry?.logicalId);
      const id = await rowId(ownerUid,profileId,entry.dataset,entry.logicalId);
      if (seen.has(entry.dataset + "\\0" + id)) throw new Error("Mutación duplicada o contradictoria.");
      seen.add(entry.dataset + "\\0" + id);
      removed.push({dataset:entry.dataset,id});
    }
    const normalizedExpects = [];
    const expectedKeys = new Set();
    for (const entry of expects) {
      assertDataset(entry?.dataset); assertLogicalId(entry?.logicalId);
      if (entry.profileId !== undefined && entry.profileId !== profileId) throw new Error("Precondición de otro perfil rechazada.");
      const id = await rowId(ownerUid,profileId,entry.dataset,entry.logicalId);
      const keyId = entry.dataset + "\\0" + id;
      if (expectedKeys.has(keyId)) throw new Error("Precondición duplicada.");
      expectedKeys.add(keyId);
      const current = await repository.get(entry.dataset,id);
      const actual = current ? await decodeRow(ownerUid,current,resolveProfileKey) : undefined;
      if (stable(actual) !== stable(entry.expectedValue)) throw new Error("Conflicto owner-scoped: el valor lógico cambió antes de confirmar la mutación.");
      normalizedExpects.push({dataset:entry.dataset,id,expected:current ?? null});
    }
    assertSession(profileId);
    await repository.applyBatch({puts:normalized,deletes:removed,expects:normalizedExpects});
    assertSession(profileId);
    return Object.freeze({profileId,puts:normalized.length,deletes:removed.length,expects:normalizedExpects.length,atomic:true});
  }
  /**
   * Authenticated compare-and-swap for causal rows. The expected encrypted
   * physical row is checked inside the same IndexedDB transaction as the
   * replacement, preventing a read/merge/write race from losing a concurrent
   * clock frontier or inbox transition.
   */
  async function compareAndSwap(dataset, logicalId, expectedValue, nextValue) {
    assertDataset(dataset); assertLogicalId(logicalId);
    const profileId = currentProfile(), key = await resolveProfileKey(profileId);
    if (!key) throw new Error("El perfil debe estar desbloqueado para modificar estado causal.");
    const id = await rowId(ownerUid,profileId,dataset,logicalId);
    const current = await repository.get(dataset,id);
    const actual = current ? await decodeRow(ownerUid,current,resolveProfileKey) : undefined;
    assertSession(profileId);
    if (stable(actual) !== stable(expectedValue)) return false;
    const replacement = await encodeRow(ownerUid,profileId,dataset,logicalId,nextValue,key);
    assertSession(profileId);
    await repository.applyBatch({expects:[{dataset,id,expected:current ?? null}],
      puts:[{dataset,row:replacement}]});
    assertSession(profileId);
    return true;
  }
  /**
   * Bounded read/merge/CAS loop for causal metadata. The mutator must be
   * synchronous and side-effect-free; conflicts trigger a fresh authenticated
   * read so a concurrent frontier is never silently discarded.
   */
  async function updateCausalState(dataset, logicalId, mutate, maxAttempts = 8) {
    if (!["clocks", "cursors", "tombstones"].includes(dataset) || typeof mutate !== "function" ||
        !Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 16) {
      throw new Error("Actualización causal owner-scoped inválida.");
    }
    const profileId = currentProfile();
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      assertSession(profileId);
      const current = await get(dataset, logicalId);
      const next = mutate(current === undefined ? undefined : structuredClone(current));
      if (next === undefined) throw new Error("La actualización causal no puede producir undefined.");
      try {
        if (await compareAndSwap(dataset, logicalId, current, next)) {
          assertSession(profileId);
          return Object.freeze({value:next,attempts:attempt,updated:true});
        }
      } catch (error) {
        if (!/Conflicto owner-scoped/.test(String(error?.message || error))) throw error;
      }
    }
    throw new Error("Conflicto causal persistente: se agotaron los reintentos compare-and-swap.");
  }
  /**
   * Accepts an inbox page and advances its encrypted cursor in one owner-store
   * transaction. Existing terminal rows are retained on redelivery; stale
   * cursors and concurrent page writers fail closed through repository CAS.
   */
  async function acceptInboxPage(rows, cursor, expectedCursor) {
    if (!Array.isArray(rows) || rows.length > 100 ||
        !(cursor === null || cursor === undefined || (typeof cursor === "string" && cursor.length <= 2048)) ||
        !(expectedCursor === null || expectedCursor === undefined || (typeof expectedCursor === "string" && expectedCursor.length <= 2048))) {
      throw new Error("Página owner-scoped de inbox inválida.");
    }
    const profileId = currentProfile(), key = await resolveProfileKey(profileId);
    if (!key) throw new Error("El perfil debe estar desbloqueado para aceptar inbox.");
    const cursorId = "familyVaultInboxCursor:" + profileId;
    const cursorRowId = await rowId(ownerUid, profileId, "cursors", cursorId);
    const currentCursorRow = await repository.get("cursors", cursorRowId);
    const currentCursor = currentCursorRow ? await decodeRow(ownerUid, currentCursorRow, resolveProfileKey) : undefined;
    if ((currentCursor?.value ?? null) !== (expectedCursor ?? null)) throw new Error("Cursor de inbox obsoleto; se rechazó la página.");
    const puts = [], expects = [{dataset:"cursors",id:cursorRowId,expected:currentCursorRow ?? null}], seen = new Set();
    for (const remote of rows) {
      if (!remote || remote.profileId !== profileId || remote.kind !== "family-outbox-v1" ||
          remote.familyEncrypted !== true || !remote.packet || typeof remote.packet !== "object" || Array.isArray(remote.packet) ||
          typeof remote.opId !== "string" || !/^outbox:[a-f0-9]{64}$/.test(remote.opId)) {
        throw new Error("El inbox solo admite sobres cifrados del perfil activo.");
      }
      if (seen.has(remote.opId)) throw new Error("Página inbox con operación duplicada.");
      seen.add(remote.opId);
      const existingId = await rowId(ownerUid, profileId, "inbox", remote.opId);
      const existing = await repository.get("inbox", existingId);
      if (existing) {
        const value = await decodeRow(ownerUid, existing, resolveProfileKey);
        const identity = row => ({opId:row?.opId,profileId:row?.profileId,kind:row?.kind,familyEncrypted:row?.familyEncrypted,packet:row?.packet,createdAt:row?.createdAt});
        if (stable(identity(value)) !== stable(identity(remote))) throw new Error("Colisión de identidad de operación en el inbox.");
        // Redelivery must never reset applied/ignored/conflict to pending.
        expects.push({dataset:"inbox",id:existingId,expected:existing});
        continue;
      }
      expects.push({dataset:"inbox",id:existingId,expected:null});
      puts.push({dataset:"inbox",row:await encodeRow(ownerUid,profileId,"inbox",remote.opId,remote,key)});
    }
    puts.push({dataset:"cursors",row:await encodeRow(ownerUid,profileId,"cursors",cursorId,{profileId,value:cursor ?? null},key)});
    assertSession(profileId);
    await repository.applyBatch({puts,expects});
    assertSession(profileId);
    return Object.freeze({accepted:puts.length-1,retained:rows.length-(puts.length-1),cursor:cursor ?? null,atomic:true});
  }
  /**
   * Commits an already-authenticated inbox decision with its domain changes
   * and causal frontier in one owner-scoped IndexedDB transaction. The caller
   * must derive status from the authenticated causal frontier; this method
   * enforces identity, packet fingerprint, terminal idempotency and CAS.
   */
  async function applyAuthenticatedInboxOperation({opId,packetFingerprint,status,puts=[],deletes=[],causalId,expectedCausal,nextCausal}={}) {
    if (typeof opId !== "string" || !opId || typeof packetFingerprint !== "string" ||
        !["applied","ignored","conflict"].includes(status) || !Array.isArray(puts) ||
        !Array.isArray(deletes) || typeof causalId !== "string" || !causalId ||
        !nextCausal || typeof nextCausal !== "object" || Array.isArray(nextCausal)) {
      throw new Error("Confirmación autenticada de inbox inválida.");
    }
    const profileId=currentProfile(), key=await resolveProfileKey(profileId);
    if(!key) throw new Error("El perfil debe estar desbloqueado para aplicar inbox.");
    const inboxRowId=await rowId(ownerUid,profileId,"inbox",opId);
    const inboxRow=await repository.get("inbox",inboxRowId);
    if(!inboxRow) throw new Error("La operación autenticada no existe en el inbox.");
    const inboxValue=await decodeRow(ownerUid,inboxRow,resolveProfileKey);
    if(inboxValue?.opId!==opId || inboxValue?.profileId!==profileId ||
       stable(inboxValue.packet)!==packetFingerprint) throw new Error("La identidad o el contenido del inbox cambió.");
    if(inboxValue.status && inboxValue.status!=="pending") {
      if(["applied","ignored","conflict"].includes(inboxValue.status)) return Object.freeze({status:inboxValue.status,idempotent:true});
      throw new Error("Estado terminal de inbox inválido.");
    }
    const normalizedPuts=[],normalizedDeletes=[],expects=[
      {dataset:"inbox",id:inboxRowId,expected:inboxRow}
    ];
    const seen=new Set();
    for(const entry of puts) {
      assertDataset(entry?.dataset); assertLogicalId(entry?.logicalId);
      if(!["records","preferences","outbox"].includes(entry.dataset) ||
         (entry.profileId!==undefined && entry.profileId!==profileId)) throw new Error("Escritura de inbox fuera de dominio o perfil.");
      const id=await rowId(ownerUid,profileId,entry.dataset,entry.logicalId);
      const keyId=entry.dataset+"\\0"+id;
      if(seen.has(keyId)) throw new Error("Mutación de inbox duplicada.");
      seen.add(keyId);
      normalizedPuts.push({dataset:entry.dataset,row:await encodeRow(ownerUid,profileId,entry.dataset,entry.logicalId,entry.value,key)});
    }
    for(const entry of deletes) {
      assertDataset(entry?.dataset); assertLogicalId(entry?.logicalId);
      if(!["records","preferences","outbox"].includes(entry.dataset)) throw new Error("Eliminación de inbox fuera del dominio.");
      const id=await rowId(ownerUid,profileId,entry.dataset,entry.logicalId);
      const keyId=entry.dataset+"\\0"+id;
      if(seen.has(keyId)) throw new Error("Mutación de inbox contradictoria.");
      seen.add(keyId); normalizedDeletes.push({dataset:entry.dataset,id});
    }
    const causalRowId=await rowId(ownerUid,profileId,"clocks",causalId);
    const causalRow=await repository.get("clocks",causalRowId);
    const causalValue=causalRow?await decodeRow(ownerUid,causalRow,resolveProfileKey):undefined;
    if(stable(causalValue)!==stable(expectedCausal)) throw new Error("Conflicto owner-scoped: la frontera causal cambió.");
    const terminal={...inboxValue,status,processedAt:new Date().toISOString()};
    normalizedPuts.push({dataset:"inbox",row:await encodeRow(ownerUid,profileId,"inbox",opId,terminal,key)});
    normalizedPuts.push({dataset:"clocks",row:await encodeRow(ownerUid,profileId,"clocks",causalId,nextCausal,key)});
    expects.push({dataset:"clocks",id:causalRowId,expected:causalRow??null});
    assertSession(profileId);
    await repository.applyBatch({puts:normalizedPuts,deletes:normalizedDeletes,expects});
    assertSession(profileId);
    return Object.freeze({status,idempotent:false,atomic:true});
  }
  async function snapshot() {
    const raw = await repository.snapshot(), datasets = {};
    for (const name of DATASETS) {
      datasets[name] = [];
      for (const row of raw.datasets[name]) datasets[name].push({
        profileId:row.profileId, id:row.logicalId,
        value:await decodeRow(ownerUid,row,resolveProfileKey)
      });
    }
    return Object.freeze({ownerUid,profileIds:raw.profileIds,counts:raw.counts,datasets:Object.freeze(datasets)});
  }
  return Object.freeze({ownerUid,get,list,put,remove,applyAtomic,compareAndSwap,updateCausalState,acceptInboxPage,applyAuthenticatedInboxOperation,snapshot});
}

/**
 * Re-encrypts a fully validated portable seven-dataset snapshot using the
 * destination owner's profile keys. The returned rows are suitable for a
 * dedicated restore staging namespace; this function never writes or activates.
 */
export async function prepareFamilyOwnerScopedRestore({ ownerUid, profileIds, datasets, resolveProfileKey } = {}) {
  assertOwner(ownerUid); assertKeyResolver(resolveProfileKey);
  if (!Array.isArray(profileIds) || !profileIds.includes("owner") ||
      profileIds.some(id => typeof id !== "string" || !PROFILE.test(id)) ||
      new Set(profileIds).size !== profileIds.length || !datasets || typeof datasets !== "object" ||
      DATASETS.some(name => !Object.hasOwn(datasets,name))) {
    throw new Error("Manifiesto de restauración owner-scoped inválido.");
  }
  const allowed = new Set(profileIds), output = {};
  for (const name of DATASETS) {
    if (!Array.isArray(datasets[name])) throw new Error(`Falta el dataset ${name} en la restauración.`);
    const seen = new Set(); output[name] = [];
    for (const item of datasets[name]) {
      assertProfile(item?.profileId); assertLogicalId(item.id);
      if (!allowed.has(item.profileId) || seen.has(item.profileId + "\\0" + item.id)) {
        throw new Error(`Identidad duplicada o ajena en restauración: ${name}.`);
      }
      seen.add(item.profileId + "\\0" + item.id);
      const key = await resolveProfileKey(item.profileId);
      if (!key) throw new Error(`Falta la clave de destino del perfil ${item.profileId}.`);
      output[name].push(await encodeRow(ownerUid,item.profileId,name,item.id,item.value,key));
    }
  }
  const counts = Object.fromEntries(DATASETS.map(name => [name,output[name].length]));
  const bytes = new TextEncoder().encode(stable({ownerUid,profileIds,datasets:output}));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  const sourceFingerprint = Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
  return Object.freeze({version:1,ownerUid,profileIds:Object.freeze([...profileIds]),datasets:Object.freeze(output),
    counts:Object.freeze(counts),sourceFingerprint,status:"verified-not-activated",writesNothing:true,activatesNothing:true});
}

export const FAMILY_OWNER_SCOPED_ENCRYPTED_ADAPTER = Object.freeze({
  version:1,datasets:DATASETS,profileKeyEncryption:true,ownerAuthenticated:true,
  atomicSevenDatasetBatch:true,restoreReEncryption:true,liveRoutingIntegrated:false
});
