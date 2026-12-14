import assert from 'node:assert/strict';
import {
  isCurrentProfilePreferenceKey,
  isCurrentProfileOutbox,
  filterCurrentProfilePreferences,
  filterCurrentProfileRecords
} from '../profile-isolation.mjs';

assert.equal(isCurrentProfilePreferenceKey('profile:owner:profile'), true);
assert.equal(isCurrentProfilePreferenceKey('waterGoal'), true);
assert.equal(isCurrentProfilePreferenceKey('profile:member-2:fitoMemory'), false);
assert.equal(isCurrentProfilePreferenceKey('_legacyProfilesArchive'), false);
assert.equal(isCurrentProfilePreferenceKey('profile:owner:fitoCloudConsent'), false);

const records = [
  { id: 'owner-record', profileId: 'owner' },
  { id: 'member-record', profileId: 'member-2' },
  { id: 'legacy-owner-record' }
];
assert.deepEqual(filterCurrentProfileRecords(records).map(x => x.id), ['owner-record', 'legacy-owner-record']);

const preferences = [
  { key: 'profile:owner:profile' },
  { key: 'profile:member-2:profile' },
  { key: 'waterGoal' },
  { key: '_legacyProfilesArchive' },
  { key: 'profile:owner:fitoCloudConsent' }
];
assert.deepEqual(filterCurrentProfilePreferences(preferences).map(x => x.key), ['profile:owner:profile', 'waterGoal']);

assert.equal(isCurrentProfileOutbox({ entity: 'record', profileId: 'owner' }), true);
assert.equal(isCurrentProfileOutbox({ entity: 'record', payload: { profileId: 'member-2' } }), false);
assert.equal(isCurrentProfileOutbox({ entity: 'record', action: 'delete' }, 'owner', true), false);
assert.equal(isCurrentProfileOutbox({ entity: 'record', action: 'delete', profileId: 'owner' }, 'owner', true), true);
assert.equal(isCurrentProfileOutbox({ entity: 'preference', id: 'profile:member-2:profile' }), false);
assert.equal(isCurrentProfileOutbox({ entity: 'preference', id: 'profile:owner:profile' }), true);
console.log('PASS: archived profile records, preferences, and outbox operations cannot enter the active owner account.');
