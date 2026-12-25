# Family Vault: owner identity and restartable namespace migration

Status: design and acceptance contract for PR #253. The runtime now checks a supplied live Firebase UID against the encrypted owner binding during namespace activation, owner unlock, and restore; the sync coordinator also requires this check before transport. This document does not activate owner-scoped routing, migrate IndexedDB records, enable synchronization, or deploy Firestore rules.

## 1. Purpose and non-goals

The current vault has a local profile identifier named 'owner'; Firebase separately supplies an authenticated account UID. They are not interchangeable. The owner-scoped cryptographic helpers already bind a UID into authenticated data, but the active ProfileEncryptedStorage facade and its physical keys remain profile-scoped.

This migration must establish one canonical owner identity and move the complete local state into owner-scoped keys without exposing plaintext, losing pending work, or making an interrupted migration unrecoverable.

Non-goals:
- No automatic account enrollment or UID inference.
- No owner transfer or account recovery workflow in this migration.
- No production sync, Firestore rules deployment, merge, billing, or paid dependency.
- No partial switch of only records/preferences/outbox.

## 2. Canonical owner binding

Persist the binding inside the encrypted family access state, not in a mutable preference or UI state. The logical shape is:

    {
      version: 1,
      uid: "<Firebase authenticated UID>",
      claimedAt: "<ISO-8601 timestamp>",
      method: "authenticated-owner-claim"
    }

Requirements:
- Claim is an explicit, one-time action while online and authenticated. The UID must come from the active Firebase Auth session, not a user-entered string, profile label, email address, or _accountUid.
- Claim requires the local owner profile to be unlocked and an explicit owner/admin confirmation. The implementation must verify the current session immediately before the durable write and again before installing the binding.
- If a binding already exists, the same UID is idempotent; a different UID is a hard mismatch. This path must never replace the binding.
- Offline unlock may read the already-encrypted binding after the vault has been unlocked. Offline mode cannot claim, replace, or infer an owner UID.
- On every online unlock/reconnect, compare Firebase Auth UID with the decrypted binding before installing the owner session. The application passes `currentUser.uid` into activation, unlock and restore; the runtime rejects mismatches before profile authentication/session installation or restore promotion. `assertOwnerIdentity(uid)` provides a session-generation-guarded operation gate, and the sync coordinator invokes it before constructing the remote adapter or making transport calls. A mismatch means fail closed and leave all data untouched.
- This is a runtime/application gate, not independent server attestation. It does not yet make the physical IndexedDB namespace owner-scoped, and it does not replace Firestore security rules.
- Never persist Firebase ID tokens, refresh tokens, credentials, or private key material in this binding.
- Any future owner transfer must be a separate, explicit recovery protocol with its own authorization and full namespace migration; it is not an option in this change.

## 3. Migration state machine

Use a durable migration record in vaultMeta (or an equivalent metadata store) with a versioned state machine:

1. unclaimed: no canonical owner binding exists; legacy local operation only.
2. claimed: authenticated UID is durably bound, but live routing remains legacy.
3. staging: target namespace is being populated in isolated staging stores. Source remains authoritative.
4. verified: every source row has a matching authenticated target row; counts and fingerprints agree.
5. active: one atomic transaction switches the routing marker and owner binding version. Readers/writers use only the new namespace.
6. rolled-back: routing has returned to the preserved legacy namespace. Staging can be discarded only after a verified rollback record.

Every transition must be monotonic except the explicit verified rollback. Store migration ID, schema version, source fingerprint, owner UID, profile ID set, per-dataset counts, last completed cursor, and timestamps. Reject unknown versions, malformed states, owner mismatch, source mutation during staging, duplicate logical IDs, and impossible state transitions.

## 4. Complete migration inventory

The migration is one coordinated unit. It must account for:

| Dataset | Required identity and validation |
|---|---|
| Records | Owner UID + profile ID + logical record ID; decrypt legacy envelope, verify embedded profile/record identity, re-encrypt with owner-scoped context. Includes Fito entries (kind: fitoDiario). |
| Preferences | Owner UID + profile ID + complete preference key; reject internal/global preferences from profile routing; authenticate and re-encrypt each value. |
| Outbox | Owner UID + profile ID + operation ID; authenticate each operation and payload; derive deterministic owner-scoped physical key; preserve immutable operation identity. |
| Inbox | Owner UID + profile ID + operation ID; authenticate packet and status; preserve pending/applied/ignored/conflict state and idempotency identity. |
| Causal clocks/frontiers | Owner UID + profile ID + entity identity; preserve vector clocks, last-applied entries, concurrent branches and bounded frontier. |
| Inbox cursors | Owner UID + profile ID; preserve null/string cursor exactly and prevent cross-owner cursor reuse. |
| Tombstones | Owner UID + profile ID; preserve anti-resurrection records and timestamps; never revive a locally purged profile. |
| Family access state | Preserve PIN/admin metadata and per-profile key descriptors; add canonical owner binding without exposing key material. |
| Backup/restore | Version the format; export/import owner binding and all datasets together; preflight must authenticate every row before any write. |

A missing or unattributable legacy row is a migration error, not a row to skip. Do not invent owner identity for old data.

## 5. Restartable staging protocol

- Snapshot all legacy stores and relevant metadata in a read-only transaction. Compute a deterministic source fingerprint from canonicalized identities and content envelopes (not plaintext).
- Create a migration ID and persist staging before copying any target rows.
- Copy in bounded batches into isolated target staging stores. Each batch is idempotent and records a durable cursor. Re-running a batch must either verify an identical target row or fail on a conflicting duplicate.
- For every row, authenticate the legacy envelope with the expected profile key, verify owner/profile/logical identity, then encrypt with the owner-scoped context and derive its owner-scoped physical key.
- Migrate inbox, clocks/frontiers, cursors and tombstones as part of the same migration ID. Do not activate records first and causal state later.
- After copying, perform a complete target read-back. Verify every target envelope by decrypting it with the expected owner/profile/store/ID context; verify counts, unique keys, profile ownership, operation references, causal bounds and source fingerprint.
- Re-read source metadata and source fingerprints. If source changed during staging, abort verification and restart from a new snapshot; never overwrite the source.
- Mark verified only after every dataset passes. Keep legacy rows and staging rows intact through this point.
- The final cutover is a single IndexedDB readwrite transaction that checks the verified migration ID/fingerprint and atomically changes the active namespace marker. It must not perform expensive crypto inside that transaction.
- After cutover, verify a fresh unlock and read-only counts. Do not delete legacy data in the same release. Retention/deletion is a separate later operation after tested backup and rollback.

## 5A. Durable IndexedDB staging implementation

The application database schema is now version 12 and creates seven isolated stores:
`familyOwnerMigrationRecords`, `familyOwnerMigrationPreferences`,
`familyOwnerMigrationOutbox`, `familyOwnerMigrationInbox`,
`familyOwnerMigrationClocks`, `familyOwnerMigrationCursors`, and
`familyOwnerMigrationTombstones`.

`indexeddb-family-vault-owner-migration-staging.mjs` exposes a narrow adapter
for those stores and namespaced `vaultMeta` manifests. It accepts only
owner/profile-labelled encrypted envelopes, writes each batch in one IndexedDB
readwrite transaction, treats identical retries as idempotent, and rejects
conflicting physical-key collisions. Manifest writes preserve owner, source
fingerprint, profile set and counts; cursors cannot move backwards and a
verified manifest cannot return to staging.

The adapter is intentionally not wired into `FamilyVaultRuntime` or
application routing. No legacy store is read, cleared, or changed by it.
Schema creation alone does not constitute a migration, and no production
sync or cutover is enabled. Browser-native IndexedDB tests cover idempotent
retry, conflict rejection, manifest persistence, and source-store isolation.

## 6. Session and concurrency guards

- Capture session generation, authenticated UID and active profile before staging and re-check them before each batch and final cutover.
- Any logout, account switch, profile switch, vault lock, or owner UID mismatch cancels the current worker. A stale worker cannot activate a namespace.
- Writes arriving during staging must either be blocked for the duration of the snapshot or cause the source fingerprint check to fail and the migration to restart. Do not silently merge them.
- A migration failure leaves the legacy namespace authoritative and readable. No caller should observe partially staged rows as live data.
- Rollback may switch routing only if the legacy source is still intact and the active marker matches the migration ID being rolled back.

## 7. Required acceptance tests

### Identity claim
- Authenticated UID A can claim an unclaimed owner vault only after owner unlock/confirmation.
- Repeating the claim with UID A is idempotent.
- UID B cannot claim, overwrite, or use UID A's binding.
- A changed Firebase session between validation and persistence prevents the claim.
- Offline unlock reads an existing binding but cannot create or replace one.
- Missing binding keeps the vault local-only; mismatch fails closed without writes.

### Namespace isolation
- Two Firebase UIDs with the same profile ID and logical record ID produce different ciphertext contexts and physical keys.
- Cross-owner substitution fails for records, preferences, outbox and inbox.
- Fito entries remain records and migrate with the same owner/profile isolation.
- Encoded logical IDs cannot collide; store namespaces cannot collide.

### Restart and atomicity
- Interrupt after every staging batch, recreate the runtime, and resume from the durable cursor.
- Interrupt during verification and repeat without duplicating rows.
- Inject duplicate IDs, malformed envelopes, unknown profiles, missing keys and corrupt causal state; each must fail without changing the active marker.
- Mutate each source dataset during staging; final cutover must be rejected.
- Inject failure in the final transaction; no subset of routing markers may become active.
- After activation, lock/reopen and verify every profile, inbox state, causal frontier, cursor and tombstone.
- Rollback restores legacy routing without losing writes and cannot run if the source fingerprint changed.

### Backup/restore
- Export/import round trip preserves owner binding and all datasets.
- Wrong owner UID, wrong profile key, tampered ciphertext, duplicate IDs and incomplete causal metadata are rejected during preflight.
- Preflight performs zero writes and cannot activate routing.

## 8. Release gates

Owner-scoped routing may be connected only after:
- The claim and reconnect gates pass.
- All datasets above have a tested restartable migration.
- The final cutover and rollback are atomic and tested with failure injection.
- Backup/restore round trips the complete namespace.
- The full NIÚMI validation suite, RANK privacy suite and Workers preview build pass on the exact commit.

Until then:
- Keep ProfileEncryptedStorage on the legacy profile-only namespace.
- Keep owner-scoped crypto/physical-key helpers isolated from live routing.
- Keep FAMILY_VAULT_SYNC_ENABLED=false.
- Do not deploy Firestore rules or change production.
\n\n- `family-vault-owner-scoped-staging.mjs` now transforms a validated, already-decrypted per-profile snapshot into owner-bound encrypted rows for records, preferences and outbox, with deterministic physical IDs, duplicate rejection, profile checks and round-trip tests. It is a pure staging transformer: it does not write IndexedDB, does not activate live routing, and does not include inbox/cursors/clocks/tombstones. It is a building block, not completion of the coordinated migration.\n

## Causal staging building block (PR #253)

- Added `family-vault-owner-scoped-causal-staging.mjs` as a pure transformer for the runtime's read-only causal snapshot.
- It owner-binds and encrypts inbox packets, vector-clock/frontier rows, and inbox cursors per owner/profile/store/logical identity. Null cursors are preserved exactly; inbox terminal status and opaque packet bytes are retained.
- Duplicate identities, unknown profiles, malformed operation IDs, invalid vector clocks/frontiers, and invalid cursors fail closed.
- The physical-key and crypto-context allowlists now include `inbox`, `clocks`, `cursors`, and `tombstones`.
- The runtime snapshot includes validated profile tombstones from `vaultMeta/familyVaultProfileTombstones`. Tombstones are encrypted under the surviving owner profile key (not the deleted profile key), retaining the deleted profile ID and removal timestamp as authenticated payload; this avoids requiring a key that profile removal may already have discarded.
- Tombstones have a distinct owner-scoped physical-key namespace and contribute to staging counts. Duplicate tombstones and contradictions with active profiles are rejected.
- This remains pure staging: no IndexedDB writes, no live routing/cutover, and no production synchronization. The owner-scoped migration coordinator, durable batches, complete-dataset fingerprint/readback and atomic cutover remain required.
- Acceptance tests cover owner-scoped round trips, null cursor preservation, tombstone preservation, duplicate rejection, active/tombstone contradiction rejection, and cross-owner decryption rejection.
