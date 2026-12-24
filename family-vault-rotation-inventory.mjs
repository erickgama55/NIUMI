/**
 * Read-only inventory gate for a complete Family Vault key-generation rotation.
 *
 * This module does not decrypt, re-encrypt, persist, or activate anything.
 * It makes omitted stores impossible to overlook before a future migrator is
 * allowed to stage a rotation.
 */
const REQUIRED_DOMAINS = Object.freeze([
  "records",
  "preferences",
  "outbox",
  "inbox",
  "inboxCursors",
  "vectorClocks",
  "backups",
  "fito"
]);

const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

function assertProfiles(profiles) {
  if (!Array.isArray(profiles) || profiles.length < 1) {
    throw new Error("La rotación requiere al menos un perfil.");
  }
  const ids = new Set();
  for (const profile of profiles) {
    if (!profile || typeof profile.id !== "string" ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(profile.id) || ids.has(profile.id)) {
      throw new Error("La lista de perfiles contiene identificadores inválidos o duplicados.");
    }
    ids.add(profile.id);
  }
  return [...ids].sort();
}

function assertRows(rows, domain) {
  if (!Array.isArray(rows)) throw new Error(`Falta el inventario completo de ${domain}.`);
  const ids = new Set();
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`Fila inválida en ${domain}.`);
    }
    const id = row.id ?? row.opId ?? row.key;
    if (typeof id !== "string" || !id || ids.has(id)) {
      throw new Error(`Identidad ausente o duplicada en ${domain}.`);
    }
    ids.add(id);
    if (row.profileId !== undefined &&
        (typeof row.profileId !== "string" || !row.profileId)) {
      throw new Error(`Perfil inválido en ${domain}.`);
    }
  }
}

/**
 * Build a deterministic inventory manifest from a single consistent read
 * snapshot. The caller must obtain all domains from one read transaction (or
 * prove an equivalent snapshot boundary) before calling this function.
 */
export async function buildFamilyVaultRotationInventory({ profiles, snapshot } = {}) {
  const profileIds = assertProfiles(profiles);
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new TypeError("Se requiere una instantánea completa de Family Vault.");
  }
  const supplied = Object.keys(snapshot).sort();
  const expected = [...REQUIRED_DOMAINS].sort();
  if (stable(supplied) !== stable(expected)) {
    const missing = expected.filter(name => !Object.hasOwn(snapshot, name));
    const extra = supplied.filter(name => !expected.includes(name));
    throw new Error(`Inventario incompleto o inesperado. Faltan: ${missing.join(",") || "ninguno"}; sobran: ${extra.join(",") || "ninguno"}.`);
  }

  const counts = {};
  const domainDigests = {};
  for (const domain of REQUIRED_DOMAINS) {
    const rows = snapshot[domain];
    assertRows(rows, domain);
    counts[domain] = rows.length;
    const bytes = new TextEncoder().encode(stable(rows));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    domainDigests[domain] = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
  }

  const canonical = { version: 1, profileIds, counts, domainDigests };
  const bytes = new TextEncoder().encode(stable(canonical));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const fingerprint = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");

  return Object.freeze({
    format: "NIUMI-FAMILY-ROTATION-INVENTORY-V1",
    version: 1,
    profileIds: Object.freeze(profileIds),
    counts: Object.freeze(counts),
    domainDigests: Object.freeze(domainDigests),
    fingerprint,
    requiresFullDataReencryption: true,
    requiresConsistentSnapshot: true,
    writesNothing: true,
    activatesNothing: true
  });
}

export const FAMILY_VAULT_ROTATION_REQUIRED_DOMAINS = REQUIRED_DOMAINS;
