/**
 * Recipient-bound profile-key envelope for Family Vault onboarding.
 *
 * This module does not publish keys or authorize grants. Callers must obtain
 * the recipient public key from an authenticated, UID-bound Firestore record
 * and must enforce the matching profile grant in Firestore rules.
 * The recipient private CryptoKey is non-extractable and should be persisted
 * only in that recipient's local IndexedDB. Never upload it.
 */
const VERSION = 1;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function subtle() {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto seguro no está disponible.");
  return globalThis.crypto.subtle;
}
function assertContext(context) {
  if (!context || typeof context !== "object") throw new TypeError("Falta el contexto del sobre.");
  for (const key of ["ownerUid", "recipientUid", "profileId"]) {
    if (typeof context[key] !== "string" || !context[key].trim() || context[key].length > 128) {
      throw new Error("Identidad de sobre inválida.");
    }
  }
  if (!Number.isSafeInteger(context.epoch) || context.epoch < 1 ||
      !Number.isSafeInteger(context.keyVersion) || context.keyVersion < 1) {
    throw new Error("Época o versión de clave inválida.");
  }
}
function contextMatches(actual, expected) {
  if (!actual || typeof actual !== "object") return false;
  const fields = ["version", "ownerUid", "recipientUid", "profileId", "epoch", "keyVersion"];
  const keys = Object.keys(actual);
  return keys.length === fields.length && fields.every(key => actual[key] === (key === "version" ? VERSION : expected[key]));
}
function contextBytes(context) {
  assertContext(context);
  return encoder.encode(JSON.stringify({
    version: VERSION, ownerUid: context.ownerUid, recipientUid: context.recipientUid,
    profileId: context.profileId, epoch: context.epoch, keyVersion: context.keyVersion
  }));
}
function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(value, expectedLength) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error("Material de clave inválido.");
  }
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (expectedLength && bytes.length !== expectedLength) throw new Error("Longitud de clave inválida.");
  return bytes;
}
async function deriveWrappingKey(sharedSecret, salt, context) {
  const material = await subtle().importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({
    name: "HKDF", hash: "SHA-256", salt, info: contextBytes(context)
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Generate once per recipient/device; persist privateKey locally, never remotely. */
export async function createFamilyRecipientKeyPair() {
  const pair = await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  return {
    privateKey: pair.privateKey,
    publicKey: await subtle().exportKey("jwk", pair.publicKey),
    algorithm: "ECDH-P256",
    version: VERSION
  };
}

/** Wraps exactly 32 bytes of profile DEK material to one recipient identity. */
export async function createFamilyProfileKeyEnvelope({ rawProfileKey, recipientPublicKey, context }) {
  const aad = contextBytes(context);
  const raw = fromBase64(rawProfileKey, 32);
  if (!recipientPublicKey || recipientPublicKey.kty !== "EC" ||
      recipientPublicKey.crv !== "P-256" || recipientPublicKey.d) {
    raw.fill(0);
    throw new Error("La clave pública del destinatario no es válida.");
  }
  let shared;
  try {
    const recipient = await subtle().importKey("jwk", recipientPublicKey,
      { name: "ECDH", namedCurve: "P-256" }, false, []);
    const ephemeral = await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: recipient }, ephemeral.privateKey, 256));
    const salt = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrappingKey = await deriveWrappingKey(shared, salt, context);
    const ciphertext = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
      wrappingKey, raw);
    return {
      application: "NIUMI-FAMILY-PROFILE-KEY", version: VERSION,
      algorithm: "ECDH-P256/HKDF-SHA256/AES-256-GCM",
      context: JSON.parse(decoder.decode(aad)),
      ephemeralPublicKey: await subtle().exportKey("jwk", ephemeral.publicKey),
      salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext))
    };
  } finally {
    raw.fill(0);
    shared?.fill(0);
  }
}

/** Opens a recipient envelope only when every identity/version field matches. */
export async function openFamilyProfileKeyEnvelope({ envelope, recipientPrivateKey, expectedContext }) {
  const aad = contextBytes(expectedContext);
  if (!envelope || envelope.application !== "NIUMI-FAMILY-PROFILE-KEY" ||
      envelope.version !== VERSION || envelope.algorithm !== "ECDH-P256/HKDF-SHA256/AES-256-GCM" ||
      !contextMatches(envelope.context, expectedContext) ||
      !recipientPrivateKey || recipientPrivateKey.algorithm?.name !== "ECDH") {
    throw new Error("El sobre no corresponde a esta cuenta, perfil o época.");
  }
  const ephemeral = await subtle().importKey("jwk", envelope.ephemeralPublicKey,
    { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await subtle().deriveBits(
    { name: "ECDH", public: ephemeral }, recipientPrivateKey, 256));
  try {
    const salt = fromBase64(envelope.salt, 32);
    const iv = fromBase64(envelope.iv, 12);
    const ciphertext = fromBase64(envelope.ciphertext);
    const wrappingKey = await deriveWrappingKey(shared, salt, expectedContext);
    const raw = new Uint8Array(await subtle().decrypt(
      { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }, wrappingKey, ciphertext));
    if (raw.length !== 32) {
      raw.fill(0);
      throw new Error("La clave de perfil recibida tiene una longitud inválida.");
    }
    try { return toBase64(raw); } finally { raw.fill(0); }
  } finally {
    shared.fill(0);
  }
}

export const FAMILY_PROFILE_KEY_ENVELOPE_INFO = Object.freeze({
  version: VERSION, algorithm: "ECDH-P256/HKDF-SHA256/AES-256-GCM",
  recipientPrivateKeyExtractable: false, rawProfileKeyUploaded: false,
  authorizationRequiredSeparately: true
});
