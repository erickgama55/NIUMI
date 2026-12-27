/**
 * Family profile keyring and PIN-gated unlock orchestration.
 *
 * The PIN verifier is checked before a profile key is loaded into the
 * application keyring. The administrator verifier unlocks all profile keys.
 * This is an application access-control layer, not protection against an
 * administrator/device owner who already controls the primary vault key.
 */
import {
  createFamilyProfileDataKey,
  unlockFamilyProfileDataKey
} from "./family-profile-crypto.mjs";
import {
  createFamilyAccessState,
  addFamilyProfile,
  authenticateFamilyProfile,
  authenticateFamilyAdmin,
  resetFamilyProfilePin
} from "./family-profiles.mjs";

export class FamilyProfileKeyring {
  constructor({ familyVaultKey, descriptors = {} }) {
    if (!familyVaultKey) throw new TypeError("La bóveda familiar debe estar desbloqueada.");
    this.familyVaultKey = familyVaultKey;
    this.descriptors = new Map(Object.entries(descriptors));
    this.keys = new Map();
    this.activeProfileId = null;
    this.adminAccess = false;
    this.disposed = false;
  }
  #assertUsable() {
    if (this.disposed) throw new Error("La sesión de claves fue invalidada; desbloquea de nuevo con tu credencial.");
  }
  async create(profileId) {
    this.#assertUsable();
    if (this.descriptors.has(profileId)) throw new Error("El perfil ya tiene una clave independiente.");
    const created = await createFamilyProfileDataKey(profileId,this.familyVaultKey);
    this.descriptors.set(profileId,created.descriptor);
    this.keys.clear();
    this.keys.set(profileId,created.key);
    this.activeProfileId = profileId;
    this.adminAccess = false;
    return created.descriptor;
  }
  register(profileId,descriptor) {
    this.#assertUsable();
    if (!descriptor || descriptor.profileId !== profileId) throw new Error("Descriptor de clave incompatible.");
    this.descriptors.set(profileId,descriptor);
  }
  async unlockProfile(profileId) {
    this.#assertUsable();
    const descriptor=this.descriptors.get(profileId);
    if (!descriptor) throw new Error("Este perfil todavía no tiene una clave de datos.");
    const key=await unlockFamilyProfileDataKey(profileId,descriptor,this.familyVaultKey);
    this.keys.clear();
    this.keys.set(profileId,key);
    this.activeProfileId=profileId;
    this.adminAccess=false;
    return key;
  }
  async unlockAllForAdministrator() {
    this.#assertUsable();
    const unlocked=new Map();
    for(const [profileId,descriptor] of this.descriptors) {
      unlocked.set(profileId,await unlockFamilyProfileDataKey(profileId,descriptor,this.familyVaultKey));
    }
    this.keys=unlocked;
    this.activeProfileId=null;
    this.adminAccess=true;
    return [...unlocked.keys()];
  }
  getKey(profileId) {
    this.#assertUsable();
    if(!this.keys.has(profileId)) throw new Error("La clave de este perfil no está desbloqueada.");
    if(!this.adminAccess && this.activeProfileId!==profileId) throw new Error("La clave solicitada no pertenece al perfil activo.");
    return this.keys.get(profileId);
  }
  getDescriptor(profileId) { return this.descriptors.get(profileId) || null; }
  exportDescriptors() { return Object.fromEntries(this.descriptors.entries()); }
  // Soft lock: drops loaded profile keys but keeps the family key and
  // descriptors so an in-flight, already PIN-authenticated transition
  // (administrator validation -> destination profile) can unlock exactly
  // one profile. It is NOT a session boundary by itself.
  lock() {
    this.keys.clear();
    this.activeProfileId=null;
    this.adminAccess=false;
  }
  // Terminal invalidation for a session boundary (runtime lock, failed
  // activation, rotation). A stale reference can never revive profile keys
  // from this object again: the family key reference and every descriptor
  // are dropped and every unlock path fails closed.
  dispose() {
    this.lock();
    this.familyVaultKey=null;
    this.descriptors.clear();
    this.disposed=true;
  }
}

export async function createFamilyAccessWithOwner(masterPin,familyVaultKey) {
  const state=await createFamilyAccessState(masterPin);
  const keyring=new FamilyProfileKeyring({familyVaultKey});
  const ownerDataKey=await keyring.create("owner");
  return {state:{...state,ownerDataKey},keyring};
}

export async function addFamilyProfileWithDataKey(state,{name,pin},keyring) {
  if(!(keyring instanceof FamilyProfileKeyring)) throw new TypeError("Se requiere el llavero familiar.");
  const next=await addFamilyProfile(state,{name,pin});
  const profile=next.profiles[next.profiles.length-1];
  const dataKey=await keyring.create(profile.id);
  keyring.lock();
  const profiles=next.profiles.map(item=>item.id===profile.id?{...item,dataKey}:item);
  return {...next,profiles};
}

export async function authenticateAndUnlockFamilyProfile(state,profileId,pin,keyring,now=Date.now()) {
  if(!(keyring instanceof FamilyProfileKeyring)) throw new TypeError("Se requiere el llavero familiar.");
  const result=await authenticateFamilyProfile(state,profileId,pin,now);
  if(result.authenticated) await keyring.unlockProfile(profileId);
  return {...result,activeProfileId:result.authenticated?profileId:null};
}

export async function authenticateAdminAndUnlockAll(state,masterPin,keyring,now=Date.now()) {
  if(!(keyring instanceof FamilyProfileKeyring)) throw new TypeError("Se requiere el llavero familiar.");
  const result=await authenticateFamilyAdmin(state,masterPin,now);
  if(result.authenticated) await keyring.unlockAllForAdministrator();
  return {...result,activeProfileId:result.authenticated?"admin":null};
}

export async function resetFamilyPinAsAdministrator(state,profileId,masterPin,newPin,now=Date.now()) {
  return resetFamilyProfilePin(state,profileId,masterPin,newPin,now);
}

/**
 * Adds independent data-key descriptors to a legacy family access state.
 * Call only after the family administrator has authenticated. Existing
 * descriptors are preserved; missing keys are generated once and returned
 * for persistence by the caller. No profile data is migrated by this helper.
 */
export async function ensureFamilyProfileDataKeys(state,keyring) {
  if (!state || !Array.isArray(state.profiles) || !(keyring instanceof FamilyProfileKeyring)) {
    throw new TypeError("Estado familiar o llavero inválido.");
  }
  const next={...state,profiles:[...state.profiles]};
  if(next.ownerDataKey) keyring.register("owner",next.ownerDataKey);
  else next.ownerDataKey=await keyring.create("owner");
  next.profiles=next.profiles.map(profile=>({...profile}));
  for(let i=0;i<next.profiles.length;i++) {
    const profile=next.profiles[i];
    if(profile.dataKey) keyring.register(profile.id,profile.dataKey);
    else {
      const descriptor=await keyring.create(profile.id);
      next.profiles[i]={...profile,dataKey:descriptor};
    }
  }
  keyring.lock();
  return next;
}

/** Collects JSON-safe key descriptors persisted with the family access state. */
export function familyProfileDescriptorsFromState(state) {
  if (!state || !Array.isArray(state.profiles)) throw new TypeError("Estado familiar inválido.");
  const descriptors = {};
  if (state.ownerDataKey) descriptors.owner = state.ownerDataKey;
  for (const profile of state.profiles) {
    if (profile?.dataKey) descriptors[profile.id] = profile.dataKey;
  }
  return descriptors;
}
