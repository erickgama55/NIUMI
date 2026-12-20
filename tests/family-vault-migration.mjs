import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey } from "../family-profile-crypto.mjs";
import { migrateLegacyDataToFamilyVault } from "../family-vault-migration.mjs";

class MemoryMigrationAdapter {
  constructor(source) {
    this.source=structuredClone(source);
    this.targets={familyVaultRecords:new Map(),familyVaultPreferences:new Map(),familyVaultOutbox:new Map()};
    this.meta=new Map();
    this.failAfter=null;
    this.puts=0;
  }
  async readAll(name) {
    if(name in this.source) return structuredClone(this.source[name]);
    if(name in this.targets) return [...this.targets[name].values()].map(x=>structuredClone(x));
    throw new Error("unknown store "+name);
  }
  async clear(name){this.targets[name].clear();}
  async put(name,row){
    this.puts++;
    if(this.failAfter && this.puts===this.failAfter) throw new Error("simulated interruption");
    this.targets[name].set(row.id,structuredClone(row));
  }
  async writeMeta(key,value){this.meta.set(key,structuredClone(value));}
  async readMeta(key){return structuredClone(this.meta.get(key));}
}
const {key:familyVaultKey}=await createVault("family-vault-migration-passphrase");
const erick=await createFamilyProfileDataKey("owner",familyVaultKey);
const paty=await createFamilyProfileDataKey("paty",familyVaultKey);
const keys={owner:erick.key,paty:paty.key};
const keyResolver=id=>keys[id];
const source={
  records:[
    {id:"same-id",profileId:"owner",kind:"nutricion",data:{food:"avena"}},
    {id:"same-id",profileId:"paty",kind:"nutricion",data:{food:"yogur"}}
  ],
  prefs:[
    {key:"profile:owner:settings",value:{theme:"dark"}},
    {key:"profile:paty:settings",value:{theme:"light"}},
    {key:"_familyAccessState",value:{profiles:["owner","paty"]}}
  ],
  outbox:[
    {opId:"record:same-id",entity:"record",action:"upsert",id:"same-id",profileId:"owner",payload:{id:"same-id",profileId:"owner",kind:"nutricion",data:{food:"avena"}}},
    {opId:"record:same-id",entity:"record",action:"upsert",id:"same-id",profileId:"paty",payload:{id:"same-id",profileId:"paty",kind:"nutricion",data:{food:"yogur"}}},
    {opId:"record:removed",entity:"record",action:"delete",id:"removed",profileId:"paty",updatedAt:"2026-12-16T00:00:00.000Z"},
    {opId:"preference:profile:owner:settings",entity:"preference",action:"upsert",id:"profile:owner:settings",profileId:"owner",payload:{key:"profile:owner:settings",value:{theme:"dark"}}}
  ]
};
const profiles=[{id:"owner"},{id:"paty"}];

// Ambiguous legacy records must block before any staging writes.
const ambiguous=new MemoryMigrationAdapter({...source,records:[{id:"unknown",kind:"nutricion",data:{food:"?"}}]});
await assert.rejects(()=>migrateLegacyDataToFamilyVault({adapter:ambiguous,profiles,keyResolver,familyVaultKey}),/sin perfil verificable/);
assert.equal((await ambiguous.readAll("familyVaultRecords")).length,0);

// A simulated interruption leaves a resumable staging journal and preserves
// already written rows. Re-running the same source completes idempotently.
const adapter=new MemoryMigrationAdapter(source);
adapter.failAfter=2;
await assert.rejects(()=>migrateLegacyDataToFamilyVault({adapter,profiles,keyResolver,familyVaultKey,batchSize:1}),/simulated interruption/);
assert.equal((await adapter.readMeta("familyVaultMigration")).status,"staging");
const partial=(await adapter.readAll("familyVaultRecords")).length+(await adapter.readAll("familyVaultPreferences")).length;
assert.equal(partial,1);
adapter.failAfter=null;
const result=await migrateLegacyDataToFamilyVault({adapter,profiles,keyResolver,familyVaultKey,batchSize:1});
assert.equal(result.status,"verified-not-activated");
assert.equal(result.plaintextRetained,true);
assert.equal(result.counts.records,2);
assert.equal(result.counts.prefs,3);
assert.equal(result.counts.outbox,4);
// A repeated invocation re-stages and re-authenticates every item instead of
// trusting a stale "verified" marker without checking the encrypted targets.
const repeated=await migrateLegacyDataToFamilyVault({adapter,profiles,keyResolver,familyVaultKey,batchSize:2});
assert.equal(repeated.status,"verified-not-activated");
assert.equal(repeated.total,result.total);

// The same logical record ID exists twice without collision in physical stores.
const storedRecords=await adapter.readAll("familyVaultRecords");
assert.equal(storedRecords.length,2);
assert.equal(new Set(storedRecords.map(x=>x.id)).size,2);
assert.ok(storedRecords.every(x=>x.familyEncrypted===true&&x.packet));
assert.ok(storedRecords.every(x=>!JSON.stringify(x).includes('"food"')));

// pendingDeletes is a legacy, unnamespaced list. With multiple profiles
// it cannot be attributed safely; migration must stop before writing staging.
const ambiguousPendingDeletes=new MemoryMigrationAdapter({
  ...source,
  prefs:[...source.prefs,{key:"pendingDeletes",value:["removed-owner-or-paty"]}]
});
await assert.rejects(
  ()=>migrateLegacyDataToFamilyVault({adapter:ambiguousPendingDeletes,profiles,keyResolver,familyVaultKey}),
  /perfil propietario explícito/
);
assert.equal((await ambiguousPendingDeletes.readAll("familyVaultRecords")).length,0);
assert.equal((await ambiguousPendingDeletes.readAll("familyVaultPreferences")).length,0);
assert.equal((await ambiguousPendingDeletes.readAll("familyVaultOutbox")).length,0);

// Once an operator explicitly confirms the owner profile, each pending
// deletion becomes an encrypted profile-scoped outbox tombstone.
const resolvedPendingDeletes=new MemoryMigrationAdapter({
  ...source,
  prefs:[...source.prefs,{key:"pendingDeletes",value:["legacy-delete-1"],updatedAt:"2026-12-18T10:00:00.000Z"}]
});
const resolvedResult=await migrateLegacyDataToFamilyVault({
  adapter:resolvedPendingDeletes,profiles,keyResolver,familyVaultKey,
  pendingDeletesProfileId:"owner"
});
assert.equal(resolvedResult.status,"verified-not-activated");
assert.equal(resolvedResult.counts.prefs,3);
assert.equal(resolvedResult.counts.outbox,5);
const resolvedOutbox=await resolvedPendingDeletes.readAll("familyVaultOutbox");
const deleteRow=resolvedOutbox.find(row=>row.profileId==="owner"&&row.logicalId==="record:legacy-delete-1");
assert.ok(deleteRow&&deleteRow.familyEncrypted===true);
assert.ok(!(await resolvedPendingDeletes.readAll("familyVaultPreferences")).some(row=>row.logicalId==="pendingDeletes"));

// A legacy pending delete must not create a second tombstone for an ID
// already represented in the durable outbox.
const duplicatePendingDelete=new MemoryMigrationAdapter({
  ...source,
  prefs:[...source.prefs,{key:"pendingDeletes",value:["removed"],updatedAt:"2026-12-18T10:00:00.000Z"}]
});
await assert.rejects(
  ()=>migrateLegacyDataToFamilyVault({
    adapter:duplicatePendingDelete,profiles,keyResolver,familyVaultKey,
    pendingDeletesProfileId:"owner"
  }),
  /duplica una operación de borrado existente/
);
assert.equal((await duplicatePendingDelete.readAll("familyVaultOutbox")).length,0);

// An outbox delete with no profile is ambiguous and must not be assigned to owner.
const ambiguousDelete=new MemoryMigrationAdapter({...source,outbox:[{opId:"record:delete",entity:"record",action:"delete",id:"x"}]});
await assert.rejects(()=>migrateLegacyDataToFamilyVault({adapter:ambiguousDelete,profiles,keyResolver,familyVaultKey}),/sin perfil explícito/);
assert.equal((await ambiguousDelete.readAll("familyVaultOutbox")).length,0);

// Changing the source after staging must not silently reuse or overwrite it.
const changed=new MemoryMigrationAdapter({...source,records:[...source.records,{id:"new",profileId:"owner",kind:"sueno",data:{hours:7}}]});
changed.meta.set("familyVaultMigration",await adapter.readMeta("familyVaultMigration"));
await assert.rejects(()=>migrateLegacyDataToFamilyVault({adapter:changed,profiles,keyResolver,familyVaultKey}),/cambiaron/);
console.log("NIÚMI family vault migration: PASS");
