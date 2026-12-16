import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey } from "../family-profile-crypto.mjs";
import { migrateLegacyDataToFamilyVault } from "../family-vault-migration.mjs";
import { buildFamilyVaultCutoverPlan } from "../family-vault-cutover.mjs";
import { ProfileEncryptedStorage } from "../profile-encrypted-storage.mjs";
import { EncryptedVaultRepository } from "../vault-repository.mjs";
import { persistFamilyVaultCutoverPlan } from "../family-vault-cutover-persistence.mjs";

class Adapter {
  constructor(source) {
    this.source=structuredClone(source);
    this.targets={familyVaultRecords:new Map(),familyVaultPreferences:new Map(),familyVaultOutbox:new Map()};
    this.meta=new Map();
  }
  async readAll(name) {
    if(name in this.source) return structuredClone(this.source[name]);
    if(name in this.targets) return [...this.targets[name].values()].map(v=>structuredClone(v));
    throw new Error("unknown store "+name);
  }
  async put(name,row){this.targets[name].set(row.id,structuredClone(row));}
  async clear(name){this.targets[name].clear();}
  async writeMeta(key,value){this.meta.set(key,structuredClone(value));}
  async readMeta(key){return structuredClone(this.meta.get(key));}
}
class FacadeBase {
  constructor(plan) {
    this.records=new Map(plan.records.map(row=>[row.id,structuredClone(row)]));
    this.preferences=new Map(plan.preferences.map(row=>[row.key,structuredClone(row)]));
    this.outbox=new Map(plan.outbox.map(row=>[row.opId,structuredClone(row)]));
  }
  async saveRecord(row){this.records.set(row.id,structuredClone(row));}
  async getRecord(id){return structuredClone(this.records.get(id));}
  async allRecords(){return [...this.records.values()].map(v=>structuredClone(v));}
  async deleteRecord(id){this.records.delete(id);}
  async getPreference(key){return structuredClone(this.preferences.get(key)?.value??"");}
  async getPreferenceMeta(key){return this.preferences.get(key)?.updatedAt||"";}
  async setPreference(key,value,updatedAt){this.preferences.set(key,{key,value:structuredClone(value),updatedAt});}
  async allPreferences(){return [...this.preferences.values()].map(v=>structuredClone(v));}
  async allOutbox(){return [...this.outbox.values()].map(v=>structuredClone(v));}
  async putOutbox(row){this.outbox.set(row.opId,structuredClone(row));}
  async removeOutbox(id){this.outbox.delete(id);}
}
const {key:familyVaultKey}=await createVault("cutover-plan-family-vault-passphrase");
const owner=await createFamilyProfileDataKey("owner",familyVaultKey);
const paty=await createFamilyProfileDataKey("paty",familyVaultKey);
const keys={owner:owner.key,paty:paty.key};
const keyResolver=id=>keys[id];
const source={
  records:[
    {id:"shared",profileId:"owner",kind:"nutricion",data:{food:"avena",protein:12},createdAt:"2026-12-16T00:00:00.000Z"},
    {id:"shared",profileId:"paty",kind:"nutricion",data:{food:"yogur",protein:8},createdAt:"2026-12-16T00:01:00.000Z"}
  ],
  prefs:[
    {key:"profile:owner:settings",value:{theme:"dark"},updatedAt:"2026-12-16T00:00:00.000Z"},
    {key:"profile:paty:settings",value:{theme:"light"},updatedAt:"2026-12-16T00:00:00.000Z"},
    {key:"_familyAccessState",value:{version:1,profiles:[]},updatedAt:"2026-12-16T00:00:00.000Z"}
  ],
  outbox:[
    {opId:"record:shared",entity:"record",action:"upsert",id:"shared",profileId:"owner",payload:{id:"shared",profileId:"owner",kind:"nutricion",data:{food:"avena",protein:12}}},
    {opId:"record:shared",entity:"record",action:"upsert",id:"shared",profileId:"paty",payload:{id:"shared",profileId:"paty",kind:"nutricion",data:{food:"yogur",protein:8}}},
    {opId:"record:deleted",entity:"record",action:"delete",id:"deleted",profileId:"paty",updatedAt:"2026-12-16T00:02:00.000Z"},
    {opId:"preference:profile:owner:settings",entity:"preference",action:"upsert",id:"profile:owner:settings",profileId:"owner",payload:{key:"profile:owner:settings",value:{theme:"dark"},updatedAt:"2026-12-16T00:00:00.000Z"}}
  ]
};
const adapter=new Adapter(source);
const profiles=[{id:"owner"},{id:"paty"}];
const staged=await migrateLegacyDataToFamilyVault({adapter,profiles,keyResolver,familyVaultKey});
assert.equal(staged.status,"verified-not-activated");
const plan=await buildFamilyVaultCutoverPlan({adapter,profiles,keyResolver,familyVaultKey});
assert.equal(plan.format,"NIUMI-PROFILE-VAULT-REPOSITORY-V1");
assert.equal(plan.writesNothing,true);
assert.equal(plan.activatesNothing,true);
assert.deepEqual(plan.counts,{records:2,preferences:3,outbox:4});
assert.equal(new Set(plan.records.map(x=>x.id)).size,2);
assert.ok(plan.records.every(x=>x.familyEncrypted===true&&x.data.__niumiFamilyEncryptedV1.application==="NIUMI-FAMILY-DATA"));
assert.equal(plan.preferences.find(x=>x.key==="profile:owner:settings").value.__niumiFamilyEncryptedV1,true);
assert.deepEqual(plan.preferences.find(x=>x.key==="_familyAccessState").value,{version:1,profiles:[]});
assert.equal(new Set(plan.outbox.map(x=>x.opId)).size,4);
assert.ok(plan.outbox.every(x=>x.profileId&&x.familyEncrypted===true&&x.kind==="family-outbox-v1"&&x.packet));
assert.ok(plan.outbox.every(x=>!Object.hasOwn(x,"entity")&&!Object.hasOwn(x,"action")&&!Object.hasOwn(x,"payload")));
assert.ok(plan.outbox.every(x=>!JSON.stringify(x).includes("avena")&&!JSON.stringify(x).includes("yogur")));

const base=new FacadeBase(plan);
let active="owner";
const facade=new ProfileEncryptedStorage({base,activeProfileId:()=>active,keyResolver});
assert.deepEqual((await facade.getRecord("shared")).data,{food:"avena",protein:12});
assert.deepEqual(await facade.getPreference("profile:owner:settings"),{theme:"dark"});
assert.equal((await facade.allOutbox()).length,2);
active="paty";
assert.deepEqual((await facade.getRecord("shared")).data,{food:"yogur",protein:8});
assert.deepEqual(await facade.getPreference("profile:paty:settings"),{theme:"light"});
const patyOps=await facade.allOutbox();
assert.equal(patyOps.length,2);
assert.ok(patyOps.some(x=>x.action==="delete"&&x.id==="deleted"));
assert.ok(patyOps.some(x=>x.action==="upsert"&&x.payload.id==="shared"));
await assert.rejects(()=>facade.getPreference("profile:owner:settings"),/otro perfil/);

// No mutation is performed by plan construction, and changed staging is refused.
const countBefore=(await adapter.readAll("familyVaultRecords")).length;
await buildFamilyVaultCutoverPlan({adapter,profiles,keyResolver,familyVaultKey});
assert.equal((await adapter.readAll("familyVaultRecords")).length,countBefore);

// Persist the plan into a distinct encrypted repository namespace. Simulate
// interruption after one row, then resume without clearing completed work.
class OpaqueAdapter {
  constructor(){this.stores={vaultRecords:new Map(),vaultPreferences:new Map(),vaultOutbox:new Map()};this.puts=0;this.failAfter=null;}
  async put(store,row){this.puts++;if(this.failAfter===this.puts)throw new Error("simulated target interruption");this.stores[store].set(row.id,structuredClone(row));}
  async get(store,id){return structuredClone(this.stores[store].get(id));}
  async getAll(store){return [...this.stores[store].values()].map(v=>structuredClone(v));}
  async delete(store,id){this.stores[store].delete(id);}
  async clear(store){this.stores[store].clear();}
}
const opaque=new OpaqueAdapter(),repository=new EncryptedVaultRepository({adapter:opaque,key:familyVaultKey}),meta=new Map();
const metaAdapter={async readMeta(key){return structuredClone(meta.get(key)||null);},async writeMeta(key,value){meta.set(key,structuredClone(value));}};
opaque.failAfter=2;
await assert.rejects(()=>persistFamilyVaultCutoverPlan({plan,repository,metaAdapter,batchSize:1}),/simulated target interruption/);
assert.equal(meta.get("familyVaultCutover").status,"staging");
assert.ok([...opaque.stores.vaultRecords.values()].every(row=>row.encrypted===true&&row.envelope));
assert.ok(!JSON.stringify([...opaque.stores.vaultRecords.values()]).includes("avena"));
opaque.failAfter=null;
const persisted=await persistFamilyVaultCutoverPlan({plan,repository,metaAdapter,batchSize:1});
assert.equal(persisted.status,"verified-not-activated");
assert.deepEqual(persisted.counts,{records:2,preferences:3,outbox:4});
assert.deepEqual(await repository.getAll("records"),plan.records);
assert.deepEqual(await repository.getAll("preferences"),plan.preferences);
assert.deepEqual(await repository.getAll("outbox"),plan.outbox);
assert.ok([...opaque.stores.vaultRecords.values(),...opaque.stores.vaultPreferences.values(),...opaque.stores.vaultOutbox.values()].every(row=>row.encrypted===true&&row.envelope));
const changedPlan={...plan,sourceFingerprint:"different-source"};
await assert.rejects(()=>persistFamilyVaultCutoverPlan({plan:changedPlan,repository,metaAdapter}),/origen del plan cambió/);

const changedProfiles=[{id:"owner"}];
await assert.rejects(()=>buildFamilyVaultCutoverPlan({adapter,profiles:changedProfiles,keyResolver,familyVaultKey}),/no coinciden/);
console.log("NIÚMI family vault cutover format compatibility: PASS");


## Cifrado integral de la cola outbox por perfil

- La fachada ahora cifra la operación completa (acción, entidad, ID lógico, payload y marcas temporales) con la clave AES-256-GCM individual del perfil.
- El almacenamiento base permite guardar/eliminar registros y preferencias sin generar una operación outbox automática en claro; la fachada escribe después el sobre cifrado mediante `putOutbox`.
- El identificador físico de cada operación es un hash SHA-256 determinista de perfil + ID lógico. El ID lógico no queda expuesto como metadato de la fila.
- El conversor de cutover reconstruye el mismo formato cifrado. La fachada solo devuelve operaciones descifradas del perfil activo y rechaza filas de ese perfil que no tengan el formato esperado.
- Los sobres siguen recibiendo la capa exterior de cifrado de la bóveda familiar al persistirse en IndexedDB.

**Límite pendiente:** los cambios del registro/preferencia y su operación outbox se escriben en llamadas separadas. Un cierre abrupto entre ambas escrituras puede dejar una operación pendiente de reconstrucción (sin exponer contenido en claro). Antes de activar perfiles debe añadirse una escritura atómica de ambas filas en una sola transacción IndexedDB y una reparación/reconciliación verificable al reiniciar. La sincronización remota permanece bloqueada.
