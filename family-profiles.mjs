/**
 * NIÚMI local family-profile access gate.
 *
 * PINs are salted PBKDF2 verifiers, never stored in plaintext. A six-digit PIN
 * is still low entropy: this module is an on-device UI access gate, NOT an
 * independent encryption key or a security boundary against the device owner.
 * Profile data must remain protected by the vault DEK.
 */
const VERSION = 1;
const ITERATIONS = 310000;
const LOCK_BASE_MS = 30_000;
const LOCK_MAX_MS = 15 * 60_000;
const encoder = new TextEncoder();

function subtle() {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto seguro no está disponible.");
  return globalThis.crypto.subtle;
}
const WEAK_PINS = new Set(["000000","111111","222222","333333","444444","555555","666666","777777","888888","999999","123456","654321","012345","543210","121212","123123","111222","000111","123321"]);
function validatePin(pin) {
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) {
    throw new Error("El PIN debe contener exactamente seis dígitos.");
  }
}
function validateNewPin(pin) {
  validatePin(pin);
  if (WEAK_PINS.has(pin)) throw new Error("Ese PIN es demasiado fácil de adivinar. Elige otro de seis dígitos.");
}
async function assertPinNotReused(state, pin, exceptProfileId = null) {
  if (await verifyPinCredential(pin, state.masterPin)) {
    throw new Error("El PIN individual no puede ser igual al PIN maestro.");
  }
  for (const profile of state.profiles) {
    if (profile.id === exceptProfileId) continue;
    if (await verifyPinCredential(pin, profile.pin)) {
      throw new Error("Ese PIN ya lo usa otro perfil. Cada integrante debe tener un PIN distinto.");
    }
  }
}
function cleanProfileName(name) {
  const cleanName = String(name || "").trim();
  if (!cleanName || cleanName.length > 50) throw new Error("El nombre debe tener entre 1 y 50 caracteres.");
  return cleanName;
}
function assertNameAvailable(state, cleanName, exceptProfileId = null) {
  const folded = cleanName.toLocaleLowerCase("es");
  if (folded === "perfil principal" || state.profiles.some(profile =>
      profile.id !== exceptProfileId && String(profile.name || "").trim().toLocaleLowerCase("es") === folded)) {
    throw new Error("Ya existe un perfil con ese nombre. Usa un nombre distinto para no confundirlos.");
  }
}
function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function base64ToBytes(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error("Credencial PIN inválida.");
  }
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}
async function derive(pin, salt) {
  const material = await subtle().importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" }, material, 256
  ));
}
function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
function normalizeGuard(guard = {}) {
  return {
    failedAttempts: Number.isInteger(guard.failedAttempts) && guard.failedAttempts >= 0 ? guard.failedAttempts : 0,
    lockedUntil: Number.isFinite(Date.parse(guard.lockedUntil || "")) ? guard.lockedUntil : null
  };
}
function lockDuration(failures) {
  return Math.min(LOCK_BASE_MS * (2 ** Math.max(0, failures - 5)), LOCK_MAX_MS);
}
function recordFailure(guard, now) {
  const failedAttempts = guard.failedAttempts + 1;
  return {
    failedAttempts,
    lockedUntil: failedAttempts >= 5 ? new Date(now + lockDuration(failedAttempts)).toISOString() : null
  };
}
function resetGuard() {
  return { failedAttempts: 0, lockedUntil: null };
}
function validateState(state) {
  if (!state || state.version !== VERSION || !state.masterPin || !Array.isArray(state.profiles)) {
    throw new Error("Configuración familiar incompatible o incompleta.");
  }
  const ids = new Set();
  for (const profile of state.profiles) {
    if (!profile || typeof profile.id !== "string" || !profile.id || ids.has(profile.id)) {
      throw new Error("Hay perfiles familiares duplicados o inválidos.");
    }
    ids.add(profile.id);
  }
}
export async function createPinCredential(pin) {
  validateNewPin(pin);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt);
  return { version: VERSION, algorithm: "PBKDF2-SHA256", iterations: ITERATIONS,
    salt: bytesToBase64(salt), hash: bytesToBase64(hash) };
}
export async function verifyPinCredential(pin, credential) {
  try {
    validatePin(pin);
    if (credential?.version !== VERSION || credential.algorithm !== "PBKDF2-SHA256" ||
        credential.iterations !== ITERATIONS) return false;
    const salt = base64ToBytes(credential.salt);
    const expected = base64ToBytes(credential.hash);
    if (salt.length !== 16 || expected.length !== 32) return false;
    const actual = await derive(pin, salt);
    return equalBytes(actual, expected);
  } catch {
    return false;
  }
}
export async function createFamilyAccessState(masterPin) {
  return { version: VERSION, masterPin: await createPinCredential(masterPin), masterGuard: resetGuard(), profiles: [] };
}
export async function addFamilyProfile(state, { name, pin }) {
  validateState(state);
  const cleanName = cleanProfileName(name);
  assertNameAvailable(state, cleanName);
  validateNewPin(pin);
  await assertPinNotReused(state, pin);
  const id = `profile_${crypto.randomUUID()}`;
  const profile = { id, name: cleanName, pin: await createPinCredential(pin), pinGuard: resetGuard(), createdAt: new Date().toISOString() };
  return { ...state, profiles: [...state.profiles, profile] };
}
export async function authenticateFamilyProfile(state, profileId, pin, now = Date.now()) {
  validateState(state);
  const index = state.profiles.findIndex(profile => profile.id === profileId);
  if (index < 0) throw new Error("El perfil solicitado no existe.");
  const profile = state.profiles[index];
  const guard = normalizeGuard(profile.pinGuard);
  if (guard.lockedUntil && Date.parse(guard.lockedUntil) > now) {
    return { authenticated: false, reason: "locked", retryAt: guard.lockedUntil, state };
  }
  const valid = await verifyPinCredential(pin, profile.pin);
  const nextProfile = { ...profile, pinGuard: valid ? resetGuard() : recordFailure(guard, now) };
  const profiles = state.profiles.map((item, i) => i === index ? nextProfile : item);
  return { authenticated: valid, reason: valid ? "ok" : "invalid", profileId: valid ? profileId : null,
    state: { ...state, profiles } };
}
export async function authenticateFamilyAdmin(state, masterPin, now = Date.now()) {
  validateState(state);
  const guard = normalizeGuard(state.masterGuard);
  if (guard.lockedUntil && Date.parse(guard.lockedUntil) > now) {
    return { authenticated: false, reason: "locked", retryAt: guard.lockedUntil, state };
  }
  const valid = await verifyPinCredential(masterPin, state.masterPin);
  return { authenticated: valid, reason: valid ? "ok" : "invalid",
    state: { ...state, masterGuard: valid ? resetGuard() : recordFailure(guard, now) } };
}
export async function resetFamilyProfilePin(state, profileId, masterPin, newPin, now = Date.now()) {
  const admin = await authenticateFamilyAdmin(state, masterPin, now);
  if (!admin.authenticated) return { reset: false, reason: admin.reason, state: admin.state, retryAt: admin.retryAt || null };
  const index = admin.state.profiles.findIndex(profile => profile.id === profileId);
  if (index < 0) throw new Error("El perfil solicitado no existe.");
  validateNewPin(newPin);
  await assertPinNotReused(admin.state, newPin, profileId);
  const profiles = [...admin.state.profiles];
  profiles[index] = { ...profiles[index], pin: await createPinCredential(newPin), pinGuard: resetGuard(), pinUpdatedAt: new Date(now).toISOString() };
  return { reset: true, state: { ...admin.state, profiles } };
}
export async function renameFamilyProfile(state, profileId, masterPin, newName, now = Date.now()) {
  const admin = await authenticateFamilyAdmin(state, masterPin, now);
  if (!admin.authenticated) return { renamed: false, reason: admin.reason, state: admin.state, retryAt: admin.retryAt || null };
  const index = admin.state.profiles.findIndex(profile => profile.id === profileId);
  if (index < 0) throw new Error("El perfil solicitado no existe.");
  const cleanName = cleanProfileName(newName);
  assertNameAvailable(admin.state, cleanName, profileId);
  const profiles = admin.state.profiles.map((profile, i) =>
    i === index ? { ...profile, name: cleanName, renamedAt: new Date(now).toISOString() } : profile);
  return { renamed: true, state: { ...admin.state, profiles } };
}
export async function rotateFamilyMasterPin(state, currentMasterPin, newMasterPin, now = Date.now()) {
  const admin = await authenticateFamilyAdmin(state, currentMasterPin, now);
  if (!admin.authenticated) return { rotated: false, reason: admin.reason, state: admin.state, retryAt: admin.retryAt || null };
  validateNewPin(newMasterPin);
  if (await verifyPinCredential(newMasterPin, admin.state.masterPin)) {
    throw new Error("El PIN maestro nuevo debe ser distinto del actual.");
  }
  for (const profile of admin.state.profiles) {
    if (await verifyPinCredential(newMasterPin, profile.pin)) {
      throw new Error("El PIN maestro no puede coincidir con el PIN de un integrante.");
    }
  }
  return { rotated: true, state: { ...admin.state,
    masterPin: await createPinCredential(newMasterPin), masterGuard: resetGuard(),
    masterPinUpdatedAt: new Date(now).toISOString() } };
}
export async function removeFamilyProfileFromState(state, profileId, masterPin, now = Date.now()) {
  const admin = await authenticateFamilyAdmin(state, masterPin, now);
  if (!admin.authenticated) return { removed: false, reason: admin.reason, state: admin.state, retryAt: admin.retryAt || null };
  if (profileId === "owner") throw new Error("El perfil principal no se puede eliminar.");
  if (!admin.state.profiles.some(profile => profile.id === profileId)) {
    throw new Error("El perfil solicitado no existe.");
  }
  return { removed: true, state: { ...admin.state,
    profiles: admin.state.profiles.filter(profile => profile.id !== profileId) } };
}
export const FAMILY_PIN_POLICY = Object.freeze({
  version: VERSION, iterations: ITERATIONS, digits: 6, maxFailedAttempts: 5,
  initialLockMs: LOCK_BASE_MS, maxLockMs: LOCK_MAX_MS,
  securityNote: "PIN de acceso local; no sustituye el cifrado de la bóveda."
});
