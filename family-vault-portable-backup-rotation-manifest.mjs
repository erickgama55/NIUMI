/**
 * Authenticated declaration of user-held portable backups for Family Vault
 * rotation. This is an inventory/preflight only: it does not rewrite backup
 * payloads, persist files, or claim that historical copies are revoked.
 */
import { prepareFamilyVaultBackupRestore } from "./family-vault-backup.mjs";

const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};
const hex = bytes => [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");

function assertEnvelopeShape(envelope) {
  if (!envelope || envelope.application !== "NIÚMI-ENCRYPTED" ||
      envelope.formatVersion !== 1 || typeof envelope.data !== "string" ||
      typeof envelope.salt !== "string" || typeof envelope.iv !== "string") {
    throw new Error("El inventario contiene un archivo que no tiene formato de respaldo NIÚMI.");
  }
}

/**
 * declaration:
 *   { mode:"provided", entries:[{id,envelope,passphrase}] }
 * or
 *   { mode:"none", confirmedNoPortableBackups:true }
 *
 * currentFamilyVaultKey is the authenticated OLD DEK. It is used only by the
 * existing restore preflight to authenticate and validate the backup payload.
 */
export async function prepareFamilyVaultPortableBackupRotationManifest({
  declaration, currentFamilyVaultKey
} = {}) {
  if (!currentFamilyVaultKey) {
    throw new TypeError("Se requiere la DEK actual autenticada para validar respaldos portables.");
  }
  if (!declaration || typeof declaration !== "object") {
    throw new Error("Falta la declaración explícita de respaldos portables.");
  }

  if (declaration.mode === "none") {
    if (declaration.confirmedNoPortableBackups !== true ||
        Object.hasOwn(declaration, "entries")) {
      throw new Error("Para declarar que no hay respaldos, se requiere confirmación explícita y no se admiten entradas.");
    }
    const digest = new Uint8Array(await crypto.subtle.digest(
      "SHA-256", new TextEncoder().encode("NIUMI-FAMILY-PORTABLE-BACKUPS:NONE:V1")
    ));
    return Object.freeze({
      format: "NIUMI-FAMILY-PORTABLE-BACKUP-ROTATION-MANIFEST-V1",
      mode: "explicit-none",
      entries: Object.freeze([]),
      count: 0,
      fingerprint: hex(digest),
      userConfirmedNoPortableBackups: true,
      requiresHistoricalCopiesDisclosure: true,
      writesNothing: true,
      activatesNothing: true
    });
  }

  if (declaration.mode !== "provided" || !Array.isArray(declaration.entries) ||
      declaration.entries.length < 1 || declaration.entries.length > 256) {
    throw new Error("Debes proporcionar los respaldos que quieras incluir o declarar explícitamente que no existen.");
  }

  const ids = new Set();
  const fingerprints = new Set();
  const entries = [];
  for (const entry of declaration.entries) {
    if (!entry || typeof entry.id !== "string" ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(entry.id) || ids.has(entry.id)) {
      throw new Error("El inventario contiene identificadores de respaldo inválidos o duplicados.");
    }
    if (typeof entry.passphrase !== "string" || entry.passphrase.length < 12) {
      throw new Error(`Falta la contraseña válida del respaldo ${entry.id}.`);
    }
    assertEnvelopeShape(entry.envelope);
    ids.add(entry.id);

    const canonical = new TextEncoder().encode(stable(entry.envelope));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", canonical));
    const fingerprint = hex(digest);
    if (fingerprints.has(fingerprint)) {
      throw new Error("El mismo archivo de respaldo se incluyó más de una vez.");
    }
    fingerprints.add(fingerprint);

    // Existing preflight authenticates the backup password, profile-key
    // material, row AAD and all record/preference/outbox identities. Passing
    // the current DEK does not activate or persist the returned plan.
    const plan = await prepareFamilyVaultBackupRestore(
      entry.envelope, entry.passphrase, currentFamilyVaultKey
    );
    entries.push(Object.freeze({
      id: entry.id,
      fingerprint,
      createdAt: plan.createdAt,
      profileIds: Object.freeze([...plan.profileIds]),
      counts: Object.freeze({ ...plan.counts }),
      authenticated: true,
      sourcePayloadMigrated: false
    }));
  }

  entries.sort((a, b) => a.id.localeCompare(b.id));
  const canonicalManifest = {
    version: 1,
    mode: "provided",
    entries: entries.map(({ id, fingerprint, createdAt, profileIds, counts }) =>
      ({ id, fingerprint, createdAt, profileIds, counts }))
  };
  const manifestDigest = new Uint8Array(await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(stable(canonicalManifest))
  ));

  return Object.freeze({
    format: "NIUMI-FAMILY-PORTABLE-BACKUP-ROTATION-MANIFEST-V1",
    mode: "provided",
    entries: Object.freeze(entries),
    count: entries.length,
    fingerprint: hex(manifestDigest),
    userSupplied: true,
    allProvidedBackupsAuthenticated: true,
    backupPayloadsReencrypted: false,
    requiresBackupPayloadReencryptionBeforeFullRotation: true,
    requiresHistoricalCopiesDisclosure: true,
    writesNothing: true,
    activatesNothing: true
  });
}

export const FAMILY_VAULT_PORTABLE_BACKUP_ROTATION_MANIFEST = Object.freeze({
  version: 1,
  acceptsOnlyUserProvidedBackups: true,
  authenticatesEveryProvidedBackup: true,
  emptyListRequiresExplicitConfirmation: true,
  writesNothing: true,
  activatesNothing: true
});
