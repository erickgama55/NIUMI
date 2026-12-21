/**
 * Deterministic causal comparison for Family Vault mutations.
 * Concurrent writes are surfaced as conflicts, never silently resolved
 * by wall-clock timestamps or device-name ordering.
 */
const DEVICE_ID=/^[A-Za-z0-9_-]{8,128}$/;
const MAX_DEVICES=64;
function validateClock(clock){
 if(!clock||typeof clock!=="object"||Array.isArray(clock))throw new TypeError("Reloj vectorial inválido.");
 const entries=Object.entries(clock);
 if(entries.length<1||entries.length>MAX_DEVICES)throw new Error("Cantidad de contadores vectoriales inválida.");
 for(const [id,count] of entries)if(!DEVICE_ID.test(id)||!Number.isSafeInteger(count)||count<1)throw new Error("Contador vectorial inválido.");
 return clock;
}
export function compareFamilyVaultVectorClocks(left,right){
 validateClock(left);validateClock(right);
 let leftGreater=false,rightGreater=false;
 for(const id of new Set([...Object.keys(left),...Object.keys(right)])){
  const a=left[id]||0,b=right[id]||0;
  if(a>b)leftGreater=true;
  if(b>a)rightGreater=true;
 }
 if(leftGreater&&rightGreater)return "concurrent";
 if(leftGreater)return "dominates";
 if(rightGreater)return "dominated";
 return "equal";
}
/** Decide whether an authenticated incoming mutation may be applied. */
export function decideFamilyVaultMutation({current,incoming}){
 if(!incoming||typeof incoming!=="object"||!current||typeof current!=="object")throw new TypeError("Se requieren ambas mutaciones para reconciliar.");
 for(const field of ["profileId","entity","id"])if(typeof incoming[field]!=="string"||incoming[field]!==current[field])throw new Error("No se pueden comparar mutaciones de perfiles o entidades diferentes.");
 if(typeof incoming.opId!=="string"||typeof current.opId!=="string")throw new Error("Identidad de mutación inválida.");
 if(incoming.opId===current.opId)return Object.freeze({decision:"duplicate",apply:false,terminalStatus:"ignored"});
 const relation=compareFamilyVaultVectorClocks(incoming.clock,current.clock);
 if(relation==="dominates")return Object.freeze({decision:"incoming-newer",apply:true,terminalStatus:"applied"});
 if(relation==="dominated"||relation==="equal")return Object.freeze({decision:"incoming-stale",apply:false,terminalStatus:"ignored"});
 return Object.freeze({decision:"concurrent-conflict",apply:false,terminalStatus:"conflict"});
}
export const FAMILY_VAULT_CAUSAL_CONFLICT_POLICY=Object.freeze({version:1,clock:"vector",concurrent:"explicit-conflict",wallClockTieBreak:false,deviceNameTieBreak:false,automaticConcurrentOverwrite:false});
