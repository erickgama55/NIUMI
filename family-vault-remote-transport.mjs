/**
 * NIÚMI family-vault remote envelope protocol (codec only).
 *
 * This module prepares and validates opaque Firestore documents. It does not
 * perform network I/O, resolve conflicts, authorize members, or enable sync.
 * Callers must authenticate and enforce active membership in Firestore rules.
 */
const VERSION = 1;
const APPLICATION = "NIUMI-FAMILY-SYNC";
const MAX_DOCUMENT_BYTES = 700_000;
const encoder = new TextEncoder();

function assertProfileId(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new Error("Identificador de perfil inválido.");
  }
}
function assertOperationId(value) {
  if (typeof value !== "string" || !/^outbox:[0-9a-f]{64}$/.test(value)) {
    throw new Error("Identificador de operación remota inválido.");
  }
}
function assertPacket(packet, profileId, operationId) {
  if (!packet || packet.application !== "NIUMI-FAMILY-DATA" || packet.version !== 1 ||
      packet.profileId !== profileId || packet.store !== "outbox" ||
      packet.recordId !== operationId || !packet.envelope ||
      packet.envelope.application !== "NIUMI-VAULT-DATA" ||
      packet.envelope.version !== 1 || packet.envelope.cipher !== "AES-256-GCM" ||
      typeof packet.envelope.iv !== "string" || typeof packet.envelope.data !== "string") {
    throw new Error("El sobre no es un paquete cifrado de la operación y perfil indicados.");
  }
  if (packet.envelope.iv.length > 64 || packet.envelope.data.length > MAX_DOCUMENT_BYTES) {
    throw new Error("El paquete cifrado excede el tamaño permitido.");
  }
}
function assertCreatedAt(value) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== value) {
    throw new Error("Fecha de operación inválida.");
  }
}
function assertEpochId(value) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) {
    throw new Error("Identidad de época remota inválida.");
  }
}
async function digestDocumentId(profileId, operationId, epochId = null, epochSequence = null) {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto no está disponible.");
  const bytes = encoder.encode(epochId
    ? `NIUMI-FAMILY-SYNC:2:${epochSequence}:${epochId}:${profileId}:${operationId}`
    : `NIUMI-FAMILY-SYNC:${VERSION}:${profileId}:${operationId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `op_${Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("")}`;
}
function assertExactKeys(value, expected) {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    throw new Error("El documento remoto contiene campos no permitidos o incompletos.");
  }
}

/**
 * Converts one already encrypted local outbox row into a remote document.
 * The operation's action, logical record ID and payload remain encrypted.
 */
export async function createFamilyVaultRemoteEnvelope(outboxRow, { epochId = null, epochSequence = null } = {}) {
  const profileId = outboxRow?.profileId;
  const operationId = outboxRow?.opId;
  assertProfileId(profileId);
  assertOperationId(operationId);
  if (outboxRow.kind !== "family-outbox-v1" || outboxRow.familyEncrypted !== true) {
    throw new Error("Solo se pueden transportar operaciones familiares cifradas.");
  }
  assertPacket(outboxRow.packet, profileId, operationId);
  assertCreatedAt(outboxRow.createdAt);
  if (epochId !== null) {
    assertEpochId(epochId);
    if (!Number.isSafeInteger(epochSequence) || epochSequence < 1) {
      throw new Error("Secuencia numérica de época inválida.");
    }
    if (outboxRow.epochId !== epochId) {
      throw new Error("La operación local no pertenece a la época activa; no se subirá.");
    }
  } else if (epochSequence !== null || outboxRow.epochId !== undefined || outboxRow.epoch !== undefined) {
    // The numeric-only schema v1 used by the previous mainline cannot be
    // downgraded to the epoch-less legacy v1 envelope. Its generation identity
    // is missing, so keep it quarantined until an authenticated v2 reissue.
    throw new Error("Una operación con época numérica heredada no puede degradarse al transporte v1 sin identidad criptográfica.");
  }
  const documentId = await digestDocumentId(profileId, operationId, epochId, epochSequence);
  const data = Object.freeze(epochId ? {
    application: APPLICATION,
    schemaVersion: 2,
    profileId,
    operationId,
    epoch: epochSequence,
    epochSequence,
    epochId,
    familyEncrypted: true,
    packet: outboxRow.packet,
    createdAt: outboxRow.createdAt
  } : {
    application: APPLICATION,
    schemaVersion: VERSION,
    profileId,
    operationId,
    familyEncrypted: true,
    packet: outboxRow.packet,
    createdAt: outboxRow.createdAt
  });
  if (encoder.encode(JSON.stringify(data)).byteLength > MAX_DOCUMENT_BYTES) {
    throw new Error("El sobre remoto excede el límite conservador de tamaño.");
  }
  return Object.freeze({ documentId, data });
}

/** Validates a remote document before handing its packet to profile crypto. */
export async function validateFamilyVaultRemoteEnvelope(documentId, data, expectedProfileId, { epochId = null, epochSequence = null } = {}) {
  assertProfileId(expectedProfileId);
  if (typeof documentId !== "string" || !/^op_[0-9a-f]{64}$/.test(documentId) ||
      !data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Documento remoto inválido.");
  }
  if (epochId !== null) {
    assertEpochId(epochId);
    if (!Number.isSafeInteger(epochSequence) || epochSequence < 1) throw new Error("Secuencia numérica de época inválida.");
  } else if (data.schemaVersion === 2) {
    throw new Error("El documento remoto no pertenece al protocolo o época activa: requiere v2.");
  }
  assertExactKeys(data, epochId
    ? ["application", "schemaVersion", "profileId", "operationId", "epoch", "epochSequence", "epochId",
       "familyEncrypted", "packet", "createdAt"]
    : ["application", "schemaVersion", "profileId", "operationId",
       "familyEncrypted", "packet", "createdAt"]);
  if (data.application !== APPLICATION ||
      data.schemaVersion !== (epochId ? 2 : VERSION) ||
      data.profileId !== expectedProfileId || data.familyEncrypted !== true ||
      (epochId !== null && (data.epochId !== epochId || data.epoch !== epochSequence || data.epochSequence !== epochSequence))) {
    throw new Error("El documento remoto no pertenece al perfil, protocolo o época activa.");
  }
  assertOperationId(data.operationId);
  assertPacket(data.packet, expectedProfileId, data.operationId);
  assertCreatedAt(data.createdAt);
  if (encoder.encode(JSON.stringify(data)).byteLength > MAX_DOCUMENT_BYTES) {
    throw new Error("El documento remoto excede el límite conservador de tamaño.");
  }
  const expectedId = await digestDocumentId(expectedProfileId, data.operationId, epochId, epochSequence);
  if (documentId !== expectedId) throw new Error("La identidad del documento remoto no coincide.");
  return Object.freeze({
    profileId: expectedProfileId,
    opId: data.operationId,
    ...(epochId ? { epochId, epoch: epochSequence, epochSequence } : {}),
    kind: "family-outbox-v1",
    familyEncrypted: true,
    packet: data.packet,
    createdAt: data.createdAt
  });
}

export const FAMILY_VAULT_REMOTE_PROTOCOL = Object.freeze({
  application: APPLICATION,
  version: VERSION,
  cipher: "AES-256-GCM",
  maxDocumentBytes: MAX_DOCUMENT_BYTES,
  networkEnabled: false,
  firestoreRulesRequired: true,
  conflictResolutionIncluded: false,
  epochEnvelopeVersion: 2,
  epochSequenceAliasRequired: true,
  legacyV1QuarantinedWhenEpochActive: true
});
