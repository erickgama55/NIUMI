import assert from "node:assert/strict";
import { createIndexedDbFamilyVaultMigrationAdapter } from "../indexeddb-family-vault-adapter.mjs";
import { createIndexedDbFamilyVaultCutoverAdapter } from "../family-vault-cutover-persistence.mjs";
import { createIndexedDbFamilyVaultRestoreRepository } from "../family-vault-restore-persistence.mjs";
import { createVault } from "../vault-crypto.mjs";

class FakeRequest {}
class FakeDB {
  constructor(){
    this.stores=new Map();
    this.transactions=[];
    this.objectStoreNames={contains:name=>this.stores.has(name)};
    for(const name of ["records","prefs","outbox","familyVaultRecords","familyVaultPreferences","familyVaultOutbox","profileVaultRecords","profileVaultPreferences","profileVaultOutbox","familyRestoreVaultRecords","familyRestoreVaultPreferences","familyRestoreVaultOutbox","vaultRecords","vaultPreferences","vaultOutbox","vaultMeta"]) this.stores.set(name,new Map());
  }
  transaction(names,mode){
    const list=Array.isArray(names)?names:[names];
    this.transactions.push({stores:list,mode});
    const tx={error:null,oncomplete:null,onabort:null,onerror:null};
    tx.objectStore=name=>{
      if(!list.includes(name))throw new Error("store not in transaction");
      const map=this.stores.get(name);
      if(!map)throw new Error("unknown store");
      const finish=()=>queueMicrotask(()=>tx.oncomplete?.());
      return {
        getAll:()=>{const req=new FakeRequest();queueMicrotask(()=>{req.result=[...map.values()];req.onsuccess?.();finish();});return req;},
        get:key=>{const req=new FakeRequest();queueMicrotask(()=>{req.result=map.get(key);req.onsuccess?.();finish();});return req;},
        put:value=>{queueMicrotask(()=>{map.set(value.id??value.key,value);finish();});},
        clear:()=>{queueMicrotask(()=>{map.clear();finish();});},
        delete:key=>{queueMicrotask(()=>{map.delete(key);finish();});}
      };
    };
    return tx;
  }
}
const db=new FakeDB();
db.stores.get("records").set("r1",{id:"r1",profileId:"owner",kind:"nutricion",data:{food:"avena"}});
db.stores.get("prefs").set("profile:owner:theme",{key:"profile:owner:theme",value:"dark"});
const adapter=createIndexedDbFamilyVaultMigrationAdapter(db);
assert.equal((await adapter.readAll("records")).length,1);
assert.equal((await adapter.readAll("prefs"))[0].value,"dark");
const staged={id:"owner::r1",profileId:"owner",familyEncrypted:true,kind:"family-encrypted-v1",packet:{application:"NIUMI-FAMILY-DATA"}};
await adapter.put("familyVaultRecords",staged);
assert.deepEqual(await adapter.readAll("familyVaultRecords"),[staged]);
await adapter.clear("familyVaultRecords");
assert.equal((await adapter.readAll("familyVaultRecords")).length,0);
await adapter.writeMeta("familyVaultMigration",{status:"staging"});
assert.deepEqual(await adapter.readMeta("familyVaultMigration"),{status:"staging"});
await assert.rejects(()=>adapter.put("records",staged),/no permitido|Solo se aceptan/);
const cutover=createIndexedDbFamilyVaultCutoverAdapter(db);
const opaque={id:"owner::r1",envelope:{iv:"opaque",data:"ciphertext"},encrypted:true,schemaVersion:1};
await cutover.adapter.put("records",opaque);
assert.deepEqual(await cutover.adapter.get("records","owner::r1"),opaque);
assert.deepEqual(await cutover.adapter.getAll("records"),[opaque]);
const repoAdapter=(await import("../indexeddb-vault-adapter.mjs")).createIndexedDbVaultRepositoryAdapter(db);
const beforeTransactions=db.transactions.length;
await repoAdapter.applyBatch({
  puts:[{store:"vaultRecords",row:{id:"atomic-record",encrypted:true,envelope:{iv:"i",data:"r"}}},
        {store:"vaultOutbox",row:{id:"atomic-op",encrypted:true,envelope:{iv:"i",data:"o"}}}],
  deletes:[{store:"vaultPreferences",id:"old-pref"}]
});
assert.equal(db.transactions.length,beforeTransactions+1,"Record and outbox changes must share one IndexedDB transaction.");
assert.deepEqual(db.transactions.at(-1),{stores:["vaultRecords","vaultOutbox","vaultPreferences"],mode:"readwrite"});
assert.equal(db.stores.get("vaultRecords").get("atomic-record").encrypted,true);
assert.equal(db.stores.get("vaultOutbox").get("atomic-op").encrypted,true);
await cutover.metaAdapter.writeMeta("familyVaultCutover",{status:"staging"});
assert.deepEqual(await cutover.metaAdapter.readMeta("familyVaultCutover"),{status:"staging"});
await assert.rejects(()=>cutover.adapter.put("records",{id:"plain",value:"plaintext"}),/solo acepta sobres cifrados/);
await assert.rejects(()=>cutover.metaAdapter.writeMeta("vaultMigration",{status:"active"}),/no permitido/);
const activeRecordsBeforeRestore=db.stores.get("vaultRecords").size;
const destinationVault=await createVault("indexeddb-family-restore-adapter-passphrase");
const restore=createIndexedDbFamilyVaultRestoreRepository(db,destinationVault.key);
const restoreRow={id:"owner::restore-row",kind:"family-encrypted-v1",profileId:"owner",logicalId:"restore-row",familyEncrypted:true,data:{secret:"test"}};
await restore.repository.put("records",restoreRow);
assert.deepEqual(await restore.repository.get("records","owner::restore-row"),restoreRow);
assert.equal(db.stores.get("familyRestoreVaultRecords").get("owner::restore-row").encrypted,true);
assert.equal(db.stores.get("vaultRecords").size,activeRecordsBeforeRestore,"Family restore staging must not change active vault records.");
await restore.metaAdapter.writeMeta("familyVaultRestore",{status:"staging"});
assert.deepEqual(await restore.metaAdapter.readMeta("familyVaultRestore"),{status:"staging"});
await assert.rejects(()=>restore.metaAdapter.writeMeta("familyVaultCutover",{status:"active"}),/no permitido/);

console.log("NIÚMI IndexedDB family vault adapter: PASS");
