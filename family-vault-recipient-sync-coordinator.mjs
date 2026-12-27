/** Authenticated recipient transport for an explicitly granted owner profile. */
import {createFamilyVaultRecipientSyncLocalAdapter} from "./family-vault-recipient-sync-local-adapter.mjs";
import {createFirestoreFamilyVaultRemoteAdapter} from "./firestore-family-vault-remote-adapter.mjs";
import {syncFamilyVaultOnce} from "./family-vault-sync-engine.mjs";
const PROFILE=/^[A-Za-z0-9_-]{1,128}$/;
export function createFamilyVaultRecipientSyncCoordinator({enabled=false,storage,recipientUid,ownerUid,firestoreDb,sdk,limit=50}={}){
 const active=enabled===true;
 if(!active)return Object.freeze({enabled:false,async syncOnce(){return Object.freeze({status:"disabled",uploaded:0,downloaded:0,applied:0,productionSyncActivated:false});}});
 if(!storage||storage.recipientUid!==recipientUid||storage.ownerUid!==ownerUid||!PROFILE.test(storage.profileId||"")||recipientUid===ownerUid)
  throw new Error("La concesión destinataria no coincide con la identidad y el namespace solicitados.");
 if(!recipientUid||!ownerUid||!firestoreDb)throw new Error("Falta el contexto autenticado del destinatario o Firestore.");
 const local=createFamilyVaultRecipientSyncLocalAdapter({storage});
 const remote=createFirestoreFamilyVaultRemoteAdapter({db:firestoreDb,uid:recipientUid,ownerUid,sdk});
 return Object.freeze({enabled:true,async syncOnce(){
  if(limit<1||limit>100||!Number.isInteger(limit))throw new RangeError("Límite de sincronización inválido.");
  const anchor=await remote.readEpochAnchor(storage.profileId);
  const transported=await syncFamilyVaultOnce({profileId:storage.profileId,local,remote,limit,epoch:anchor.epoch});
  const applied=await local.applyPending(storage.profileId,limit);
  return Object.freeze({...transported,status:"recipient-applied",applied:applied.applied,ignored:applied.ignored,conflicts:applied.conflicts,authenticated:applied.authenticated,productionSyncActivated:false});
 }});
}
export const FAMILY_VAULT_RECIPIENT_SYNC_COORDINATOR=Object.freeze({version:1,recipientAuthenticatedTransport:true,ownerNamespaceScoped:true,recipientLocalEncryptedInbox:true,causalApply:true,productionSyncActivated:false});
