export function createFamilyVaultActiveStorageContext() {
  let active = null;
  return Object.freeze({
    activate({ownerUid,recipientUid,profileId,storage,onboarding,previousProfileId="owner"}={}) {
      if(active) throw new Error("Ya hay un perfil compartido abierto; ciérralo antes de cambiar de concesión.");
      if(typeof ownerUid!=="string"||!ownerUid||typeof recipientUid!=="string"||!recipientUid||ownerUid===recipientUid||
         typeof profileId!=="string"||!profileId||!storage||
         !["saveRecord","allRecords","getRecord","deleteRecord","getPreference","setPreference"].every(k=>typeof storage[k]==="function"))
        throw new Error("Contexto de almacenamiento compartido incompleto o inválido.");
      active=Object.freeze({ownerUid,recipientUid,profileId,storage,onboarding,previousProfileId});
      return Object.freeze({ownerUid,recipientUid,profileId});
    },
    resolve(profileId){if(!active)return null;if(profileId!==active.profileId)throw new Error("El perfil solicitado no coincide con la concesión compartida abierta.");return active.storage;},
    get current(){return active;},get isActive(){return !!active;},
    clear(){const previous=active;active=null;try{previous?.onboarding?.lock?.();}catch{}return previous;},
    assertOwner(operation="esta operación"){if(active)throw new Error("Cierra el perfil compartido antes de ejecutar "+operation+" en la bóveda propietaria.");}
  });
}

export function clearFamilyVaultRecipientContextAndRestoreLocalProfile({context,setActiveProfileId,setCloseButtonDisabled}={}) {
  if(!context||typeof context.isActive!=="boolean"||typeof context.clear!=="function") {
    throw new TypeError("Se requiere el contexto activo de almacenamiento destinatario.");
  }
  if(!context.isActive)return false;
  const previous=context.clear();
  if(typeof setActiveProfileId==="function")setActiveProfileId(previous?.previousProfileId||"owner");
  if(typeof setCloseButtonDisabled==="function")setCloseButtonDisabled(true);
  return true;
}
