/**
 * Canonical, cryptographically verifiable Family Vault epoch manifests.
 *
 * This module is intentionally pure with respect to Firestore: it validates
 * manifest integrity and chain continuity but does not publish epochs or
 * activate synchronization.
 */
const GENESIS_HASH = "genesis";
const HASH = /^[0-9a-f]{64}$/;
const ISO_DATE = value => typeof value === "string" &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

function assertManifestBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      body.version !== 1 ||
      !Number.isSafeInteger(body.epoch) || body.epoch < 1 ||
      !Number.isSafeInteger(body.prevEpoch) || body.prevEpoch !== body.epoch - 1 ||
      typeof body.prevManifestHash !== "string" ||
      (body.epoch === 1 ? body.prevManifestHash !== GENESIS_HASH : !HASH.test(body.prevManifestHash)) ||
      !Number.isSafeInteger(body.keyVersion) || body.keyVersion < 1 ||
      !ISO_DATE(body.createdAt)) {
    throw new Error("El cuerpo del manifiesto de época no cumple el esquema canónico.");
  }
}

function canonicalBody(body) {
  // Fixed field order is part of the protocol. Do not serialize arbitrary
  // object keys or accept unknown fields into the hash preimage.
  return JSON.stringify({
    version: body.version,
    epoch: body.epoch,
    prevEpoch: body.prevEpoch,
    prevManifestHash: body.prevManifestHash,
    keyVersion: body.keyVersion,
    createdAt: body.createdAt
  });
}

async function sha256Hex(value) {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto SHA-256 no está disponible.");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function createFamilyVaultEpochManifest(fields) {
  const body = { version: 1, ...fields };
  assertManifestBody(body);
  return Object.freeze({ ...body, manifestHash: await sha256Hex(canonicalBody(body)) });
}

export async function verifyFamilyVaultEpochManifest(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) ||
      Object.keys(manifest).sort().join("|") !==
        ["version", "epoch", "prevEpoch", "prevManifestHash", "keyVersion", "createdAt", "manifestHash"].sort().join("|")) {
    throw new Error("El manifiesto contiene campos ausentes o no permitidos.");
  }
  const { manifestHash, ...body } = manifest;
  assertManifestBody(body);
  if (typeof manifestHash !== "string" || !HASH.test(manifestHash) ||
      await sha256Hex(canonicalBody(body)) !== manifestHash) {
    throw new Error("El hash criptográfico del manifiesto no coincide.");
  }
  return true;
}

export async function verifyFamilyVaultEpochChain(manifests, anchor) {
  if (!Array.isArray(manifests) || !manifests.length || manifests.length > 10000) {
    throw new Error("La cadena de manifiestos está vacía o excede el límite.");
  }
  const ordered = [...manifests].sort((a, b) => a.epoch - b.epoch);
  let previousHash = GENESIS_HASH;
  for (let index = 0; index < ordered.length; index++) {
    const manifest = ordered[index];
    await verifyFamilyVaultEpochManifest(manifest);
    const expectedEpoch = index + 1;
    if (manifest.epoch !== expectedEpoch || manifest.prevEpoch !== expectedEpoch - 1 ||
        manifest.prevManifestHash !== previousHash) {
      throw new Error("La cadena de manifiestos tiene un salto o enlace anterior inválido.");
    }
    previousHash = manifest.manifestHash;
  }
  if (!anchor || anchor.status !== "active" ||
      anchor.epoch !== ordered.length ||
      anchor.manifestHash !== previousHash ||
      anchor.prevManifestHash !== ordered.at(-1).prevManifestHash) {
    throw new Error("El ancla no coincide con el último manifiesto verificado.");
  }
  return Object.freeze({ verifiedEpochs: ordered.length, manifestHash: previousHash });
}

export const FAMILY_VAULT_EPOCH_MANIFEST = Object.freeze({
  version: 1,
  hash: "SHA-256",
  canonicalEncoding: "fixed-field-order-json-utf8",
  chain: "contiguous-genesis-linked",
  remotePublicationEnabled: false
});
