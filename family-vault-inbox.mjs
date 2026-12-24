/**
 * NIÚMI encrypted family-vault inbox persistence contract.
 *
 * Remote packets remain opaque here. The adapter must atomically insert
 * idempotent inbox rows and persist the page cursor in one local transaction.
 * This module does not decrypt, apply domain mutations, or perform network I/O.
 */
import { validateFamilyVaultRemoteEnvelope } from "./family-vault-remote-transport.mjs";

const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_PAGE = 100;

function assertProfileId(value) {
  if (typeof value !== "string" || !PROFILE_ID.test(value)) {
    throw new Error("Identificador de perfil inválido.");
  }
}
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
function assertAdapter(adapter) {
  if (typeof adapter?.acceptInboxAndCursor !== "function" ||
      typeof adapter?.getInboxCursor !== "function" ||
      typeof adapter?.listInbox !== "function") {
    throw new TypeError("El adaptador de inbox debe implementar acceptInboxAndCursor(), getInboxCursor() y listInbox().");
  }
}

/**
 * Accepts one already-fetched remote page.
 * acceptInboxAndCursor MUST atomically:
 * - insert unseen rows into an inbox separate from the outbound queue;
 * - treat identical operation IDs/content as idempotent;
 * - reject an existing operation ID with different content;
 * - persist nextCursor in the same transaction as inbox insertion.
 */
export async function acceptFamilyVaultInboxPage({ profileId, documents, nextCursor, expectedCursor, adapter, activeEpoch = null }) {
  assertProfileId(profileId);
  assertAdapter(adapter);
  const epochId = activeEpoch?.manifest?.epochId ?? null;
  const epochSequence = activeEpoch?.manifest?.epochSequence ?? null;
  if (activeEpoch && (!/^[0-9a-f]{64}$/.test(epochId || "") ||
      !Number.isSafeInteger(epochSequence) || epochSequence < 1 ||
      !activeEpoch.manifest.profileIds?.includes(profileId))) {
    throw new Error("La época activa no incluye una secuencia válida para este perfil; inbox bloqueado.");
  }
  if (!Array.isArray(documents) || documents.length > MAX_PAGE) {
    throw new Error("La página remota excede el límite permitido.");
  }
  if (nextCursor !== null && nextCursor !== undefined &&
      (typeof nextCursor !== "string" || nextCursor.length > 2048)) {
    throw new Error("Cursor remoto inválido.");
  }

  const rows = [];
  const seen = new Map();
  for (const document of documents) {
    const row = await validateFamilyVaultRemoteEnvelope(
      document?.documentId, document?.data, profileId,
      { epochId, epochSequence }
    );
    const serialized = stable(row);
    if (seen.has(row.opId) && seen.get(row.opId) !== serialized) {
      throw new Error("La página contiene identidades de operación duplicadas con contenido diferente.");
    }
    if (!seen.has(row.opId)) {
      seen.set(row.opId, serialized);
      rows.push(row);
    }
  }

  if (expectedCursor !== null && expectedCursor !== undefined &&
      (typeof expectedCursor !== "string" || expectedCursor.length > 2048)) {
    throw new Error("Cursor esperado inválido.");
  }
  if (expectedCursor === undefined) {
    throw new Error("La página remota requiere el cursor desde el que fue solicitada.");
  }
  const cursor = nextCursor ?? expectedCursor ?? null;
  await adapter.acceptInboxAndCursor(profileId, rows, cursor, expectedCursor ?? null);
  return Object.freeze({
    profileId,
    accepted: rows.length,
    nextCursor: cursor
  });
}

/** Lists opaque inbox packets for a later authenticated/apply stage. */
export async function listFamilyVaultInbox({ profileId, adapter, limit = 50 }) {
  assertProfileId(profileId);
  assertAdapter(adapter);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) {
    throw new RangeError("El límite del inbox debe estar entre 1 y 100.");
  }
  const rows = await adapter.listInbox(profileId, limit);
  if (!Array.isArray(rows) || rows.length > limit ||
      rows.some(row => row?.profileId !== profileId || row?.kind !== "family-outbox-v1" ||
        row?.familyEncrypted !== true || !row?.packet)) {
    throw new Error("El adaptador devolvió un inbox inválido o de otro perfil.");
  }
  return rows;
}

export const FAMILY_VAULT_INBOX = Object.freeze({
  version: 1,
  storage: "separate-encrypted-inbox",
  packetHandling: "opaque",
  cursorCommit: "atomic-with-inbox",
  duplicateHandling: "idempotent-or-fail-on-mismatch",
  domainApplyIncluded: false,
  indexedDbAdapterIncluded: false
});
