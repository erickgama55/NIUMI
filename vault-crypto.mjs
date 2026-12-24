/** NIÚMI vault cryptography v1.
 * Browser WebCrypto only. Password/recovery material never leaves the device.
 * The data-encryption key (DEK) is random; credentials only wrap the DEK.
 *
 * Rotation semantics (audited 2026-12-22): rotateVaultRecoveryKey() and
 * changeVaultPassword() only re-wrap the SAME DEK. The old credential no
 * longer opens the new descriptor, but an old credential combined with a
 * copied old descriptor still recovers the DEK and therefore decrypts data
 * written after the rotation. True DEK rotation (new DEK + re-encrypting
 * every row, profile-key descriptor and device-unlock record) does not
 * exist yet; do not present re-wrapping as revocation of a leaked DEK.
 */
import { importFamilyVaultEpochKeyMaterial } from "./family-vault-epoch-crypto.mjs";
const VERSION = 1;
const ITERATIONS = 310000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const subtle = () => {
  if (!globalThis.crypto?.subtle) throw new Error("Este dispositivo no ofrece WebCrypto seguro.");
  return globalThis.crypto.subtle;
};
const random = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = bytes => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = value => {
  if (typeof value !== "string" || value.length > 2_000_000) throw new Error("Paquete de bóveda inválido.");
  const s = atob(value);
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
const hex = bytes => [...bytes].map(x => x.toString(16).padStart(2, "0")).join("");
const unhex = value => {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/i.test(value)) throw new Error("Clave de recuperación inválida.");
  return Uint8Array.from(value.match(/.{2}/g), x => parseInt(x, 16));
};
function assertPassword(password) {
  if (typeof password !== "string" || [...password].length < 8) throw new Error("La contraseña de la bóveda debe tener al menos 8 caracteres.");
  if (encoder.encode(password).length > 1024) throw new Error("La contraseña es demasiado larga.");
}
async function passwordKey(password, salt) {
  assertPassword(password);
  const material = await subtle().importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({name:"PBKDF2",salt,iterations:ITERATIONS,hash:"SHA-256"}, material,
    {name:"AES-GCM",length:256}, false, ["encrypt","decrypt"]);
}
async function wrap(rawDek, wrappingKey, purpose) {
  const iv = random(12);
  const ciphertext = await subtle().encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(`NIUMI-VAULT:${VERSION}:${purpose}`)}, wrappingKey, rawDek);
  return {iv:b64(iv),data:b64(new Uint8Array(ciphertext))};
}
async function unwrap(wrapped, wrappingKey, purpose) {
  try {
    const raw = await subtle().decrypt({name:"AES-GCM",iv:unb64(wrapped.iv),additionalData:encoder.encode(`NIUMI-VAULT:${VERSION}:${purpose}`)}, wrappingKey, unb64(wrapped.data));
    if (raw.byteLength !== 32) throw new Error("Clave maestra inválida.");
    return new Uint8Array(raw);
  } catch { throw new Error("Contraseña o clave de recuperación incorrecta, o bóveda dañada."); }
}
async function importDek(raw) {
  return subtle().importKey("raw", raw, {name:"AES-GCM",length:256}, false, ["encrypt","decrypt"]);
}
async function passwordWrapper(rawDek, password) {
  const salt = random(16), key = await passwordKey(password, salt);
  return {kdf:"PBKDF2-SHA256",iterations:ITERATIONS,salt:b64(salt),...(await wrap(rawDek,key,"password"))};
}
async function recoveryWrapper(rawDek, recoveryBytes) {
  const key = await subtle().importKey("raw", recoveryBytes, {name:"AES-GCM"}, false, ["encrypt","decrypt"]);
  return {...(await wrap(rawDek,key,"recovery"))};
}
function vaultKeyGenerationId(vault) {
  // Legacy descriptors retain a deterministic compatibility identity. New
  // descriptors always carry a random generation ID independent of createdAt.
  return typeof vault?.keyGenerationId === "string" ? vault.keyGenerationId : `legacy:${vault?.createdAt}`;
}
function validateVault(vault) {
  if (!vault || vault.application !== "NIUMI-VAULT" || vault.version !== VERSION ||
      vault.cipher !== "AES-256-GCM" ||
      (vault.keyGenerationId !== undefined && !/^[0-9a-f]{64}$/.test(vault.keyGenerationId)) ||
      vault.passwordWrap?.kdf !== "PBKDF2-SHA256" ||
      vault.passwordWrap.iterations !== ITERATIONS || !vault.recoveryWrap) throw new Error("Formato de bóveda no compatible.");
  const salt = unb64(vault.passwordWrap.salt);
  if (salt.length !== 16) throw new Error("Salt de bóveda inválido.");
}
export async function createVault(password) {
  const { epochKeyMaterial, ...created } = await createVaultSession(password);
  return created;
}
/**
 * Session variant: also returns the non-extractable HKDF epoch-key
 * material derived from the transient raw DEK before zeroization.
 * Raw DEK bytes never leave this module; the material is never persisted.
 */
export async function createVaultSession(password) {
  assertPassword(password);
  const rawDek = random(32), recoveryBytes = random(32);
  try {
    const vault = {application:"NIUMI-VAULT",version:VERSION,cipher:"AES-256-GCM",
      passwordWrap:await passwordWrapper(rawDek,password), recoveryWrap:await recoveryWrapper(rawDek,recoveryBytes),
      createdAt:new Date().toISOString(),keyGenerationId:hex(random(32))};
    const key = await importDek(rawDek);
    const epochKeyMaterial = await importFamilyVaultEpochKeyMaterial(rawDek);
    return {vault,key,epochKeyMaterial,recoveryKey:hex(recoveryBytes)};
  } finally {
    rawDek.fill(0);
    recoveryBytes.fill(0);
  }
}
async function importSessionAndZeroizeDek(rawDek) {
  try {
    const key = await importDek(rawDek);
    const epochKeyMaterial = await importFamilyVaultEpochKeyMaterial(rawDek);
    return { key, epochKeyMaterial };
  } finally { rawDek.fill(0); }
}
export async function unlockVaultWithPassword(vault,password) {
  return (await unlockVaultSessionWithPassword(vault,password)).key;
}
export async function unlockVaultSessionWithPassword(vault,password) {
  validateVault(vault);
  const key = await passwordKey(password,unb64(vault.passwordWrap.salt));
  const rawDek = await unwrap(vault.passwordWrap,key,"password");
  return importSessionAndZeroizeDek(rawDek);
}
export async function rotateVaultRecoveryKey(vault,password) {
  validateVault(vault);
  const wrappingKey = await passwordKey(password,unb64(vault.passwordWrap.salt));
  const rawDek = await unwrap(vault.passwordWrap,wrappingKey,"password");
  const recoveryBytes = random(32);
  try {
    const recoveryWrap = await recoveryWrapper(rawDek,recoveryBytes);
    return { vault:{...vault,recoveryWrap,recoveryUpdatedAt:new Date().toISOString()}, recoveryKey:hex(recoveryBytes) };
  } finally { rawDek.fill(0); recoveryBytes.fill(0); }
}
export async function unlockVaultWithRecovery(vault,recoveryKey) {
  return (await unlockVaultSessionWithRecovery(vault,recoveryKey)).key;
}
export async function unlockVaultSessionWithRecovery(vault,recoveryKey) {
  validateVault(vault);
  const raw = unhex(recoveryKey);
  let key;
  try {
    key = await subtle().importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
  } finally {
    raw.fill(0);
  }
  const rawDek = await unwrap(vault.recoveryWrap,key,"recovery");
  return importSessionAndZeroizeDek(rawDek);
}
/**
 * Prepare a fresh cryptographic generation after authenticating the current
 * descriptor. This helper deliberately does NOT migrate or activate storage.
 * Callers must re-encrypt and verify every dependent store before installing
 * the returned descriptor. The old descriptor and old DEK remain valid for
 * historical copies; this function does not revoke already-exported secrets.
 */
export async function createVaultRotationSession(vault, currentPassword) {
  validateVault(vault);
  const wrappingKey = await passwordKey(currentPassword, unb64(vault.passwordWrap.salt));
  const authenticatedDek = await unwrap(vault.passwordWrap, wrappingKey, "password");
  authenticatedDek.fill(0);

  const rawDek = random(32);
  const recoveryBytes = random(32);
  try {
    const nextVault = {
      application: "NIUMI-VAULT",
      version: VERSION,
      cipher: "AES-256-GCM",
      passwordWrap: await passwordWrapper(rawDek, currentPassword),
      recoveryWrap: await recoveryWrapper(rawDek, recoveryBytes),
      createdAt: vault.createdAt,
      updatedAt: new Date().toISOString(),
      keyGenerationId: hex(random(32))
    };
    if (nextVault.keyGenerationId === vaultKeyGenerationId(vault)) {
      throw new Error("No se pudo generar una identidad criptográfica nueva.");
    }
    const key = await importDek(rawDek);
    const epochKeyMaterial = await importFamilyVaultEpochKeyMaterial(rawDek);
    return Object.freeze({
      vault: nextVault,
      key,
      epochKeyMaterial,
      recoveryKey: hex(recoveryBytes),
      previousKeyGenerationId: vaultKeyGenerationId(vault),
      keyGenerationId: nextVault.keyGenerationId,
      requiresFullDataReencryption: true,
      activatesNothing: true
    });
  } finally {
    rawDek.fill(0);
    recoveryBytes.fill(0);
  }
}

export async function changeVaultPassword(vault, currentPassword, newPassword) {
  validateVault(vault); assertPassword(newPassword);
  const oldWrappingKey = await passwordKey(currentPassword, unb64(vault.passwordWrap.salt));
  const rawDek = await unwrap(vault.passwordWrap, oldWrappingKey, "password");
  try { return {...vault,passwordWrap:await passwordWrapper(rawDek,newPassword),updatedAt:new Date().toISOString()}; }
  finally { rawDek.fill(0); }
}
export async function encryptVaultValue(key,value,context) {
  if (typeof context !== "string" || !context || context.length > 512) throw new Error("Contexto de cifrado inválido.");
  const iv = random(12), aad = encoder.encode(`NIUMI-VAULT:${VERSION}:${context}`);
  const plaintext = encoder.encode(JSON.stringify(value));
  const ciphertext = await subtle().encrypt({name:"AES-GCM",iv,additionalData:aad},key,plaintext);
  return {application:"NIUMI-VAULT-DATA",version:VERSION,cipher:"AES-256-GCM",iv:b64(iv),data:b64(new Uint8Array(ciphertext))};
}
export async function decryptVaultValue(key,envelope,context) {
  if (!envelope || envelope.application !== "NIUMI-VAULT-DATA" || envelope.version !== VERSION || envelope.cipher !== "AES-256-GCM") throw new Error("Registro cifrado no compatible.");
  try {
    const plain = await subtle().decrypt({name:"AES-GCM",iv:unb64(envelope.iv),additionalData:encoder.encode(`NIUMI-VAULT:${VERSION}:${context}`)},key,unb64(envelope.data));
    return JSON.parse(decoder.decode(plain));
  } catch { throw new Error("No se pudo autenticar o descifrar este registro."); }
}
export const VAULT_CRYPTO_INFO = Object.freeze({version:VERSION,kdf:"PBKDF2-SHA256",iterations:ITERATIONS,cipher:"AES-256-GCM",minimumPasswordLength:8});

/** Create a 30-day, device-local convenience unlock. The non-extractable
 * CryptoKey is stored in IndexedDB; it is not an OS keychain credential. */
export async function createDeviceUnlock(vault,password,days=30) {
  validateVault(vault);
  if(!Number.isInteger(days)||days<1||days>30)throw new Error("La duración del desbloqueo debe ser de 1 a 30 días.");
  const wrappingKey=await passwordKey(password,unb64(vault.passwordWrap.salt));
  const rawDek=await unwrap(vault.passwordWrap,wrappingKey,"password");
  try {
    const deviceKey=await subtle().generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    const iv=random(12);
    const aad=encoder.encode(`NIUMI-DEVICE-UNLOCK:${VERSION}:${vault.createdAt}`);
    const data=await subtle().encrypt({name:"AES-GCM",iv,additionalData:aad},deviceKey,rawDek);
    return {id:"deviceUnlock",version:VERSION,vaultCreatedAt:vault.createdAt,
      vaultKeyGenerationId:vaultKeyGenerationId(vault),deviceKey,
      iv:b64(iv),data:b64(new Uint8Array(data)),createdAt:new Date().toISOString(),
      expiresAt:new Date(Date.now()+days*86400000).toISOString()};
  } finally { rawDek.fill(0); }
}
export async function unlockVaultWithDeviceRecord(vault,record) {
  return (await unlockVaultSessionWithDeviceRecord(vault,record)).key;
}
export async function unlockVaultSessionWithDeviceRecord(vault,record) {
  validateVault(vault);
  if(!record||record.id!=="deviceUnlock"||record.version!==VERSION||
     record.vaultCreatedAt!==vault.createdAt||
     (record.vaultKeyGenerationId??`legacy:${record.vaultCreatedAt}`)!==vaultKeyGenerationId(vault)||!record.deviceKey||
     !Number.isFinite(Date.parse(record.expiresAt))||Date.parse(record.expiresAt)<=Date.now())
    throw new Error("El desbloqueo recordado no existe, venció o no corresponde a esta bóveda.");
  try {
    const raw=await subtle().decrypt({name:"AES-GCM",iv:unb64(record.iv),
      additionalData:encoder.encode(`NIUMI-DEVICE-UNLOCK:${VERSION}:${vault.createdAt}`)},
      record.deviceKey,unb64(record.data));
    if(raw.byteLength!==32)throw new Error("Clave local inválida.");
    const bytes=new Uint8Array(raw);
    try{return await importSessionAndZeroizeDek(bytes)}finally{bytes.fill(0)}
  } catch { throw new Error("No se pudo recuperar el desbloqueo de este dispositivo."); }
}
