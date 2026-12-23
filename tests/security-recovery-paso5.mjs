import assert from 'node:assert/strict';
import { createVault, unlockVaultWithPassword, unlockVaultWithRecovery, changeVaultPassword, encryptVaultValue, decryptVaultValue } from '../vault-crypto.mjs';
import { encryptBackupEnvelope, decryptBackupEnvelope } from '../backup-crypto.mjs';
import { createFamilyProfileDataKey, encryptFamilyProfileValue, decryptFamilyProfileValue } from '../family-profile-crypto.mjs';
import { assertCurrentProfileRecord, filterCurrentProfilePreferences, isCurrentProfileOutbox } from '../profile-isolation.mjs';

// Paso 5: seguridad y recuperación — contraejemplos adversariales sobre main.
// Solo entorno de prueba; no activa sincronización ni reglas de producción.

const flip = (s) => s.slice(0, -2) + (s.endsWith('A') ? 'B' : 'A') + s.slice(-1);
const tamper = (obj) => {
  const copy = JSON.parse(JSON.stringify(obj));
  for (const k of Object.keys(copy)) {
    if (typeof copy[k] === 'string' && copy[k].length > 8) copy[k] = flip(copy[k]);
  }
  return copy;
};

const { vault, key, recoveryKey } = await createVault('contrasena-larga-1');
await assert.rejects(() => createVault('corta'));
await assert.rejects(() => unlockVaultWithPassword(vault, 'incorrecta-larga'));
await assert.rejects(() => unlockVaultWithRecovery(vault, 'XXXX-XXXX'));
await unlockVaultWithRecovery(vault, recoveryKey);

const envelope = await encryptVaultValue(key, { secreto: 42 }, 'ctx-a');
assert.deepEqual(await decryptVaultValue(key, envelope, 'ctx-a'), { secreto: 42 });
await assert.rejects(() => decryptVaultValue(key, envelope, 'ctx-b'));
await assert.rejects(() => decryptVaultValue(key, tamper(envelope), 'ctx-a'));
const { key: otherKey } = await createVault('otra-clave-larga-2');
await assert.rejects(() => decryptVaultValue(otherKey, envelope, 'ctx-a'));

const changed = await changeVaultPassword(vault, 'contrasena-larga-1', 'nueva-clave-larga-3');
await assert.rejects(() => unlockVaultWithPassword(changed, 'contrasena-larga-1'));
await unlockVaultWithPassword(changed, 'nueva-clave-larga-3');

const backup = await encryptBackupEnvelope({ perfil: 'erick', datos: [1, 2] }, 'frase-de-respaldo-1');
assert.equal((await decryptBackupEnvelope(backup, 'frase-de-respaldo-1')).perfil, 'erick');
await assert.rejects(() => decryptBackupEnvelope(backup, 'frase-incorrecta-9'));
await assert.rejects(() => decryptBackupEnvelope(tamper(backup), 'frase-de-respaldo-1'));

const a = await createFamilyProfileDataKey('perfil-a', key);
const b = await createFamilyProfileDataKey('perfil-b', key);
const packet = await encryptFamilyProfileValue('perfil-a', 'records', 'r1', { x: 1 }, a.key || a.profileKey || a);
await assert.rejects(() => decryptFamilyProfileValue('perfil-b', 'records', 'r1', packet, b.key || b.profileKey || b));
await assert.rejects(() => decryptFamilyProfileValue('perfil-a', 'records', 'r2', packet, a.key || a.profileKey || a));

assert.throws(() => assertCurrentProfileRecord({ profileId: 'b' }, 'a'));
assert.equal(filterCurrentProfilePreferences([{ key: 'profile:b:x' }], 'a').length, 0);
assert.equal(isCurrentProfileOutbox({ profileId: 'b' }, 'a'), false);

console.log('security-recovery-paso5 OK');
