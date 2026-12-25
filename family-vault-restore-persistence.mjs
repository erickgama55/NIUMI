/**
 * Durable staging for a prevalidated portable family-vault restore.
 *
 * Restored data is encrypted again with the destination family DEK and written
 * only to dedicated restore stores. Active vault stores and reader routing are
 * never touched. The final status is verified-not-activated.
 */
import { EncryptedVaultRepository } from "./vault-repository.mjs";
import { encryptVaultValue, decryptVaultValue } from "./vault-crypto.mjs";

const FORMAT = "NIUMI-FAMILY-RESTORE-PLAN-V2";
const VERSION = 1;
const STORES = Object.freeze({
  records: "familyRestoreVaultRecords",
  preferences: "familyRestoreVaultPreferences",
  outbox: "familyRestoreVaultOutbox",
  inbox: "familyRestoreVaultInbox",
  clocks: "familyRestoreVaultClocks",
  cursors: "familyRestoreVaultCursors",
  tombstones: "familyRestoreVaultTombstones"
});
const KEY = Object.freeze({ records: "id", preferences: "key", outbox: "opId", inbox: "id", clocks: "id", cursors: "id", tombstones: "id" });
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
function assertPlan(plan) {
  if (plan?.format !== FORMAT || plan.mode !== "preflight-only" ||
      plan.writesNothing !== true || plan.activatesNothing !== true ||
      !Array.isArray(plan.profileIds) || !plan.profileIds.includes("owner") ||
      !plan.familyAccessState || !Array.isArray(plan.familyAccessState.profiles)) {
    throw new Error("El plan de restauración familiar no es válido.");
  }
  const descriptors = new Map([["owner", plan.familyAccessState.ownerDataKey],
    ...plan.familyAccessState.profiles.map(profile => [profile.id, profile.dataKey])]);
  const ids = new Set(plan.profileIds);
  if (descriptors.size !== ids.size || [...ids].some(id => !descriptors.get(id)?.wrappedKey ||
      descriptors.get(id).profileId !== id)) {
    throw new Error("El manifiesto de claves no coincide con los perfiles del respaldo.");
  }
  if (!plan.causalState || plan.causalState.version !== 1 ||
      !Array.isArray(plan.causalState.inbox) || !Array.isArray(plan.causalState.clocks) ||
      !Array.isArray(plan.causalState.cursors) || !Array.isArray(plan.causalState.tombstones)) throw new Error("El plan no contiene estado causal V2 válido.");
  for (const kind of ["records", "preferences", "outbox"]) if (!Array.isArray(plan[kind])) {
    throw new Error(`Falta el conjunto de ${kind}.`);
  }
  if (plan.records.length !== plan.counts.records ||
      plan.preferences.length !== plan.counts.preferences ||
      plan.outbox.length !== plan.counts.outbox) {
    throw new Error("Los conteos del plan no coinciden.");
  }
}
function withFamilyStatePreference(plan) {
  const key = "_familyAccessState";
  if (plan.preferences.some(item => item.key === key)) {
    throw new Error("El respaldo contiene una preferencia administrativa reservada.");
  }
  return [...plan.preferences, {
    key, value: structuredClone(plan.familyAccessState),
    updatedAt: plan.createdAt || "portable-family-restore"
  }];
}
function assertRepository(repository, metaAdapter) {
  for (const method of ["put", "getAll", "clear"]) if (typeof repository?.[method] !== "function") {
    throw new TypeError(`Repositorio de staging sin ${method}().`);
  }
  for (const method of ["readMeta", "writeMeta"]) if (typeof metaAdapter?.[method] !== "function") {
    throw new TypeError(`Metadatos de staging sin ${method}().`);
  }
}
export async function persistFamilyVaultRestorePlan({
  plan, repository, causalRepository, metaAdapter, batchSize = 20, onProgress = () => {}
}) {
  assertPlan(plan);
  assertRepository(repository, metaAdapter);
  if (!causalRepository || !["put","getAll","clear"].every(method => typeof causalRepository[method] === "function")) {
    throw new TypeError("El staging causal cifrado no está disponible.");
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new RangeError("Tamaño de lote inválido.");
  }
  const preferences = withFamilyStatePreference(plan);
  const sourceFingerprint = await fingerprint({
    profileIds: plan.profileIds,
    records: plan.records,
    preferences,
    outbox: plan.outbox,
    causalState: plan.causalState
  });
  let previous = await metaAdapter.readMeta("familyVaultRestore");
  if (previous?.status === "active") {
    if (previous.sourceFingerprint === sourceFingerprint) {
      throw new Error("Este respaldo familiar ya está activo.");
    }
    // A different, explicitly selected backup may start a fresh staging cycle.
    // Active profileVault stores are independent and remain untouched.
    for (const group of ["records","preferences","outbox"]) await repository.clear(group);
    for (const group of ["inbox","clocks","cursors","tombstones"]) await causalRepository.clear(group);
    previous = null;
  }
  if (previous?.sourceFingerprint && previous.sourceFingerprint !== sourceFingerprint) {
    throw new Error("El plan de restauración cambió durante una preparación pendiente. No se limpiará automáticamente.");
  }
  if (previous?.profileIds && stable(previous.profileIds) !== stable(plan.profileIds)) {
    throw new Error("Los perfiles del plan cambiaron desde que comenzó la restauración.");
  }
  const groups = [
    { name: "records", rows: plan.records },
    { name: "preferences", rows: preferences },
    { name: "outbox", rows: plan.outbox }
  ];
  const causalGroups = [
    { name: "inbox", rows: plan.causalState.inbox.map(row => ({ ...row, id: `${row.profileId}::${row.opId}` })) },
    { name: "clocks", rows: plan.causalState.clocks },
    { name: "cursors", rows: plan.causalState.cursors.map(row => ({ ...row, id: `familyVaultInboxCursor:${row.profileId}` })) },
    { name: "tombstones", rows: plan.causalState.tombstones.map(row => ({ ...row, id: `familyVaultProfileTombstone:${row.profileId}` })) }
  ];
  const total = groups.concat(causalGroups).reduce((sum, group) => sum + group.rows.length, 0);
  if (!previous) {
    for (const group of groups) await repository.clear(group.name);
    for (const group of causalGroups) await causalRepository.clear(group.name);
  }
  else if (!["staging", "verified-not-activated"].includes(previous.status) || previous.version !== VERSION) {
    throw new Error("Existe un estado de restauración incompatible.");
  }
  const startedAt = previous?.startedAt || new Date().toISOString();
  let completed = 0;
  await metaAdapter.writeMeta("familyVaultRestore", {
    status: "staging", version: VERSION, sourceFingerprint,
    profileIds: plan.profileIds, counts: { records: plan.records.length, preferences: preferences.length, outbox: plan.outbox.length,
      inbox: plan.causalState.inbox.length, clocks: plan.causalState.clocks.length, cursors: plan.causalState.cursors.length, tombstones: plan.causalState.tombstones.length },
    total, completed, startedAt, updatedAt: new Date().toISOString()
  });
  for (const group of groups.concat(causalGroups)) {
    const target = ["inbox","clocks","cursors","tombstones"].includes(group.name) ? causalRepository : repository;
    for (let offset = 0; offset < group.rows.length; offset += batchSize) {
      for (const row of group.rows.slice(offset, offset + batchSize)) {
        await target.put(group.name, row);
        completed++;
        await metaAdapter.writeMeta("familyVaultRestore", {
          status: "staging", version: VERSION, sourceFingerprint,
          profileIds: plan.profileIds, counts: { records: plan.records.length, preferences: preferences.length, outbox: plan.outbox.length,
            inbox: plan.causalState.inbox.length, clocks: plan.causalState.clocks.length, cursors: plan.causalState.cursors.length, tombstones: plan.causalState.tombstones.length },
          total, completed, startedAt, updatedAt: new Date().toISOString()
        });
        onProgress({ completed, total, store: group.name });
      }
    }
  }
  const verified = {};
  for (const group of groups.concat(causalGroups)) {
    const target = ["inbox","clocks","cursors","tombstones"].includes(group.name) ? causalRepository : repository;
    const actual = await target.getAll(group.name);
    if (actual.length !== group.rows.length) throw new Error(`Conteo de ${group.name} no coincide en staging.`);
    const byId = new Map(actual.map(row => [row[KEY[group.name]], row]));
    for (const expected of group.rows) {
      const id = expected[KEY[group.name]];
      if (stable(byId.get(id)) !== stable(expected)) throw new Error(`Falló la verificación de ${group.name}.`);
    }
    verified[group.name] = actual.length;
  }
  const result = {
    status: "verified-not-activated", version: VERSION, sourceFingerprint,
    profileIds: plan.profileIds, counts: verified, total,
    stagingRetained: true, activeStoresUntouched: true,
    verifiedAt: new Date().toISOString()
  };
  await metaAdapter.writeMeta("familyVaultRestore", result);
  return result;
}
async function fingerprint(value) {
  const bytes = new TextEncoder().encode(stable(value));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, x => x.toString(16).padStart(2, "0")).join("");
}

/** Encrypted repository adapter backed by dedicated family-restore stores. */
export function createIndexedDbFamilyVaultRestoreRepository(db, familyVaultKey) {
  if (!db || typeof db.transaction !== "function" || !familyVaultKey) {
    throw new TypeError("Se requiere IndexedDB y la clave de la bóveda familiar.");
  }
  const logicalByRepositoryStore = Object.freeze({
    vaultRecords: STORES.records,
    vaultPreferences: STORES.preferences,
    vaultOutbox: STORES.outbox
  });
  const allowed = name => {
    const physical = logicalByRepositoryStore[name];
    if (!physical) throw new Error("Almacén de restauración familiar no permitido.");
    if (!db.objectStoreNames.contains(physical)) throw new Error(`Falta ${physical}; actualiza IndexedDB antes de restaurar.`);
    return physical;
  };
  const request = req => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Error de lectura IndexedDB."));
  });
  const done = tx => new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("Transacción IndexedDB abortada."));
    tx.onerror = () => reject(tx.error || new Error("Error de transacción IndexedDB."));
  });
  const adapter = {
    async get(store, id) {
      const physical = allowed(store), tx = db.transaction(physical, "readonly"), finished = done(tx);
      const row = await request(tx.objectStore(physical).get(id)); await finished; return row;
    },
    async getAll(store) {
      const physical = allowed(store), tx = db.transaction(physical, "readonly"), finished = done(tx);
      const rows = await request(tx.objectStore(physical).getAll()); await finished; return rows || [];
    },
    async put(store, row) {
      const physical = allowed(store);
      if (row?.encrypted !== true || !row.envelope) throw new Error("El staging familiar solo acepta sobres cifrados.");
      const tx = db.transaction(physical, "readwrite"), finished = done(tx);
      tx.objectStore(physical).put(row); await finished;
    },
    async delete(store, id) {
      const physical = allowed(store), tx = db.transaction(physical, "readwrite"), finished = done(tx);
      tx.objectStore(physical).delete(id); await finished;
    },
    async clear(store) {
      const physical = allowed(store), tx = db.transaction(physical, "readwrite"), finished = done(tx);
      tx.objectStore(physical).clear(); await finished;
    }
  };
  const causalStores = Object.freeze({ inbox: STORES.inbox, clocks: STORES.clocks, cursors: STORES.cursors, tombstones: STORES.tombstones });
  const causalPhysical = name => {
    const physical = causalStores[name];
    if (!physical) throw new Error("Almacén causal de restauración no permitido.");
    if (!db.objectStoreNames.contains(physical)) throw new Error(`Falta ${physical}; actualiza IndexedDB antes de restaurar.`);
    return physical;
  };
  const causalContext = (store, id) => `family-restore-causal/${store}/${encodeURIComponent(id)}`;
  const causalRepository = {
    async put(store, item) {
      const id = item?.id;
      if (typeof id !== "string" || !id || id.length > 512) throw new Error("Identificador causal de staging inválido.");
      const physical = causalPhysical(store);
      const envelope = await encryptVaultValue(familyVaultKey, item, causalContext(store, id));
      const tx = db.transaction(physical, "readwrite"), finished = done(tx);
      tx.objectStore(physical).put({ id, envelope, encrypted: true, schemaVersion: 1 });
      await finished;
    },
    async getAll(store) {
      const physical = causalPhysical(store), tx = db.transaction(physical, "readonly"), finished = done(tx);
      const rows = await request(tx.objectStore(physical).getAll()); await finished;
      const result = [];
      for (const row of rows || []) {
        if (row?.encrypted !== true || !row.envelope || typeof row.id !== "string") throw new Error("El staging causal contiene una fila no cifrada.");
        const value = await decryptVaultValue(familyVaultKey, row.envelope, causalContext(store, row.id));
        if (value?.id !== row.id) throw new Error("La identidad del staging causal no coincide con su sobre cifrado.");
        result.push(value);
      }
      return result;
    },
    async clear(store) {
      const physical = causalPhysical(store), tx = db.transaction(physical, "readwrite"), finished = done(tx);
      tx.objectStore(physical).clear(); await finished;
    }
  };
  const metaAdapter = {
    async readMeta(key) {
      if (key !== "familyVaultRestore") throw new Error("Metadato de restauración no permitido.");
      const tx = db.transaction("vaultMeta", "readonly"), finished = done(tx);
      const row = await request(tx.objectStore("vaultMeta").get(key)); await finished; return row?.value || null;
    },
    async writeMeta(key, value) {
      if (key !== "familyVaultRestore") throw new Error("Metadato de restauración no permitido.");
      const tx = db.transaction("vaultMeta", "readwrite"), finished = done(tx);
      tx.objectStore("vaultMeta").put({ id: key, value }); await finished;
    }
  };
  return {
    repository: new EncryptedVaultRepository({ adapter, key: familyVaultKey }),
    causalRepository,
    metaAdapter
  };
}
