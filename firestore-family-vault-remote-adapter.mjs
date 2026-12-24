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
const HEX_256 = /^[0-9a-f]{64}$/;
const MANIFEST_PATH = "familyVaultEpochManifests";
const HEAD_PATH = "familyVaultEpochHead";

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
async function assertEpochManifest(manifest, fingerprint) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) ||
      manifest.application !== "NIUMI-FAMILY-EPOCH" || manifest.version !== 1 ||
      manifest.algorithm !== "HKDF-SHA256-HMAC-SHA256" ||
      typeof manifest.vaultId !== "string" || !/^vault-[0-9a-f]{32}$/.test(manifest.vaultId) ||
      !HEX_256.test(manifest.epochId || "") ||
      !Number.isSafeInteger(manifest.epochSequence) || manifest.epochSequence < 1 ||
      !(manifest.previousEpochId === null || HEX_256.test(manifest.previousEpochId || "")) ||
      !HEX_256.test(manifest.restoreFingerprint || "") ||
      !Array.isArray(manifest.profileIds) || manifest.profileIds.length < 1 ||
      manifest.profileIds.length > 129 || !manifest.profileIds.includes("owner") ||
      new Set(manifest.profileIds).size !== manifest.profileIds.length ||
      manifest.profileIds.some(id => typeof id !== "string" || !PROFILE_ID.test(id)) ||
      typeof manifest.createdAt !== "string" || !Number.isFinite(Date.parse(manifest.createdAt)) ||
      new Date(manifest.createdAt).toISOString() !== manifest.createdAt ||
      typeof manifest.authenticator !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(manifest.authenticator) ||
      !HEX_256.test(fingerprint || "")) {
    throw new Error("Manifiesto remoto de época inválido.");
  }
  const canonicalBytes = new TextEncoder().encode(stable(manifest));
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", canonicalBytes));
  const actualFingerprint = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  if (actualFingerprint !== fingerprint) throw new Error("La huella SHA-256 remota no corresponde al manifiesto canónico.");
}
function assertEpochTransition(current, next) {
  if (!current) {
    if (next.epochSequence !== 1 || next.previousEpochId !== null) throw new Error("La época génesis debe iniciar en secuencia 1.");
    return "genesis";
  }
  if (next.vaultId !== current.vaultId) throw new Error("La transición remota no puede cambiar la identidad de bóveda.");
  if (next.epochId === current.epochId) {
    const before = [...current.profileIds].sort(), after = [...next.profileIds].sort();
    if (next.epochSequence !== current.epochSequence || next.previousEpochId !== current.previousEpochId ||
        next.restoreFingerprint !== current.restoreFingerprint || next.createdAt !== current.createdAt ||
        after.length <= before.length || before.some(id => !after.includes(id))) {
      throw new Error("El crecimiento remoto debe ampliar estrictamente los perfiles sin alterar la época.");
    }
    return "profile-growth";
  }
  if (next.previousEpochId !== current.epochId || next.epochSequence !== current.epochSequence + 1) {
    throw new Error("La transición remota debe avanzar exactamente una época desde el head actual.");
  }
  return "advance";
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
  const epochManifestRef = fingerprint => sdk.doc(
    sdk.collection(db, "users", uid, MANIFEST_PATH), fingerprint);
  const epochHeadRef = () => sdk.doc(
    sdk.collection(db, "users", uid, HEAD_PATH), "current");
  const operations = profileId => {
    assertProfileId(profileId);
    return sdk.collection(db, "users", uid, "familyVaultProfiles", profileId, "operations");
  };

  return Object.freeze({
    /**
     * Reads one untrusted remote head+manifest snapshot atomically. The caller
     * MUST verify the manifest MAC, fingerprint and predecessor chain locally;
     * Firestore rules only enforce shape and compare-and-swap transitions.
     */
    async readEpochState() {
      const headRef = epochHeadRef();
      return sdk.runTransaction(db, async transaction => {
        const headSnapshot = await transaction.get(headRef);
        if (!headSnapshot.exists()) return null;
        const head = headSnapshot.data();
        if (!HEX_256.test(head?.manifestFingerprint || "")) {
          throw new Error("El head remoto no contiene una huella de manifiesto válida.");
        }
        const manifestSnapshot = await transaction.get(epochManifestRef(head.manifestFingerprint));
        if (!manifestSnapshot.exists()) throw new Error("El head remoto apunta a un manifiesto inexistente; sincronización bloqueada.");
        const manifest = manifestSnapshot.data();
        if (manifest.epochId !== head.epochId || manifest.epochSequence !== head.epochSequence ||
            manifest.previousEpochId !== head.previousEpochId || manifest.vaultId !== head.vaultId) {
          throw new Error("El head y el manifiesto remoto no coinciden; sincronización bloqueada.");
        }
        return Object.freeze({ head: Object.freeze(head), manifest: Object.freeze(manifest) });
      });
    },

    /**
     * Lists immutable manifests for one epoch identity. Profile-set growth
     * legitimately creates several manifests with the same epochId, so the
     * result is paginated rather than treated as a unique predecessor. Every
     * item is untrusted: callers must verify fingerprint, HMAC and chain.
     */
    async readEpochManifestsByEpochId(epochId, cursor = null, pageLimit = 100) {
      if (!HEX_256.test(epochId || "")) throw new Error("Identidad de época remota inválida.");
      if (!Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > MAX_BATCH) {
        throw new RangeError("El tamaño de página de manifiestos debe estar entre 1 y 100.");
      }
      let decoded = null;
      if (cursor !== null && cursor !== undefined) {
        try { decoded = JSON.parse(cursor); } catch { throw new Error("Cursor de manifiestos remoto ilegible."); }
        if (decoded?.version !== 1 || decoded.epochId !== epochId ||
            typeof decoded.createdAt !== "string" || !DOCUMENT_ID.test(decoded.documentId || "") &&
            !/^[0-9a-f]{64}$/.test(decoded.documentId || "")) {
          throw new Error("Cursor de manifiestos remoto incompatible con la época.");
        }
      }
      const collectionRef = sdk.collection(db, "users", uid, MANIFEST_PATH);
      const constraints = [sdk.where("epochId", "==", epochId),
        sdk.orderBy("createdAt", "asc"), sdk.orderBy(sdk.documentId(), "asc")];
      if (decoded) constraints.push(sdk.startAfter(decoded.createdAt, decoded.documentId));
      constraints.push(sdk.limit(pageLimit));
      const snapshot = await sdk.getDocs(sdk.query(collectionRef, ...constraints));
      const documents = snapshot.docs.map(item => Object.freeze({
        fingerprint: item.id, manifest: Object.freeze(item.data())
      }));
      const last = documents.at(-1);
      const nextCursor = documents.length === pageLimit && last
        ? JSON.stringify({ version: 1, epochId, createdAt: last.manifest.createdAt, documentId: last.fingerprint })
        : null;
      return Object.freeze({ documents, nextCursor });
    },

    /**
     * Publishes an immutable manifest and advances the single family head in
     * one Firestore transaction. This is transport only: the caller must pass
     * a locally authenticated manifest and independently verify any remote
     * state before attempting a transition. No production wiring is enabled.
     */
    async publishEpochState(manifest, fingerprint) {
      if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
        throw new Error("Manifiesto remoto de época inválido.");
      }
      const { authenticated: _authenticated, ...storedManifest } = manifest;
      await assertEpochManifest(storedManifest, fingerprint);
      const headRef = epochHeadRef();
      const manifestRef = epochManifestRef(fingerprint);
      return sdk.runTransaction(db, async transaction => {
        const [headSnapshot, manifestSnapshot] = await Promise.all([
          transaction.get(headRef), transaction.get(manifestRef)
        ]);
        const currentHead = headSnapshot.exists() ? headSnapshot.data() : null;
        const currentManifestSnapshot = currentHead
          ? await transaction.get(epochManifestRef(currentHead.manifestFingerprint)) : null;
        const currentManifest = currentManifestSnapshot?.exists() ? currentManifestSnapshot.data() : null;
        if (currentHead && !currentManifest) throw new Error("El head remoto actual no tiene manifiesto; transición bloqueada.");
        if (manifestSnapshot.exists()) {
          const existing = manifestSnapshot.data();
          if (stable(existing) !== stable(storedManifest)) throw new Error("La huella remota ya existe con otro manifiesto; posible colisión o manipulación.");
          if (currentHead?.manifestFingerprint === fingerprint && currentHead.epochId === storedManifest.epochId &&
              currentHead.epochSequence === storedManifest.epochSequence) return Object.freeze({ status: "already-published", fingerprint });
        }
        const transition = assertEpochTransition(currentManifest, storedManifest);
        if (!manifestSnapshot.exists()) transaction.set(manifestRef, storedManifest);
        transaction.set(headRef, {
          application: "NIUMI-FAMILY-EPOCH-HEAD", version: 1,
          vaultId: storedManifest.vaultId, epochId: storedManifest.epochId,
          epochSequence: storedManifest.epochSequence, previousEpochId: storedManifest.previousEpochId,
          manifestFingerprint: fingerprint, updatedAt: storedManifest.createdAt
        });
        return Object.freeze({ status: "published", transition, fingerprint });
      });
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
