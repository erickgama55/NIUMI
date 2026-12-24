/**
 * Read-only Fito coverage projection for Family Vault rotation.
 *
 * Fito's local history and memory are owned by the encrypted records and
 * preferences stores. This projection authenticates those rows and exposes
 * only encrypted packets plus stable identities for the rotation inventory.
 * It never writes, calls the remote Worker, or duplicates data into staging.
 */
import { decryptFamilyProfileValue } from "./family-profile-crypto.mjs";

const MARKER = "__niumiFamilyEncryptedV1";
const physicalId = (profileId, logicalId) => `${profileId}::${encodeURIComponent(logicalId)}`;

function assertProfileId(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new Error("La proyección Fito encontró un perfil inválido.");
  }
}

/**
 * @param {{records: object[], preferences: object[], keyResolver: (profileId:string)=>CryptoKey}} input
 * @returns {Promise<ReadonlyArray<object>>}
 */
export async function buildFamilyVaultFitoRotationProjection({
  records, preferences, keyResolver
} = {}) {
  if (!Array.isArray(records) || !Array.isArray(preferences) ||
      typeof keyResolver !== "function") {
    throw new TypeError("La proyección Fito requiere registros, preferencias y resolvedor de claves.");
  }

  const projection = [];
  const seen = new Set();
  for (const row of records) {
    assertProfileId(row?.profileId);
    if (row.kind !== "family-encrypted-v1" || row.familyEncrypted !== true ||
        typeof row.logicalId !== "string" || row.id !== physicalId(row.profileId, row.logicalId) ||
        !row.data?.[MARKER]) {
      throw new Error("La proyección Fito no admite registros sin cifrado de perfil o mal asignados.");
    }
    const key = keyResolver(row.profileId);
    if (!key) throw new Error(`Falta la clave del perfil ${row.profileId} para verificar Fito.`);
    const value = await decryptFamilyProfileValue(
      row.profileId, "records", row.logicalId, row.data[MARKER], key
    );
    if (!value || value.id !== row.logicalId || value.profileId !== row.profileId) {
      throw new Error("Un registro de la proyección Fito no coincide con su identidad autenticada.");
    }
    if (value.kind === "fitoDiario") {
      const id = `record:${row.id}`;
      if (seen.has(id)) throw new Error("La proyección Fito contiene identidades duplicadas.");
      seen.add(id);
      projection.push(Object.freeze({
        id, profileId: row.profileId, sourceDomain: "records",
        logicalId: row.logicalId, packet: row.data[MARKER]
      }));
    }
  }

  for (const row of preferences) {
    const match = typeof row?.key === "string" &&
      row.key.match(/^profile:([A-Za-z0-9_-]{1,128}):fitoMemory$/);
    if (!match) continue;
    const profileId = match[1];
    assertProfileId(profileId);
    if (row.value?.[MARKER] !== true || !row.value.packet) {
      throw new Error("La memoria local de Fito no está cifrada por perfil.");
    }
    const key = keyResolver(profileId);
    if (!key) throw new Error(`Falta la clave del perfil ${profileId} para verificar la memoria de Fito.`);
    const value = await decryptFamilyProfileValue(profileId, "preferences", row.key, row.value.packet, key);
    if (typeof value !== "string") throw new Error("La memoria local de Fito tiene un contenido incompatible.");
    const id = `preference:${row.key}`;
    if (seen.has(id)) throw new Error("La proyección Fito contiene identidades duplicadas.");
    seen.add(id);
    projection.push(Object.freeze({
      id, profileId, sourceDomain: "preferences", key: row.key,
      packet: row.value.packet
    }));
  }

  projection.sort((a, b) => a.id.localeCompare(b.id));
  return Object.freeze(projection);
}

export const FAMILY_VAULT_FITO_ROTATION_PROJECTION = Object.freeze({
  sourceDomains: Object.freeze(["records", "preferences"]),
  localOnlyWhenVaultEnabled: true,
  writesNothing: true,
  activatesNothing: true
});
