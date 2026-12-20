/**
 * NIÚMI encrypted family-vault sync coordinator.
 *
 * This is a transport orchestration contract, not a Firebase SDK adapter.
 * Firestore implementations MUST provide create-if-absent semantics for
 * immutable operation documents and stable cursor pagination. No plaintext
 * operation fields are inspected here.
 */
import {
  createFamilyVaultRemoteEnvelope,
  validateFamilyVaultRemoteEnvelope
} from "./family-vault-remote-transport.mjs";

const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_BATCH = 100;

function assertProfileId(value) {
  if (typeof value !== "string" || !PROFILE_ID.test(value)) {
    throw new Error("Identificador de perfil inválido.");
  }
}
function assertLimit(value) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_BATCH) {
    throw new RangeError("El tamaño del lote debe estar entre 1 y 100.");
  }
}
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
function assertLocal(local) {
  for (const method of ["listPending", "markUploaded", "acceptRemote", "getCursor", "setCursor"]) {
    if (typeof local?.[method] !== "function") throw new TypeError(`Falta local.${method}().`);
  }
}
function assertRemote(remote) {
  for (const method of ["createIfAbsent", "listPage"]) {
    if (typeof remote?.[method] !== "function") throw new TypeError(`Falta remote.${method}().`);
  }
}

/**
 * Performs one bounded sync pass:
 * 1. Pushes local opaque packets with immutable create-if-absent semantics.
 * 2. Acknowledges local rows only after the remote confirms identical content.
 * 3. Pulls one stable page into a separate encrypted inbox.
 * 4. Advances the cursor only after every page item is durably accepted locally.
 *
 * Adapter contracts:
 * - remote.createIfAbsent(profileId, documentId, data) resolves to the stored
 *   document data. Existing documents must be returned, never overwritten.
 * - remote.listPage(profileId, cursor, limit) returns
 *   {documents:[{documentId,data}], nextCursor}.
 * - local.acceptRemote(row) must be idempotent and persist to an inbox that is
 *   NOT the outbound queue.
 */
export async function syncFamilyVaultOnce({ profileId, local, remote, limit = 50 }) {
  assertProfileId(profileId);
  assertLimit(limit);
  assertLocal(local);
  assertRemote(remote);

  const pending = await local.listPending(profileId, limit);
  if (!Array.isArray(pending) || pending.length > limit) {
    throw new Error("La cola local devolvió un lote inválido.");
  }

  let uploaded = 0;
  for (const row of pending) {
    if (row?.profileId !== profileId) throw new Error("La cola contiene una operación de otro perfil.");
    const envelope = await createFamilyVaultRemoteEnvelope(row);
    const stored = await remote.createIfAbsent(profileId, envelope.documentId, envelope.data);
    if (!stored || stable(stored) !== stable(envelope.data)) {
      throw new Error("El documento remoto existente no coincide; se detuvo la sincronización para evitar sobrescritura.");
    }
    await local.markUploaded(profileId, row.opId, envelope.documentId);
    uploaded++;
  }

  const cursor = await local.getCursor(profileId);
  const page = await remote.listPage(profileId, cursor ?? null, limit);
  if (!page || !Array.isArray(page.documents) || page.documents.length > limit ||
      (page.nextCursor !== null && page.nextCursor !== undefined &&
       (typeof page.nextCursor !== "string" || page.nextCursor.length > 2048))) {
    throw new Error("La página remota o su cursor no son válidos.");
  }

  let downloaded = 0;
  for (const document of page.documents) {
    const row = await validateFamilyVaultRemoteEnvelope(
      document?.documentId, document?.data, profileId
    );
    await local.acceptRemote(row);
    downloaded++;
  }

  if (page.nextCursor !== undefined && page.nextCursor !== cursor) {
    await local.setCursor(profileId, page.nextCursor);
  }

  return Object.freeze({
    profileId,
    uploaded,
    downloaded,
    nextCursor: page.nextCursor ?? cursor ?? null
  });
}

export const FAMILY_VAULT_SYNC_ENGINE = Object.freeze({
  version: 1,
  maxBatch: MAX_BATCH,
  transport: "opaque-encrypted-outbox",
  remoteWrites: "immutable-create-if-absent",
  cursorAdvancesAfterLocalDurability: true,
  networkAdapterIncluded: false,
  appIntegrationEnabled: false
});
