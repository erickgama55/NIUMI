import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { createVault } from "../vault-crypto.mjs";
import { createFamilyProfileDataKey } from "../family-profile-crypto.mjs";
import { ProfileEncryptedStorage } from "../profile-encrypted-storage.mjs";

class MemoryStorage {
  records=new Map(); preferences=new Map(); outbox=new Map();
  async saveRecord(row,{enqueue=true}={}){this.records.set(row.id,structuredClone(row));if(enqueue)this.outbox.set(`record:${row.id}`,{opId:`record:${row.id}`,entity:"record",action:"upsert",id:row.id,profileId:row.profileId,payload:structuredClone(row)});}
  async getRecord(id){return structuredClone(this.records.get(id));}
  async allRecords(){return [...this.records.values()].map(x=>structuredClone(x));}
  async deleteRecord(id,updatedAt,profileId="owner",{enqueue=true}={}){this.records.delete(id);if(enqueue)this.outbox.set(`record:${id}`,{opId:`record:${id}`,entity:"record",action:"delete",id,profileId,updatedAt});}
  async getPreference(key){return structuredClone(this.preferences.get(key)?.value??"");}
  async getPreferenceMeta(key){return this.preferences.get(key)?.updatedAt||"";}
  async setPreference(key,value,updatedAt=new Date().toISOString(),{enqueue=true}={}){const row={key,value:structuredClone(value),updatedAt};this.preferences.set(key,row);if(enqueue&&!key.startsWith("_"))this.outbox.set(`preference:${key}`,{opId:`preference:${key}`,entity:"preference",action:"upsert",id:key,profileId:key.match(/^profile:([^:]+):/)?.[1]||"owner",payload:structuredClone(row)});return row;}
  async allPreferences(){return [...this.preferences.values()].map(x=>structuredClone(x));}
  async allOutbox(){return [...this.outbox.values()].map(x=>structuredClone(x));}
  failAtomic=false;
  async applyProfileMutation({puts=[],deletes=[]}={}) {
    if(this.failAtomic) throw new Error("simulated atomic transaction failure");
    const next={records:new Map(this.records),preferences:new Map(this.preferences),outbox:new Map(this.outbox)};
    const keyOf={records:item=>item.id,preferences:item=>item.key,outbox:item=>item.opId};
    for(const entry of puts) next[entry.kind].set(keyOf[entry.kind](entry.item),structuredClone(entry.item));
    for(const entry of deletes) next[entry.kind].delete(entry.id);
    this.records=next.records;this.preferences=next.preferences;this.outbox=next.outbox;
  }
  async putOutbox(row){this.outbox.set(row.opId,structuredClone(row));}
  async removeOutbox(id){this.outbox.delete(id);}
}
const {key:familyVaultKey}=await createVault("family-vault-passphrase-long");
const a=await createFamilyProfileDataKey("erick",familyVaultKey);
const b=await createFamilyProfileDataKey("paty",familyVaultKey);
const keys={erick:a.key,paty:b.key};
let active="erick";
const base=new MemoryStorage();
const clockState=new Map();
const clockResolver=async(profileId,entityId,deviceId,observedClock=null)=>{
  const key=profileId+"/"+entityId,clock={...(clockState.get(key)||{})};
  for(const [id,count] of Object.entries(observedClock||{}))clock[id]=Math.max(clock[id]||0,count);
  clock[deviceId]=(clock[deviceId]||0)+1;clockState.set(key,clock);return {...clock};
};
const storage=new ProfileEncryptedStorage({base,activeProfileId:()=>active,keyResolver:id=>keys[id],deviceId:"device-erick-0001",clockResolver});
const original={id:"r1",kind:"nutricion",profileId:"erick",data:{food:"avena",protein:12},createdAt:"2026-12-16T10:00:00.000Z"};
await storage.saveRecord(original);
const firstMutation=(await storage.allOutbox())[0];
await storage.saveRecord({...original,data:{food:"avena",protein:14}});
const firstTwoMutations=await storage.allOutbox();
assert.equal(firstTwoMutations.length,2,"Every record mutation must remain independently addressable.");
assert.notEqual(firstTwoMutations[0].opId,firstTwoMutations[1].opId,"Repeated updates must never reuse a logical record ID as operation ID.");
assert.match(firstTwoMutations[0].opId,/^mutation:/);
assert.match(firstTwoMutations[1].opId,/^mutation:/);
assert.equal(firstTwoMutations[0].deviceId,"device-erick-0001");
assert.equal(firstTwoMutations[0].clock["device-erick-0001"],1);
assert.equal(firstTwoMutations[1].clock["device-erick-0001"],2,"Repeated edits must advance the same entity causal clock.");
assert.deepEqual(await storage.getRecord("r1"),{...original,data:{food:"avena",protein:14}});
const raw=(await base.allRecords()).find(row=>row.logicalId==="r1");
assert.equal(raw.familyEncrypted,true);
assert.notEqual(JSON.stringify(raw.data),JSON.stringify(original.data));
await storage.setPreference("profile:erick:settings",{theme:"dark"});
assert.deepEqual(await storage.getPreference("profile:erick:settings"),{theme:"dark"});
const rawOutbox=await base.allOutbox();
assert.ok(rawOutbox.every(row=>row.kind==="family-outbox-v1"&&row.familyEncrypted===true&&row.packet));
assert.ok(rawOutbox.every(row=>!Object.hasOwn(row,"entity")&&!Object.hasOwn(row,"action")&&!Object.hasOwn(row,"logicalOpId")));
assert.ok(!JSON.stringify(rawOutbox).includes("avena")&&!JSON.stringify(rawOutbox).includes("theme"));
await assert.rejects(()=>storage.getPreference("profile:paty:settings"),/otro perfil/);
await assert.rejects(()=>storage.setPreference("profile:paty:settings",{theme:"light"}),/otro perfil/);
assert.throws(()=>storage.getPreferenceMeta("profile:paty:settings"),/otro perfil/);
await assert.rejects(()=>storage.saveRecord({...original,id:"bad",profileId:"paty"}),/otro perfil/);
const beforeImport={records:await base.allRecords(),preferences:await base.allPreferences(),outbox:await base.allOutbox()};
const importResult=await storage.importBatch({
  records:[{id:"batch-r1",kind:"nutricion",profileId:"erick",data:{food:"frijol"}}],
  preferences:[{key:"profile:erick:imported-settings",value:{units:"metric"}}],
  outbox:[{opId:"record:removed-r1",entity:"record",action:"delete",id:"removed-r1",profileId:"erick",createdAt:"2026-12-17T10:00:00.000Z"}]
});
assert.deepEqual(importResult,{records:1,preferences:1,outbox:1});
assert.deepEqual((await storage.getRecord("batch-r1")).data,{food:"frijol"});
assert.deepEqual(await storage.getPreference("profile:erick:imported-settings"),{units:"metric"});
assert.ok((await storage.allOutbox()).some(op=>/^mutation:/.test(op.opId)&&op.action==="delete"&&op.id==="removed-r1"));
assert.ok((await base.allOutbox()).some(row=>row.kind==="family-outbox-v1"&&row.familyEncrypted&&row.opId!== "record:removed-r1"));
const beforeFailedImport={records:await base.allRecords(),preferences:await base.allPreferences(),outbox:await base.allOutbox()};
base.failAtomic=true;
await assert.rejects(()=>storage.importBatch({
  records:[{id:"batch-fail",kind:"nutricion",profileId:"erick",data:{food:"arroz"}}],
  preferences:[{key:"profile:erick:failed-settings",value:{units:"imperial"}}],
  outbox:[{opId:"record:failed-delete",entity:"record",action:"delete",id:"failed-delete",profileId:"erick"}]
}),/simulated atomic transaction failure/);
assert.deepEqual(await base.allRecords(),beforeFailedImport.records);
assert.deepEqual(await base.allPreferences(),beforeFailedImport.preferences);
assert.deepEqual(await base.allOutbox(),beforeFailedImport.outbox);
base.failAtomic=false;
const outbox=await storage.allOutbox();
assert.equal(outbox.length,6,"Every distinct mutation, imported record/preference, and restored delete operation must remain queued.");
const beforeAtomic={records:await base.allRecords(),outbox:await base.allOutbox()};
base.failAtomic=true;
await assert.rejects(()=>storage.saveRecord({id:"atomic-fail",kind:"nutricion",profileId:"erick",data:{food:"arroz"}}),/simulated atomic transaction failure/);
assert.deepEqual(await base.allRecords(),beforeAtomic.records,"A failed atomic write must not persist the record.");
assert.deepEqual(await base.allOutbox(),beforeAtomic.outbox,"A failed atomic write must not persist an orphan outbox row.");
base.failAtomic=false;
assert.equal(outbox[0].payload.familyEncrypted,true);
active="paty";
assert.deepEqual(await storage.allRecords(),[]);
assert.equal(await storage.getRecord("r1"),undefined);
await storage.saveRecord({id:"r2",kind:"sueno",profileId:"paty",data:{hours:7}});
assert.equal((await storage.allRecords()).length,1);
// The same logical record ID is valid in two separate profile namespaces.
await storage.saveRecord({id:"shared",kind:"nutricion",profileId:"paty",data:{food:"yogur"}});
assert.deepEqual((await storage.getRecord("shared")).data,{food:"yogur"});
assert.equal((await base.allRecords()).filter(row=>row.logicalId==="shared").length,1);
active="erick";
await storage.saveRecord({id:"shared",kind:"nutricion",profileId:"erick",data:{food:"avena"}});
assert.deepEqual((await storage.getRecord("shared")).data,{food:"avena"});
assert.equal((await base.allRecords()).filter(row=>row.logicalId==="shared").length,2);
active="paty";
assert.deepEqual((await storage.getRecord("shared")).data,{food:"yogur"});
assert.equal((await storage.allRecords()).length,2);
await assert.rejects(()=>storage.removeOutbox("record:r1"),/cola del perfil activo/);
await storage.deleteRecord("r2");
const patyOutbox=await storage.allOutbox();
assert.ok(patyOutbox.some(op=>op.action==="delete"&&op.profileId==="paty"));
active="erick";
assert.ok(!(await storage.allOutbox()).some(op=>op.action==="delete"&&op.profileId==="paty"));
active="paty";
await assert.rejects(()=>storage.getPreference("profile:erick:settings"),/otro perfil/);
active="erick";
const plainBase=new MemoryStorage();
plainBase.records.set("legacy",{id:"legacy",kind:"nutricion",profileId:"erick",data:{food:"legacy"}});
const failClosed=new ProfileEncryptedStorage({base:plainBase,activeProfileId:()=>active,keyResolver:id=>keys[id],deviceId:"device-erick-0001",clockResolver});
await assert.rejects(()=>failClosed.allRecords(),/sin cifrado independiente/);
console.log("NIÚMI profile encrypted storage facade: PASS");
