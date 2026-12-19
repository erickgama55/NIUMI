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
import { sameOutboxOperation } from "./sync-outbox-settlement.mjs";
import { compareUpdatedAt } from "./sync-core.mjs";

const ENCRYPTED_KIND = "family-encrypted-v1";
const PREF_MARKER = "__niumiFamilyEncryptedV1";
const physicalId = (profileId, logicalId) => `${profileId}::${encodeURIComponent(logicalId)}`;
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
  constructor({ base, activeProfileId = () => "owner", keyResolver, canReadInternalPreference = () => false }) {
    assertBase(base);
    if (typeof activeProfileId !== "function" || typeof keyResolver !== "function" || typeof canReadInternalPreference !== "function") {
      throw new TypeError("Se requiere perfil activo, resolvedor de claves y política de preferencias internas.");
    }
    this.base = base;
    this.activeProfileId = activeProfileId;
    this.keyResolver = keyResolver;
    this.canReadInternalPreference = canReadInternalPreference;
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
    const outbox=await this.#encodeOutbox({opId:`record:${record.id}`,entity:"record",action:"upsert",id:record.id,
      profileId,payload:stored,updatedAt:stored.updatedAt,createdAt:new Date().toISOString()},profileId);
    await this.base.applyProfileMutation({puts:[{kind:"records",item:stored},{kind:"outbox",item:outbox}]});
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
    const recordIds=new Set(),preferenceKeys=new Set(),outboxIds=new Set(),puts=[];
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
      puts.push({kind:"outbox",item:await this.#encodeOutbox({
        opId:`record:${value.id}`,entity:"record",action:"upsert",id:value.id,profileId:active,
        payload:stored,updatedAt,createdAt:now
      },active)});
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
      puts.push({kind:"outbox",item:await this.#encodeOutbox({
        opId:`preference:${pref.key}`,entity:"preference",action:"upsert",id:pref.key,
        profileId:active,payload:row,updatedAt,createdAt:now
      },active)});
    }
    for(const operation of outbox) {
      if(!operation||operation.profileId!==active||typeof operation.opId!=="string"||
         typeof operation.id!=="string"||!operation.id.trim()||
         !["record","preference"].includes(operation.entity)||
         !["upsert","delete"].includes(operation.action)) {
        throw new Error("El respaldo contiene una operación pendiente inválida o de otro perfil.");
      }
      const expectedId=operation.entity==="record"?`record:${operation.id}`:`preference:${operation.id}`;
      if(operation.opId!==expectedId||outboxIds.has(operation.opId)) {
        throw new Error("El respaldo contiene operaciones pendientes duplicadas o con identidad incorrecta.");
      }
      if(operation.entity==="preference"&&(!isCurrentProfilePreferenceKey(operation.id,active)||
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
      puts.push({kind:"outbox",item:await this.#encodeOutbox({...operation,profileId:active},active)});
    }
    if(!puts.length) return {records:0,preferences:0,outbox:0};
    await this.base.applyProfileMutation({puts});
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
    const visible=await this.getRecord(id);
    if(!visible) throw new Error("No puedes eliminar un registro que no pertenece al perfil activo.");
    const active=this.activeProfileId(),updatedAt=new Date().toISOString();
    const outbox=await this.#encodeOutbox({opId:`record:${id}`,entity:"record",action:"delete",id,
      profileId:active,updatedAt,createdAt:updatedAt},active);
    await this.base.applyProfileMutation({deletes:[{kind:"records",id:physicalId(active,id)}],
      puts:[{kind:"outbox",item:outbox}]});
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
    const outbox=await this.#encodeOutbox({opId:`preference:${key}`,entity:"preference",action:"upsert",id:key,
      profileId,payload:row,updatedAt,createdAt:updatedAt},profileId);
    await this.base.applyProfileMutation({puts:[{kind:"preferences",item:row},{kind:"outbox",item:outbox}]});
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
    const opId=await outboxPhysicalId(profileId,operation.opId);
    const packet=await encryptFamilyProfileValue(profileId,"outbox",opId,operation,key);
    return {opId,profileId,
      kind:"family-outbox-v1",familyEncrypted:true,packet,createdAt:operation.createdAt||new Date().toISOString()};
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
  /** Apply a Firestore result only while the exact encrypted operation is still pending.
   * Record/preference and outbox changes are committed in one encrypted batch.
   */
  async settleOutboxResult(sent,result) {
    const active=this.activeProfileId();
    assertProfileId(active);
    if(!sent||sent.profileId!==active) throw new Error("La operación no pertenece al perfil activo.");
    const pending=await this.allOutbox();
    const current=pending.find(item=>item.opId===sent.opId);
    if(!sameOutboxOperation(current,sent)) return {applied:false,reason:"operation-changed"};
    const puts=[],deletes=[];
    if(sent.entity==="record"&&result?.remote) {
      if(result.outcome==="remote-deleted"||result.outcome==="already-deleted"||result.remote._deleted===true) {
        deletes.push({kind:"records",id:physicalId(active,sent.id)});
      } else {
        const remote=result.remote;
        if(remote.profileId!==active||remote.logicalId!==sent.id||remote.id!==physicalId(active,sent.id)||
           remote.familyEncrypted!==true||remote.kind!==ENCRYPTED_KIND||!remote.data?.[PREF_MARKER]?.envelope) {
          throw new Error("Firestore devolvió un registro que no coincide con el sobre cifrado del perfil.");
        }
        puts.push({kind:"records",item:remote});
      }
    } else if(sent.entity==="preference"&&result?.remote) {
      const remote=result.remote;
      if(remote.key!==sent.id||parseProfilePreferenceKey(remote.key)!==active||
         remote.value?.[PREF_MARKER]!==true||!remote.value.packet) {
        throw new Error("Firestore devolvió una preferencia que no coincide con el sobre cifrado del perfil.");
      }
      puts.push({kind:"preferences",item:remote});
    }
    deletes.push({kind:"outbox",id:await outboxPhysicalId(active,sent.opId)});
    await this.base.applyProfileMutation({puts,deletes});
    return {applied:true,removedOutbox:true};
  }
  /** Reconcile an authenticated encrypted Firestore record without clearing local pending edits. */
  async applyRemoteRecord(remote) {
    const active=this.activeProfileId();
    assertProfileId(active);
    if(!remote||remote.profileId!==active) return {applied:false,reason:"foreign-profile"};
    const isTombstone=remote._deleted===true;
    const id=isTombstone?remote.id:remote.logicalId;
    if(typeof id!=="string"||!id.trim()) return {applied:false,reason:"invalid-id"};
    if(!isTombstone&&(remote.id!==physicalId(active,id)||remote.familyEncrypted!==true||
       remote.kind!==ENCRYPTED_KIND||!remote.data?.[PREF_MARKER]?.envelope)) {
      throw new Error("El registro remoto no contiene un sobre cifrado válido para el perfil.");
    }
    const pending=(await this.allOutbox()).some(op=>op.entity==="record"&&op.id===id);
    const local=await this.getRecord(id);
    if(pending) return {applied:false,reason:"pending-local-operation"};
    if(local&&compareUpdatedAt(remote,local)<0) return {applied:false,reason:"stale-remote"};
    if(isTombstone) {
      if(!local) return {applied:false,reason:"not-found"};
      await this.base.applyProfileMutation({deletes:[{kind:"records",id:physicalId(active,id)}]});
    } else {
      // Authenticate before persistence; never store an envelope that this profile cannot open.
      await this.#decodeRecord(remote,active);
      await this.base.applyProfileMutation({puts:[{kind:"records",item:remote}]});
    }
    return {applied:true,profileId:active,id};
  }
  async applyRemoteRemoval(id) {
    const active=this.activeProfileId();
    assertProfileId(active);
    if(typeof id!=="string"||!id.trim()) return null;
    const pending=(await this.allOutbox()).some(op=>op.entity==="record"&&op.id===id);
    if(pending) return null;
    const local=await this.getRecord(id);
    if(!local) return null;
    await this.base.applyProfileMutation({deletes:[{kind:"records",id:physicalId(active,id)}]});
    return active;
  }
  async applyRemotePreference(remote) {
    const active=this.activeProfileId();
    assertProfileId(active);
    if(!remote||typeof remote.key!=="string"||parseProfilePreferenceKey(remote.key)!==active||
       remote.value?.[PREF_MARKER]!==true||!remote.value.packet) return false;
    const pending=(await this.allOutbox()).some(op=>op.entity==="preference"&&op.id===remote.key);
    if(pending) return false;
    const localTime=await this.base.getPreferenceMeta(remote.key);
    if(localTime&&compareUpdatedAt(remote,{updatedAt:localTime})<0) return false;
    const key=await this.#key(active);
    await decryptFamilyProfileValue(active,"preferences",remote.key,remote.value.packet,key);
    await this.base.applyProfileMutation({puts:[{kind:"preferences",item:remote}]});
    return true;
  }
}
export const PROFILE_ENCRYPTED_STORAGE_INFO = Object.freeze({
  version: 1,
  recordCipher: "AES-256-GCM",
  preferenceCipher: "AES-256-GCM",
  outboxCipher: "AES-256-GCM",
  requiresIndependentProfileKey: true,
  refusesPlaintextProfileRows: true,
  integratedIntoApplication: false
});
