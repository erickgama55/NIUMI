import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { encryptBackupEnvelope, decryptBackupEnvelope } from './public/backup-crypto.mjs';

globalThis.crypto ??= webcrypto;

test('cifra y descifra un respaldo sin alterar su contenido', async () => {
  const payload = { application: 'NIÚMI', records: [{ id: 'r1', data: { weight: 80 } }], preferences: [{ key: 'units', value: 'Métricas' }] };
  const envelope = await encryptBackupEnvelope(payload, 'Una contraseña segura 2026');
  assert.equal(envelope.application, 'NIÚMI-ENCRYPTED');
  assert.deepEqual(await decryptBackupEnvelope(envelope, 'Una contraseña segura 2026'), payload);
});

test('rechaza contraseña incorrecta o archivo alterado', async () => {
  const envelope = await encryptBackupEnvelope({ application: 'NIÚMI', records: [] }, 'Otra contraseña segura');
  await assert.rejects(() => decryptBackupEnvelope(envelope, 'contraseña equivocada'), /Contraseña incorrecta o archivo dañado/);
  const altered = { ...envelope, data: envelope.data.slice(0, -4) + 'AAAA' };
  await assert.rejects(() => decryptBackupEnvelope(altered, 'Otra contraseña segura'));
});

test('rechaza contraseñas cortas', async () => {
  await assert.rejects(() => encryptBackupEnvelope({ application: 'NIÚMI' }, 'corta'), /al menos 12 caracteres/);
});
