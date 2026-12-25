/**
 * Applies authenticated Family Vault inbox operations to the active profile.
 *
 * Each operation is committed independently with its inbox terminal status
 * and causal frontier in one IndexedDB transaction. The runtime derives the
 * final applied/ignored/conflict decision from the persisted causal frontier;
 * this module never uses wall-clock timestamps to resolve concurrent writes.
 */
const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_BATCH = 100;

function assertRuntime(runtime) {
  if (!runtime || runtime.state !== "ready" ||
      typeof runtime.activeProfileId !== "string" ||
      !PROFILE_ID.test(runtime.activeProfileId) ||
      typeof runtime.getInboxAdapter !== "function" ||
      typeof runtime.authenticateInboxRows !== "function") {
    throw new Error("Desbloquea un perfil válido de la bóveda familiar antes de aplicar el inbox.");
  }
}

function mutationFor(operation, profileId) {
  const expectedKind = operation.entity === "record" ? "records" : "preferences";
  if (operation.action === "upsert") {
    return {
      puts: [{ kind: expectedKind, item: operation.payload }],
      deletes: []
    };
  }
  const id = operation.entity === "record"
    ? profileId + "::" + encodeURIComponent(operation.id)
    : operation.id;
  return { puts: [], deletes: [{ kind: expectedKind, id }] };
}

/**
 * Authenticates the pending inbox batch, then applies each operation through
 * the runtime's atomic apply-and-ack boundary. A failure stops the pass; rows
 * not yet committed remain pending and can safely be retried.
 */
export async function applyFamilyVaultInbox({ runtime, limit = 50 } = {}) {
  assertRuntime(runtime);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) {
    throw new RangeError("El tamaño del lote del inbox debe estar entre 1 y 100.");
  }

  const profileId = runtime.activeProfileId;
  const adapter = runtime.getInboxAdapter();
  if (typeof adapter.listPendingInbox !== "function") {
    throw new Error("El adaptador no permite recuperar operaciones pendientes sin omitirlas por paginación.");
  }
  const pending = await adapter.listPendingInbox(profileId, limit);
  if (!Array.isArray(pending) || pending.length > limit ||
      pending.some(row => row?.status && row.status !== "pending")) {
    throw new Error("El inbox devolvió un lote pendiente inválido.");
  }
  if (!pending.length) {
    return Object.freeze({ profileId, authenticated: 0, applied: 0, ignored: 0,
      conflicts: 0, alreadyProcessed: 0, processed: 0 });
  }

  // Authenticate the entire pending batch before the first domain write.
  const authenticated = await runtime.authenticateInboxRows(pending);
  if (runtime.state !== "ready" || runtime.activeProfileId !== profileId) {
    throw new Error("El perfil activo cambió durante la autenticación del inbox.");
  }
  if (!Array.isArray(authenticated) || authenticated.length !== pending.length) {
    throw new Error("La autenticación del inbox no devolvió el lote completo.");
  }
  const pendingIds = new Set(pending.map(row => row?.opId));
  const authenticatedIds = new Set();
  for (const item of authenticated) {
    if (!item || typeof item.inboxOpId !== "string" ||
        !pendingIds.has(item.inboxOpId) || authenticatedIds.has(item.inboxOpId)) {
      throw new Error("La autenticación devolvió una identidad ajena o duplicada al lote pendiente.");
    }
    authenticatedIds.add(item.inboxOpId);
  }

  const counts = { applied: 0, ignored: 0, conflict: 0 };
  for (const item of authenticated) {
    if (runtime.state !== "ready" || runtime.activeProfileId !== profileId) {
      throw new Error("El perfil activo cambió durante la aplicación del inbox.");
    }
    if (!item || typeof item.inboxOpId !== "string" || !item.operation ||
        item.operation.profileId !== profileId) {
      throw new Error("La autenticación devolvió una operación de otro perfil o inválida.");
    }
    const mutation = mutationFor(item.operation, profileId);
    // The atomic runtime transaction recalculates the causal outcome. Passing
    // "applied" only proposes the authenticated mutation; stale and concurrent
    // branches are stored as ignored/conflict without writing domain data.
    const result = await adapter.commitInboxMutation(profileId, {
      ...mutation, opId: item.inboxOpId, status: "applied"
    });
    const status = result?.status;
    if (!Object.hasOwn(counts, status)) {
      throw new Error("El runtime no confirmó un estado terminal válido para el inbox.");
    }
    counts[status]++;
  }

  return Object.freeze({
    profileId,
    authenticated: authenticated.length,
    applied: counts.applied,
    ignored: counts.ignored,
    conflicts: counts.conflict,
    alreadyProcessed: 0,
    processed: counts.applied + counts.ignored + counts.conflict
  });
}

export const FAMILY_VAULT_INBOX_APPLY = Object.freeze({
  version: 1,
  authenticatesBeforeApplying: true,
  atomicDomainAndInboxCommit: true,
  causalDecisionOwnedByRuntime: true,
  concurrentWrites: "explicit-conflict",
  wallClockTieBreak: false
});
