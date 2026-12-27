import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault, rotateVaultDataEncryptionKey } from "../vault-crypto.mjs";
import { createFamilyAccessWithOwner, addFamilyProfileWithDataKey, familyProfileDescriptorsFromState } from "../family-profile-keyring.mjs";
import { encryptFamilyProfileValue } from "../family-profile-crypto.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan } from "../family-vault-cutover-persistence.mjs";
import { createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { FamilyVaultRuntime } from "../family-vault-runtime.mjs";
import { applyFamilyVaultInbox } from "../family-vault-inbox-apply.mjs";
import { createFamilyVaultBackupEnvelope, prepareFamilyVaultBackupRestore } from "../family-vault-backup.mjs";
import { persistFamilyVaultRestorePlan, createIndexedDbFamilyVaultRestoreRepository } from "../family-vault-restore-persistence.mjs";
import { familyVaultClockKey } from "../family-vault-vector-clock-store.mjs";
import { createFamilyVaultRuntimeOwnerScopedMigrationSource } from "../family-vault-owner-scoped-runtime-source.mjs";

class FakeRequest {}
class FakeDB {
  constructor() {
    this.stores=new Map();
    for(const name of ["profileVaultRecords","profileVaultPreferences","profileVaultOutbox","profileVaultInbox","profileVaultClocks","familyRestoreVaultRecords","familyRestoreVaultPreferences","familyRestoreVaultOutbox","familyRestoreVaultInbox","familyRestoreVaultClocks","familyRestoreVaultCursors","familyRestoreVaultTombstones","familyOwnerVaultRecords","familyOwnerVaultPreferences","familyOwnerVaultOutbox","familyOwnerVaultInbox","familyOwnerVaultClocks","familyOwnerVaultCursors","familyOwnerVaultTombstones","familyOwnerRestoreRecords","familyOwnerRestorePreferences","familyOwnerRestoreOutbox","familyOwnerRestoreInbox","familyOwnerRestoreClocks","familyOwnerRestoreCursors","familyOwnerRestoreTombstones","familyOwnerRollbackRecords","familyOwnerRollbackPreferences","familyOwnerRollbackOutbox","familyOwnerRollbackInbox","familyOwnerRollbackClocks","familyOwnerRollbackCursors","familyOwnerRollbackTombstones","vaultMeta"]) this.stores.set(name,new Map());
    this.objectStoreNames={contains:name=>this.stores.has(name)};
    this.failNextPutStore=null;
    this.failNextTransactionStores=null;
  }
  transaction(names,mode) {
    const list=Array.isArray(names)?names:[names];
    const working=new Map(list.map(name=>[name,new Map(this.stores.get(name))]));
    let pending=0,scheduled=false,settled=false,aborted=false;
    const tx={error:null,oncomplete:null,onabort:null,onerror:null,abort:()=>{