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
      data.application !== "NIUMI-FAMILY-SYNC" ||
      ![1, 2].includes(data.schemaVersion) ||
      data.profileId !== profileId || data.familyEncrypted !== true ||
      (data.schemaVersion === 2 && (!Number.isSafeInteger(data.epoch) || data.epoch < 1 ||
        data.epochSequence !== data.epoch || typeof data.epochId !== "string" ||
        !/^[0-9a-f]{64}$/.test(data.epochId))) ||
      (data.schemaVersion === 1 && ("epoch" in data || "epochSequence" in data || "epochId" in data)) ||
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
  const methods = ["collection", "doc", "runTransaction",
    "query", "where", "orderBy", "startAfter", "limit", "getDocs", "documentId"];
  for (const name of methods) if (typeof sdk?.[name] !== "function") {
    throw new TypeError(`Falta la función Firestore ${name}().`);
  }
}
function encodeCursor(createdAt, documentId, activeEpoch = null) {
  return JSON.stringify(activeEpoch
    ? { version: 2, epochId: activeEpoch.epochId, epochSequence: activeEpoch.epochSequence, createdAt, documentId }
    : { version: 1, createdAt, documentId });
}
function decodeCursor(cursor, activeEpoch = null) {
  if (cursor === null || cursor === undefined) return null;
  if (typeof cursor !== "string" || cursor.length > 2048) throw new Error("Cursor de sincronización inválido.");
  let value;
  try { value = JSON.parse(cursor); } catch { throw new Error("Cursor de sincronización ilegible."); }
  const validBase = typeof value?.createdAt === "string" &&
    Number.isFinite(Date.parse(value.createdAt)) &&
    typeof value.documentId === "string" && DOCUMENT_ID.test(value.documentId);
  if (!validBase) throw new Error("Cursor de sincronización incompatible.");
  if (activeEpoch) {
    if (value.version !== 2 || value.epochId !== activeEpoch.epochId ||
        value.epochSequence !== activeEpoch.epochSequence) {
      throw new Error("El cursor remoto pertenece a otra época; se rechazó para evitar mezclar generaciones.");
    }
  } else if (value.version !== 1) {
    throw new Error("El cursor remoto de época no puede reutilizarse sin una época activa.");
  }
  return value;
}

/**
 * sdk: Firebase modular Firestore functions.
 * db: initialized Firestore instance.
 * uid: authenticated Firebase UID. Firestore rules independently enforce
 * active verified membership and owner-only access.
 */
export function createFirestoreFamilyVaultRemoteAdapter({ db, uid, sdk }) {
  if (!db) throw new TypeError("Falta la instancia Firestore.");
  if (typeof uid !== "string" || !uid.trim()) throw new TypeError("Falta el UID autenticado.");
  assertSdk(sdk);
  const operations = profileId => {
    assertProfileId(profileId);
    return sdk.collection(db, "users", uid, "familyVaultProfiles", profileId, "operations");
  };

  return Object.freeze({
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

    async listPage(profileId, cursor = null, pageLimit = 50, activeEpoch = null) {
      if (!Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > MAX_BATCH) {
        throw new RangeError("El tamaño de página debe estar entre 1 y 100.");
      }
      if (activeEpoch && (typeof activeEpoch.epochId !== "string" ||
          !/^[0-9a-f]{64}$/.test(activeEpoch.epochId) ||
          !Number.isSafeInteger(activeEpoch.epochSequence) || activeEpoch.epochSequence < 1)) {
        throw new Error("La época activa para consultar Firestore no es válida.");
      }
      const decoded = decodeCursor(cursor, activeEpoch);
      const base = operations(profileId);
      const constraints = activeEpoch
        ? [
            sdk.where("schemaVersion", "==", 2),
            sdk.where("epochId", "==", activeEpoch.epochId),
            sdk.where("epochSequence", "==", activeEpoch.epochSequence),
            sdk.orderBy("createdAt", "asc"),
            sdk.orderBy(sdk.documentId(), "asc")
          ]
        : [
            sdk.where("schemaVersion", "==", 1),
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
        ? encodeCursor(last.data.createdAt, last.documentId, activeEpoch)
        : null;
      return Object.freeze({ documents, nextCursor });
    }
  });
}

export const FIRESTORE_FAMILY_VAULT_REMOTE = Object.freeze({
  version: 1,
  path: "users/{uid}/familyVaultProfiles/{profileId}/operations/{documentId}",
  writes: "immutable-create-if-absent",
  pagination: "epoch-filtered-createdAt-and-documentId",
  maxBatch: MAX_BATCH,
  maxDocumentBytes: MAX_DOCUMENT_BYTES,
  storesPlaintext: false,
  membershipEnforcedByFirestoreRules: true
});
