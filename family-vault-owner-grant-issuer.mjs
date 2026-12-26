/**
 * Owner-side orchestration for one explicit Family Vault recipient grant.
 *
 * The caller supplies an authenticated owner-binding assertion and the exact
 * accepted invitation/device identity. Epoch metadata is always read from the
 * owner's Firestore adapter; it is never accepted from UI input.
 */
import { issueFamilyVaultRecipientGrant } from "./family-vault-recipient-onboarding.mjs";

function assertUid(value,label) {
  if(typeof value!=="string"||!value.trim()||value.length>128) throw new Error(label+" inválido.");
}
function assertProfileId(value) {
  if(typeof value!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new Error("Identificador de perfil inválido.");
}
function assertKeyId(value) {
  if(typeof value!=="string"||!/^[A-Za-z0-9_-]{8,128}$/.test(value)) throw new Error("Identificador de dispositivo inválido.");
}
function assertAdapter(adapter) {
  if(!adapter||typeof adapter.getActiveRecipientMembership!=="function"||
     typeof adapter.getCurrentEpoch!=="function"||typeof adapter.getPublicKey!=="function"||
     typeof adapter.createGrant!=="function") {
    throw new TypeError("Se requiere el adaptador autenticado de concesiones del propietario.");
  }
}

export function createFamilyVaultOwnerGrantIssuer({runtime,ownerAdapter,ownerUid,assertOwnerIdentity}={}) {
  assertUid(ownerUid,"UID propietario");
  assertAdapter(ownerAdapter);
  if(!runtime||typeof assertOwnerIdentity!=="function") {
    throw new TypeError("Se requiere runtime y validación explícita de identidad propietaria.");
  }
  return Object.freeze({
    async issue({recipientUid,profileId,inviteId,keyId}={}) {
      assertUid(recipientUid,"UID destinatario");
      assertProfileId(profileId);
      assertKeyId(keyId);
      if(recipientUid===ownerUid||typeof inviteId!=="string"||!inviteId.trim()||inviteId.length>256) {
        throw new Error("La invitación o el destinatario no son válidos.");
      }
      if(runtime.state!=="ready"||runtime.activeProfileId!==profileId||
         !Number.isSafeInteger(runtime.sessionGeneration)) {
        throw new Error("Desbloquea exactamente el perfil que vas a compartir.");
      }
      const generation=runtime.sessionGeneration;
      await assertOwnerIdentity(ownerUid);
      if(runtime.state!=="ready"||runtime.activeProfileId!==profileId||runtime.sessionGeneration!==generation) {
        throw new Error("La sesión cambió durante la validación de identidad propietaria.");
      }
      await ownerAdapter.getActiveRecipientMembership({ownerUid,recipientUid,inviteId});
      if(runtime.state!=="ready"||runtime.activeProfileId!==profileId||runtime.sessionGeneration!==generation) {
        throw new Error("La sesión cambió al validar la membresía destinataria.");
      }
      const current=await ownerAdapter.getCurrentEpoch({ownerUid,profileId});
      if(runtime.state!=="ready"||runtime.activeProfileId!==profileId||runtime.sessionGeneration!==generation) {
        throw new Error("La sesión cambió al consultar la época vigente.");
      }
      if(!current||current.ownerUid!==ownerUid||current.profileId!==profileId||
         !Number.isSafeInteger(current.epoch)||current.epoch<1||
         !Number.isSafeInteger(current.keyVersion)||current.keyVersion<1) {
        throw new Error("El adaptador no devolvió metadatos vigentes y válidos del perfil.");
      }
      return issueFamilyVaultRecipientGrant({
        runtime,ownerAdapter,ownerUid,recipientUid,profileId,inviteId,keyId,
        epoch:current.epoch,keyVersion:current.keyVersion
      });
    }
  });
}

export const FAMILY_VAULT_OWNER_GRANT_ISSUER=Object.freeze({
  version:1,
  requiresExplicitOwnerIdentityAssertion:true,
  readsCurrentEpochFromOwnerAdapter:true,
  acceptsEpochFromCaller:false,
  automaticSyncEnabled:false,
  productionSyncEnabled:false
});
