/**
 * Persistent, per-entity vector-clock reservations for Family Vault.
 * Entity identifiers are SHA-256 hashed before being used as IndexedDB keys.
 * Counters are metadata only; domain values and profile keys are never stored here.
 */
const DEVICE_ID=/^[A-Za-z0-9_-]{8,128}$/;
const PROFILE_ID=/^[A-Za-z0-9_-]{1,128}$/;
const MAX_DEVICES=64;
function assertClock(clock) {
  if(!clock||typeof clock!=="object"||Array.isArray(clock)) throw new Error("Reloj vectorial inválido.");
  const entries=Object.entries(clock);
  if(entries.length>MAX_DEVICES) throw new Error("El reloj vectorial excede el límite de dispositivos.");
  for(const [id,count] of entries) if(!DEVICE_ID.test(id)||!Number.isSafeInteger(count)||count<1) throw new Error("Contador vectorial inválido.");
}
const requestValue=request=>new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("Error al reservar el reloj vectorial."));
});
const transactionDone=tx=>new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||new Error("Reserva vectorial abortada."));
  tx.onerror=()=>reject(tx.error||new Error("Error en reserva vectorial."));
});
export async function familyVaultClockKey(profileId,entityId,epochId=null) {
  if(epochId!==null&&!/^[0-9a-f]{64}$/.test(epochId)) throw new Error("Identidad de época inválida para reloj causal.");
  const bytes=new TextEncoder().encode(epochId
    ? "niumi-family-clock/v2/"+epochId+"/"+profileId+"/"+entityId
    : "niumi-family-clock/v1/"+profileId+"/"+entityId);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return "clock:"+Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
}
/**
 * Atomically merges observed causal history and reserves the next local tick.
 * A crash after reservation can leave a harmless counter gap, never a duplicate.
 */
export async function reserveFamilyVaultVectorClock(db,{profileId,entityId,deviceId,observedClock=null,epochId=null}) {
  if(!PROFILE_ID.test(profileId||"")||typeof entityId!=="string"||!entityId||entityId.length>512||!DEVICE_ID.test(deviceId||"")) {
    throw new Error("Identidad de perfil, entidad o dispositivo inválida.");
  }
  if(observedClock!==null) assertClock(observedClock);
  if(!db?.objectStoreNames?.contains?.("profileVaultClocks")) throw new Error("Falta el almacén persistente de relojes vectoriales.");
  const id=await familyVaultClockKey(profileId,entityId,epochId);
  const tx=db.transaction("profileVaultClocks","readwrite"),done=transactionDone(tx);
  const store=tx.objectStore("profileVaultClocks");
  try {
    const current=await requestValue(store.get(id));
    if(current&&(current.epochId??null)!==epochId) throw new Error("El reloj causal persistido pertenece a otra época.");
    const clock=new Map(Object.entries(current?.clock||{}));
    assertClock(Object.fromEntries(clock));
    for(const [remoteId,count] of Object.entries(observedClock||{})) clock.set(remoteId,Math.max(clock.get(remoteId)||0,count));
    if(clock.size>MAX_DEVICES) throw new Error("La unión de relojes causales excede el límite de dispositivos.");
    if(!clock.has(deviceId)&&clock.size>=MAX_DEVICES) throw new Error("Se alcanzó el máximo de dispositivos causales.");
    clock.set(deviceId,(clock.get(deviceId)||0)+1);
    const result=Object.freeze(Object.fromEntries([...clock.entries()].sort(([a],[b])=>a.localeCompare(b))));
    store.put({...current,id,clock:result,version:epochId?2:1,...(epochId?{epochId}:{})});
    await done;
    return result;
  } catch(error) {
    try{tx.abort();}catch{}
    try{await done;}catch{}
    throw error;
  }
}
export const FAMILY_VAULT_VECTOR_CLOCK_STORE=Object.freeze({version:2,atomicReservation:true,entityIdsHashed:true,storesPlaintext:false,epochNamespacedWhenEpochSupplied:true});
