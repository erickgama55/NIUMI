# Family Vault restore and causal-epoch protocol — design gate

Status: proposed design; no production behavior changes.
Scope: safe portable restore and stale-device fencing for Family Vault.
Constraints: local-first, no paid services, no billing, no production sync activation, no automatic PR merge.

## 1. Verified current behavior

- Portable backup format V1 contains family access state, raw profile key material inside the encrypted backup payload, encrypted records, encrypted preferences, and encrypted outbox rows.
- Restore preflight re-wraps the imported profile keys under the destination family vault DEK. It does not create new profile data keys and it preserves encrypted domain payloads and pending operation identities.
- Restore staging is isolated and verified before activation.
- `FamilyVaultRuntime.activateRestore()` authenticates the current administrator, authenticates the restored administrator and destination profile, verifies staged rows, then refuses activation when local `profileVaultInbox` or `profileVaultClocks` contains history.
- The current profile keyring wraps profile DEKs under the family vault DEK. The 30-day device-unlock record is bound to `vault.createdAt`; a newly created vault descriptor therefore invalidates the old device-unlock record.
- Remote operations are immutable create-if-absent documents. The current remote envelope has no epoch/generation field. Firestore rules validate envelope shape and ownership, but cannot authenticate ciphertext contents or a client-generated HMAC.
- The existing remote ordering uses `createdAt` and document ID, which is not a causal ordering guarantee.

## 2. Security objective

After a restore cutover, no operation created under the pre-restore cryptographic generation may mutate the restored domain state. This must remain true for:
- a device that was offline during restore;
- a device with an old root key or cached profile key;
- a retry of an operation already uploaded before restore;
- a replayed inbox row;
- an interrupted restore or interrupted rekey;
- a device that returns with stale local inbox, clocks, or outbox.

The protocol must fail closed when generation provenance cannot be authenticated.

## 3. Key hierarchy and required rotation

A restore cutover must create a new random family-vault DEK (root generation), not merely re-wrap the existing profile descriptors. The new root DEK is wrapped by newly generated password and recovery wrappers. Its new vault descriptor gets a fresh immutable vault identity, so device-unlock records bound to the previous `vault.createdAt` cannot unlock it.

For every profile:
1. Generate a fresh random profile DEK.
2. Re-encrypt every restored record, preference value, and pending outbox operation under the new profile DEK with the existing profile/store/record AAD binding.
3. Wrap each new profile DEK under the new family root DEK.
4. Validate every newly encrypted envelope by decrypting it with the newly generated keys before activation.
5. Retain old keys only in the encrypted source backup or an explicitly isolated rollback package; never retain them in the active keyring or new active descriptors.

The restore must preserve semantic data and pending user intent, but it must not preserve old cryptographic operation identities or old causal clocks as active-generation identities.

## 4. Epoch identity and operation binding

Introduce a random, non-reusable `vaultEpochId` (128 bits or stronger) and a monotonically increasing `epochSequence` for human-readable ordering. The random ID is the primary generation identity; sequence alone is not sufficient.

Every remote operation envelope and every decrypted operation payload must carry the same epoch identity. The authenticated encryption context (AAD) must include:
- protocol version;
- vault epoch ID;
- profile ID;
- store/entity;
- immutable operation ID.

The inbox authentication boundary must reject an envelope whose epoch differs from the currently authenticated epoch before it can enter the apply queue. The atomic IndexedDB apply transaction must re-check the expected epoch while committing domain rows, inbox terminal status, and causal frontier. This prevents a race where an epoch changes between authentication and application.

The active epoch and its authenticated manifest must be persisted with the active vault metadata. The epoch must not be inferred from `createdAt`, Firestore order, local wall-clock time, or a cursor.

For remote envelope v2, the numeric transport field `epoch` is an alias of manifest `epochSequence`: both are positive integers and must be equal to each other and to the active head sequence. The random `epochId` remains the generation identity. The document identity binds both the sequence and `epochId`; v1 envelopes are never upgraded or reinterpreted as v2.

## 5. Epoch manifest and trust model

A manifest must bind at least:
- protocol/version;
- vault identity and epoch ID/sequence;
- predecessor epoch ID (or explicit genesis marker);
- restore transaction/source fingerprint;
- profile namespace set;
- key-generation commitment (never raw key material);
- creation metadata for diagnostics only.

Authenticate the manifest with a MAC derived from the *new* root DEK using a domain-separated HKDF key. Verify the MAC before trusting any manifest field. An old device holding only the prior root cannot forge a valid manifest for the new epoch.

Important limitation: Firestore Security Rules cannot verify this MAC. Rules can enforce authenticated UID, active membership, strict field allowlists, immutable documents, and size/type bounds; cryptographic epoch authenticity remains a client-side verification requirement. A stale device may still upload junk or old-epoch documents if the rules permit writes, so clients must reject them before domain application. Availability/abuse controls are a separate server-side concern and must not be misrepresented as cryptographic fencing.

Do not use a client-writable, unsigned "current epoch" pointer as the trust anchor. A manifest chain can fork if multiple devices holding the same current root can initiate rotations. Resolve this by requiring a distinct administrator-only rotation capability/key or an explicit fork-detection and recovery protocol. Do not claim single-writer authority from the existing six-digit PIN: it is only a local UI gate.

## 6. Restore transaction phases

### Phase A — preflight (no active writes)
- Authenticate the source backup and all existing records/preferences/outbox rows.
- Verify backup schema and profile membership.
- Verify the destination vault and administrator authorization.
- Build a deterministic restore plan and fingerprint.
- Reject contradictory pending-delete/upsert snapshots and malformed operation histories.

### Phase B — isolated rekey staging
- Generate new root DEK, new profile DEKs, new vault wrappers, new descriptors, new epoch ID and authenticated manifest.
- Re-encrypt all domain data and pending operations into dedicated restore stores.
- Assign fresh operation IDs to imported pending operations; preserve original IDs only as encrypted audit metadata where useful.
- Rebuild per-entity vector clocks from the staged operations under the new epoch and a fresh device identity namespace. Never merge old-generation clocks into the new frontier.
- Verify row counts, identities, AEAD authentication, manifest MAC, operation uniqueness, and causal invariants.
- Persist resumable progress metadata. A restart resumes only if the plan fingerprint and generation IDs match exactly.

### Phase C — atomic local activation
In one IndexedDB readwrite transaction, compare the expected prior active-generation marker and replace:
- active vault descriptor reference / root-generation metadata;
- active family namespace rows;
- active epoch manifest and epoch ID;
- new causal clocks/frontier;
- outbox and inbox generation markers;
- restore status and cutover marker.

Do not clear or partially replace active stores before this transaction. If the database cannot atomically include all required stores, keep activation disabled until the schema supports it.

After commit, lock all in-memory keyrings and require unlock through the new vault descriptor. Old remembered unlock records must fail because the vault identity changed.

### Phase D — remote handoff and stale-device recovery
- Publish the new authenticated epoch manifest through an immutable remote control record, then verify it by reading it back.
- All clients verify the manifest MAC and predecessor relationship before accepting operations.
- Operations from any older epoch are terminally rejected/quarantined; they are never translated automatically into the new epoch.
- A returning device must authenticate against the new root and perform a clean bootstrap of the new epoch. If it cannot, it remains quarantined and the user must re-authorize/re-enroll it.
- Remote upload acknowledgement must include epoch identity and exact immutable document comparison.

## 7. Crash, rollback, and recovery rules

- Before Phase C, old active state remains authoritative; staged restore can be resumed or discarded.
- After Phase C, do not roll back by restoring old clocks or accepting old operations. Recovery must be forward-only from the new epoch or a separately authenticated rollback epoch with a higher sequence and new keys.
- If remote manifest publication fails after local activation, local writes may continue only under an explicit local-only state; sync remains disabled until remote handoff is verified.
- Never silently clear inbox, clocks, or outbox to make restore pass.
- Never reuse operation IDs, device counters, epoch IDs, or prior root/profile keys in the new generation.

## 8. Required tests before implementation can be enabled

1. Restore to a clean device and verify all records/preferences/outbox decrypt under new keys.
2. Restore with non-empty inbox and clocks; verify no pre-activation mutation and successful staged rekey.
3. Offline stale device returns with old root, old profile key, old outbox and old inbox; verify no old operation can be applied.
4. Replayed previously uploaded operation is rejected by epoch before causal comparison.
5. Race: inbox authentication begins under epoch A, restore activates epoch B, then apply attempts; atomic epoch re-check must reject.
6. Crash at every staging batch, manifest creation, local commit boundary, and remote handoff boundary.
7. Two concurrent restore/rotation attempts; only one activation may win and the loser must leave active data untouched.
8. Forked or malformed manifest, bad MAC, wrong predecessor, downgrade, missing profile, extra profile, and epoch-sequence overflow.
9. Pending upsert/delete history and delete tombstones are preserved semantically without carrying old clocks.
10. New device unlock works; old remembered unlock and old vault descriptor fail.
11. Backup V1 compatibility and export/import round-trip after rekey.
12. Firestore Emulator tests for immutable manifest/operation documents, UID isolation, membership revocation, exact field allowlists and denied update/delete.

## 9. Release gates

- No production sync activation until all tests above pass on the exact final commit.
- No Firestore rules deployment, billing activation, or paid service.
- No automatic merge. PR remains open for explicit review/approval.
- If the epoch/rotation protocol is not complete, keep restore blocked whenever causal history exists and keep remote sync disabled.
- A local-only stable release may be evaluated separately, but only after auditing the active app paths and clearly documenting that cross-device sync/restore-with-history is unavailable.

## 10. Implementation sequence

1. Add pure epoch manifest, HKDF/MAC and operation-context primitives with unit tests.
2. Add a new backup/restore plan version that stages fresh root/profile keys and re-encrypts all payloads.
3. Add schema stores/indexes and resumable rekey staging.
4. Add atomic activation with epoch compare-and-swap and all generation stores in one transaction.
5. Add remote manifest adapter and Firestore emulator rules/tests.
6. Add stale-device quarantine/rebootstrap flow.
7. Run full CI on the exact final HEAD; only then request review.

This document is a design gate, not a claim that the protocol has been implemented or that production sync is safe.


## 11. Implementation note — root-secret handling

The first isolated primitive module (`family-vault-epoch-crypto.mjs`) derives an HMAC-SHA-256 key with HKDF-SHA-256 from a 32-byte root secret. It does not accept the existing non-extractable AES-GCM `CryptoKey` returned by the current unlock API. This is deliberate: WebCrypto does not permit exporting raw key material from that non-extractable key or silently repurposing an AES-GCM key as HKDF material.

Before this primitive can be wired into the vault lifecycle, the vault create/password-unlock/recovery-unlock paths must derive the epoch-authentication subkey from the raw DEK while it is transiently available, return only the non-extractable derived HMAC key, and zeroize the raw byte buffer immediately. The root DEK itself must remain non-extractable and must not be returned by a public API. Add tests proving the derived key is stable for the same root/epoch, differs across epochs and roots, and cannot be exported.

Until that lifecycle integration and its tests exist, the manifest module is a standalone tested-by-source candidate, not a production trust anchor. Do not call the current integration complete.

## 12. Active application integration audit — 2026-12-22

A follow-up source inspection corrects an earlier overly broad statement: the family profile keyring and encrypted-storage facade are already connected to the active family runtime. They are not merely isolated prototypes.

Verified active path:
- `app.js` imports `FamilyVaultRuntime`, routes vault unlock/recovery through `createUnlockedVaultRuntime()`, and selects the family runtime when the family cutover marker exists.
- `FamilyVaultRuntime.#prepare()` opens the `profileVault*` namespace with the family DEK, loads the encrypted `_familyAccessState`, and reconstructs the profile keyring.
- `FamilyVaultRuntime.activate()` and `unlockProfile()` authenticate the relevant PIN and install `ProfileEncryptedStorage`.
- `ProfileEncryptedStorage` encrypts records, preferences and outbox payloads with independent profile keys; the outer repository remains encrypted with the family DEK.
- The current profile descriptors are stored inside encrypted `_familyAccessState`; their profile DEKs are wrapped by the family DEK.
- `FamilyVaultRuntime.activateRestore()` still refuses replacement when local causal inbox or clock history exists. It does not perform an epoch rekey.

Consequences for epoch integration:
1. A root rotation must rewrap or regenerate every profile DEK descriptor and re-encrypt the outer repository rows. If profile DEKs are regenerated, all inner profile envelopes must also be re-encrypted.
2. The migration must include records, preferences, outbox, the encrypted family access state, and any additional stores or metadata that carry generation-sensitive state.
3. Existing device-unlock records are bound to `vault.createdAt`; a new vault identity can invalidate remembered unlocks, but password/recovery rewrapping alone does not revoke a device that already holds the old DEK.
4. The active family restore currently guards causal history by refusing activation. This protection must remain until a complete new-epoch restore transaction can atomically replace data and causal state.
5. The active family runtime currently has no authenticated epoch descriptor and its remote operation envelope has no epoch identity. The standalone manifest primitive is therefore not yet an enforcement boundary.

This audit supersedes any wording in earlier notes that implies the profile keyring/facade are wholly disconnected from the active family runtime. It does not claim root rotation, epoch fencing, or restore-with-causal-history is implemented.


## 13. Active sync/apply boundary audit — 2026-12-22

A direct inspection of the current transport, inbox authentication, sync coordinator, IndexedDB inbox adapter, vector-clock store, and atomic apply adapter confirms the following implementation blockers:

- `family-vault-remote-transport.mjs` is strict protocol v1. Its exact envelope fields are application, schemaVersion, profileId, operationId, familyEncrypted, packet, and createdAt. It has no epoch ID, epoch sequence, manifest reference, or epoch-bound document identity.
- `family-vault-inbox-authentication.mjs` decrypts the profile-encrypted operation and validates profile, operation ID, entity, action, device ID, and vector clock. It does not receive or validate an authenticated active epoch, and its decrypted operation schema has no epoch field.
- `family-vault-sync-engine.mjs` validates and uploads/downloads v1 envelopes. Full rescans address late arrivals but do not provide generation fencing. The module explicitly remains not integrated into the application.
- `indexeddb-family-vault-inbox-adapter.mjs` commits inbox rows and a pagination cursor atomically in stores `profileVaultInbox` and `vaultMeta`, but the cursor metadata is not an authenticated epoch manifest and the adapter does not compare an expected epoch.
- `createProfileNamespaceAdapter().applyBatchWithInbox()` atomically applies domain puts/deletes, terminal inbox status, and causal frontier. Its transaction currently includes domain stores, `profileVaultInbox`, and optionally `profileVaultClocks`; it does not include `vaultMeta` and does not compare an expected active epoch before committing. Therefore it cannot yet close the authentication-to-apply race required by section 4.
- `profileVaultClocks` stores per-entity counters/frontier without epoch namespace binding. Clearing or rebuilding it without a new authenticated epoch boundary would not fence stale remote operations.
- `vault-crypto.mjs` currently returns only the non-extractable AES-GCM DEK from password, recovery, and device unlock. It zeroizes transient raw DEK buffers, so epoch HMAC key derivation must be integrated inside those lifecycle paths (or through a carefully scoped session API) before zeroization; it cannot be bolted on after unlock from the returned CryptoKey.

### Required next implementation slice

1. Add an epoch-aware vault session result that returns the existing non-extractable AES key plus a separately derived non-extractable HMAC key; derive both from transient raw DEK bytes and zeroize those bytes in a single `finally` path. Audit every unlock entry point, including remembered-device unlock, and do not expose raw DEK bytes.
2. Persist and authenticate the active epoch manifest in vault metadata. Define exact metadata key, schema, migration behavior for existing vaults, and fail-closed handling when absent or invalid. Existing vaults must not be silently assigned an epoch without an authenticated migration.
3. Version the remote envelope/document identity to include epoch ID. Keep old v1 documents in an isolated legacy namespace or quarantine path; never reinterpret them as current-epoch operations.
4. Pass the authenticated epoch into inbox authentication, require the operation and envelope to agree, and reject stale epochs before queueing.
5. Extend the atomic apply transaction to include `vaultMeta`; compare the exact expected epoch and manifest fingerprint inside the same readwrite transaction that changes domain rows, inbox status, and causal frontier. A mismatch must abort all writes.
6. Namespace causal clocks/frontiers by epoch and test stale-device replay, concurrent activation/apply, interrupted rekey, old-v1 delivery, and failed remote handoff.

No code in this audit changes the active vault format or enables sync. These are source-verified blockers and a bounded implementation sequence, not a claim of completion.


## 14. Vault lifecycle and profile-membership audit — 2026-12-22

The current application has one shared `vaultSessionKey` (family DEK) used by the family runtime, profile-keyring operations, backup export, and profile unlock. The existing vault APIs return a non-extractable AES-GCM `CryptoKey` directly. A safe epoch-authentication integration must therefore preserve the existing data-key contract while introducing a separate session capability; it must not replace the DEK with an HMAC key or make the DEK extractable.

Verified lifecycle paths:
- New vault creation in `createVaultCredential()` stores the vault descriptor and keeps the returned AES-GCM key in `vaultSessionKey`.
- Password and recovery unlock call `unlockVaultWithPassword()` and `unlockVaultWithRecovery()`, then route the same key into `createUnlockedVaultRuntime()`.
- Remembered-device unlock decrypts the raw DEK from the device-local record, imports it as a non-extractable AES-GCM key, and routes it through the same runtime path.
- `createDeviceUnlock()` wraps the raw DEK locally and binds the record to `vault.createdAt`; it does not persist an epoch-authentication key.
- Profile creation is not a one-time event. The active family runtime's `addProfile()` updates encrypted `_familyAccessState`, and app-level setup can also initialize/add profiles. A manifest that MAC-binds the exact profile ID set must be updated atomically whenever membership changes.
- Family restore/export paths carry `familyAccessState` and profile descriptors, so the epoch profile-set commitment must be recalculated from the staged destination state, not copied blindly from a source backup.

### Consequences and safe API boundary

1. Do not add a required manifest to the current V1 descriptor and immediately reject all descriptors without one; that would lock out existing installations.
2. Do not generate an epoch manifest for a new vault with a hard-coded profile list unless profile creation is routed through an atomic manifest update. The current owner-only initial state can evolve into multiple profiles later.
3. Prefer an explicit vault session object at the lifecycle boundary, e.g. `{ dataKey, epochAuthenticationKey, epochManifest }`, while retaining narrowly scoped compatibility for existing storage consumers. The HMAC key must be derived from the transient raw DEK using the manifest epoch ID as HKDF salt, imported non-extractably, and never persisted as raw material.
4. Password, recovery and device unlock must all produce equivalent authenticated session objects. Device unlock must derive the HMAC key from the recovered raw DEK and the currently authenticated manifest; it must not rely on a separately cached HMAC key.
5. Profile membership changes must update the manifest's authenticated profile set in the same logical transaction as the encrypted `_familyAccessState` update. If that atomicity cannot be guaranteed by the current storage layer, reject the membership change rather than leave manifest and profile state inconsistent.
6. Existing V1 vaults need a deliberate, authenticated genesis migration after unlocking with the current root DEK. The migration must bind the current vault identity and verified profile set, write the manifest before enabling any epoch-aware operation, and be crash-safe. Until then, the installation remains legacy-epoch/unfenced and must not enable sync or restore-with-history.
7. Rotating recovery wrappers or changing the password does not rotate the root DEK and therefore does not revoke a device that already possesses it. Only a new root generation plus explicit re-enrollment can fence those devices.

### Newly identified implementation gate

Before modifying `vault-crypto.mjs` or app unlock handlers, implement and test a versioned vault-session contract plus profile-membership manifest update semantics. This avoids a half-migration in which a valid manifest becomes stale as soon as a second family profile is created. No active vault descriptor or runtime behavior was changed by this audit.


## 15. Implementation status — epoch enforcement slice (2026-12-22)

Implemented on this branch, without enabling production sync, Firestore
rules/deployment, billing or paid services:

- Vault session APIs (`createVaultSession`, `unlockVaultSessionWithPassword`,
  `unlockVaultSessionWithRecovery`, `unlockVaultSessionWithDeviceRecord`)
  derive a non-extractable HKDF epoch-key material from the transient raw
  DEK before zeroization. Raw DEK bytes are never returned or persisted;
  legacy unlock APIs keep their exact return contract.
- The authenticated epoch manifest is persisted in `vaultMeta`
  (`familyVaultEpoch`) with its SHA-256 fingerprint and compare-and-swap
  transitions: genesis (sequence 1), advance (sequence +1, predecessor
  must match) and profile-set growth within the same epoch. Forks,
  downgrades, stale predecessors, profile removal and tampered records
  fail closed. Legacy vaults migrate to a genesis epoch only after an
  authenticated family activation/unlock with session material; a
  persisted epoch that the session cannot verify blocks access.
- Profile membership growth (`addProfile`) re-authenticates the manifest
  profile set in the same IndexedDB transaction as `_familyAccessState`.
  Profile removal (`removeProfile`) shrinks the set, so it advances to a
  new epoch (sequence +1) in the same transaction as the purge; the
  removed profile's prior operations become stale-epoch quarantine.
  Restore, growth and removal re-check the persisted epoch fingerprint
  inside their write transaction (CAS), so a concurrent advance in
  another tab cannot be overwritten by a fork built from a stale epoch.
- Restore activation with session material advances to a fresh epoch
  bound to exactly the staged profile set, atomically with the domain
  store replacement. Prior inbox/clock rows are retained in quarantine,
  never silently cleared. Without epoch material the previous
  fail-closed refusal with causal history remains.
- Operations created under an active epoch carry `epochId` plus an
  HMAC authenticator (epoch key derived from the root) over profile,
  operation, entity, action, device and clock. Inbox authentication
  rejects legacy, stale-epoch, forged and out-of-manifest-profile
  operations before the apply queue. The atomic apply transaction
  re-checks the persisted epoch ID and fingerprint inside the same
  transaction, closing the authentication-to-apply race.
- Remote transport v2 binds the epoch ID into the envelope and document
  identity. The sync coordinator quarantines stale/legacy uploads and
  downloads when an active epoch is supplied; `appIntegrationEnabled`
  remains `false` and no Firestore rules were changed or deployed.
- Causal clocks are epoch-namespaced (v2 keys); old-epoch counters are
  never merged into the new frontier. Imported pending operations under
  an active epoch receive fresh mutation IDs and drop old clocks.
- Restore staging rejects records, preferences or outbox rows belonging
  to profiles not declared in the plan; the epoch manifest binds the
  exact staged profile set.

Still pending before any production sync activation (unchanged gates):
root/profile key rotation and full re-encryption during restore (a
device holding the current root DEK can still derive epoch MACs until
the root generation rotates), remote manifest publication/handoff,
Firestore rules for v2 envelopes in the emulator, stale-device
re-enrollment UX, and the full test matrix in section 8 on the exact
final commit. Production sync must stay disabled until those land.
