/**
 * NIÚMI Family Vault conflict policy.
 *
 * Pure deterministic vector-clock comparison. This module does not perform
 * network I/O, decrypt payloads, authorize members, or write to Firestore.
 * Concurrent mutations are preserved as conflicts; they are never silently
 * resolved using device wall clocks.
 */
const MAX_CLOCK_DEVICES = 64;
const DEVICE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const OPERATION_ID = /^[A-Za-z0-9_-]{8,160}$/;
const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const ENTITY_ID = /^[A-Za-z0-9_-]{1,192}$/;

function assertClock(clock) {
  if (!clock || typeof clock !== "object" || Array.isArray(clock)) {
    throw new Error("El reloj vectorial es inválido.");
  }
  const entries = Object.entries(clock);
  if (entries.length > MAX_CLOCK_DEVICES) {
    throw new Error("El reloj vectorial excede el número de dispositivos permitido.");
  }
  for (const [deviceId, counter] of entries) {
    if (!DEVICE_ID.test(deviceId) || !Number.isSafeInteger(counter) || counter < 1) {
      throw new Error("El reloj vectorial contiene un dispositivo o contador inválido.");
    }
  }
}

function assertOperation(operation) {
  if (!operation || typeof operation !== "object" || Array.isArray(operation) ||
      !OPERATION_ID.test(operation.operationId || "") ||
      !PROFILE_ID.test(operation.profileId || "") ||
      !ENTITY_ID.test(operation.entityId || "") ||
      !DEVICE_ID.test(operation.deviceId || "") ||
      !["upsert", "delete"].includes(operation.action)) {
    throw new Error("La operación familiar no cumple el esquema de reconciliación.");
  }
  assertClock(operation.clock);
  if (operation.clock[operation.deviceId] === undefined) {
    throw new Error("El reloj vectorial debe incluir el dispositivo que creó la operación.");
  }
}

export function compareFamilyVaultVectorClocks(left, right) {
  assertClock(left);
  assertClock(right);
  let leftGreater = false;
  let rightGreater = false;
  const devices = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const device of devices) {
    const a = left[device] || 0;
    const b = right[device] || 0;
    if (a > b) leftGreater = true;
    if (b > a) rightGreater = true;
  }
  if (leftGreater && rightGreater) return "concurrent";
  if (leftGreater) return "after";
  if (rightGreater) return "before";
  return "equal";
}

/**
 * Creates the next local vector clock after observing any number of clocks.
 * Wall-clock timestamps are deliberately not part of causal ordering.
 */
export function nextFamilyVaultVectorClock(deviceId, ...observedClocks) {
  if (!DEVICE_ID.test(deviceId || "")) throw new Error("Identificador de dispositivo inválido.");
  const merged = {};
  for (const clock of observedClocks) {
    if (clock === undefined || clock === null) continue;
    assertClock(clock);
    for (const [id, count] of Object.entries(clock)) {
      merged[id] = Math.max(merged[id] || 0, count);
    }
  }
  if (merged[deviceId] === undefined && Object.keys(merged).length >= MAX_CLOCK_DEVICES) {
    throw new Error("No se puede añadir otro dispositivo al reloj vectorial.");
  }
  merged[deviceId] = (merged[deviceId] || 0) + 1;
  return Object.freeze(Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b))));
}

/**
 * Classifies an incoming mutation against the current entity head.
 * Results are advisory decisions for a future transactional transport:
 * - apply: incoming causally supersedes current
 * - ignore: current causally supersedes incoming
 * - duplicate: exact operation replay
 * - conflict: concurrent/equal-clock distinct mutations; preserve both
 */
export function classifyFamilyVaultMutation(current, incoming) {
  assertOperation(incoming);
  if (current === null || current === undefined) {
    return Object.freeze({ status: "apply", winner: incoming, conflicts: Object.freeze([]) });
  }
  assertOperation(current);
  if (current.profileId !== incoming.profileId || current.entityId !== incoming.entityId) {
    throw new Error("No se pueden reconciliar operaciones de perfiles o entidades diferentes.");
  }
  if (current.operationId === incoming.operationId) {
    return Object.freeze({ status: "duplicate", winner: current, conflicts: Object.freeze([]) });
  }
  const order = compareFamilyVaultVectorClocks(current.clock, incoming.clock);
  if (order === "before") {
    return Object.freeze({ status: "apply", winner: incoming, conflicts: Object.freeze([]) });
  }
  if (order === "after") {
    return Object.freeze({ status: "ignore", winner: current, conflicts: Object.freeze([]) });
  }
  const conflicts = [current, incoming].sort((a, b) =>
    a.operationId.localeCompare(b.operationId)
  );
  return Object.freeze({
    status: "conflict",
    winner: null,
    conflicts: Object.freeze(conflicts)
  });
}

export const FAMILY_VAULT_CONFLICT_POLICY = Object.freeze({
  version: 1,
  ordering: "vector-clock",
  concurrentResolution: "preserve-conflict",
  usesWallClockForOrdering: false,
  networkEnabled: false,
  firestoreTransactionsIncluded: false
});
