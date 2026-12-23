import assert from 'node:assert/strict';
import { createVault, createDeviceUnlock, unlockVaultWithDeviceRecord, unlockVaultWithPassword, unlockVaultWithRecovery, getVaultEpochKeyMaterial, encryptVaultValue, decryptVaultValue } from '../vault-crypto.mjs';
const {vault,key,recoveryKey}=await createVault('Prueba-segura-30-dias');

const epochMaterial=getVaultEpochKeyMaterial(key);
assert.equal(epochMaterial.extractable,false);
await assert.rejects(()=>crypto.subtle.exportKey('raw',epochMaterial));
const passwordSession=await unlockVaultWithPassword(vault,'Prueba-segura-30-dias');
const recoverySession=await unlockVaultWithRecovery(vault,recoveryKey);
const sessionMaterials=[epochMaterial,getVaultEpochKeyMaterial(passwordSession),getVaultEpochKeyMaterial(recoverySession)];
for(const material of sessionMaterials) {
  assert.equal(material.extractable,false);
  const derived=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',
    salt:new Uint8Array(32),info:new TextEncoder().encode('NIUMI-epoch-session-test')},
    material,{name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
  assert.equal(derived.extractable,false);
}
\nconst record=await createDeviceUnlock(vault,'Prueba-segura-30-dias',30);
assert.equal(record.id,'deviceUnlock');
assert.equal(record.vaultCreatedAt,vault.createdAt);
assert.ok(Date.parse(record.expiresAt)>Date.now());
assert.ok(Date.parse(record.expiresAt)<=Date.now()+30*86400000+1000);
assert.ok(record.deviceKey && record.deviceKey.extractable===false);
const restored=await unlockVaultWithDeviceRecord(vault,record);\nassert.equal(getVaultEpochKeyMaterial(restored).extractable,false);
const envelope=await encryptVaultValue(key,{ok:true},'remember-test');
assert.deepEqual(await decryptVaultValue(restored,envelope,'remember-test'),{ok:true});
await assert.rejects(()=>unlockVaultWithDeviceRecord({...vault,createdAt:'other'},record));
await assert.rejects(()=>unlockVaultWithDeviceRecord(vault,{...record,expiresAt:new Date(Date.now()-1000).toISOString()}));
console.log('PASS: device-local 30-day unlock uses a non-extractable CryptoKey, is bound to the vault descriptor, restores the same DEK, and rejects expired or mismatched records.');
