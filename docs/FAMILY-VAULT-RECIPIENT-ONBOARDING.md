# Family Vault: recipient onboarding protocol (design gate)

Status: recipient ECDH identity storage, envelope primitive, Firestore recipient adapter, recipient onboarding orchestration and staged recipient-scoped rules are implemented in draft PR #253. App-level invitation/onboarding UI, durable shared-profile installation and live sync remain disabled/not integrated.

## Implemented recipient-access foundation (draft PR #253)

The following pieces now exist in the branch:

- Public recipient-key registration at `users/{recipientUid}/familyVaultRecipientKeys/{keyId}`. The authenticated recipient can create a public P-256 JWK record; updates, deletes and collection listing are denied. The private CryptoKey remains non-extractable and local.
- Owner-scoped profile grant at `users/{ownerUid}/familyVaultProfiles/{profileId}/recipientGrants/{recipientUid}`. Only the profile owner can create or revoke it. Creation checks the accepted group-member record, its exact `inviteId`, the recipient's active public key, the active epoch and the manifest's key version.
- Grant envelope context is bound to owner UID, recipient UID, profile ID, epoch and key version. Firestore rules validate the envelope structure and encoded P-256 material lengths; the client adapter independently validates the same identity/version binding.
- An active grant permits the exact recipient to read the grant, current epoch anchor/manifests and encrypted profile operations, and to append encrypted operations. A group member without a grant remains denied. Revocation blocks subsequent reads and writes; it cannot erase data or keys already obtained by a recipient.
- `firestore-family-vault-recipient-adapter.mjs` exposes public-key registration/lookup, owner grant issuance, recipient grant retrieval and owner revocation. It transports public JWKs and encrypted envelopes only.
- `family-vault-recipient-onboarding.mjs` now coordinates one-shot device registration, owner grant issuance and recipient grant acceptance. It binds exact owner UID, recipient UID, profile ID, invitation ID, device key ID, epoch and key version; it fails closed if the local session changes.
- Recipient device key IDs are create-only locally: an existing non-exportable private key is never silently replaced, because doing so could permanently strand grants encrypted to the previous key. Re-saving the identical public identity is idempotent.
- The onboarding orchestration imports the received profile DEK as a non-extractable AES-GCM key wrapped under the recipient's local family vault key. `family-vault-shared-profile-grant-store.mjs` now provides a durable owner-scoped installer callback: it authenticates the wrapped descriptor before writing, stores only the descriptor wrapped by the recipient's family DEK, rejects stale/same-version substitutions, and can re-open the profile key after a restart. It does not persist raw key material or CryptoKey objects.

The Firestore emulator suite now exercises an owner, an invited recipient and a separate active group member without a grant, including pre-grant denial, grant acceptance, recipient operation write, and post-revocation denial. A separate adapter unit test covers identity mismatch, missing keys, owner-only issuance and revocation.

### Still intentionally not enabled

- The app does not yet invoke the orchestration from invitation acceptance or the family administration UI.
- The durable owner-scoped grant/key descriptor is now implemented and tested across restart, but the recipient DEK is not yet connected to an active shared-profile data namespace or UI lifecycle.
- No real recipient device has been onboarded through the application.
- No grant has been issued in production and no Firestore rules have been deployed.
- Sync remains disabled. No automatic triggers, production deployment, billing or paid service is enabled.

## Existing invitation is not a vault grant

The current group invitation proves that a verified Firebase account may join the group. It does not authorize access to any owner's vault or profile. The existing invitation acceptance writes group membership only. Do not interpret activeMember as a profile-level data grant, and do not weaken the owner-UID checks on users/{ownerUid}/familyVaultProfiles/{profileId}.

## Required identities and records

A future implementation should use separate, explicit records:

- Recipient device public-key registration, owned by the authenticated recipient UID. Store only public JWK material, algorithm/version, device identifier, creation time and status. Private CryptoKey material remains non-extractable and local to the recipient device.
- Profile grant, owned under the owner's vault namespace and addressed to the recipient UID and profile ID. It must include owner UID, recipient UID, profile ID, accepted invitation ID, key epoch, profile key version, status, creation/revocation metadata, and the encrypted key envelope.
- Grant state must be active or revoked; no implicit access based only on group membership.

A grant must bind all fields into the authenticated encryption context. The implemented family-profile-key-envelope.mjs binds owner UID, recipient UID, profile ID, epoch and key version as AES-GCM additional authenticated data and HKDF context. A recipient with a different private key or any mismatched context cannot open the envelope.

## Issuance and acceptance orchestration (implemented, not yet wired to app UI)

1. Recipient accepts the existing email invitation and verifies the email. This creates group membership only.
2. On the recipient's authenticated device, generate an ECDH P-256 key pair. Persist the non-extractable private CryptoKey locally; publish the public JWK under a document path whose write rules require request.auth.uid to equal the recipient UID.
3. Owner/admin verifies that the invitation was accepted by that exact recipient UID and that the recipient remains active. Owner fetches the recipient's registered public key and validates its algorithm, key version and device status.
4. Owner authenticates locally, unlocks only the intended profile key, exports its 32-byte material transiently in memory, creates a recipient-bound envelope and clears temporary byte buffers.
5. Owner creates the grant and envelope atomically. Rules must verify owner authority, recipient UID, accepted invite linkage, profile identity, allowed schema, and epoch/version monotonicity. Recipient may read only grants addressed to their own UID; recipient cannot create, update or revoke grants.
6. Recipient validates the grant against their authenticated UID and active membership, opens the envelope with the locally held private key, imports the 32-byte profile key as a non-extractable AES-GCM key, and stores it locally. No raw key or private key is sent to Firestore.

The new orchestration now implements local identity registration, public-key publication, owner-side envelope/grant issuance, recipient-side envelope opening, and local DEK import under the recipient's family vault key. The durable grant store is an explicit intermediate boundary, not a complete second-account user flow: the dedicated shared-profile record/preference/outbox namespace, active reader routing, and invitation/admin UI integration remain to be implemented. Proof-of-possession beyond the authenticated UID-bound key registration is not implemented and is not claimed.

## Firestore authorization requirements

The future rules change must preserve owner-only access by default and add only narrowly scoped recipient access:

- Owner UID can manage grants for profiles in their own vault, subject to admin and profile ownership checks.
- Recipient UID can read only a grant document addressed to that exact UID and only while the grant is active and the recipient's group membership is active and email-verified.
- Recipient cannot enumerate other grants, read other profile grants, write envelopes, alter grant status, or access unrelated profiles.
- Owner-only epoch anchor/manifests must not become generally readable merely because a user is an active group member. If recipient needs epoch information, expose only the minimum authenticated metadata through the grant or a dedicated recipient-readable record.
- All profile operation reads/writes must be checked against an active grant for the exact owner UID + profile ID + recipient UID, not merely group membership.
- Rules must validate immutable owner/recipient/profile identity fields and reject client-supplied role escalation or extra fields.

Do not add these rules until emulator tests cover no-grant deny, recipient-A allow, recipient-B deny, revoked-grant deny, owner administration, invitation linkage, and malformed/tampered envelopes.

## Revocation and limits

Marking a grant revoked can block future server reads/writes, but it cannot erase a key or plaintext already obtained by a recipient device. To cryptographically exclude a previously authorized recipient from future profile data, rotate that profile's DEK, re-encrypt all profile-owned data, publish a new key version/epoch, and issue envelopes only to remaining recipients. Existing local copies remain outside the server's ability to erase.

## Required emulator acceptance tests

Use three distinct authenticated contexts: owner, invited recipient A, and unrelated/recipient B.

- Before grant: A and B cannot read owner profile operations, epoch data or envelopes.
- After grant for A: A can read only the granted profile's permitted encrypted operations and own envelope; B remains denied.
- Cross-profile and cross-owner requests remain denied.
- A cannot write or mutate grant/envelope documents; owner can revoke.
- After revocation: A cannot fetch new operations or grant envelope; owner and any other still-authorized recipient retain access.
- Wrong UID, profile ID, epoch, key version, malformed public key, modified ciphertext and substituted ephemeral key fail closed.
- Invite email/usedBy/createdBy linkage must match the actual authenticated identities.
- Test two different UIDs, not two devices sharing one UID.

## Current safe boundary

No new Firestore grant rules are active. No public key is registered or shared. No second account can open a profile through this helper alone. FAMILY_VAULT_SYNC_ENABLED=false remains mandatory. No production rules deployment, merge, billing activation or network sync is part of this work.


### Owner identity and live-routing migration gate

The owner-scoped helper is not sufficient to activate shared storage. The runtime currently unlocks a local profile by `profileId` (including the literal `owner`) and does not carry an authenticated Firebase owner UID into `ProfileEncryptedStorage`. These values are different identities and must never be treated as interchangeable.

Before any live owner-scoped routing is implemented:

1. Bind the vault to one canonical owner UID only during an explicit, authenticated owner-account claim. The claim must verify the signed-in Firebase UID and persist the binding inside the encrypted family access state; a mutable local preference such as `_accountUid`, a profile label, or the literal `owner` is not an authority.
2. On every online session, compare the authenticated Firebase UID with the encrypted vault binding before allowing shared-profile transport or writes. A mismatch must fail closed without rewriting or migrating data.
3. Offline unlock may read the already-authenticated owner binding from the decrypted vault state, but must not enroll, replace, or infer an owner UID while offline.
4. Pass the canonical owner UID explicitly through the runtime and storage facade. Use it in authenticated record context and deterministic physical keys for records, preferences, and outbox. Do not silently fall back to profile-only keys.
5. Migrate records, preferences, outbox, causal clocks/frontiers, inbox/cursors, tombstones, Fito diary records, and backup/restore formats as one restartable migration. Stage and authenticate every row first; preserve the legacy namespace; commit the new routing marker only after all counts, identities, and decryptions verify.
6. Test two different Firebase UIDs with identical profile and logical record IDs, owner mismatch on reconnect, offline unlock, interrupted/restarted migration, backup export/import, and concurrent local/remote causal branches.

Until these gates pass, the current profile-only storage facade and legacy physical keys must remain unchanged, the owner-scoped helpers remain unused by live routing, and production sync remains disabled.


### Owner-scoped shared-data cryptographic namespace (newly tested)

- `family-vault-shared-profile-namespace.mjs` adds a cryptographic boundary for shared records, preferences and outbox payloads. It binds owner UID, profile ID, physical store and logical record ID into the authenticated envelope context. Fito diary entries are records with `kind: "fitoDiario"`; they use the `records` namespace and are not a separate physical store.
- The owner UID is included in the authenticated inner record identifier, not merely carried as unauthenticated display metadata. Two owners may therefore use the same profile ID and logical record ID without their packets being interchangeable.
- `tests/family-vault-shared-profile-namespace.mjs` verifies round-trip decryption for two owners, rejects cross-owner substitution, and rejects store/record identity substitution.
- The test is included in the existing `tests/*.mjs` CI sweep. The complete NIÚMI validation workflow, including the full automated test suite and Firestore Emulator rules, passed for commit `a5ee20bcd9808faf88b3c49e740aecc531ef195f` (run #1797).
- This is a cryptographic building block only. Existing `ProfileEncryptedStorage`, IndexedDB physical keys, preferences, outbox, backup/restore, Fito records and active runtime still require a coordinated owner-aware migration and routing. Do not claim application-level shared namespace activation yet.


### Owner identity migration contract

The detailed canonical-owner claim, migration state machine, complete dataset inventory, restartable staging/cutover protocol, rollback rules and acceptance matrix are maintained in [FAMILY-VAULT-OWNER-IDENTITY-MIGRATION.md](./FAMILY-VAULT-OWNER-IDENTITY-MIGRATION.md). This is a design gate only; it does not authorize or activate live routing.
