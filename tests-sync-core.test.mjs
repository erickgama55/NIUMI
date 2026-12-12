import test from 'node:test';
import assert from 'node:assert/strict';
import { timestampOf, compareUpdatedAt, shouldPreferLocal, makeDeleteTombstone } from './public/sync-core.mjs';

test('timestamps inválidos se normalizan sin romper la comparación', () => {
  assert.equal(timestampOf({ updatedAt: 'fecha-inválida' }), 0);
  assert.equal(compareUpdatedAt({ updatedAt: '2026-01-02T00:00:00Z' }, { updatedAt: '2026-01-01T00:00:00Z' }) > 0, true);
});

test('la versión local más reciente gana y en empate gana la nube', () => {
  const local = { updatedAt: '2026-02-02T00:00:00Z' };
  const remote = { updatedAt: '2026-02-01T00:00:00Z' };
  assert.equal(shouldPreferLocal(local, remote), true);
  assert.equal(shouldPreferLocal(remote, local), false);
  assert.equal(shouldPreferLocal(local, local), false);
  assert.equal(shouldPreferLocal(local, null), true);
});

test('las eliminaciones se representan como tombstones válidos', () => {
  const tombstone = makeDeleteTombstone('abc', '2026-02-02T00:00:00Z');
  assert.deepEqual(tombstone, { id: 'abc', _deleted: true, updatedAt: '2026-02-02T00:00:00Z', deletedAt: '2026-02-02T00:00:00Z' });
  assert.throws(() => makeDeleteTombstone('', '2026-02-02T00:00:00Z'));
  assert.throws(() => makeDeleteTombstone('abc', 'bad'));
});
