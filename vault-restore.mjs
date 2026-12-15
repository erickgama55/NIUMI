import { decryptBackupEnvelope } from './backup-crypto.mjs';

const MAX_RECORDS = 20000;
const MAX_PREFERENCES = 5000;

/**
 * Validate a decrypted NIÚMI backup before any restore writes are attempted.
 * This is deliberately a preflight only: it never mutates IndexedDB or the vault.
 */
export function validateVaultRestorePayload(payload) {
  if (!payload || payload.application !== 'NIÚMI' || !Array.isArray(payload.records)) {
    throw new Error('El archivo no contiene un respaldo válido de NIÚMI.');
  }
  if (payload.records.length > MAX_RECORDS) throw new Error('El respaldo supera el límite de registros permitido.');
  const preferences = payload.preferences ?? [];
  if (!Array.isArray(preferences)) throw new Error('La lista de preferencias del respaldo no es válida.');
  if (preferences.length > MAX_PREFERENCES) throw new Error('El respaldo supera el límite de preferencias permitido.');

  const recordIds = new Set();
  const records = payload.records.map((record, index) => {
    if (!record || typeof record.id !== 'string' || !record.id.trim() ||
        typeof record.kind !== 'string' || !record.kind.trim() ||
        !record.data || typeof record.data !== 'object' || Array.isArray(record.data) ||
        typeof record.createdAt !== 'string' || !Number.isFinite(Date.parse(record.createdAt))) {
      throw new Error(`El registro ${index + 1} del respaldo no es válido.`);
    }
    if (recordIds.has(record.id)) throw new Error(`El registro «${record.id}» está duplicado en el respaldo.`);
    recordIds.add(record.id);
    return structuredClone(record);
  });

  const preferenceKeys = new Set();
  const normalizedPreferences = preferences.map((item, index) => {
    if (!item || typeof item.key !== 'string' || !item.key.trim() || item.key.length > 200 ||
        !Object.prototype.hasOwnProperty.call(item, 'value')) {
      throw new Error(`La preferencia ${index + 1} del respaldo no es válida.`);
    }
    if (item.key.startsWith('_') || item.key === 'pendingDeletes' || item.key === 'fitoCloudConsent' || item.key.endsWith(':fitoCloudConsent')) {
      throw new Error(`El respaldo contiene una preferencia interna o consentimiento que no se puede transferir: «${item.key}».`);
    }
    if (preferenceKeys.has(item.key)) throw new Error(`La preferencia «${item.key}» está duplicada en el respaldo.`);
    preferenceKeys.add(item.key);
    const updatedAt = typeof item.updatedAt === 'string' && Number.isFinite(Date.parse(item.updatedAt))
      ? item.updatedAt : new Date().toISOString();
    return { key: item.key, value: structuredClone(item.value), updatedAt };
  });

  return Object.freeze({
    application: 'NIÚMI',
    version: typeof payload.version === 'string' ? payload.version : 'desconocida',
    schemaVersion: Number.isInteger(payload.schemaVersion) ? payload.schemaVersion : null,
    records: Object.freeze(records),
    preferences: Object.freeze(normalizedPreferences),
    counts: Object.freeze({ records: records.length, preferences: normalizedPreferences.length }),
    mode: 'preflight-only'
  });
}

/** Decrypt and validate an encrypted backup; no local data is changed. */
export async function prepareEncryptedVaultRestore(envelope, passphrase) {
  const payload = await decryptBackupEnvelope(envelope, passphrase);
  return validateVaultRestorePayload(payload);
}

/** Re-scope a single-profile backup to the currently selected local profile. */
export function scopeVaultRestorePayload(plan, activeProfileId = 'owner') {
  const checked = validateVaultRestorePayload(plan);
  if (typeof activeProfileId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(activeProfileId)) {
    throw new Error('El perfil local de destino no es válido.');
  }
  const sourceProfiles = new Set(checked.records.map(record => record.profileId || 'owner'));
  const preferenceProfiles = new Set(checked.preferences.map(item => item.key.match(/^profile:([^:]+):/)?.[1]).filter(Boolean));
  if (sourceProfiles.size > 1 || preferenceProfiles.size > 1) throw new Error('El respaldo contiene datos de varios perfiles. Exporta cada perfil por separado.');
  const sourceProfileId = sourceProfiles.values().next().value || preferenceProfiles.values().next().value || 'owner';
  if (sourceProfiles.size && preferenceProfiles.size && !preferenceProfiles.has(sourceProfileId)) {
    throw new Error('Los registros y preferencias del respaldo pertenecen a perfiles distintos.');
  }
  const sourcePrefix = `profile:${sourceProfileId}:`;
  const targetPrefix = `profile:${activeProfileId}:`;
  const records = checked.records.map(record => ({ ...record, profileId: activeProfileId }));
  const seen = new Set();
  const preferences = checked.preferences.map(item => {
    let key = item.key;
    if (key.startsWith(sourcePrefix)) key = `${targetPrefix}${key.slice(sourcePrefix.length)}`;
    else if (key.startsWith('profile:')) throw new Error(`El respaldo contiene preferencias de otro perfil: «${key}».`);
    else key = `${targetPrefix}${key}`;
    if (seen.has(key)) throw new Error(`El respaldo contiene preferencias duplicadas después de asignar el perfil: «${key}».`);
    seen.add(key);
    return { ...item, key };
  });
  return Object.freeze({ ...checked, records: Object.freeze(records), preferences: Object.freeze(preferences), scope: activeProfileId });
}
