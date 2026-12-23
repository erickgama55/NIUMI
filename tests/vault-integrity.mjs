import assert from 'node:assert/strict';
import {
  createVault,
  unlockVaultWithPassword,
  unlockVaultWithRecovery,
  rotateVaultRecoveryKey,
  changeVaultPassword,
  encryptVaultValue,
  decryptVaultValue
} from '../vault-crypto.mjs';
import { migrateLocalDataToVault } from '../vault-migration.mjs';
import { validateVaultRestorePayload, scopeVaultRestorePayload } from '../vault-restore.mjs';
import { restoreVaultFromPlan } from '../vault-restore-transaction.mjs';
import { EncryptedVaultRepository } from '../vault-repository.mjs';

const created = await createVault('contraseña-segura-123');
const unlocked = await unlockVaultWithPassword(created.vault, 'contraseña-segura-123');
assert.equal(unlocked.extractable, false, 'The unlocked vault DEK must remain non-extractable.');
const recoveryUnlocked = await unlockVaultWithRecovery(created.vault, created.recoveryKey);
assert.equal(recoveryUnlocked.extractable, false, 'Recovery unlock must also return a non-extractable DEK.');
const value = { id: 'record-1', data: { weight: 92.4, note: 'personal' } };
const envelope = await encryptVaultValue(unlocked, value, 'test/record-1');
assert.deepEqual(await decryptVaultValue(unlocked, envelope, 'test/record-1'), value);
await assert.rejects(() => decryptVaultValue(unlocked, envelope, 'test/record-2'));
await assert.rejects(() => unlockVaultWithPassword(created.vault, 'contraseña-incorrecta'));

const recoveryRotated = await rotateVaultRecoveryKey(created.vault, 'contraseña-segura-123');
await unlockVaultWithRecovery(recoveryRotated.vault, recoveryRotated.recoveryKey);
await assert.rejects(() => unlockVaultWithRecovery(recoveryRotated.vault, created.recoveryKey));
const changed = await changeVaultPassword(recoveryRotated.vault, 'contraseña-segura-123', 'otra-contraseña-segura-456');
await unlockVaultWithPassword(changed, 'otra-contraseña-segura-456');
await assert.rejects(() => unlockVaultWithPassword(changed, 'contraseña-segura-123'));

const source = {
  records: [{ id: 'r1', kind: 'progreso', data: { weight: 92 }, createdAt: '2026-12-01T10:00:00.000Z' }],
  prefs: [{ key: 'profile:owner:profile', value: { height: 170 } }],
  outbox: [{ opId: 'record:r1', entity: 'record', id: 'r1' }]
};
const stores = new Map(Object.entries(source).map(([key, rows]) => [key, structuredClone(rows)]));
const metadata = new Map();
const adapter = {
  async readAll(name) { return structuredClone(stores.get(name) || []); },
  async clear(name) { stores.set(name, []); },
  async put(name, value) { stores.set(name, [...(stores.get(name) || []), structuredClone(value)]); },
  async writeMeta(key, value) { metadata.set(key, structuredClone(value)); }
};
const migration = await migrateLocalDataToVault({ adapter, key: unlocked, batchSize: 1 });
assert.equal(migration.status, 'verified-not-activated');
assert.equal(migration.plaintextRetained, true);
assert.deepEqual(stores.get('records'), source.records, 'Plaintext source records must remain untouched.');
assert.ok(stores.get('vaultRecords')[0].encrypted);
assert.equal(metadata.get('vaultMigration').status, 'verified-not-activated');
const failedSource = new Map(Object.entries(source).map(([key, rows]) => [key, structuredClone(rows)]));
const failedMeta = new Map();
const failedMigrationAdapter = {
  async readAll(name) { return structuredClone(failedSource.get(name) || []); },
  async clear(name) { failedSource.set(name, []); },
  async put(name, value) { if (name.startsWith('vault')) throw new Error('encrypted staging failed'); failedSource.set(name, [...(failedSource.get(name) || []), structuredClone(value)]); },
  async writeMeta(key, value) { failedMeta.set(key, structuredClone(value)); }
};
await assert.rejects(() => migrateLocalDataToVault({ adapter: failedMigrationAdapter, key: unlocked, batchSize: 1 }), /encrypted staging failed/);
assert.deepEqual(failedSource.get('records'), source.records, 'A failed migration must retain the original plaintext records.');
assert.equal(failedMeta.get('vaultMigration').status, 'staging');

const restorePlan = validateVaultRestorePayload({
  application: 'NIÚMI', version: '3.0.0', schemaVersion: 4,
  records: source.records, preferences: source.prefs
});
assert.equal(restorePlan.mode, 'preflight-only');
assert.equal(restorePlan.counts.records, 1);
assert.equal(restorePlan.counts.preferences, 1);
const scopedPlan = scopeVaultRestorePayload({ ...restorePlan, records: [{ ...source.records[0], profileId: 'legacy-2' }], preferences: [{ key: 'profile:legacy-2:profile', value: { height: 170 } }] }, 'owner');
assert.equal(scopedPlan.records[0].profileId, 'owner');
assert.equal(scopedPlan.preferences[0].key, 'profile:owner:profile');
const preferenceOnlyPlan = scopeVaultRestorePayload({ ...restorePlan, records: [], preferences: [{ key: 'profile:legacy-2:profile', value: { height: 170 } }] }, 'owner');
assert.equal(preferenceOnlyPlan.preferences[0].key, 'profile:owner:profile');
assert.throws(() => scopeVaultRestorePayload({ ...restorePlan, records: [{ ...source.records[0], profileId: 'owner' }, { ...source.records[0], id: 'r2', profileId: 'legacy-2' }] }, 'owner'), /varios perfiles/);
assert.throws(() => validateVaultRestorePayload({ application: 'NIÚMI', records: [], preferences: [{ key: '_accountUid', value: 'foreign' }] }), /preferencia interna/);
assert.throws(() => validateVaultRestorePayload({ application: 'NIÚMI', records: [], preferences: [{ key: 'fitoCloudConsent', value: true }] }), /consentimiento/);
assert.throws(() => validateVaultRestorePayload({
  application: 'NIÚMI', records: [source.records[0], source.records[0]], preferences: []
}), /duplicado/);
const activeNames = ['vaultRecords', 'vaultPreferences', 'vaultOutbox'];
const stagingNames = ['restoreVaultRecords', 'restoreVaultPreferences', 'restoreVaultOutbox'];
function makeRestoreAdapter({ failStage = false } = {}) {
  const data = new Map([...activeNames, ...stagingNames].map(name => [name, []]));
  return {
    data,
    async get(name, id) { return data.get(name).find(row => row.id === id); },
    async getAll(name) { return structuredClone(data.get(name)); },
    async put(name, row) {
      if (failStage && name.startsWith('restore')) throw new Error('staging write failed');
      data.set(name, [...data.get(name).filter(x => x.id !== row.id), structuredClone(row)]);
    },
    async delete(name, id) { data.set(name, data.get(name).filter(row => row.id !== id)); },
    async clear(name) { data.set(name, []); },
    async clearStaging() { for (const name of stagingNames) data.set(name, []); },
    async replaceFromStaging() {
      for (let i = 0; i < activeNames.length; i++) data.set(activeNames[i], structuredClone(data.get(stagingNames[i])));
      await this.clearStaging();
    }
  };
}
const restoreAdapter = makeRestoreAdapter();
const oldRepository = new EncryptedVaultRepository({ adapter: restoreAdapter, key: unlocked });
await oldRepository.put('records', { id: 'old-record', kind: 'nutricion', data: { calories: 100 }, createdAt: '2026-11-01T10:00:00.000Z' });
await oldRepository.put('preferences', { key: 'profile:owner:profile', value: { height: 160 }, updatedAt: '2026-11-01T10:00:00.000Z' });
await oldRepository.put('preferences', { key: '_accountUid', value: 'current-uid', updatedAt: '2026-11-01T10:00:00.000Z' });
await oldRepository.put('preferences', { key: 'profile:owner:fitoCloudConsent', value: true, updatedAt: '2026-11-01T10:00:00.000Z' });
await oldRepository.put('outbox', { opId: 'record:old-record', entity: 'record', id: 'old-record' });
const restoreResult = await restoreVaultFromPlan({ plan: scopedPlan, key: unlocked, adapter: restoreAdapter });
assert.equal(restoreResult.activated, true);
assert.deepEqual((await oldRepository.getAll('records')).map(row => row.id), ['r1']);
const restoredPreferences = await oldRepository.getAll('preferences');
assert.ok(restoredPreferences.some(row => row.key === 'profile:owner:profile'));
assert.ok(restoredPreferences.some(row => row.key === '_accountUid' && row.value === 'current-uid'), 'Local account ownership must survive portable restore.');
assert.ok(restoredPreferences.some(row => row.key === 'profile:owner:fitoCloudConsent' && row.value === true), 'Consent is local metadata and must not be imported from the backup.');
assert.deepEqual(await oldRepository.getAll('outbox'), [], 'A clean restore must not replay stale cloud operations.');

const failingAdapter = makeRestoreAdapter({ failStage: true });
const failingRepository = new EncryptedVaultRepository({ adapter: failingAdapter, key: unlocked });
await failingRepository.put('records', { id: 'preserved', kind: 'progreso', data: { weight: 88 }, createdAt: '2026-11-02T10:00:00.000Z' });
await assert.rejects(() => restoreVaultFromPlan({ plan: scopedPlan, key: unlocked, adapter: failingAdapter }), /staging write failed/);
assert.deepEqual((await failingRepository.getAll('records')).map(row => row.id), ['preserved'], 'A failed staging restore must leave active data untouched.');

console.log('PASS: AES-256-GCM vault, PBKDF2 password wrapping, recovery-key rotation, password change, context authentication, restartable encrypted migration with plaintext retention, profile-scoped restore, atomic replacement and rollback on staging failure.');
