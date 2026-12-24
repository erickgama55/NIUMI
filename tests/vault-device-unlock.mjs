import assert from 'node:assert/strict';
import { createVault, createDeviceUnlock, unlockVaultWithDeviceRecord, encryptVaultValue, decryptVaultValue } from '../vault-crypto.mjs';
const {vault,key}=await createVault('Prueba-segura-30-dias');
const record=await createDeviceUnlock(vault,'Prueba-segura-30-dias',30);
assert.equal(record.id,'deviceUnlock');
assert.equal(record.vaultCreatedAt,vault.createdAt);
assert.ok(Date.parse(record.expiresAt)>Date.now());
assert.ok(Date.parse(record.expiresAt)<=Date.now()+30*86400000+1000);
assert.ok(record.deviceKey && record.deviceKey.extractable===false);
const restored=await unlockVaultWithDeviceRecord(vault,record);
const envelope=await encryptVaultValue(key,{ok:true},'remember-test');
assert.deepEqual(await decryptVaultValue(restored,envelope,'remember-test'),{ok:true});
await assert.rejects(()=>unlockVaultWithDeviceRecord({...vault,createdAt:'other'},record));
assert.match(vault.keyGenerationId,/^[0-9a-f]{64}$/);
assert.equal(record.vaultKeyGenerationId,vault.keyGenerationId);
// A new key generation with the same createdAt must reject the old device
// unlock record; timestamp equality is not a cryptographic generation check.
const rotatedGeneration={...vault,keyGenerationId:"f".repeat(64)};
await assert.rejects(()=>unlockVaultWithDeviceRecord(rotatedGeneration,record),
  /no corresponde a esta bóveda/);
const legacyDescriptor={...vault};
delete legacyDescriptor.keyGenerationId;
const legacyRecord={...record};
delete legacyRecord.vaultKeyGenerationId;
legacyRecord.vaultCreatedAt=legacyDescriptor.createdAt;
await assert.rejects(()=>unlockVaultWithDeviceRecord(legacyDescriptor,legacyRecord),
  /no se pudo recuperar|no corresponde/i);

await assert.rejects(()=>unlockVaultWithDeviceRecord(vault,{...record,expiresAt:new Date(Date.now()-1000).toISOString()}));
console.log('PASS: device-local 30-day unlock uses a non-extractable CryptoKey, is bound to the vault descriptor, restores the same DEK, and rejects expired or mismatched records.');
