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
function newMutationId() {
  if (globalThis.crypto?.randomUUID) return `mutation:${crypto.randomUUID()}`;
  if (!globalThis.crypto?.getRandomValues) throw new Error("No hay un generador criptográfico seguro para identificar la mutación.");
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  return `mutation:${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
async function outboxPhysicalId(profileId,operationId) {
  const bytes=new TextEncoder().encode(`niumi-profile-outbox/v1/${profileId}/${operationId}`);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return `outbox:${Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")}`;
}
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
    "getPreferenceMeta","setPreference","allPreferences","allOutbox","removeOutbox","putOutbox","applyProfileMutation"];
  if (!base || methods.some(method => typeof base[method] !== "function")) {
    throw new TypeError("El almacenamiento base de la bóveda está incompleto.");
  }
}
export class ProfileEncryptedStorage {
  constructor({ base, activeProfileId = () => "owner", keyResolver, canReadInternalPreference = () => false, deviceId, clockResolver, epochId = null, epochOperationSigner = null }) {
    assertBase(base);
    if (typeof activeProfileId !== "function" || typeof keyResolver !== "function" || typeof canReadInternalPreference !== "function") {
      throw new TypeError("Se requiere perfil activo, resolvedor de claves y política de preferencias internas.");
    }
    this.base = base;
    this.activeProfileId = activeProfileId;
    this.keyResolver = keyResolver;
    if(typeof deviceId!=="string"||!/^[A-Za-z0-9_-]{8,128}$/.test(deviceId)||typeof clockResolver!=="function") throw new TypeError("Se requiere un identificador estable de dispositivo y un reservador persistente de relojes.");
    this.canReadInternalPreference = canReadInternalPreference;
    this.deviceId=deviceId;
    this.clockResolver=clockResolver;
    if(epochId!==null&&!/^[0-9a-f]{64}$/.test(epochId)) throw new TypeError("Identidad de época inválida.");
    if(epochId!==null&&typeof epochOperationSigner!=="function") throw new TypeError("La época activa requiere firmante de operaciones.");
    this.epochId=epochId;
    this.epochOperationSigner=epochOperationSigner;
  }
  async #nextClock(profileId,entity,id,observedClock=null) {
    const clock=await this.clockResolver(profileId,`${entity}:${id}`,this.deviceId,observedClock);
    if(!clock||typeof clock!=="object"||Array.isArray(clock)) throw new Error("No se pudo reservar el reloj vectorial de la mutación.");
    return {deviceId:this.deviceId,clock};
  }
  async #key(profileId) {
    assertProfileId(profileId);
    const key = await this.keyResolver(profileId);
    if (!key) throw new Error("El perfil no está desbloqueado. No se usará la clave global como sustituto.");
    return key;
  }
  async saveRecord(record) {
    const active=this.activeProfileId(),profileId=record?.profileId||active;
    assertProfileId(active);
    if(profileId!==active) throw new Error("No puedes guardar registros de otro perfil.");
    if(!record||typeof record.id!=="string"||!record.id.trim()||!record.data||typeof record.data!=="object") throw new Error("Registro inválido.");
    if(record.familyEncrypted===true) throw new Error("El registro ya está cifrado; no se aceptará doble envoltura.");
    const key=await this.#key(profileId),storedId=physicalId(profileId,record.id);
    const packet=await encryptFamilyProfileValue(profileId,"records",record.id,record,key);
    const stored={id:storedId,logicalId:record.id,kind:ENCRYPTED_KIND,profileId,familyEncrypted:true,
      data:{[PREF_MARKER]:packet},createdAt:record.createdAt||new Date().toISOString(),
      updatedAt:record.updatedAt||new Date().toISOString(),source:"profile-encrypted"};
    const causal=await this.#nextClock(profileId,"record",record.id);
    const opId=newMutationId();
    const outbox=await this.#encodeOutbox({opId,entity:"record",action:"upsert",id:record.id,
      profileId,payload:stored,updatedAt:stored.updatedAt,createdAt:new Date().toISOString(),...causal},profileId);
    await this.base.applyProfileMutation({puts:[{kind:"records",item:stored},{kind:"outbox",item:outbox}],
      localCausalUpdate:{profileId,entity:"record",id:record.id,opId,action:"upsert",clock:causal.clock}});
    return stored;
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
  async importBatch({records=[],preferences=[],outbox=[]}={}) {
    const active=this.activeProfileId();
    assertProfileId(active);
    if(!Array.isArray(records)||!Array.isArray(preferences)||!Array.isArray(outbox)) throw new TypeError("Lote de importación inválido.");
    const recordIds=new Set(),preferenceKeys=new Set(),outboxIds=new Set(),puts=[],localCausalUpdates=[];
    const key=await this.#key(active);
    const now=new Date().toISOString();
    for(const record of records) {
      if(!record||typeof record.id!=="string"||!record.id.trim()||typeof record.kind!=="string"||
         !record.kind.trim()||!record.data||typeof record.data!=="object"||Array.isArray(record.data)||
         (record.profileId&&record.profileId!==active)||record.familyEncrypted===true) {
        throw new Error("El lote contiene un registro inválido o de otro perfil.");
      }
      if(recordIds.has(record.id)) throw new Error("El lote contiene identificadores de registro duplicados.");
      recordIds.add(record.id);
      const value={...record,profileId:active};
      const updatedAt=value.updatedAt||value.createdAt||now;
      const storedId=physicalId(active,value.id);
      const packet=await encryptFamilyProfileValue(active,"records",value.id,value,key);
      const stored={id:storedId,logicalId:value.id,kind:ENCRYPTED_KIND,profileId:active,familyEncrypted:true,
        data:{[PREF_MARKER]:packet},createdAt:value.createdAt||now,updatedAt,source:"profile-encrypted"};
      puts.push({kind:"records",item:stored});
      const causal=await this.#nextClock(active,"record",value.id);
      const opId=newMutationId();
      puts.push({kind:"outbox",item:await this.#encodeOutbox({
        opId,entity:"record",action:"upsert",id:value.id,profileId:active,
        payload:stored,updatedAt,createdAt:now,...causal
      },active)});
      localCausalUpdates.push({profileId:active,entity:"record",id:value.id,opId,
        action:"upsert",clock:causal.clock});
    }
    for(const pref of preferences) {
      if(!pref||typeof pref.key!=="string"||!pref.key.trim()||
         parseProfilePreferenceKey(pref.key)!==active||pref.key.startsWith("_")||pref.key==="pendingDeletes"||
         !Object.prototype.hasOwnProperty.call(pref,"value")) {
        throw new Error("El lote contiene una preferencia inválida o de otro perfil.");
      }
      if(preferenceKeys.has(pref.key)) throw new Error("El lote contiene preferencias duplicadas.");
      preferenceKeys.add(pref.key);
      const updatedAt=pref.updatedAt||now;
      const packet=await encryptFamilyProfileValue(active,"preferences",pref.key,pref.value,key);
      const row={key:pref.key,value:{[PREF_MARKER]:true,packet},updatedAt};
      puts.push({kind:"preferences",item:row});
      const causal=await this.#nextClock(active,"preference",pref.key);
      const opId=newMutationId();
      puts.push({kind:"outbox",item:await this.#encodeOutbox({
        opId,entity:"preference",action:"upsert",id:pref.key,
        profileId:active,payload:row,updatedAt,createdAt:now,...causal
      },active)});
      localCausalUpdates.push({profileId:active,entity:"preference",id:pref.key,opId,
        action:"upsert",clock:causal.clock});
    }
    for(const operation of outbox) {
      if(!operation||operation.profileId!==active||typeof operation.opId!=="string"||
         typeof operation.id!=="string"||!operation.id.trim()||
         !["record","preference"].includes(operation.entity)||
         !["upsert","delete"].includes(operation.action)) {
        throw new Error("El respaldo contiene una operación pendiente inválida o de otro perfil.");
      }
      const legacyId=operation.entity==="record"?`record:${operation.id}`:`preference:${operation.id}`;
      const validMutationId=typeof operation.opId==="string"&&/^mutation:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operation.opId);
      if((operation.opId!==legacyId&&!validMutationId)||outboxIds.has(operation.opId)) {
        throw new Error("El respaldo contiene operaciones pendientes duplicadas o con identidad incorrecta.");
      }
      // Legacy backup IDs are upgraded to fresh immutable mutation IDs on import.
      // Under an active epoch every imported operation also gets a fresh ID:
      // pre-restore operation identities must never be resurrected.
      const importedOperation={...operation,opId:(operation.opId===legacyId||this.epochId)?newMutationId():operation.opId};
      delete importedOperation.epochId;
      delete importedOperation.epochAuthenticator;
      if(operation.entity==="preference"&&(parseProfilePreferenceKey(operation.id)!==active||
         operation.id.startsWith("_")||operation.id==="pendingDeletes"||
         operation.id==="fitoCloudConsent"||operation.id.endsWith(":fitoCloudConsent"))) {
        throw new Error("El respaldo contiene una operación de preferencia interna o de otro perfil.");
      }
      if(operation.action==="upsert"&&(!operation.payload||operation.payload.profileId&&operation.payload.profileId!==active||
         operation.entity==="record"&&(operation.payload.id!==operation.id||!operation.payload.data||typeof operation.payload.data!=="object")||
         operation.entity==="preference"&&operation.payload.key!==operation.id)) {
        throw new Error("El respaldo contiene una operación pendiente sin payload válido.");
      }
      outboxIds.add(operation.opId);
      // Old-generation clocks are never merged into the active epoch frontier.
      const causal=await this.#nextClock(active,operation.entity,operation.id,this.epochId?null:(operation.clock||null));
      puts.push({kind:"outbox",item:await this.#encodeOutbox({...importedOperation,profileId:active,...causal},active)});
      localCausalUpdates.push({profileId:active,entity:operation.entity,id:operation.id,
        opId:importedOperation.opId,action:operation.action,clock:causal.clock});
    }
    if(!puts.length) return {records:0,preferences:0,outbox:0};
    // Imported rows and pending operations are local mutations too: their
    // causal identities join each entity frontier in the same transaction,
    // or a concurrent remote edit would overwrite the import silently.
    await this.base.applyProfileMutation({puts,localCausalUpdates});
    return {records:records.length,preferences:preferences.length,outbox:outbox.length};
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
    const active=this.activeProfileId();
    const visible=await this.getRecord(id);
    if(!visible) throw new Error("No puedes eliminar un registro que no pertenece al perfil activo.");
    if(this.activeProfileId()!==active) throw new Error("El perfil cambió durante la eliminación; no se borró nada.");
    const updatedAt=new Date().toISOString();
    const causal=await this.#nextClock(active,"record",id);
    const opId=newMutationId();
    const outbox=await this.#encodeOutbox({opId,entity:"record",action:"delete",id,
      profileId:active,updatedAt,createdAt:updatedAt,...causal},active);
    await this.base.applyProfileMutation({deletes:[{kind:"records",id:physicalId(active,id)}],
      puts:[{kind:"outbox",item:outbox}],
      localCausalUpdate:{profileId:active,entity:"record",id,opId,action:"delete",clock:causal.clock}});
  }
  async getPreference(key) {
    if (key.startsWith("_")) {
      if(!this.canReadInternalPreference()) throw new Error("La preferencia administrativa está reservada al perfil propietario.");
      return this.base.getPreference(key);
    }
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
    if(key.startsWith("_")&&!this.canReadInternalPreference()) throw new Error("Los metadatos administrativos están reservados al perfil propietario.");
    if (!key.startsWith("_") && parseProfilePreferenceKey(key) !== this.activeProfileId()) {
      throw new Error("No puedes consultar metadatos de otro perfil.");
    }
    return this.base.getPreferenceMeta(key);
  }
  async setPreference(key,value,updatedAt) {
    if(key.startsWith("_")) {
      if(!this.canReadInternalPreference()) throw new Error("La escritura de preferencias administrativas está reservada al perfil propietario.");
      return this.base.setPreference(key,value,updatedAt);
    }
    const profileId=parseProfilePreferenceKey(key);
    if(profileId!==this.activeProfileId()) throw new Error("No puedes modificar preferencias de otro perfil.");
    const cryptoKey=await this.#key(profileId);
    const packet=await encryptFamilyProfileValue(profileId,"preferences",key,value,cryptoKey);
    const row={key,value:{[PREF_MARKER]:true,packet},updatedAt};
    const causal=await this.#nextClock(profileId,"preference",key);
    const opId=newMutationId();
    const outbox=await this.#encodeOutbox({opId,entity:"preference",action:"upsert",id:key,
      profileId,payload:row,updatedAt,createdAt:updatedAt,...causal},profileId);
    await this.base.applyProfileMutation({puts:[{kind:"preferences",item:row},{kind:"outbox",item:outbox}],
      localCausalUpdate:{profileId,entity:"preference",id:key,opId,action:"upsert",clock:causal.clock}});
    return row;
  }
  async allPreferences() {
    const active = this.activeProfileId();
    const rows = await this.base.allPreferences();
    const result = [];
    for (const row of rows) {
      if (typeof row?.key !== "string") throw new Error("Preferencia dañada.");
      if (row.key.startsWith("_")) { if(this.canReadInternalPreference()) result.push(row); continue; }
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
  async #encodeOutbox(operation,profileId) {
    const key=await this.#key(profileId);
    let stamped=operation;
    if(this.epochId) {
      stamped={...operation,epochId:this.epochId};
      stamped.epochAuthenticator=await this.epochOperationSigner(stamped);
      if(typeof stamped.epochAuthenticator!=="string"||!stamped.epochAuthenticator) {
        throw new Error("No se pudo autenticar la operación bajo la época activa.");
      }
    }
    const opId=await outboxPhysicalId(profileId,stamped.opId);
    const packet=await encryptFamilyProfileValue(profileId,"outbox",opId,stamped,key);
    return {opId,profileId,...(this.epochId?{epochId:this.epochId}:{}),
      kind:"family-outbox-v1",familyEncrypted:true,packet,createdAt:stamped.createdAt||new Date().toISOString()};
  }
  async allOutbox() {
    const active=this.activeProfileId();
    const rows=await this.base.allOutbox();
    const result=[];
    for(const row of rows) {
      if(row?.profileId!==active) continue;
      if(row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||typeof row.opId!=="string"||!row.packet) {
        throw new Error("La cola contiene una operación sin cifrado independiente de perfil.");
      }
      const key=await this.#key(active);
      const operation=await decryptFamilyProfileValue(active,"outbox",row.opId,row.packet,key);
      if(!operation||operation.profileId!==active||await outboxPhysicalId(active,operation.opId)!==row.opId) {
        throw new Error("La operación descifrada no coincide con su identidad de perfil.");
      }
      // Quarantine: pre-restore / epoch-less operations stay stored for
      // audit but are never offered for upload under the active epoch.
      if(this.epochId&&(row.epochId!==this.epochId||operation.epochId!==this.epochId)) continue;
      if(operation.entity==="record"&&operation.action==="upsert") {
        if(operation.payload?.profileId!==active||operation.payload?.familyEncrypted!==true||
           operation.payload?.id!==physicalId(active,operation.payload?.logicalId)) {
          throw new Error("El payload outbox no coincide con el perfil.");
        }
        operation.payload={...operation.payload,id:operation.payload.logicalId};
      }
      result.push(operation);
    }
    return result;
  }
  async removeOutbox(opId) {
    const owned = await this.allOutbox();
    if (!owned.some(op => op.opId === opId)) throw new Error("La operación no pertenece a la cola del perfil activo.");
    const active=this.activeProfileId();
    return this.base.removeOutbox(await outboxPhysicalId(active,opId));
  }
}
export const PROFILE_ENCRYPTED_STORAGE_INFO = Object.freeze({
  version: 1,
  recordCipher: "AES-256-GCM",
  preferenceCipher: "AES-256-GCM",
  outboxCipher: "AES-256-GCM",
  causalMetadata: "per-entity-vector-clock",
  requiresPersistentDeviceIdentity: true,
  requiresIndependentProfileKey: true,
  refusesPlaintextProfileRows: true,
  integratedIntoApplication: false
});
