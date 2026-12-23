import { encryptVaultValue, decryptVaultValue } from './vault-crypto.mjs';

const ALLOWED = new Set(['records','preferences','outbox']);
const STORE = Object.freeze({records:'vaultRecords',preferences:'vaultPreferences',outbox:'vaultOutbox'});
const KEY = Object.freeze({records:'id',preferences:'key',outbox:'opId'});
const context = (kind,id) => `repository/${STORE[kind]}/${encodeURIComponent(id)}`;

/**
 * Encrypted repository core. The adapter must persist opaque envelopes only.
 * Contract: get(store,id), getAll(store), put(store,row), delete(store,id),
 * clear(store). This module never falls back to plaintext stores.
 */
export class EncryptedVaultRepository {
  constructor({adapter,key}) {
    if(!adapter || !key) throw new TypeError('Se requiere adaptador y bóveda desbloqueada.');
    for(const method of ['get','getAll','put','delete','clear']) if(typeof adapter[method]!=='function') throw new TypeError(`Falta adapter.${method}().`);
    this.adapter=adapter; this.key=key;
  }
  lock(){ this.key=null; }
  unlock(key){ if(!key) throw new TypeError('Clave de bóveda inválida.'); this.key=key; }
  #assert(){ if(!this.key) throw new Error('La bóveda está bloqueada.'); }
  #id(kind,item){ if(!ALLOWED.has(kind)) throw new Error('Tipo de almacén no permitido.'); const id=item?.[KEY[kind]]; if(typeof id!=='string'||!id.trim()||id.length>512) throw new Error('Identificador inválido.'); return id; }
  async put(kind,item){
    this.#assert(); const id=this.#id(kind,item); const envelope=await encryptVaultValue(this.key,item,context(kind,id));
    await this.adapter.put(STORE[kind],{id,envelope,encrypted:true,schemaVersion:1});
    return id;
  }

  async applyBatch({puts=[],deletes=[],metaPuts=[],localCausalUpdate=null,localCausalUpdates=null,purgeProfileId=null,purgeClockKeys=[],expectedEpochFingerprint=null}={}) {
    this.#assert();
    if(!Array.isArray(puts)||!Array.isArray(deletes)||!Array.isArray(metaPuts)||
       (localCausalUpdates!==null&&!Array.isArray(localCausalUpdates))||
       typeof this.adapter.applyBatch!=="function") {
      throw new Error("El adaptador no admite transacciones atómicas; se rechaza la mutación.");
    }
    const encryptedPuts=[];
    for(const entry of puts) {
      const kind=entry?.kind,item=entry?.item,id=this.#id(kind,item);
      const envelope=await encryptVaultValue(this.key,item,context(kind,id));
      encryptedPuts.push({store:STORE[kind],row:{id,envelope,encrypted:true,schemaVersion:1}});
    }
    const safeDeletes=deletes.map(entry=>{
      const kind=entry?.kind,id=entry?.id;
      if(!ALLOWED.has(kind)||typeof id!=="string"||!id.trim()||id.length>512) throw new Error("Eliminación de lote inválida.");
      return {store:STORE[kind],id};
    });
    if(metaPuts.length && typeof this.adapter.applyBatchWithMeta!=="function") throw new Error("El adaptador no admite una actualización atómica de metadatos.");
    if((localCausalUpdate||localCausalUpdates?.length) &&
       (metaPuts.length || this.adapter.supportsLocalCausalUpdate!==true)) {
      throw new Error("El adaptador no admite registrar la mutación local en la frontera causal.");
    }
    if(metaPuts.length) await this.adapter.applyBatchWithMeta({puts:encryptedPuts,deletes:safeDeletes,metaPuts,purgeProfileId,purgeClockKeys,expectedEpochFingerprint});
    else await this.adapter.applyBatch({puts:encryptedPuts,deletes:safeDeletes,localCausalUpdate,localCausalUpdates});
    return {puts:encryptedPuts.length,deletes:safeDeletes.length};
  }
  /**
   * Atomically commits encrypted domain rows and advances one inbox row.
   * Inbox status is durable; packets are retained for audit/replay.
   */
  async applyBatchWithInbox({puts=[],deletes=[],inboxUpdate,causalStateUpdate,expectedEpoch=null}={}) {
    this.#assert();
    if(!Array.isArray(puts)||!Array.isArray(deletes)||typeof this.adapter.applyBatchWithInbox!=="function") {
      throw new Error("El adaptador no admite confirmación atómica del inbox.");
    }
    if(!inboxUpdate||typeof inboxUpdate.id!=="string"||!inboxUpdate.id||
       !["applied","ignored","conflict"].includes(inboxUpdate.status)) {
      throw new Error("Estado de confirmación del inbox inválido.");
    }
    const encryptedPuts=[];
    for(const entry of puts) {
      const kind=entry?.kind,item=entry?.item,id=this.#id(kind,item);
      const envelope=await encryptVaultValue(this.key,item,context(kind,id));
      encryptedPuts.push({store:STORE[kind],row:{id,envelope,encrypted:true,schemaVersion:1}});
    }
    const safeDeletes=deletes.map(entry=>{
      const kind=entry?.kind,id=entry?.id;
      if(!ALLOWED.has(kind)||typeof id!=="string"||!id.trim()||id.length>512) throw new Error("Eliminación de lote inválida.");
      return {store:STORE[kind],id};
    });
    const committed=await this.adapter.applyBatchWithInbox({puts:encryptedPuts,deletes:safeDeletes,inboxUpdate,causalStateUpdate,expectedEpoch});
    return {puts:encryptedPuts.length,deletes:safeDeletes.length,status:committed?.status||inboxUpdate.status,
      idempotent:committed?.idempotent===true};
  }
  async get(kind,id){
    this.#assert(); if(!ALLOWED.has(kind)||typeof id!=='string') throw new Error('Consulta inválida.');
    const row=await this.adapter.get(STORE[kind],id); if(!row) return undefined;
    if(row.encrypted!==true||!row.envelope) throw new Error('Se rechazó un registro que no está cifrado.');
    return decryptVaultValue(this.key,row.envelope,context(kind,id));
  }
  async getAll(kind){
    this.#assert(); if(!ALLOWED.has(kind)) throw new Error('Tipo de almacén no permitido.');
    const rows=await this.adapter.getAll(STORE[kind]); const result=[];
    for(const row of rows){ if(row.encrypted!==true||!row.envelope) throw new Error('El almacén contiene un registro no cifrado.'); result.push(await decryptVaultValue(this.key,row.envelope,context(kind,row.id))); }
    return result;
  }
  async delete(kind,id){
    this.#assert(); if(!ALLOWED.has(kind)||typeof id!=='string'||!id) throw new Error('Eliminación inválida.');
    await this.adapter.delete(STORE[kind],id);
  }
  async clear(kind){
    this.#assert(); if(!ALLOWED.has(kind)) throw new Error('Tipo de almacén no permitido.');
    await this.adapter.clear(STORE[kind]);
  }
}

export const VAULT_REPOSITORY_STORES=STORE;
