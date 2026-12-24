/**
 * Consistent read boundary for Family Vault rotation inventory.
 *
 * IndexedDB domains are captured in one readonly transaction. Backups and
 * Fito data are external to the current IndexedDB schema and must be supplied
 * as an explicitly versioned external snapshot; this module never guesses
 * their storage location or claims they were included without that token.
 */
const REQUIRED_STORES = Object.freeze([
  "records", "preferences", "outbox", "inbox", "vectorClocks", "meta"
]);
const CURSOR_PREFIX = "familyVaultInboxCursor:";

const requestResult = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Error al leer IndexedDB."));
});
const transactionDone = tx => new Promise((resolve, reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Lectura consistente abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error en lectura consistente."));
});

function validateStoreMap(db, storeMap) {
  if (!db || typeof db.transaction !== "function" || !db.objectStoreNames) {
    throw new TypeError("Se requiere una conexión IndexedDB abierta.");
  }
  if (!storeMap || typeof storeMap !== "object" || Array.isArray(storeMap)) {
    throw new TypeError("Se requiere el mapa explícito de almacenes.");
  }
  for (const domain of REQUIRED_STORES) {
    const name = storeMap[domain];
    if (typeof name !== "string" || !name || !db.objectStoreNames.contains(name)) {
      throw new Error(`No se puede auditar ${domain}: el almacén configurado no existe.`);
    }
  }
  const names = REQUIRED_STORES.map(domain => storeMap[domain]);
  if (new Set(names).size !== names.length) {
    throw new Error("Dos dominios de rotación no pueden compartir el mismo almacén físico.");
  }
  return names;
}

/**
 * externalSnapshot must be produced by the owning backup/Fito adapters from
 * one stable revision. A non-empty revision token is mandatory. Arrays are
 * copied before returning to prevent later caller mutation of the inventory.
 */
export async function readFamilyVaultRotationSnapshot({
  db, storeMap, externalSnapshot
} = {}) {
  const names = validateStoreMap(db, storeMap);
  if (!externalSnapshot || typeof externalSnapshot !== "object" ||
      typeof externalSnapshot.revision !== "string" || !externalSnapshot.revision.trim() ||
      !Array.isArray(externalSnapshot.backups) || !Array.isArray(externalSnapshot.fito)) {
    throw new Error("Se requiere una instantánea versionada de respaldos y Fito; no se permite omitir dominios externos.");
  }

  const tx = db.transaction(names, "readonly");
  const done = transactionDone(tx);
  const requests = {};
  for (const domain of REQUIRED_STORES) {
    requests[domain] = requestResult(tx.objectStore(storeMap[domain]).getAll());
  }
  const rows = {};
  try {
    const values = await Promise.all(REQUIRED_STORES.map(domain => requests[domain]));
    await done;
    for (let i = 0; i < REQUIRED_STORES.length; i++) rows[REQUIRED_STORES[i]] = values[i] || [];
  } catch (error) {
    try { tx.abort(); } catch {}
    try { await done; } catch {}
    throw error;
  }

  const cursors = rows.meta.filter(row =>
    typeof row?.id === "string" && row.id.startsWith(CURSOR_PREFIX)
  );
  return Object.freeze({
    records: Object.freeze([...rows.records]),
    preferences: Object.freeze([...rows.preferences]),
    outbox: Object.freeze([...rows.outbox]),
    inbox: Object.freeze([...rows.inbox]),
    inboxCursors: Object.freeze(cursors),
    vectorClocks: Object.freeze([...rows.vectorClocks]),
    backups: Object.freeze([...externalSnapshot.backups]),
    fito: Object.freeze([...externalSnapshot.fito]),
    externalRevision: externalSnapshot.revision,
    snapshotBoundary: "indexeddb-readonly-transaction-plus-versioned-external-snapshot",
    writesNothing: true
  });
}

export const FAMILY_VAULT_ROTATION_SNAPSHOT_STORES = REQUIRED_STORES;
