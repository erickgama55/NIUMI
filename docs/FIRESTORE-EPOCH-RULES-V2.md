# Firestore rules v2 — Family Vault epoch transport (emulator gate)

Status: **candidate, emulator-only. DO NOT DEPLOY** until Erick explicitly
decides. Nothing in this change activates production sync, billing, or any
paid service. CI runs the rules only against the local Firestore Emulator
with a `demo-*` project (`tests/firebase-emulator-family-vault-transport.mjs`,
wired in `niumi-validation.yml` and `rank-emulator.yml`).

This redesigns and supersedes draft PR #154, whose design predates the epoch
architecture: it guessed a records/preferences envelope shape (the real
preference row is `{key, value: {__niumiFamilyEncryptedV1: true, packet}}`,
not the shape #154 validated) and had no epoch, manifest, or head concept.

## Dependency on draft PR #238 (documentary, not a branch coupling)

These rules mirror the epoch protocol implemented in draft PR #238
(`family-vault-epoch-crypto.mjs`, `family-vault-epoch-store.mjs`, remote
transport v2 in `family-vault-remote-transport.mjs`), reviewed at its head
`683c6c2` against main `4aaa280`. That protocol is **not in main yet**, so
this draft is reviewable on its own (rules and emulator suite are
self-contained) but must not be merged or deployed ahead of #238: merge
order is #238 first, then this, and deploying the rules is a separate
explicit decision by Erick after both. Alignment points checked against
#238: manifest field set and constants, `vaultId` shape
(`vault-<32 hex>`, derived only from the descriptor `createdAt`, so a
password change or recovery re-wrap — which keep the same root DEK — does
not change it and does not orphan the head), profile-growth semantics
(`assertFamilyVaultEpochTransition`), and the v2 envelope field set and
epoch-bound document identity.

## Paths

All paths are per-account; nobody — admin included — reads or writes under
another UID. Every operation additionally requires a signed-in, email-verified,
active member of `niumioax-main` (revocation applies on the next request).
Everything not listed is denied.

| Path | Create | Read | Update | Delete |
|---|---|---|---|---|
| `users/{uid}/familyVaultEpochManifests/{fingerprint}` | owner, exact manifest schema | owner (`get`/`list`) | never | never |
| `users/{uid}/familyVaultEpochHead/current` | owner, genesis only | owner (`get` only) | CAS transition only | never |
| `users/{uid}/familyVaultProfiles/{profileId}/operations/{op_id}` | owner, v1 pre-head or v2 current-epoch | owner (`get`/`list`) | never | never |

## Epoch manifest and head

- A manifest mirrors `family-vault-epoch-crypto.mjs` exactly: application,
  version, algorithm, `vaultId`, `epochId` (64 hex), `epochSequence`,
  `previousEpochId`, `restoreFingerprint`, `profileIds` (1–129, must include
  `owner`), `createdAt` (ISO), `authenticator` (base64 HMAC shape). No extra
  or missing fields. Sequence 1 requires `previousEpochId: null`; later
  sequences require a predecessor different from the epoch itself.
- Manifests are immutable and keyed by their SHA-256 fingerprint, so
  re-authenticating the same epoch after profile-set growth publishes a new
  document instead of mutating history. Manifest and head may be published
  in one atomic batch (`getAfter` agreement check, which also re-validates
  the exact manifest schema so a pre-existing malformed manifest cannot be
  legitimized by pointing a head at it).
- Publication window: before any head exists only a sequence-1 genesis
  manifest may be published; once a head exists, only manifests for the
  head's `vaultId` at the current sequence (growth) or the next sequence
  (advance). Other-vault, far-future and historical-backfill manifests are
  denied — every epoch manifest must publish at its own transition, which
  the head-agreement check already requires.
- The head is the single compare-and-swap pointer. Genesis must be
  sequence 1. An update must either **advance** exactly one sequence naming
  the current epoch as predecessor, or **grow** the profile set within the
  same epoch (strict superset, with `restoreFingerprint` and `createdAt`
  immutable, mirroring #238's transition rule; shrink/substitute and
  same-set re-publish denied). `vaultId` never changes; downgrades,
  sequence skips, forks (wrong predecessor), no-op rewrites, and deletes
  are denied. Because each update is evaluated against
  the current head document, two racing transitions cannot both win: the
  loser is re-evaluated against the new head and denied.
- Publishing is not idempotent at the rules layer (re-creating an existing
  manifest/head is an update and is denied). Clients must read back and
  compare before retrying, as the transport adapter already does for
  operations.

## Operations

- Exact schema, no extra fields at any level (document, packet, envelope).
  Packet binds profile/store/`recordId == operationId`; envelope is
  `AES-256-GCM`, IV exactly 16 base64 chars (12 bytes), ciphertext base64,
  24–700,000 chars (the codec's `MAX_DOCUMENT_BYTES` bound). `createdAt`
  must be ISO-8601 UTC. Document ID must be `op_<64 hex>`.
- **v1 (legacy, no epoch)** is accepted only while no epoch head exists,
  including not in the same atomic batch that publishes the genesis head
  (`existsAfter` check). Once a head is published, v1 uploads are denied,
  so a stale device cannot downgrade the account back to unfenced
  transport.
- **v2** must name the head's current `epochId` and a `profileId` present in
  the head manifest; the head and its manifest are re-validated for exact
  schema and mutual agreement on every upload. Old-epoch, forged-epoch, and
  out-of-manifest-profile uploads are denied by rules, not just
  quarantined by clients. Publication order is therefore: manifest, then
  head (or manifest+head in one batch), then v2 operations — an operation
  cannot ride in the same batch as the head transition that would fence
  it in.

## What rules cannot verify (client responsibilities)

- The manifest HMAC and the operation epoch authenticator: rules check only
  their shape. A malicious account holder can publish a well-formed but
  unauthenticated manifest/head; clients must verify the MAC against the
  root-derived epoch key and the predecessor chain before trusting it, and
  must reject operations whose authenticator or AEAD fails. The head fences
  stale devices; it is not a cryptographic trust anchor by itself.
- That `fingerprint` equals the SHA-256 of the canonical manifest, that
  `profileIds` are sorted/unique/well-formed per element (rules cannot
  iterate lists), and that the operation document ID equals the
  epoch-bound digest. Clients already verify all three.
- Ciphertext contents, causal clocks, and conflict semantics: rules never
  see plaintext, by design.

## Explicitly unchanged / still pending

- `users/{uid}/records`, `preferences`, and `devices` keep their current
  rules. They are the legacy plaintext sync surface (and Fito reads them
  with consent); denying plaintext there is the E2EE cutover decision, not
  this emulator gate. It must not be smuggled in by deploying these rules.
- Remote manifest publication/handoff wiring, true root rotation with full
  re-encryption, coordinator wiring, and stale-device re-enrollment remain
  the activation gates from the epoch protocol. Production sync stays off
  (`appIntegrationEnabled: false`) until Erick decides otherwise.
- Two consequences of the current protocol shape, declared rather than
  papered over: (1) true root rotation creates a fresh vault identity
  (new descriptor/`createdAt`, hence new `vaultId`), and the head forbids
  `vaultId` changes, so rotation cannot advance this head — it needs a
  designed handoff (the old epoch authorizing the new vault identity) in
  the protocol and a rules revision before activation; allowing a bare
  `vaultId` swap in rules would let any account credential hijack the
  fence. (2) A fresh UID cannot import an epoch above sequence 1 (genesis
  is sequence 1 only), so account migration needs the same handoff design.


## Compatibilidad con el transporte numérico v1 anterior

El transporte numérico v1 anterior (`schemaVersion: 1` con `epoch` pero sin `epochId`) no se convierte en un sobre v2 ni se elimina su campo `epoch` para presentarlo como v1 heredado sin época. Los clientes nuevos lo rechazan y lo mantienen en cuarentena. Solo una operación nueva, cifrada y autenticada bajo el manifiesto activo, puede salir como v2 con `epoch`, `epochSequence` y `epochId` ligados entre sí. No se infiere un `epochId` a partir de la secuencia numérica.

## Alias numérico del transporte

En cada sobre v2, `epoch` y `epochSequence` son enteros positivos idénticos. Ambos deben coincidir con `head.epochSequence`, y `epochId` debe coincidir con `head.epochId`. El identificador del documento también incorpora `epochSequence` y `epochId`; un valor numérico discordante se rechaza antes de aceptar el paquete.
