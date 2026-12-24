/**
 * Authenticated reconstruction of the remote Family Vault epoch history.
 *
 * Firestore head/manifests are untrusted transport data. This module verifies
 * canonical fingerprints and HMACs locally, then walks the predecessor chain
 * to the authenticated genesis. It does not enable sync or publish data.
 */
import {
  verifyFamilyVaultEpochManifest,
  familyVaultEpochManifestFingerprint
} from "./family-vault-epoch-crypto.mjs";

const HEX_256 = /^[0-9a-f]{64}$/;
const MAX_MANIFEST_VARIANTS = 129;
const DEFAULT_MAX_EPOCHS = 4096;

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
function assertHead(head, manifest, fingerprint, expectedVaultId) {
  if (!head || typeof head !== "object" || head.application !== "NIUMI-FAMILY-EPOCH-HEAD" ||
      head.version !== 1 || head.vaultId !== expectedVaultId ||
      !HEX_256.test(head.epochId || "") || !HEX_256.test(head.manifestFingerprint || "") ||
      head.manifestFingerprint !== fingerprint || head.epochId !== manifest.epochId ||
      head.epochSequence !== manifest.epochSequence ||
      head.previousEpochId !== manifest.previousEpochId ||
      head.vaultId !== manifest.vaultId || head.updatedAt !== manifest.createdAt) {
    throw new Error("El head remoto no coincide con el manifiesto autenticado; historia bloqueada.");
  }
}
function coreFields(manifest) {
  const { profileIds: _profiles, authenticator: _authenticator, authenticated: _authenticated, ...core } = manifest;
  return core;
}
function isSubset(a, b) {
  return a.every(value => b.includes(value));
}

async function readEpochGroup(remote, epochId, epochKeyMaterial, expectedVaultId) {
  let cursor = null;
  const seenCursors = new Set();
  const docs = [];
  do {
    const page = await remote.readEpochManifestsByEpochId(epochId, cursor, 100);
    if (!page || !Array.isArray(page.documents) ||
        !(page.nextCursor === null || typeof page.nextCursor === "string")) {
      throw new Error("La página de manifiestos remotos tiene formato inválido.");
    }
    for (const item of page.documents) {
      if (!item || !HEX_256.test(item.fingerprint || "") ||
          !item.manifest || item.manifest.epochId !== epochId) {
        throw new Error("La historia remota contiene un manifiesto malformado o de otra época.");
      }
      if (docs.some(existing => existing.fingerprint === item.fingerprint)) {
        throw new Error("La historia remota repite un manifiesto; paginación inconsistente.");
      }
      docs.push(item);
      if (docs.length > MAX_MANIFEST_VARIANTS) {
        throw new Error("La época contiene demasiadas versiones de crecimiento de perfiles.");
      }
    }
    cursor = page.nextCursor;
    if (cursor !== null) {
      if (seenCursors.has(cursor)) throw new Error("El cursor de historia remota entró en un ciclo.");
      seenCursors.add(cursor);
    }
  } while (cursor !== null);

  if (!docs.length) throw new Error("Falta un manifiesto predecesor remoto; historia incompleta.");
  const verified = [];
  for (const item of docs) {
    const fingerprint = await familyVaultEpochManifestFingerprint(item.manifest);
    if (fingerprint !== item.fingerprint) {
      throw new Error("La huella de un manifiesto histórico no coincide; historia bloqueada.");
    }
    const manifest = await verifyFamilyVaultEpochManifest(item.manifest, {
      epochKeyMaterial, expectedVaultId
    });
    if (manifest.epochId !== epochId) throw new Error("La identidad del manifiesto histórico no coincide.");
    verified.push({ fingerprint, manifest });
  }
  const core = stable(coreFields(verified[0].manifest));
  if (verified.some(item => stable(coreFields(item.manifest)) !== core)) {
    throw new Error("Las versiones de una época discrepan en sus campos inmutables.");
  }
  for (let i = 0; i < verified.length; i++) {
    for (let j = i + 1; j < verified.length; j++) {
      const a = verified[i].manifest.profileIds;
      const b = verified[j].manifest.profileIds;
      if (!isSubset(a, b) && !isSubset(b, a)) {
        throw new Error("Las versiones de membresía de una época no forman una cadena; posible bifurcación.");
      }
    }
  }
  verified.sort((a, b) => b.manifest.profileIds.length - a.manifest.profileIds.length);
  if (verified.length > 1 && verified[0].manifest.profileIds.length === verified[1].manifest.profileIds.length &&
      verified[0].fingerprint !== verified[1].fingerprint) {
    throw new Error("La época contiene dos manifiestos máximos distintos.");
  }
  return verified;
}

/**
 * @param {object} options
 * @param {object} options.remote Adapter exposing readEpochManifestsByEpochId().
 * @param {object} options.epochState Untrusted {head, manifest} from readEpochState().
 * @param {CryptoKey} options.epochKeyMaterial Non-extractable HKDF session capability.
 * @param {string} options.expectedVaultId Identity derived from the locally unlocked vault.
 * @param {number} [options.maxEpochs] Resource ceiling for chain traversal.
 */
export async function verifyFamilyVaultRemoteEpochHistory({
  remote, epochState, epochKeyMaterial, expectedVaultId,
  maxEpochs = DEFAULT_MAX_EPOCHS
}) {
  if (!remote || typeof remote.readEpochManifestsByEpochId !== "function" ||
      !epochState?.head || !epochState?.manifest || !epochKeyMaterial ||
      typeof expectedVaultId !== "string" || !expectedVaultId ||
      !Number.isSafeInteger(maxEpochs) || maxEpochs < 1 || maxEpochs > 100_000) {
    throw new Error("Faltan datos o capacidades para verificar la historia remota de épocas.");
  }
  const head = epochState.head;
  const currentFingerprint = await familyVaultEpochManifestFingerprint(epochState.manifest);
  if (currentFingerprint !== head.manifestFingerprint) {
    throw new Error("La huella del head no autentica el manifiesto remoto actual.");
  }
  const current = await verifyFamilyVaultEpochManifest(epochState.manifest, {
    epochKeyMaterial, expectedVaultId
  });
  assertHead(head, current, currentFingerprint, expectedVaultId);

  const history = [];
  const visited = new Set();
  let candidate = current;
  let currentGroupFingerprint = currentFingerprint;
  while (true) {
    if (history.length >= maxEpochs) {
      throw new Error("La cadena de épocas supera el límite de verificación configurado.");
    }
    if (visited.has(candidate.epochId)) throw new Error("La cadena remota contiene un ciclo de épocas.");
    visited.add(candidate.epochId);
    const group = await readEpochGroup(remote, candidate.epochId, epochKeyMaterial, expectedVaultId);
    const selected = group[0];
    if (candidate.epochId === current.epochId &&
        !group.some(item => item.fingerprint === currentGroupFingerprint)) {
      throw new Error("El head actual no aparece en el historial inmutable de manifiestos.");
    }
    if (candidate.epochId === current.epochId && selected.fingerprint !== currentGroupFingerprint) {
      throw new Error("El head no apunta a la versión máxima de membresía de su época.");
    }
    if (selected.manifest.epochSequence !== candidate.epochSequence) {
      throw new Error("La secuencia de una época histórica no coincide con su enlace.");
    }
    history.push(selected.manifest);
    if (candidate.epochSequence === 1) {
      if (candidate.previousEpochId !== null) throw new Error("La génesis remota no puede tener predecesor.");
      break;
    }
    if (!HEX_256.test(candidate.previousEpochId || "")) {
      throw new Error("La época histórica no declara un predecesor válido.");
    }
    const previousGroup = await readEpochGroup(
      remote, candidate.previousEpochId, epochKeyMaterial, expectedVaultId
    );
    const previous = previousGroup[0].manifest;
    if (previous.epochSequence !== candidate.epochSequence - 1) {
      throw new Error("La secuencia histórica contiene un salto o una degradación.");
    }
    candidate = previous;
  }
  return Object.freeze({
    verified: true,
    vaultId: expectedVaultId,
    currentEpochId: current.epochId,
    currentEpochSequence: current.epochSequence,
    history: Object.freeze(history)
  });
}

export const FAMILY_VAULT_REMOTE_EPOCH_HISTORY = Object.freeze({
  version: 1,
  maxManifestVariantsPerEpoch: MAX_MANIFEST_VARIANTS,
  defaultMaxEpochs: DEFAULT_MAX_EPOCHS,
  networkEnabled: false
});
