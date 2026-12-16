/**
 * Profile-aware encryption facade for NIÚMI's existing encrypted vault.
 *
 * The underlying vault still encrypts every row with the family vault DEK.
 * This facade adds a second, independent per-profile AES-256-GCM envelope
 * around record contents and preference values. It is deliberately not wired
 * into app.js until a staged, restartable migration can switch all readers
 * and writers atomically.
 */
import {
  encryptFamilyProfileValue,
  decryptFamilyProfileValue
} from "./family-profile-crypto.mjs";

const ENCRYPTED_KIND = "family-encrypted-v1";
const PREF_MARKER = "__niumiFamilyEncryptedV1";
const physicalId = (profileId, logicalId) => `${profileId}::${encodeURIComponent(logicalId)}`;
const logicalId = (profileId, storedId) => {
  const prefix = `${profileId}::`;
  if (typeof storedId !== "string" || !storedId.startsWith(prefix)) throw new Error("Identificador físico de otro perfil.");
  try { return decodeURIComponent(storedId.slice(prefix.length)); } catch { throw new Error("Identificador físico dañado."); }
};

function assertProfileId(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new Error("Perfil inválido para almacenamiento cifrado.");
  }
}
function parseProfilePreferenceKey(key) {
  if (typeof key !== "string") throw new Error("Preferencia inválida.");
  const match = key.match(/^profile:([A-Za-z0-9_-]{1,128}):(.+)$/);
  if (!match) throw new Error("La preferencia no tiene un espacio de perfil explícito.");
  return match[1];
}
function assertBase(base) {
  const methods = ["saveRecord","getRecord","allRecords","deleteRecord","getPreference",
    "getPreferenceMeta","setPreference","allPreferences","allOutbox","removeOutbox"];
  if (!base || methods.some(method => typeof base[method] !== "function")) {
    throw new TypeError("El almacenamiento base de la bóveda está incompleto.");
  }
}
export class ProfileEncryptedStorage {
  constructor({ base, activeProfileId = () => "owner", keyResolver }) {
    assertBase(base);
    if (typeof activeProfileId !== "function" || typeof keyResolver !== "function") {
      throw new TypeError("Se requiere perfil activo y resolvedor de claves.");
    }
    this.base = base;
    this.activeProfileId = activeProfileId;
    this.keyResolver = keyResolver;
  }
  async #key(profileId) {
    assertProfileId(profileId);
    const key = await this.keyResolver(profileId);
    if (!key) throw new Error("El perfil no está desbloqueado. No se usará la clave global como sustituto.");
    return key;
  }
  async saveRecord(record) {
    const active = this.activeProfileId();
    const profileId = record?.profileId || active;
    assertProfileId(active);
    if (profileId !== active) throw new Error("No puedes guardar registros de otro perfil.");
    if (!record || typeof record.id !== "string" || !record.id.trim() || !record.data || typeof record.data !== "object") {
      throw new Error("Registro inválido.");
    }
    if (record.familyEncrypted === true) throw new Error("El registro ya está cifrado; no se aceptará doble envoltura.");
    const key = await this.#key(profileId);
    const storedId = physicalId(profileId, record.id);
    const packet = await encryptFamilyProfileValue(profileId,"records",record.id,record,key);
    const stored = {
      id: storedId, logicalId: record.id, kind: ENCRYPTED_KIND, profileId, familyEncrypted: true,
      data: { [PREF_MARKER]: packet },
      createdAt: record.createdAt || new Date().toISOString(),
      updatedAt: record.updatedAt || new Date().toISOString(),
      source: "profile-encrypted"
    };
    return this.base.saveRecord(stored);
  }
  async #decodeRecord(stored, expectedProfileId) {
    if (!stored || stored.profileId !== expectedProfileId || stored.familyEncrypted !== true ||
        stored.kind !== ENCRYPTED_KIND || !stored.data?.[PREF_MARKER]) {
      throw new Error("Se rechazó un registro sin cifrado independiente de perfil o de otro perfil.");
    }
    const key = await this.#key(expectedProfileId);
    const value = await decryptFamilyProfileValue(expectedProfileId,"records",stored.logicalId,stored.data[PREF_MARKER],key);
    if (!value || value.id !== stored.logicalId || value.profileId !== expectedProfileId) {
      throw new Error("El contenido descifrado no coincide con su identidad de perfil.");
    }
    return value;
  }
  async getRecord(id) {
    const active = this.activeProfileId();
    const stored = await this.base.getRecord(physicalId(active,id));
    if (!stored) return undefined;
    if (stored.profileId !== active) return undefined;
    const decoded = await this.#decodeRecord(stored,active);
    if (decoded.id !== id) throw new Error("El identificador lógico no coincide con el registro.");
    return decoded;
  }
  async allRecords() {
    const active = this.activeProfileId();
    const rows = await this.base.allRecords();
    const visible = rows.filter(row => row?.profileId === active);
    const result = [];
    for (const row of visible) {
      const decoded = await this.#decodeRecord(row,active);
      if (decoded.id !== logicalId(active,row.id)) throw new Error("El identificador físico y lógico no coinciden.");
      result.push(decoded);
    }
    return result;
  }
  async deleteRecord(id) {
    const visible = await this.getRecord(id);
    if (!visible) throw new Error("No puedes eliminar un registro que no pertenece al perfil activo.");
    const active = this.activeProfileId();
    return this.base.deleteRecord(physicalId(active,id), new Date().toISOString(), active);
  }
  async getPreference(key) {
    if (key.startsWith("_")) return this.base.getPreference(key);
    const profileId = parseProfilePreferenceKey(key);
    if (profileId !== this.activeProfileId()) throw new Error("No puedes leer preferencias de otro perfil.");
    const stored = await this.base.getPreference(key);
    if (stored === "" || stored === undefined || stored === null) return stored ?? "";
    if (!stored || stored[PREF_MARKER] !== true || !stored.packet) {
      throw new Error("Se rechazó una preferencia de perfil sin cifrado independiente.");
    }
    const cryptoKey = await this.#key(profileId);
    return decryptFamilyProfileValue(profileId,"preferences",key,stored.packet,cryptoKey);
  }
  getPreferenceMeta(key) {
    if (!key.startsWith("_") && parseProfilePreferenceKey(key) !== this.activeProfileId()) {
      throw new Error("No puedes consultar metadatos de otro perfil.");
    }
    return this.base.getPreferenceMeta(key);
  }
  async setPreference(key,value,updatedAt) {
    if (key.startsWith("_")) return this.base.setPreference(key,value,updatedAt);
    const profileId = parseProfilePreferenceKey(key);
    if (profileId !== this.activeProfileId()) throw new Error("No puedes modificar preferencias de otro perfil.");
    const cryptoKey = await this.#key(profileId);
    const packet = await encryptFamilyProfileValue(profileId,"preferences",key,value,cryptoKey);
    return this.base.setPreference(key,{[PREF_MARKER]:true,packet},updatedAt);
  }
  async allPreferences() {
    const active = this.activeProfileId();
    const rows = await this.base.allPreferences();
    const result = [];
    for (const row of rows) {
      if (typeof row?.key !== "string") throw new Error("Preferencia dañada.");
      if (row.key.startsWith("_")) { result.push(row); continue; }
      const profileId = parseProfilePreferenceKey(row.key);
      if (profileId !== active) continue;
      if (!row.value || row.value[PREF_MARKER] !== true || !row.value.packet) {
        throw new Error("El almacén contiene una preferencia de perfil sin cifrado independiente.");
      }
      const key = await this.#key(profileId);
      const value = await decryptFamilyProfileValue(profileId,"preferences",row.key,row.value.packet,key);
      result.push({...row,value});
    }
    return result;
  }
  async allOutbox() {
    const active = this.activeProfileId();
    const rows = await this.base.allOutbox();
    const result = [];
    for (const op of rows) {
      if (op?.entity === "record" && op.action === "upsert") {
        const payload = op.payload;
        if (op.profileId !== payload?.profileId) throw new Error("La cola contiene una identidad de perfil inconsistente.");
        if (!payload?.familyEncrypted || payload.profileId !== active ||
            payload.data?.[PREF_MARKER]?.application !== "NIUMI-FAMILY-DATA") {
          if ((payload?.profileId || active) === active || op.profileId === active) throw new Error("La cola contiene un registro sin cifrado independiente.");
          continue;
        }
        if (payload.profileId === active) {
          const id = logicalId(active,payload.id);
          result.push({...op,id,payload:{...payload,id}});
        }
      } else if (op?.entity === "preference" && op.action === "upsert") {
        const profileId = parseProfilePreferenceKey(op.id);
        if (op.profileId !== profileId) throw new Error("La cola contiene una preferencia con identidad de perfil inconsistente.");
        if (profileId !== active) continue;
        if (op.payload?.key !== op.id || op.payload?.value?.[PREF_MARKER] !== true) throw new Error("La cola contiene una preferencia sin cifrado independiente.");
        result.push(op);
      } else if (op?.entity === "record" && op.action === "delete") {
        if (typeof op.profileId !== "string") throw new Error("La cola contiene una eliminación sin perfil explícito.");
        if (op.profileId === active) result.push({...op,id:logicalId(active,op.id)});
      } else if (op?.profileId === active || op?.payload?.profileId === active) {
        throw new Error("La cola contiene una operación no reconocida para el perfil activo.");
      }
    }
    return result;
  }
  async removeOutbox(opId) {
    const owned = await this.allOutbox();
    if (!owned.some(op => op.opId === opId)) throw new Error("La operación no pertenece a la cola del perfil activo.");
    return this.base.removeOutbox(opId);
  }
}
export const PROFILE_ENCRYPTED_STORAGE_INFO = Object.freeze({
  version: 1,
  recordCipher: "AES-256-GCM",
  preferenceCipher: "AES-256-GCM",
  requiresIndependentProfileKey: true,
  refusesPlaintextProfileRows: true,
  integratedIntoApplication: false
});
