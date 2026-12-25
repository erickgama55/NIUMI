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
const keyContext = profileId => `family-profile-key/v${VERSION}/${profileId}`;
const dataContext = (profileId, store, recordId) =>
  `family-profile-data/v${VERSION}/${profileId}/${store}/${encodeURIComponent(recordId)}`;

/**
 * Generates a unique non-extractable key for one profile and wraps its raw
 * material inside the already-unlocked family vault. Persist only descriptor.
 */
export async function createFamilyProfileDataKey(profileId, familyVaultKey) {
  assertProfileId(profileId);
  if (!familyVaultKey) throw new TypeError("La bóveda familiar debe estar desbloqueada.");
  const raw = crypto.getRandomValues(new Uint8Array(32));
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

/** Unlocks one profile key using the already-unlocked family vault key. */
export async function unlockFamilyProfileDataKey(profileId, descriptor, familyVaultKey) {
  assertProfileId(profileId);
  if (!familyVaultKey) throw new TypeError("La bóveda familiar debe estar desbloqueada.");
  if (!descriptor || descriptor.version !== VERSION || descriptor.profileId !== profileId ||
      descriptor.cipher !== CIPHER || !descriptor.wrappedKey) {
    throw new Error("El descriptor de clave no corresponde a este perfil.");
  }
  const encoded = await decryptVaultValue(familyVaultKey, descriptor.wrappedKey, keyContext(profileId));
  const raw = base64ToBytes(encoded);
  try {
    return await importProfileKey(raw);
  } finally {
    raw.fill(0);
  }
}

/** Re-wraps an existing profile DEK under a newly rotated family DEK.
 * The profile DEK itself is unchanged; only its master-key envelope changes.
 * The caller must commit every descriptor and encrypted row atomically with
 * the new family vault descriptor before replacing the in-memory keyring.
 */
export async function rewrapFamilyProfileDataKeyDescriptor(profileId,descriptor,oldFamilyVaultKey,newFamilyVaultKey) {
  assertProfileId(profileId);
  if(!oldFamilyVaultKey||!newFamilyVaultKey||!descriptor||descriptor.profileId!==profileId||
     descriptor.version!==VERSION||descriptor.cipher!==CIPHER||!descriptor.wrappedKey) {
    throw new Error("No se puede rotar un descriptor de perfil incompatible.");
  }
  const encoded=await decryptVaultValue(oldFamilyVaultKey,descriptor.wrappedKey,keyContext(profileId));
  const raw=base64ToBytes(encoded);
  try {
    const wrappedKey=await encryptVaultValue(newFamilyVaultKey,bytesToBase64(raw),keyContext(profileId));
    return {...descriptor,wrappedKey,rewrappedAt:new Date().toISOString()};
  } finally { raw.fill(0); }
}


/**
 * Creates a genuinely new profile DEK after authenticating the current
 * descriptor with the unlocked family key. Unlike rewrap, this deliberately
 * does not preserve the old profile key. Callers must re-encrypt every
 * profile-owned envelope and atomically replace descriptor plus data before
 * making the returned key active.
 */
export async function rotateFamilyProfileDataKey(profileId, descriptor, familyVaultKey) {
  assertProfileId(profileId);
  if (!familyVaultKey) throw new TypeError("La bóveda familiar debe estar desbloqueada.");
  // Authenticate the old descriptor first; malformed or foreign descriptors
  // must never be silently replaced by a fresh key.
  await unlockFamilyProfileDataKey(profileId, descriptor, familyVaultKey);
  const created = await createFamilyProfileDataKey(profileId, familyVaultKey);
  if (created.descriptor.wrappedKey.ciphertext === descriptor.wrappedKey?.ciphertext &&
      created.descriptor.wrappedKey.iv === descriptor.wrappedKey?.iv) {
    throw new Error("No se generó una clave de perfil nueva.");
  }
  return created;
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
      descriptor.version !== VERSION || descriptor.cipher !== CIPHER || !descriptor.wrappedKey) {
    throw new Error("No se puede exportar una clave de perfil incompatible.");
  }
  const encoded = await decryptVaultValue(familyVaultKey, descriptor.wrappedKey, keyContext(profileId));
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
