/**
 * NIÚMI Family Vault epoch manifest primitives (protocol v1).
 *
 * This module is intentionally standalone: it does not alter the existing
 * vault descriptor or enable network sync. The caller must supply the raw
 * 32-byte root DEK only while it is already available in the vault creation /
 * unlock flow, derive the manifest MAC key, and zeroize the raw bytes.
 */
const VERSION = 1;
const APPLICATION = "NIUMI-FAMILY-EPOCH";
const ALGORITHM = "HKDF-SHA256-HMAC-SHA256";
const encoder = new TextEncoder();
const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const HEX_256 = /^[0-9a-f]{64}$/;

function subtle() {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto seguro no está disponible.");
  return globalThis.crypto.subtle;
}
function assertRootSecret(secret) {
  if (!(secret instanceof Uint8Array) || secret.byteLength !== 32) {
    throw new TypeError("La clave raíz debe contener exactamente 32 bytes.");
  }
}
function bytesToHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
function hexToBytes(value) {
  if (typeof value !== "string" || !HEX_256.test(value)) throw new Error("Identificador criptográfico inválido.");
  return Uint8Array.from(value.match(/.{2}/g), pair => Number.parseInt(pair, 16));
}
function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function base64ToBytes(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new Error("Autenticador de época inválido.");
  const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0));
  if (bytes.byteLength !== 32) throw new Error("Longitud de autenticador inválida.");
  return bytes;
}
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
function validateFields(fields) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw new Error("Manifiesto de época inválido.");
  const expected = ["application","version","algorithm","vaultId","epochId","epochSequence",
    "previousEpochId","restoreFingerprint","profileIds","createdAt"];
  if (Object.keys(fields).sort().join("|") !== expected.sort().join("|")) throw new Error("El manifiesto contiene campos ausentes o no permitidos.");
  if (fields.application !== APPLICATION || fields.version !== VERSION || fields.algorithm !== ALGORITHM) {
    throw new Error("Versión o algoritmo de manifiesto no compatible.");
  }
  if (typeof fields.vaultId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(fields.vaultId)) throw new Error("Identidad de bóveda inválida.");
  hexToBytes(fields.epochId);
  if (!Number.isSafeInteger(fields.epochSequence) || fields.epochSequence < 1) throw new Error("Secuencia de época inválida.");
  if (fields.previousEpochId !== null) hexToBytes(fields.previousEpochId);
  hexToBytes(fields.restoreFingerprint);
  if (!Array.isArray(fields.profileIds) || fields.profileIds.length < 1 || fields.profileIds.length > 129) {
    throw new Error("Lista de perfiles inválida.");
  }
  const sorted = [...fields.profileIds].sort();
  if (sorted.some((id, index) => typeof id !== "string" || !PROFILE_ID.test(id) || id !== fields.profileIds[index]) ||
      new Set(sorted).size !== sorted.length) throw new Error("Los perfiles deben ser únicos y estar ordenados.");
  if (!sorted.includes("owner")) throw new Error("El manifiesto debe incluir el perfil principal.");
  if (typeof fields.createdAt !== "string" || !Number.isFinite(Date.parse(fields.createdAt)) ||
      new Date(fields.createdAt).toISOString() !== fields.createdAt) throw new Error("Fecha del manifiesto inválida.");
}
export async function deriveFamilyVaultEpochAuthenticationKey(rootSecret, epochId) {
  assertRootSecret(rootSecret);
  const material = await subtle().importKey("raw", rootSecret, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({
    name: "HKDF",
    hash: "SHA-256",
    salt: hexToBytes(epochId),
    info: encoder.encode("NIUMI:FAMILY-VAULT:EPOCH-MANIFEST:V1")
  }, material, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]);
}

/** Create a MAC-authenticated epoch manifest. Raw key material is never returned. */
export async function createFamilyVaultEpochManifest({
  rootSecret, vaultId, epochSequence, previousEpochId = null,
  restoreFingerprint, profileIds, createdAt = new Date().toISOString()
}) {
  assertRootSecret(rootSecret);
  const epochId = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const fields = {
    application: APPLICATION,
    version: VERSION,
    algorithm: ALGORITHM,
    vaultId,
    epochId,
    epochSequence,
    previousEpochId,
    restoreFingerprint,
    profileIds: [...profileIds].sort(),
    createdAt
  };
  validateFields(fields);
  const key = await deriveFamilyVaultEpochAuthenticationKey(rootSecret, epochId);
  const signature = await subtle().sign("HMAC", key, encoder.encode(canonical(fields)));
  return Object.freeze({ ...fields, authenticator: bytesToBase64(new Uint8Array(signature)) });
}

/** Verify the manifest MAC and optional expected lineage before trusting its fields. */
export async function verifyFamilyVaultEpochManifest(manifest, {
  rootSecret, expectedVaultId, expectedPreviousEpochId, minimumSequence = 1
}) {
  assertRootSecret(rootSecret);
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) ||
      !Object.prototype.hasOwnProperty.call(manifest, "authenticator")) {
    throw new Error("Manifiesto de época o autenticador ausente.");
  }
  const { authenticator, ...fields } = manifest;
  validateFields(fields);
  if (expectedVaultId !== undefined && fields.vaultId !== expectedVaultId) throw new Error("La época pertenece a otra bóveda.");
  if (expectedPreviousEpochId !== undefined && fields.previousEpochId !== expectedPreviousEpochId) {
    throw new Error("La cadena de épocas no coincide con el predecesor esperado.");
  }
  if (!Number.isSafeInteger(minimumSequence) || fields.epochSequence < minimumSequence) {
    throw new Error("La época representa una degradación de secuencia.");
  }
  const key = await deriveFamilyVaultEpochAuthenticationKey(rootSecret, fields.epochId);
  const valid = await subtle().verify("HMAC", key, base64ToBytes(authenticator), encoder.encode(canonical(fields)));
  if (!valid) throw new Error("La autenticación criptográfica del manifiesto falló.");
  return Object.freeze({ ...fields, authenticated: true });
}

export const FAMILY_VAULT_EPOCH_PROTOCOL = Object.freeze({
  application: APPLICATION,
  version: VERSION,
  algorithm: ALGORITHM,
  rootSecretBytes: 32,
  epochIdBytes: 32,
  mac: "HMAC-SHA-256",
  kdf: "HKDF-SHA-256",
  networkEnabled: false
});
