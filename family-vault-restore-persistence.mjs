/**
 * Durable staging for a prevalidated portable family-vault restore.
 *
 * Restored data is encrypted again with the destination family DEK and written
 * only to dedicated restore stores. Active vault stores and reader routing are
 * never touched. The final status is verified-not-activated.
 */
import { EncryptedVaultRepository } from "./vault-repository.mjs";

const FORMAT = "NIUMI-FAMILY-RESTORE-PLAN-V1";
const VERSION = 1;
const STORES = Object.freeze({
  records: "familyRestoreVaultRecords",
  preferences: "familyRestoreVaultPreferences",
  outbox: "familyRestoreVaultOutbox"
});
const KEY = Object.freeze({ records: "id", preferences: "key", outbox: "opId" });
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
function assertPlan(plan) {
  if (plan?.format !== FORMAT || plan.mode !== "preflight-only" ||
      plan.writesNothing !== true || plan.activatesNothing !== true ||
      !Array.isArray(plan.profileIds) || !plan.profileIds.includes("owner") ||
      plan.profileIds.length < 1 || plan.profileIds.length > 129 ||
      !plan.familyAccessState || !Array.isArray(plan.familyAccessState.profiles) ||
      !plan.counts || typeof plan.counts !== "object") {
    throw new Error("El plan de restauración familiar no es válido.");
  }
  const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
  if (plan.profileIds.some(id => !validId(id)) ||
      new Set(plan.profileIds).size !== plan.profileIds.length) {
    throw new Error("El plan contiene perfiles inválidos o duplicados.");
  }
  const stateIds = ["owner", ...plan.familyAccessState.profiles.map(profile => profile?.id)];
  if (stateIds.some(id => !validId(id)) ||
      new Set(stateIds).size !== stateIds.length ||
      stable([...stateIds].sort()) !== stable([...plan.profileIds].sort())) {
    throw new Error("El manifiesto de perfiles no coincide con el plan.");
  }
  const descriptors = new Map([["owner", plan.familyAccessState.ownerDataKey],
    ...plan.familyAccessState.profiles.map(profile => [profile.id, profile.dataKey])]);
  const ids = new Set(plan.profileIds);
  if (descriptors.size !== ids.size || [...ids].some(id => !descriptors.get(id)?.wrappedKey ||
      descriptors.get(id).profileId !== id)) {
    throw new Error("El manifiesto de claves no coincide con los perfiles del respaldo.");
  }
  for (const kind of Object.keys(STORES)) {
    if (!Array.isArray(plan[kind]) || !Number.isSafeInteger(plan.counts[kind]) ||
        plan.counts[kind] < 0 || plan[kind].length !== plan.counts[kind]) {
      throw new Error(`Falta el conjunto de ${kind} o sus conteos no coinciden.`);
    }
    const seen = new Set();
    for (const row of plan[kind]) {
      const key = row?.[KEY[kind]];
      if (typeof key !== "string" || !key || seen.has(key)) {
        throw new Error(`El staging de ${kind} contiene identificadores inválidos o duplicados.`);
      }
      seen.add(key);
      if (kind === "records" && (!ids.has(row.profileId) || row.familyEncrypted !== true ||
          row.kind !== "family-encrypted-v1" || typeof row.logicalId !== "string" ||
          row.id !== `${row.profileId}::${encodeURIComponent(row.logicalId)}` ||
          !row.data?.__niumiFamilyEncryptedV1)) {
        throw new Error("El plan contiene un registro cifrado mal asignado.");
      }
      if (kind === "preferences") {
        const match = key.match(/^profile:([A-Za-z0-9_-]{1,128}):.+$/);
        if (!match || !ids.has(match[1]) || !row.value?.__niumiFamilyEncryptedV1 ||
            !row.value.packet) throw new Error("El plan contiene una preferencia cifrada inválida.");
      }
      if (kind === "outbox" && (!ids.has(row.profileId) || row.kind !== "family-outbox-v1" ||
          row.familyEncrypted !== true || !row.packet)) {
        throw new Error("El plan contiene una operación cifrada inválida.");
      }
    }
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
  plan, repository, metaAdapter, batchSize = 20, onProgress = () => {}
}) {
  assertPlan(plan);
  assertRepository(repository, metaAdapter);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new RangeError("Tamaño de lote inválido.");
  }
  const preferences = withFamilyStatePreference(plan);
  const byKey = (rows, key) => [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])));
  // Bind the fingerprint to profile-scoped records and pending operations.
  // Preferences (including the administrative manifest) are separately
  // authenticated during restore preflight and profile unlock.
  const sourceFingerprint = await fingerprint({
    profileIds: [...plan.profileIds].sort(),
    records: byKey(plan.records, "id"),
    outbox: byKey(plan.outbox, "opId")
  });
  let previous = await metaAdapter.readMeta("familyVaultRestore");
  if (previous?.status === "active") {
    if (previous.sourceFingerprint === sourceFingerprint) {
      throw new Error("Este respaldo familiar ya está activo.");
    }
    // A different, explicitly selected backup may start a fresh staging cycle.
    // Active profileVault stores are independent and remain untouched.
    for (const group of ["records","preferences","outbox"]) await repository.clear(group);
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
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
  if (!previous) for (const group of groups) await repository.clear(group.name);
  else if (!["staging", "verified-not-activated"].includes(previous.status) || previous.version !== VERSION) {
    throw new Error("Existe un estado de restauración incompatible.");
  }
  const startedAt = previous?.startedAt || new Date().toISOString();
  let completed = 0;
  await metaAdapter.writeMeta("familyVaultRestore", {
    status: "staging", version: VERSION, sourceFingerprint,
    profileIds: plan.profileIds, counts: { records: plan.records.length, preferences: preferences.length, outbox: plan.outbox.length },
    total, completed, startedAt, updatedAt: new Date().toISOString()
  });
  for (const group of groups) {
    for (let offset = 0; offset < group.rows.length; offset += batchSize) {
      for (const row of group.rows.slice(offset, offset + batchSize)) {
        await repository.put(group.name, row);
        completed++;
        await metaAdapter.writeMeta("familyVaultRestore", {
          status: "staging", version: VERSION, sourceFingerprint,
          profileIds: plan.profileIds, counts: { records: plan.records.length, preferences: preferences.length, outbox: plan.outbox.length },
          total, completed, startedAt, updatedAt: new Date().toISOString()
        });
        onProgress({ completed, total, store: group.name });
      }
    }
  }
  const verified = {};
  for (const group of groups) {
    const actual = await repository.getAll(group.name);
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
    metaAdapter
  };
}
