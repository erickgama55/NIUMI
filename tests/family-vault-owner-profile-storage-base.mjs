import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { ProfileEncryptedStorage } from "../profile-encrypted-storage.mjs";
import { createOwnerScopedProfileStorageBase } from "../family-vault-owner-profile-storage-base.mjs";

const profileId="owner", rows=new Map(), calls=[];
const adapter={
  activeProfileId:()=>profileId,
  async get(dataset,id){return rows.get(dataset+"::"+id);},
  async list(dataset){return [...rows.entries()].filter(([key])=>key.startsWith(dataset+"::")).map(([,value])=>structuredClone(value));},
  async put(dataset,id,value){rows.set(dataset+"::"+id,structuredClone(value));},
  async remove(dataset,id){return rows.delete(dataset+"::"+id);},
  async applyAtomic({puts=[],deletes=[],expects=[]}={}){
    for(const e of expects) assert.equal(stable(rows.get(e.dataset+"::"+e.logicalId)),stable(e.expectedValue));
    for(const e of deletes) rows.delete(e.dataset+"::"+e.logicalId);
    for(const e of puts) rows.set(e.dataset+"::"+e.logicalId,structuredClone(e.value));
    calls.push({puts:puts.length,deletes:deletes.length,expects:expects.length});
  },
  async reserveMutationClock(entityId,deviceId,observedClock=null){
    const id="vector:"+entityId,current=rows.get("clocks::"+id);
    const clock={...(current?.clock||{}),...(observedClock||{})};
    clock[deviceId]=(clock[deviceId]||0)+1;
    rows.set("clocks::"+id,{profileId,clock,frontier:current?.frontier||[]});
    return clock;
  }
};
function stable(value){
  if(Array.isArray(value))return `[${value.map(stable).join(",")}]`;
  if(value&&typeof value==="object")return `{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
const base=createOwnerScopedProfileStorageBase(adapter,{activeProfileId:()=>profileId});
const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
const storage=new ProfileEncryptedStorage({base,activeProfileId:()=>profileId,keyResolver:async()=>key,
  canReadInternalPreference:()=>profileId==="owner",deviceId:"device_owner_0001",
  clockResolver:(pid,entity,device,observed)=>adapter.reserveMutationClock(entity,device,observed)});
await storage.saveRecord({id:"r-1",kind:"nutrition",profileId,data:{calories:420}});
assert.deepEqual((await storage.getRecord("r-1")).data,{calories:420});
assert.equal((await storage.allRecords()).length,1);
await storage.setPreference("profile:owner:theme","dark","2026-12-26T10:00:00.000Z");
assert.equal(await storage.getPreference("profile:owner:theme"),"dark");
assert.equal((await storage.allPreferences()).find(x=>x.key==="profile:owner:theme").value,"dark");
assert.equal((await storage.allOutbox()).length,2);
assert.ok(calls.some(x=>x.puts===3&&x.expects===1),"record, outbox and causal frontier must commit together");
await storage.deleteRecord("r-1");
assert.equal(await storage.getRecord("r-1"),undefined);
assert.equal((await storage.allOutbox()).length,3);
await storage.removeOutbox((await storage.allOutbox())[0].opId);
assert.equal((await storage.allOutbox()).length,2);
await assert.rejects(()=>base.clearLocalData(),/autorización explícita/);
console.log("family-vault-owner-profile-storage-base: ok");
