/** Domain storage bridge for NIÚMI's encrypted local repository.
 * This module is intentionally separate from the legacy app routes until every
 * caller can be switched together. It never reads or writes plaintext stores.
 */
export class VaultStorageService {
  constructor(repository) {
    if (!repository || !['put','get','getAll','delete','clear'].every(k => typeof repository[k] === 'function')) {
      throw new TypeError('Repositorio cifrado incompleto.');
    }
    this.repository = repository;
  }
  async saveRecord(record, { enqueue = true } = {}) {
    if (!record || typeof record.id !== 'string' || !record.id.trim() || typeof record.kind !== 'string' || !record.data || typeof record.data !== 'object' || Array.isArray(record.data)) throw new Error('Registro inválido.');
    const saved = { ...record, updatedAt: record.updatedAt || new Date().toISOString(), source: record.source || 'local' };
    const op = { opId: `record:${saved.id}`, entity: 'record', action: 'upsert', id: saved.id, profileId: saved.profileId || 'owner', payload: saved, updatedAt: saved.updatedAt, createdAt: new Date().toISOString() };
    await this.repository.put('records', saved);
    if (enqueue) await this.repository.put('outbox', op);
    return saved;
  }
  getRecord(id) { return this.repository.get('records', id); }
  allRecords() { return this.repository.getAll('records'); }
  async deleteRecord(id, updatedAt = new Date().toISOString(), profileId = "owner", { enqueue = true } = {}) {
    if (typeof id !== 'string' || !id.trim()) throw new Error('Identificador inválido.');
    await this.repository.delete('records', id);
    if (enqueue) await this.repository.put('outbox', { opId: `record:${id}`, entity: 'record', action: 'delete', id, profileId, updatedAt, createdAt: updatedAt });
  }
  async getPreference(key) {
    const item = await this.repository.get('preferences', key);
    return item?.value ?? '';
  }
  async getPreferenceMeta(key) {
    const item = await this.repository.get('preferences', key);
    return item?.updatedAt || '';
  }
  async setPreference(key, value, updatedAt = new Date().toISOString(), { enqueue = true } = {}) {
    if (typeof key !== 'string' || !key.trim()) throw new Error('Clave de preferencia inválida.');
    const item = { key, value, updatedAt };
    await this.repository.put('preferences', item);
    if (enqueue && !key.startsWith('_') && key !== 'pendingDeletes') {
      const profileMatch = key.match(/^profile:([A-Za-z0-9_-]{1,128}):/);
      const profileId = profileMatch?.[1] || 'owner';
      await this.repository.put('outbox', { opId: `preference:${key}`, entity: 'preference', action: 'upsert', id: key, profileId, payload: item, updatedAt, createdAt: updatedAt });
    }
    return item;
  }
  allPreferences() { return this.repository.getAll('preferences'); }
  allOutbox() { return this.repository.getAll('outbox'); }

  /**
   * Import a validated backup as one encrypted repository batch.
   * Every imported record/preference receives a matching upsert operation;
   * validated backup operations then replace those generated entries by key.
   * Existing unrelated local data and pending operations remain untouched.
   */
  async importBatch({ records = [], preferences = [], outbox = [] } = {}) {
    if (!Array.isArray(records) || !Array.isArray(preferences) || !Array.isArray(outbox)) {
      throw new TypeError('El respaldo contiene conjuntos inválidos.');
    }
    const unique = (rows, key, label) => {
      const seen = new Set();
      for (const row of rows) {
        const id = row?.[key];
        if (typeof id !== 'string' || !id.trim() || seen.has(id)) {
          throw new Error(`El respaldo contiene ${label} con identificadores inválidos o duplicados.`);
        }
        seen.add(id);
      }
    };
    unique(records, 'id', 'registros');
    unique(preferences, 'key', 'preferencias');
    unique(outbox, 'opId', 'operaciones');
    const operations = new Map();
    for (const record of records) {
      if (typeof record.kind !== 'string' || !record.data || typeof record.data !== 'object' || Array.isArray(record.data)) {
        throw new Error('El respaldo contiene un registro inválido.');
      }
      const id = record.id;
      operations.set(`record:${id}`, {
        opId: `record:${id}`, entity: 'record', action: 'upsert', id,
        profileId: record.profileId || 'owner', payload: record,
        updatedAt: record.updatedAt || record.createdAt || new Date().toISOString(),
        createdAt: new Date().toISOString()
      });
    }
    for (const preference of preferences) {
      const key = preference.key;
      if (preference.value === undefined) throw new Error('El respaldo contiene una preferencia inválida.');
      operations.set(`preference:${key}`, {
        opId: `preference:${key}`, entity: 'preference', action: 'upsert', id: key,
        profileId: key.match(/^profile:([A-Za-z0-9_-]{1,128}):/)?.[1] || 'owner',
        payload: preference, updatedAt: preference.updatedAt || new Date().toISOString(),
        createdAt: new Date().toISOString()
      });
    }
    for (const operation of outbox) {
      if (!operation || typeof operation.opId !== 'string' ||
          typeof operation.id !== 'string' || !operation.id.trim() ||
          !['record', 'preference'].includes(operation.entity) ||
          !['upsert', 'delete'].includes(operation.action) ||
          operation.opId !== `${operation.entity}:${operation.id}`) {
        throw new Error('El respaldo contiene una operación pendiente inválida.');
      }
      if (operation.action === 'upsert') {
        const payloadKey = operation.entity === 'record' ? operation.payload?.id : operation.payload?.key;
        if (!operation.payload || payloadKey !== operation.id) {
          throw new Error('La operación pendiente no coincide con el identificador de su contenido.');
        }
      }
      operations.set(operation.opId, operation);
    }
    const puts = [
      ...records.map(item => ({ kind: 'records', item })),
      ...preferences.map(item => ({ kind: 'preferences', item })),
      ...Array.from(operations.values(), item => ({ kind: 'outbox', item }))
    ];
    return this.repository.applyBatch({ puts, deletes: [] });
  }

  async applyProfileMutation({puts=[],deletes=[]}={}) {
    if(!Array.isArray(puts)||!Array.isArray(deletes)) throw new TypeError("Mutación de perfil inválida.");
    for(const entry of puts) {
      if(!["records","preferences","outbox"].includes(entry?.kind)) throw new Error("Almacén de mutación no permitido.");
      if(entry.kind==="outbox"&&(entry.item?.kind!=="family-outbox-v1"||entry.item.familyEncrypted!==true||!entry.item.packet)) {
        throw new Error("La mutación solo acepta outbox cifrado por perfil.");
      }
    }
    for(const entry of deletes) if(!["records","preferences","outbox"].includes(entry?.kind)) throw new Error("Almacén de eliminación no permitido.");
    return this.repository.applyBatch({puts,deletes});
  }
  putOutbox(operation) {
    if (!operation || typeof operation.opId !== "string" || operation.kind !== "family-outbox-v1" || operation.familyEncrypted !== true || !operation.packet) {
      throw new Error("La cola solo acepta operaciones cifradas por perfil.");
    }
    return this.repository.put("outbox",operation);
  }
  removeOutbox(opId) { return this.repository.delete('outbox', opId); }
  async clearLocalData() {
    await this.repository.clear('records');
    await this.repository.clear('preferences');
    await this.repository.clear('outbox');
  }
}
