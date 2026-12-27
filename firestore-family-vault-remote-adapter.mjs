import { verifyFamilyVaultEpochChain } from "./family-vault-epoch-manifest.mjs";

/**
 * Firestore transport adapter for NIÚMI Family Vault.
 *
 * Requires Firebase modular SDK functions to be injected by the application.
 * Stores only opaque AES-GCM envelopes under the authenticated user's UID and
 * one profile namespace. Operations are immutable; retries compare exact data.
 */
const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const DOCUMENT_ID = /^op_[0-9a-f]{64}$/;
const OPERATION_ID = /^outbox:[0-9a-f]{64}$/;
const MAX_BATCH = 100;
const MAX_DOCUMENT_BYTES = 700_000;

function assertProfileId(value) {
  if (typeof value !== "string" || !PROFILE_ID.test(value)) throw new Error("Identificador de perfil inválido.");
}
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
function assertDocument(documentId, data, profileId) {
  assertProfileId(profileId);
  if (typeof documentId !== "string" || !DOCUMENT_ID.test(documentId) ||
      !data || typeof data !== "object" || Array.isArray(data) ||
      data.application !== "NIUMI-FAMILY-SYNC" || data.schemaVersion !== 1 ||
      data.profileId !== profileId || !Number.isSafeInteger(data.epoch) || data.epoch < 1 || data.familyEncrypted !== true ||
      !OPERATION_ID.test(data.operationId || "") ||
      data.packet?.application !== "NIUMI-FAMILY-DATA" ||
      data.packet?.version !== 1 || data.packet?.profileId !== profileId ||
      data.packet?.store !== "outbox" || data.packet?.recordId !== data.operationId ||
      data.packet?.envelope?.application !== "NIUMI-VAULT-DATA" ||
      data.packet?.envelope?.version !== 1 ||
      data.packet?.envelope?.cipher !== "AES-256-GCM" ||
      typeof data.packet?.envelope?.iv !== "string" ||
      typeof data.packet?.envelope?.data !== "string" ||
      typeof data.createdAt !== "string" || !Number.isFinite(Date.parse(data.createdAt)) ||
      new Date(data.createdAt).toISOString() !== data.createdAt) {
    throw new Error("El documento no cumple el protocolo E2EE de NIÚMI.");
  }
  const bytes = new TextEncoder().encode(JSON.stringify(data)).byteLength;
  if (bytes > MAX_DOCUMENT_BYTES) throw new Error("El documento cifrado excede el límite permitido.");
}
function assertSdk(sdk) {
  const methods = ["collection", "doc", "getDoc", "runTransaction",
    "query", "where", "orderBy", "startAfter", "limit", "getDocs", "documentId"];
  for (const name of methods) if (typeof sdk?.[name] !== "function") {
    throw new TypeError(`Falta la función Firestore ${name}().`);
  }
}
function encodeCursor(createdAt, documentId) {
  return JSON.stringify({ version: 1, createdAt, documentId });
}
function decodeCursor(cursor) {
  if (cursor === null || cursor === undefined) return null;
  if (typeof cursor !== "string" || cursor.length > 2048) throw new Error("Cursor de sincronización inválido.");
  let value;
  try { value = JSON.parse(cursor); } catch { throw new Error("Cursor de sincronización ilegible."); }
  if (value?.version !== 1 || typeof value.createdAt !== "string" ||
      !Number.isFinite(Date.parse(value.createdAt)) ||
      typeof value.documentId !== "string" || !DOCUMENT_ID.test(value.documentId)) {
    throw new Error("Cursor de sincronización incompatible.");
  }
  return value;
}

/**
 * sdk: Firebase modular Firestore functions.
 * db: initialized Firestore instance.
 * uid: authenticated Firebase UID. Firestore rules independently enforce
 * active verified membership and owner-only access.
 */
export function createFirestoreFamilyVaultRemoteAdapter({ db, uid, ownerUid = uid, sdk }) {
  if (!db) throw new TypeError("Falta la instancia Firestore.");
  if (typeof uid !== "string" || !uid.trim()) throw new TypeError("Falta el UID autenticado.");
  if (typeof ownerUid !== "string" || !ownerUid.trim()) throw new TypeError("Falta el UID propietario del namespace.");
  assertSdk(sdk);
  // uid is always the Firebase-authenticated principal. ownerUid selects the
  // data namespace, allowing an explicitly granted recipient to use the
  // owner's immutable operation log without impersonating the owner.
  const operations = profileId => {
    assertProfileId(profileId);
    return sdk.collection(db, "users", ownerUid, "familyVaultProfiles", profileId, "operations");
  };

  return Object.freeze({
    /** Reads and cryptographically verifies the complete immutable epoch chain. */
    async readEpochAnchor(profileId) {
      assertProfileId(profileId);
      const profilePath = ["users", ownerUid, "familyVaultProfiles", profileId];
      const anchorRef = sdk.doc(sdk.collection(db, ...profilePath, "epochAnchor"), "current");
      const anchorSnapshot = await sdk.getDoc(anchorRef);
      if (!anchorSnapshot.exists()) throw new Error("No existe un ancla de época autenticada para este perfil.");
      const anchor = anchorSnapshot.data();
      const anchorKeys = ["epoch", "status", "manifestHash", "prevManifestHash", "updatedAt"];
      if (!anchor || Object.keys(anchor).sort().join("|") !== anchorKeys.sort().join("|") ||
          !Number.isSafeInteger(anchor.epoch) || anchor.epoch < 1 || anchor.status !== "active" ||
          typeof anchor.manifestHash !== "string" || !/^[0-9a-f]{64}$/.test(anchor.manifestHash) ||
          typeof anchor.prevManifestHash !== "string" ||
          (anchor.epoch === 1 ? anchor.prevManifestHash !== "genesis" : !/^[0-9a-f]{64}$/.test(anchor.prevManifestHash)) ||
          typeof anchor.updatedAt !== "string" || !Number.isFinite(Date.parse(anchor.updatedAt)) ||
          new Date(anchor.updatedAt).toISOString() !== anchor.updatedAt) {
        throw new Error("El ancla de época está incompleta, inactiva o no es válida.");
      }
      const manifestCollection = sdk.collection(db, ...profilePath, "epochManifests");
      const manifestSnapshot = await sdk.getDocs(sdk.query(manifestCollection, sdk.orderBy("epoch", "asc")));
      const manifests = manifestSnapshot.docs.map(item => {
        const manifest = item.data();
        if (!manifest || String(manifest.epoch) !== item.id) {
          throw new Error("El identificador del manifiesto no coincide con su época.");
        }
        return manifest;
      });
      await verifyFamilyVaultEpochChain(manifests, anchor);
      return Object.freeze({ epoch: anchor.epoch, status: anchor.status,
        manifestHash: anchor.manifestHash, prevManifestHash: anchor.prevManifestHash });
    },

    async createIfAbsent(profileId, documentId, data) {
      assertDocument(documentId, data, profileId);
      const ref = sdk.doc(operations(profileId), documentId);
      return sdk.runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        if (snapshot.exists()) return snapshot.data();
        transaction.set(ref, data);
        return data;
      });
    },

    async listPage(profileId, cursor = null, pageLimit = 50, expectedEpoch) {
      if (!Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > MAX_BATCH) {
        throw new RangeError("El tamaño de página debe estar entre 1 y 100.");
      }
      if (!Number.isSafeInteger(expectedEpoch) || expectedEpoch < 1) {
        throw new Error("La lectura remota requiere la época autenticada vigente.");
      }
      const decoded = decodeCursor(cursor);
      const base = operations(profileId);
      const constraints = [
        sdk.where("epoch", "==", expectedEpoch),
        sdk.orderBy("createdAt", "asc"),
        sdk.orderBy(sdk.documentId(), "asc")
      ];
      if (decoded) constraints.push(sdk.startAfter
        ? sdk.startAfter(decoded.createdAt, decoded.documentId)
        : (() => { throw new Error("El SDK Firestore no proporciona startAfter()."); })());
      constraints.push(sdk.limit(pageLimit));
      const snapshot = await sdk.getDocs(sdk.query(base, ...constraints));
      const documents = snapshot.docs.map(item => {
        const data = item.data();
        assertDocument(item.id, data, profileId);
        return Object.freeze({ documentId: item.id, data });
      });
      const last = documents.at(-1);
      // Advance to the last returned document even for a short final page.
      // Returning null here would make the sync engine retain the previous
      // cursor and re-download this same partial page on every later pass.
      const nextCursor = last
        ? encodeCursor(last.data.createdAt, last.documentId)
        : null;
      return Object.freeze({ documents, nextCursor });
    }
  });
}

export const FIRESTORE_FAMILY_VAULT_REMOTE = Object.freeze({
  version: 1,
  path: "users/{uid}/familyVaultProfiles/{profileId}/operations/{documentId}",
  writes: "immutable-create-if-absent",
  pagination: "createdAt-and-documentId",
  maxBatch: MAX_BATCH,
  maxDocumentBytes: MAX_DOCUMENT_BYTES,
  storesPlaintext: false,
  membershipEnforcedByFirestoreRules: true
});
