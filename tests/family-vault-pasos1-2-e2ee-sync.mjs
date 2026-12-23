import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault, createDeviceUnlock, unlockVaultWithDeviceRecord, encryptVaultValue, decryptVaultValue } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey, encryptFamilyProfileValue, decryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { authenticateFamilyVaultInboxRows } from "../family-vault-inbox-authentication.mjs";
import { syncFamilyVaultOnce, FAMILY_VAULT_SYNC_ENGINE } from "../family-vault-sync-engine.mjs";
import { createFamilyVaultSyncCoordinator, FAMILY_VAULT_SYNC_COORDINATOR } from "../family-vault-sync-coordinator.mjs";
import { decideFamilyVaultMutation } from "../family-vault-causal-conflict-policy.mjs";
import { reserveFamilyVaultVectorClock, familyVaultClockKey } from "../family-vault-vector-clock-store.mjs";
import { createProfileNamespaceAdapter } from "../family-vault-runtime.mjs";

// Pasos 1 y 2 del plan NIÚMI: cierre E2EE y pruebas de sincronización
// familiar con dispositivos simulados. Solo entorno de prueba: no activa
// sincronización de producción (flags apagados, coordinador deshabilitado),
// sin servicios de pago ni reglas de producción. El cerco de épocas contra
// dispositivos viejos tras restaurar vive en el borrador #238, no en main;
// aquí se verifica lo que main sí debe garantizar hoy.

const { vault, key: familyKey } = await createVault("pasos1-2-family-passphrase");
const owner = await createFamilyProfileDataKey("owner", familyKey);
const paty = await createFamilyProfileDataKey("paty", familyKey);
const phys = async (profileId, logical) => {
  const bytes = new TextEncoder().encode(`niumi-profile-outbox/v1/${profileId}/${logical}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "outbox:" + [...digest].map(x => x.toString(16).padStart(2, "0")).join("");
};
let mutationSeq = 0;
const mutationId = () => `mutation:00000000-0000-4000-8000-${String(++mutationSeq).padStart(12, "0")}`;
async function inboxRow(profileId, profileKey, operation) {
  const opId = await phys(profileId, operation.opId);
  const packet = await encryptFamilyProfileValue(profileId, "outbox", opId, operation, profileKey);
  return { opId, profileId, kind: "family-outbox-v1", familyEncrypted: true, packet,
    createdAt: operation.createdAt || "2026-12-23T12:00:00.000Z" };
}
async function recordOperation(profileId, profileKey, { id = "rec-1", value = 1, deviceId = "device-paty-01", clock = { "device-paty-01": 1 }, action = "upsert" } = {}) {
  const operation = { opId: mutationId(), entity: "record", action, id, profileId, deviceId, clock,
    createdAt: "2026-12-23T12:00:00.000Z" };
  if (action === "upsert") {
    const record = { id, profileId, kind: "nutrition", data: { value } };
    const packet = await encryptFamilyProfileValue(profileId, "records", id, record, profileKey);
    operation.payload = { id: `${profileId}::${encodeURIComponent(id)}`, logicalId: id,
      kind: "family-encrypted-v1", profileId, familyEncrypted: true,
      data: { __niumiFamilyEncryptedV1: packet },
      createdAt: operation.createdAt, updatedAt: operation.createdAt, source: "profile-encrypted" };
  }
  return operation;
}

// --- Paso 1: aislamiento criptográfico entre perfiles ---------------------
const patyPacket = await encryptFamilyProfileValue("paty", "records", "rec-1", { id: "rec-1", profileId: "paty" }, paty.key);
await assert.rejects(() => decryptFamilyProfileValue("owner", "records", "rec-1", patyPacket, owner.key),
  "La clave de un perfil no descifra paquetes de otro.");
await assert.rejects(() => decryptFamilyProfileValue("paty", "records", "rec-2", patyPacket, paty.key),
  "Un paquete no se puede reasignar a otro registro (AAD).");
await assert.rejects(() => decryptFamilyProfileValue("paty", "preferences", "rec-1", patyPacket, paty.key),
  "Un paquete no se puede mover entre almacenes (AAD).");

// Regresión: una operación de preferencia de OTRO perfil, cifrada con la
// clave válida del perfil autenticado, debe rechazarse (antes se aceptaba y
// el commit podía borrar/escribir preferencias ajenas).
for (const id of ["profile:owner:theme", "profile:paty:_familyAccessState",
                  "profile:paty:pendingDeletes", "profile:paty:x:fitoCloudConsent"]) {
  const op = { opId: mutationId(), entity: "preference", action: "delete", id,
    profileId: "paty", deviceId: "device-paty-01", clock: { "device-paty-01": 1 } };
  const row = await inboxRow("paty", paty.key, op);
  await assert.rejects(
    () => authenticateFamilyVaultInboxRows({ profileId: "paty", rows: [row], profileKey: paty.key }),
    /no pertenece al perfil autenticado|interna/, `Preferencia rechazada: ${id}`);
}
// La preferencia propia legítima sí autentica.
{
  const prefKey = "profile:paty:theme";
  const valuePacket = await encryptFamilyProfileValue("paty", "preferences", prefKey, "dark", paty.key);
  const op = { opId: mutationId(), entity: "preference", action: "upsert", id: prefKey,
    profileId: "paty", deviceId: "device-paty-01", clock: { "device-paty-01": 1 },
    payload: { key: prefKey, value: { __niumiFamilyEncryptedV1: true, packet: valuePacket },
      updatedAt: "2026-12-23T12:00:00.000Z" } };
  const [ok] = await authenticateFamilyVaultInboxRows({
    profileId: "paty", rows: [await inboxRow("paty", paty.key, op)], profileKey: paty.key });
  assert.equal(ok.operation.id, prefKey);
}

// Regresión: el paquete interno del payload también se autentica; un sobre
// interno basura o de otro perfil no debe aplicarse (envenenaría el almacén).
{
  const garbage = { application: "NIUMI-FAMILY-DATA", version: 1, profileId: "paty", store: "records",
    recordId: "rec-1", envelope: { application: "NIUMI-VAULT-DATA", version: 1, cipher: "AES-256-GCM",
      iv: "AAAAAAAAAAAAAAAA", data: "AAAAAAAAAAAAAAAAAAAAAA==" } };
  const op = await recordOperation("paty", paty.key);
  op.payload.data.__niumiFamilyEncryptedV1 = garbage;
  const garbageRow = await inboxRow("paty", paty.key, op);
  await assert.rejects(
    () => authenticateFamilyVaultInboxRows({ profileId: "paty", rows: [garbageRow], profileKey: paty.key }),
    /autenticar|descifrar|identidad cifrada interna/);
  // Paquete interno válido pero de otro registro: identidad no coincide.
  const other = await recordOperation("paty", paty.key, { id: "rec-9" });
  const op2 = await recordOperation("paty", paty.key);
  op2.payload.data.__niumiFamilyEncryptedV1 = other.payload.data.__niumiFamilyEncryptedV1;
  const swappedRow = await inboxRow("paty", paty.key, op2);
  await assert.rejects(
    () => authenticateFamilyVaultInboxRows({ profileId: "paty", rows: [swappedRow], profileKey: paty.key }));
}

// Desbloqueo de dispositivo ligado a su bóveda: no abre otra bóveda.
{
  const deviceRecord = await createDeviceUnlock(vault, "pasos1-2-family-passphrase", 30);
  const unlocked = await unlockVaultWithDeviceRecord(vault, deviceRecord);
  const sealed = await encryptVaultValue(familyKey, { ok: true }, "ctx");
  assert.deepEqual(await decryptVaultValue(unlocked, sealed, "ctx"), { ok: true });
  const otherVault = (await createVault("otra-boveda-larga-1")).vault;
  await assert.rejects(() => unlockVaultWithDeviceRecord(otherVault, deviceRecord));
  await assert.rejects(() => unlockVaultWithDeviceRecord(vault,
    { ...deviceRecord, expiresAt: new Date(Date.now() - 1000).toISOString() }));
}

// --- Paso 1/2: baja de perfil purga inbox y relojes causales ---------------
class FakeDB {
  constructor() {
    this.stores = new Map();
    for (const n of ["profileVaultRecords", "profileVaultPreferences", "profileVaultOutbox",
      "profileVaultInbox", "profileVaultClocks", "vaultMeta"]) this.stores.set(n, new Map());
    this.objectStoreNames = { contains: n => this.stores.has(n) };
  }
  transaction(names) {
    const list = Array.isArray(names) ? names : [names];
    const working = new Map(list.map(n => [n, new Map(this.stores.get(n))]));
    let pending = 0, scheduled = false, settled = false, aborted = false;
    const tx = { error: null, oncomplete: null, onabort: null, onerror: null,
      abort: () => { if (settled || aborted) return; aborted = true; settled = true; tx.onabort?.(); } };
    const maybe = () => {
      if (pending === 0 && !scheduled && !settled && !aborted) {
        scheduled = true;
        queueMicrotask(() => {
          if (pending === 0 && !settled && !aborted) {
            for (const n of list) this.stores.set(n, working.get(n));
            settled = true; tx.oncomplete?.();
          } else scheduled = false;
        });
      }
    };
    tx.objectStore = name => {
      const map = working.get(name);
      const req = work => { const r = {}; pending++; scheduled = false;
        queueMicrotask(() => { try { if (aborted) throw new Error("aborted"); r.result = work(); r.onsuccess?.(); }
          catch (e) { r.error = e; tx.error = e; tx.onerror?.(); r.onerror?.(); } pending--; maybe(); }); return r; };
      const write = work => { pending++; scheduled = false;
        queueMicrotask(() => { try { if (aborted) throw new Error("aborted"); work(); }
          catch (e) { tx.error = e; tx.abort(); } pending--; maybe(); }); };
      return { get: k => req(() => map.get(k)), getAll: () => req(() => [...map.values()]),
        put: v => write(() => map.set(v.id ?? v.key, v)), delete: k => write(() => map.delete(k)),
        clear: () => write(() => map.clear()) };
    };
    return tx;
  }
}
{
  const db = new FakeDB();
  await reserveFamilyVaultVectorClock(db, { profileId: "paty", entityId: "record:rec-1", deviceId: "device-paty-01" });
  await reserveFamilyVaultVectorClock(db, { profileId: "owner", entityId: "record:rec-1", deviceId: "device-owner-01" });
  // Fila legada sin sello de perfil (anterior a esta corrección).
  const legacyKey = await familyVaultClockKey("paty", "record:legacy-1");
  db.stores.get("profileVaultClocks").set(legacyKey, { id: legacyKey, clock: { "device-paty-01": 3 }, version: 1 });
  const inboxId = "paty::outbox:" + "a".repeat(64);
  db.stores.get("profileVaultInbox").set(inboxId, { id: inboxId, profileId: "paty" });
  const adapter = createProfileNamespaceAdapter(db);
  // removeProfile atribuye los relojes por entidad conocida (registros y
  // preferencias del perfil); las filas no llevan profileId por privacidad.
  const patyClockKey = await familyVaultClockKey("paty", "record:rec-1");
  await adapter.applyBatchWithMeta({ puts: [], deletes: [],
    metaPuts: [{ id: "familyVaultActive", value: { status: "active" } }],
    purgeProfileId: "paty", purgeClockKeys: [legacyKey, patyClockKey] });
  assert.equal(db.stores.get("profileVaultInbox").size, 0, "La baja purga el inbox del perfil.");
  const clocks = [...db.stores.get("profileVaultClocks").values()];
  assert.equal(clocks.length, 1, "La baja purga los relojes atribuibles del perfil.");
  assert.equal(clocks[0].id, await familyVaultClockKey("owner", "record:rec-1"),
    "Los relojes de otros perfiles se conservan.");
}

// --- Paso 2: dos dispositivos simulados, offline y recuperación -----------
function simulatedDevice(profileId) {
  return { pending: [], inbox: [], cursor: null,
    local: null };
}
function localAdapter(device) {
  return {
    async listPending(profileId, limit) { return device.pending.filter(r => r.profileId === profileId).slice(0, limit); },
    async markUploaded(profileId, opId) { device.pending = device.pending.filter(r => r.opId !== opId); },
    async getCursor() { return device.cursor; },
    async acceptInboxAndCursor(profileId, rows, cursor, expectedCursor) {
      if (device.cursor !== expectedCursor) throw new Error("stale cursor rejected");
      for (const row of rows) if (!device.inbox.some(r => r.opId === row.opId)) device.inbox.push(row);
      device.cursor = cursor;
    }
  };
}
{
  const remoteDocs = new Map();
  let online = true;
  const remote = {
    async createIfAbsent(profileId, documentId, data) {
      if (!online) throw new Error("network offline");
      if (!remoteDocs.has(documentId)) remoteDocs.set(documentId, structuredClone(data));
      return remoteDocs.get(documentId);
    },
    async listPage(profileId, cursor, limit) {
      if (!online) throw new Error("network offline");
      const docs = [...remoteDocs].filter(([, d]) => d.profileId === profileId)
        .map(([documentId, data]) => ({ documentId, data }));
      if (cursor === null) return { documents: docs.slice(0, limit), nextCursor: "page-1" };
      return { documents: [], nextCursor: null };
    }
  };
  const deviceA = simulatedDevice("paty");
  const deviceB = simulatedDevice("paty");
  const opA = await recordOperation("paty", paty.key, { value: 10 });
  deviceA.pending.push(await inboxRow("paty", paty.key, opA));

  // Sin conexión: nada se confirma ni se pierde; la cola conserva la operación.
  online = false;
  await assert.rejects(() => syncFamilyVaultOnce({ profileId: "paty", local: localAdapter(deviceA), remote }), /offline/);
  assert.equal(deviceA.pending.length, 1, "Offline no confirma ni descarta la operación.");
  assert.equal(remoteDocs.size, 0);

  // Recupera conexión: sube una vez; el otro dispositivo la descarga y la
  // autentica con la clave del perfil.
  online = true;
  const up = await syncFamilyVaultOnce({ profileId: "paty", local: localAdapter(deviceA), remote });
  assert.equal(up.uploaded, 1); assert.equal(deviceA.pending.length, 0);
  const down = await syncFamilyVaultOnce({ profileId: "paty", local: localAdapter(deviceB), remote });
  assert.equal(down.downloaded, 1); assert.equal(deviceB.inbox.length, 1);
  const [authenticated] = await authenticateFamilyVaultInboxRows({
    profileId: "paty", rows: deviceB.inbox, profileKey: paty.key });
  assert.equal(authenticated.operation.id, "rec-1");
  // Otro perfil no puede autenticar esa fila aunque la reciba.
  await assert.rejects(() => authenticateFamilyVaultInboxRows({
    profileId: "owner", rows: deviceB.inbox, profileKey: owner.key }));

  // Reintento tras caída a mitad de descarga: sin duplicados ni cursor roto.
  const opB = await recordOperation("paty", paty.key, { id: "rec-2", value: 20,
    deviceId: "device-paty-02", clock: { "device-paty-02": 1 } });
  deviceB.pending.push(await inboxRow("paty", paty.key, opB));
  await syncFamilyVaultOnce({ profileId: "paty", local: localAdapter(deviceB), remote });
  online = false;
  await assert.rejects(() => syncFamilyVaultOnce({ profileId: "paty", local: localAdapter(deviceA), remote }), /offline/);
  const cursorBefore = deviceA.cursor;
  online = true;
  await syncFamilyVaultOnce({ profileId: "paty", local: localAdapter(deviceA), remote });
  await syncFamilyVaultOnce({ profileId: "paty", local: localAdapter(deviceA), remote });
  assert.equal(deviceA.inbox.length, 2, "La recuperación no duplica operaciones.");
  assert.ok(deviceA.cursor !== null && cursorBefore !== undefined);
}

// Conflictos simultáneos: ediciones concurrentes se señalan, nunca se
// resuelven por reloj de pared ni sobrescriben en silencio.
{
  const base = { profileId: "paty", entity: "record", id: "rec-1" };
  const current = { ...base, opId: "mutation:a", clock: { "device-paty-01": 1 } };
  const concurrent = { ...base, opId: "mutation:b", clock: { "device-paty-02": 1 } };
  const dominating = { ...base, opId: "mutation:c", clock: { "device-paty-01": 2, "device-paty-02": 1 } };
  const stale = { ...base, opId: "mutation:d", clock: { "device-paty-01": 1 } };
  assert.equal(decideFamilyVaultMutation({ current, incoming: concurrent }).terminalStatus, "conflict");
  assert.equal(decideFamilyVaultMutation({ current, incoming: concurrent }).apply, false);
  assert.equal(decideFamilyVaultMutation({ current, incoming: dominating }).terminalStatus, "applied");
  assert.equal(decideFamilyVaultMutation({ current: dominating, incoming: stale }).terminalStatus, "ignored");
}

// Producción sigue apagada: flags y coordinador deshabilitado sin tocar red.
assert.equal(FAMILY_VAULT_SYNC_ENGINE.appIntegrationEnabled, false);
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.enabled, false);
assert.equal(FAMILY_VAULT_SYNC_COORDINATOR.productionSyncActivated, false);
{
  const hostile = new Proxy({}, { get() { throw new Error("no debe tocarse"); } });
  const coordinator = createFamilyVaultSyncCoordinator({ runtime: hostile, firestoreDb: hostile, sdk: hostile });
  const result = await coordinator.syncOnce();
  assert.equal(result.status, "disabled");
  assert.equal(result.productionSyncActivated, false);
}

console.log("NIÚMI pasos 1-2 E2EE + sincronización familiar simulada: PASS");
