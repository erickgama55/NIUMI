# Family Vault: recipient onboarding protocol (design gate)

Status: cryptographic envelope primitive implemented in draft PR #253; end-to-end onboarding is NOT implemented and sync remains disabled.

## Existing invitation is not a vault grant

The current group invitation proves that a verified Firebase account may join the group. It does not authorize access to any owner's vault or profile. The existing invitation acceptance writes group membership only. Do not interpret activeMember as a profile-level data grant, and do not weaken the owner-UID checks on users/{ownerUid}/familyVaultProfiles/{profileId}.

## Required identities and records

A future implementation should use separate, explicit records:

- Recipient device public-key registration, owned by the authenticated recipient UID. Store only public JWK material, algorithm/version, device identifier, creation time and status. Private CryptoKey material remains non-extractable and local to the recipient device.
- Profile grant, owned under the owner's vault namespace and addressed to the recipient UID and profile ID. It must include owner UID, recipient UID, profile ID, accepted invitation ID, key epoch, profile key version, status, creation/revocation metadata, and the encrypted key envelope.
- Grant state must be active or revoked; no implicit access based only on group membership.

A grant must bind all fields into the authenticated encryption context. The implemented family-profile-key-envelope.mjs binds owner UID, recipient UID, profile ID, epoch and key version as AES-GCM additional authenticated data and HKDF context. A recipient with a different private key or any mismatched context cannot open the envelope.

## Issuance flow (not yet wired)

1. Recipient accepts the existing email invitation and verifies the email. This creates group membership only.
2. On the recipient's authenticated device, generate an ECDH P-256 key pair. Persist the non-extractable private CryptoKey locally; publish the public JWK under a document path whose write rules require request.auth.uid to equal the recipient UID.
3. Owner/admin verifies that the invitation was accepted by that exact recipient UID and that the recipient remains active. Owner fetches the recipient's registered public key and validates its algorithm, key version and device status.
4. Owner authenticates locally, unlocks only the intended profile key, exports its 32-byte material transiently in memory, creates a recipient-bound envelope and clears temporary byte buffers.
5. Owner creates the grant and envelope atomically. Rules must verify owner authority, recipient UID, accepted invite linkage, profile identity, allowed schema, and epoch/version monotonicity. Recipient may read only grants addressed to their own UID; recipient cannot create, update or revoke grants.
6. Recipient validates the grant against their authenticated UID and active membership, opens the envelope with the locally held private key, imports the 32-byte profile key as a non-extractable AES-GCM key, and stores it locally. No raw key or private key is sent to Firestore.

The current helper can create/open the envelope but does not implement public-key registration, proof of possession, durable private-key storage, grant authorization, or app integration. These remain required before the flow can be called complete.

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
