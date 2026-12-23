/**
 * Persistent, authenticated Family Vault epoch identity.
 *
 * The active epoch manifest lives in `vaultMeta` under `familyVaultEpoch`
 * together with its SHA-256 fingerprint. It is only trusted after MAC
 * verification with the session epoch-key material derived from the root
 * DEK at unlock time. A present-but-unverifiable manifest fails closed;
 * an absent manifest means a legacy vault that has not migrated yet.
 *
 * Transitions are compare-and-swap inside one IndexedDB readwrite
 * transaction: genesis (sequence 1, no predecessor), advance (sequence
 * exactly +1, predecessor = current epoch) or profile-set growth within
 * the same epoch. Forks, downgrades and stale predecessors are rejected.
 * This module never enables network sync.
 */
import {
  createFamilyVaultEpochManifest,
  verifyFamilyVaultEpochManifest,
  reauthenticateFamilyVaultEpochProfileSet,
  familyVaultEpochManifestFingerprint
} from "./family-vault-epoch-crypto.mjs";

export const FAMILY_VAULT_EPOCH_META_ID = "familyVaultEpoch";
const META = "vaultMeta";
const HEX_256 = /^[0-9a-f]{64}$/;
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};
const requestValue = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Error de IndexedDB."));
});
const transactionDone = tx => new Promise((resolve, reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Transacción IndexedDB abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error de transacción IndexedDB."));
});
function assertDb(db) {
  if (!db || typeof db.transaction !== "function" || !db.objectStoreNames?.contains?.(META)) {
    throw new Error("IndexedDB no contiene el almacén de metadatos de época.");
  }
}

/**
 * Stable vault identity bound into every epoch manifest.
 *
 * Derived only from `createdAt`, the one descriptor field that survives
 * credential re-wrapping: changeVaultPassword() regenerates the password
 * salt and rotateVaultRecoveryKey() replaces the recovery wrap, while the
 * root DEK (and therefore the epoch MAC key) stays the same. Binding the
 * identity to the salt made a password change orphan the persisted epoch
 * manifest (expectedVaultId mismatch, vault locked). The vaultId is only a
 * binding label; authentication comes from the DEK-derived manifest MAC,
 * so a same-millisecond createdAt collision across vaults cannot forge it.
 */
export async function familyVaultEpochVaultId(vault) {
  if (!vault || typeof vault.createdAt !== "string" ||
      !Number.isFinite(Date.parse(vault.createdAt)) ||
      new Date(vault.createdAt).toISOString() !== vault.createdAt) {
    throw new Error("Descriptor de bóveda inválido para identidad de época.");
  }
  const bytes = new TextEncoder().encode(
    `NIUMI-FAMILY-EPOCH-VAULT-ID:V1:${vault.createdAt}`
  );
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `vault-${Array.from(digest, b => b.toString(16).padStart(2, "0")).join("").slice(0, 32)}`;
}

export async function familyVaultEpochRestoreFingerprint(value) {
  if (typeof value === "string" && HEX_256.test(value)) return value;
  const bytes = new TextEncoder().encode(`NIUMI-FAMILY-EPOCH-RESTORE:V1:${stable(value ?? null)}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Pure transition rule. `current`/`next` are manifest-shaped objects.
 * Returns "genesis" | "advance" | "profile-growth" | "idempotent".
 */
export function assertFamilyVaultEpochTransition(current, next) {
  if (!next || typeof next !== "object") throw new Error("Manifiesto de época siguiente inválido.");
  if (!current) {
    if (next.previousEpochId !== null || next.epochSequence !== 1) {
      throw new Error("La época génesis debe tener secuencia 1 y ningún predecesor.");
    }
    return "genesis";
  }
  if (stable(current) === stable(next)) return "idempotent";
  if (next.vaultId !== current.vaultId) throw new Error("La época pertenece a otra bóveda.");
  if (next.epochId === current.epochId) {
    if (next.epochSequence !== current.epochSequence ||
        next.previousEpochId !== current.previousEpochId ||
        next.restoreFingerprint !== current.restoreFingerprint ||
        next.createdAt !== current.createdAt) {
      throw new Error("La identidad de la época activa es inmutable.");
    }
    const before = [...current.profileIds].sort();
    const after = [...next.profileIds].sort();
    if (after.length < before.length || before.some(id => !after.includes(id))) {
      throw new Error("La membresía de época solo puede ampliarse; retirar perfiles exige una época nueva.");
    }
    return "profile-growth";
  }
  if (next.previousEpochId !== current.epochId) {
    throw new Error("La cadena de épocas no coincide con el predecesor esperado; posible bifurcación o dispositivo antiguo.");
  }
  if (next.epochSequence !== current.epochSequence + 1) {
    throw new Error("La secuencia de época debe avanzar exactamente en uno; degradación o salto rechazado.");
  }
  return "advance";
}

async function readRawEpochRecord(db) {
  assertDb(db);
  const tx = db.transaction(META, "readonly"), done = transactionDone(tx);
  const row = await requestValue(tx.objectStore(META).get(FAMILY_VAULT_EPOCH_META_ID));
  await done;
  return row?.value ?? null;
}

/**
 * Read and authenticate the persisted epoch. Returns null only when no
 * manifest has ever been persisted (legacy vault). Any present record
 * that cannot be authenticated throws: fail closed, never guess.
 */
export async function readAuthenticatedFamilyVaultEpoch(db, {
  rootSecret, epochKeyMaterial, expectedVaultId, expectedProfileIds
} = {}) {
  const record = await readRawEpochRecord(db);
  if (record === null) return null;
  if (!record || typeof record !== "object" || !record.manifest ||
      typeof record.fingerprint !== "string" || !HEX_256.test(record.fingerprint)) {
    throw new Error("El registro de época persistido está dañado; acceso bloqueado.");
  }
  if (!rootSecret && !epochKeyMaterial) {
    throw new Error("Existe una época autenticada pero la sesión no puede verificarla; acceso bloqueado.");
  }
  const verified = await verifyFamilyVaultEpochManifest(record.manifest, {
    rootSecret, epochKeyMaterial, expectedVaultId
  });
  const fingerprint = await familyVaultEpochManifestFingerprint(record.manifest);
  if (fingerprint !== record.fingerprint) {
    throw new Error("La huella del manifiesto de época no coincide; acceso bloqueado.");
  }
  if (expectedProfileIds !== undefined &&
      stable([...expectedProfileIds].sort()) !== stable(verified.profileIds)) {
    throw new Error("Los perfiles activos no coinciden con el manifiesto de época autenticado.");
  }
  return Object.freeze({ manifest: verified, fingerprint });
}

/**
 * Compare-and-swap persistence. The manifest must already be MAC-valid
 * for the supplied session material; the transition is re-checked
 * against the stored record inside the same readwrite transaction, so
 * a concurrent advance or a stale device cannot win the race.
 */
export async function persistFamilyVaultEpoch(db, manifest, {
  rootSecret, epochKeyMaterial, expectedVaultId
} = {}) {
  assertDb(db);
  if (!rootSecret && !epochKeyMaterial) {
    throw new Error("Se requiere material de sesión para persistir una época autenticada.");
  }
  const verified = await verifyFamilyVaultEpochManifest(manifest, {
    rootSecret, epochKeyMaterial, expectedVaultId
  });
  const { authenticated, ...storedManifest } = verified;
  const fingerprint = await familyVaultEpochManifestFingerprint(storedManifest);
  const tx = db.transaction(META, "readwrite"), done = transactionDone(tx);
  try {
    const store = tx.objectStore(META);
    const current = await requestValue(store.get(FAMILY_VAULT_EPOCH_META_ID));
    const currentManifest = current?.value?.manifest ?? null;
    if (current && !currentManifest) throw new Error("El registro de época persistido está dañado.");
    const transition = assertFamilyVaultEpochTransition(currentManifest, storedManifest);
    if (transition !== "idempotent") {
      store.put({ id: FAMILY_VAULT_EPOCH_META_ID, value: { manifest: storedManifest, fingerprint } });
    }
    await done;
    return Object.freeze({ manifest: verified, fingerprint, transition });
  } catch (error) {
    try { tx.abort(); } catch {}
    try { await done; } catch {}
    throw error;
  }
}

/** Genesis migration for an authenticated legacy vault (sequence 1). */
export async function createGenesisFamilyVaultEpoch(db, {
  rootSecret, epochKeyMaterial, vaultId, profileIds, restoreFingerprint
}) {
  const manifest = await createFamilyVaultEpochManifest({
    rootSecret, epochKeyMaterial, vaultId, epochSequence: 1, previousEpochId: null,
    restoreFingerprint: await familyVaultEpochRestoreFingerprint(restoreFingerprint),
    profileIds
  });
  return persistFamilyVaultEpoch(db, manifest, { rootSecret, epochKeyMaterial, expectedVaultId: vaultId });
}

/**
 * Advance to a fresh epoch for a restore cutover. The caller persists
 * the returned record inside its activation transaction when it needs
 * atomicity with domain stores; this helper covers the standalone CAS.
 */
export async function buildNextFamilyVaultEpoch(current, {
  rootSecret, epochKeyMaterial, vaultId, profileIds, restoreFingerprint
}) {
  const manifest = await createFamilyVaultEpochManifest({
    rootSecret, epochKeyMaterial, vaultId,
    epochSequence: current ? current.manifest.epochSequence + 1 : 1,
    previousEpochId: current ? current.manifest.epochId : null,
    restoreFingerprint: await familyVaultEpochRestoreFingerprint(restoreFingerprint),
    profileIds
  });
  const fingerprint = await familyVaultEpochManifestFingerprint(manifest);
  assertFamilyVaultEpochTransition(current?.manifest ?? null, manifest);
  return Object.freeze({ manifest, fingerprint });
}

export async function advanceFamilyVaultEpoch(db, options) {
  const current = await readAuthenticatedFamilyVaultEpoch(db, {
    rootSecret: options.rootSecret, epochKeyMaterial: options.epochKeyMaterial,
    expectedVaultId: options.vaultId
  });
  const next = await buildNextFamilyVaultEpoch(current, options);
  return persistFamilyVaultEpoch(db, next.manifest, {
    rootSecret: options.rootSecret, epochKeyMaterial: options.epochKeyMaterial,
    expectedVaultId: options.vaultId
  });
}

/** Profile membership growth, re-authenticated within the same epoch. */
export async function buildFamilyVaultEpochProfileGrowth(current, {
  rootSecret, epochKeyMaterial, profileIds
}) {
  if (!current?.manifest) throw new Error("No existe una época activa que ampliar.");
  const manifest = await reauthenticateFamilyVaultEpochProfileSet(current.manifest, {
    rootSecret, epochKeyMaterial, profileIds
  });
  const fingerprint = await familyVaultEpochManifestFingerprint(manifest);
  assertFamilyVaultEpochTransition(current.manifest, manifest);
  return Object.freeze({ manifest, fingerprint });
}

/**
 * Fence check for one operation/envelope against the active epoch.
 * Legacy (epoch-less) and stale-epoch items are quarantined, never
 * applied, uploaded or translated into the active epoch.
 */
export function classifyFamilyVaultEpochItem(item, activeEpoch, profileId) {
  if (!activeEpoch?.manifest) return Object.freeze({ status: "legacy-unfenced" });
  const manifest = activeEpoch.manifest;
  if (profileId !== undefined && !manifest.profileIds.includes(profileId)) {
    return Object.freeze({ status: "quarantined", reason: "profile-not-in-epoch" });
  }
  if (!item || typeof item.epochId !== "string" || !item.epochId) {
    return Object.freeze({ status: "quarantined", reason: "missing-epoch" });
  }
  if (item.epochId !== manifest.epochId) {
    return Object.freeze({ status: "quarantined", reason: "stale-epoch" });
  }
  return Object.freeze({ status: "active" });
}

export function assertFamilyVaultEpochItem(item, activeEpoch, profileId) {
  const result = classifyFamilyVaultEpochItem(item, activeEpoch, profileId);
  if (result.status === "quarantined") {
    throw new Error(
      result.reason === "profile-not-in-epoch"
        ? "El perfil no pertenece a la época activa; operación en cuarentena."
        : "Operación de una época antigua o sin época autenticada; rechazada para no sobrescribir ni resucitar datos."
    );
  }
  return result;
}

export const FAMILY_VAULT_EPOCH_STORE = Object.freeze({
  metaId: FAMILY_VAULT_EPOCH_META_ID,
  authenticated: true,
  compareAndSwap: true,
  failClosedOnForgedManifest: true,
  networkEnabled: false,
  productionSyncEnabled: false
});
