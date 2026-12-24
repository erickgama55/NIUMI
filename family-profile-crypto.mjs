/**
 * NIÚMI family profile data keys · cryptographic primitives (not yet wired
 * into the active repository).
 *
 * Each profile receives an independent random AES-256-GCM data key. That key
 * is wrapped by the already-unlocked family vault key, never by a six-digit
 * PIN. PINs remain an application access gate only: a PIN-derived wrapping
 * key would permit offline brute-force of the six-digit space.
 *
 * The vault administrator can unwrap all profile keys by design. A profile
 * key is not a security boundary against an administrator who controls the
 * primary vault. The active repository must not enable profile switching
 * until every record, preference, outbox, backup and Fito context path uses
 * these per-profile keys and has passed migration and isolation tests.
 */
import { encryptVaultValue, decryptVaultValue } from "./vault-crypto.mjs";

const VERSION = 1;
const CIPHER = "AES-256-GCM";
const encoder = new TextEncoder();
const allowedStores = new Set(["records", "preferences", "outbox", "fito"]);

function subtle() {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto seguro no está disponible.");
  return globalThis.crypto.subtle;
}
function assertProfileId(profileId) {
  if (typeof profileId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(profileId)) {
    throw new Error("Identificador de perfil inválido.");
  }
}
function assertStore(store) {
  if (!allowedStores.has(store)) throw new Error("Almacén de perfil no permitido.");
}
function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}
function base64ToBytes(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error("Clave de perfil dañada.");
  }
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("Longitud de clave de perfil inválida.");
  return bytes;
}
async function importProfileKey(raw) {
  return subtle().importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const keyContext = (profileId, descriptor) => descriptor?.version === 2
  ? `family-profile-key/v2/${profileId}/${descriptor.keyGenerationId}`
  : `family-profile-key/v${VERSION}/${profileId}`;
const dataContext = (profileId, store, recordId) =>
  `family-profile-data/v${VERSION}/${profileId}/${store}/${encodeURIComponent(recordId)}`;

/**
 * Generates a unique non-extractable key for one profile and wraps its raw
 * material inside the already-unlocked family vault. Persist only descriptor.
 */
export async function createFamilyProfileDataKey(profileId, familyVaultKey, { keyGenerationId = null } = {}) {
  assertProfileId(profileId);
  if (!familyVaultKey) throw new TypeError("La bóveda familiar debe estar desbloqueada.");
  if (keyGenerationId !== null && !/^[0-9a-f]{64}$/.test(keyGenerationId)) {
    throw new Error("Identidad de generación de claves de perfil inválida.");
  }
  const descriptor = keyGenerationId === null
    ? { version: VERSION, profileId, cipher: CIPHER }
    : { version: 2, profileId, cipher: CIPHER, keyGenerationId };
  const raw = crypto.getRandomValues(new Uint8Array(32));
  try {
    const key = await importProfileKey(raw);
    const wrappedKey = await encryptVaultValue(familyVaultKey, bytesToBase64(raw), keyContext(profileId, descriptor));
    return {
      key,
      descriptor: { ...descriptor, wrappedKey, createdAt: new Date().toISOString() }
    };
  } finally {
    raw.fill(0);
  }
}

/** Unlocks one profile key using the already-unlocked family vault key. */
export async function unlockFamilyProfileDataKey(profileId, descriptor, familyVaultKey) {
  assertProfileId(profileId);
  if (!familyVaultKey) throw new TypeError("La bóveda familiar debe estar desbloqueada.");
  if (!descriptor || ![VERSION, 2].includes(descriptor.version) || descriptor.profileId !== profileId ||
      descriptor.cipher !== CIPHER || !descriptor.wrappedKey ||
      (descriptor.version === 2 && !/^[0-9a-f]{64}$/.test(descriptor.keyGenerationId || ""))) {
    throw new Error("El descriptor de clave no corresponde a este perfil.");
  }
  const encoded = await decryptVaultValue(familyVaultKey, descriptor.wrappedKey, keyContext(profileId, descriptor));
  const raw = base64ToBytes(encoded);
  try {
    return await importProfileKey(raw);
  } finally {
    raw.fill(0);
  }
}

/** Encrypts a profile-owned payload with that profile's independent key. */
export async function encryptFamilyProfileValue(profileId, store, recordId, value, profileKey) {
  assertProfileId(profileId);
  assertStore(store);
  if (typeof recordId !== "string" || !recordId.trim() || recordId.length > 512) {
    throw new Error("Identificador de registro inválido.");
  }
  if (!profileKey) throw new TypeError("El perfil no está desbloqueado.");
  return {
    application: "NIUMI-FAMILY-DATA",
    version: VERSION,
    profileId,
    store,
    recordId,
    envelope: await encryptVaultValue(profileKey, value, dataContext(profileId, store, recordId))
  };
}

/** Authenticates profile/store/record binding before decrypting any payload. */
export async function decryptFamilyProfileValue(profileId, store, recordId, packet, profileKey) {
  assertProfileId(profileId);
  assertStore(store);
  if (!profileKey) throw new TypeError("El perfil no está desbloqueado.");
  if (!packet || packet.application !== "NIUMI-FAMILY-DATA" || packet.version !== VERSION ||
      packet.profileId !== profileId || packet.store !== store || packet.recordId !== recordId ||
      !packet.envelope) {
    throw new Error("El registro cifrado no pertenece a este perfil o almacén.");
  }
  return decryptVaultValue(profileKey, packet.envelope, dataContext(profileId, store, recordId));
}

export const FAMILY_PROFILE_CRYPTO_INFO = Object.freeze({
  version: VERSION,
  cipher: CIPHER,
  keyBits: 256,
  profileStores: Object.freeze([...allowedStores]),
  pinIsEncryptionKey: false,
  requiresUnlockedFamilyVault: true,
  administratorCanRecover: true
});


/**
 * Export key material only for inclusion inside an already encrypted portable
 * family-backup payload. Callers must never persist or log this value.
 */
export async function exportFamilyProfileDataKeyMaterial(profileId, descriptor, familyVaultKey) {
  assertProfileId(profileId);
  if (!familyVaultKey || !descriptor || descriptor.profileId !== profileId ||
      ![VERSION, 2].includes(descriptor.version) || descriptor.cipher !== CIPHER || !descriptor.wrappedKey ||
      (descriptor.version === 2 && !/^[0-9a-f]{64}$/.test(descriptor.keyGenerationId || ""))) {
    throw new Error("No se puede exportar una clave de perfil incompatible.");
  }
  const encoded = await decryptVaultValue(familyVaultKey, descriptor.wrappedKey, keyContext(profileId, descriptor));
  const raw = base64ToBytes(encoded);
  try {
    return bytesToBase64(raw);
  } finally {
    raw.fill(0);
  }
}

/**
 * Re-wraps backup key material under the destination installation's family
 * vault key. The raw key is never returned or persisted by this helper.
 */
export async function importFamilyProfileDataKeyMaterial(profileId, encodedRaw, familyVaultKey) {
  assertProfileId(profileId);
  if (!familyVaultKey) throw new TypeError("La bóveda familiar de destino debe estar desbloqueada.");
  const raw = base64ToBytes(encodedRaw);
  try {
    const key = await importProfileKey(raw);
    const wrappedKey = await encryptVaultValue(familyVaultKey, bytesToBase64(raw), keyContext(profileId));
    return {
      key,
      descriptor: {
        version: VERSION,
        profileId,
        cipher: CIPHER,
        wrappedKey,
        createdAt: new Date().toISOString()
      }
    };
  } finally {
    raw.fill(0);
  }
}


/**
 * Prepares fresh, generation-bound profile keys for an entire authorized
 * family. Every old descriptor is first authenticated with the old family
 * key; every new descriptor is wrapped under the new family key. This is
 * preparation only: callers must re-encrypt and verify all profile data
 * before persisting descriptors or activating the new vault generation.
 */
export async function createFamilyProfileKeyRotationPlan({
  profileIds, currentDescriptors, previousFamilyVaultKey, nextFamilyVaultKey,
  keyGenerationId
} = {}) {
  if (!Array.isArray(profileIds) || !profileIds.length ||
      !previousFamilyVaultKey || !nextFamilyVaultKey ||
      !currentDescriptors || typeof currentDescriptors !== "object" ||
      !/^[0-9a-f]{64}$/.test(keyGenerationId || "")) {
    throw new TypeError("Faltan datos válidos para preparar la rotación de claves de perfil.");
  }
  const ids = [...profileIds];
  if (ids.some(id => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) ||
      new Set(ids).size !== ids.length) {
    throw new Error("La lista de perfiles autorizados es inválida o contiene duplicados.");
  }
  const descriptorIds = Object.keys(currentDescriptors).sort();
  const expectedIds = [...ids].sort();
  if (descriptorIds.length !== expectedIds.length ||
      descriptorIds.some((id, index) => id !== expectedIds[index])) {
    throw new Error("Los descriptores no coinciden exactamente con los perfiles autorizados.");
  }
  const descriptors = {};
  const keys = {};
  for (const profileId of expectedIds) {
    const previousDescriptor = currentDescriptors[profileId];
    const previousKey = await unlockFamilyProfileDataKey(
      profileId, previousDescriptor, previousFamilyVaultKey
    );
    if (!previousKey) throw new Error("No se pudo autenticar una clave de perfil anterior.");
    const next = await createFamilyProfileDataKey(profileId, nextFamilyVaultKey, { keyGenerationId });
    descriptors[profileId] = next.descriptor;
    keys[profileId] = next.key;
  }
  return Object.freeze({
    version: 1,
    keyGenerationId,
    profileIds: Object.freeze(expectedIds),
    descriptors: Object.freeze(descriptors),
    keys: Object.freeze(keys),
    requiresFullDataReencryption: true,
    activatesNothing: true
  });
}
