import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { ProfileEncryptedStorage } from "../profile-encrypted-storage.mjs";

globalThis.crypto ||= webcrypto;
const key = await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
function makeBase() {
  const stores={records:new Map(),preferences:new Map(),outbox:new Map()};
  return {
    async getRecord(id){return stores.records.get(id);},
    async allRecords(){return [...stores.records.values()];},
    async getPreference(key){return stores.preferences.get(key)?.value??"";},
    async getPreferenceMeta(key){return stores.preferences.get(key)?.updatedAt||"";},
    async allPreferences(){return [...stores.preferences.values()];},
    async allOutbox(){return [...stores.outbox.values()];},
    async removeOutbox(id){stores.outbox.delete(id);},
    async putOutbox(row){stores.outbox.set(row.opId,row);},
    async saveRecord(row){stores.records.set(row.id,row);},
    async deleteRecord(id){stores.records.delete(id);},
    async setPreference(key,value,updatedAt){stores.preferences.set(key,{key,value,updatedAt});},
    async applyProfileMutation({puts=[],deletes=[]}={}) {
      for(const item of puts) stores[item.kind].set(item.item.id??item.item.key??item.item.opId,item.item);
      for(const item of deletes) {
        const map=stores[item.kind];
        const row=[...map.entries()].find(([k,v])=>k===item.id||v.opId===item.id);
        if(row) map.delete(row[0]);
      }
    },
    stores
  };
}
const profileId="owner";
const storageFor=base=>new ProfileEncryptedStorage({base,activeProfileId:()=>profileId,keyResolver:()=>key,canReadInternalPreference:()=>true});
const base=makeBase(), storage=storageFor(base);
const first={id:"r1",profileId,kind:"nutricion",data:{food:"avena"},createdAt:"2026-12-19T10:00:00.000Z",updatedAt:"2026-12-19T10:00:00.000Z"};
await storage.saveRecord(first);
const sent=(await storage.allOutbox())[0];
await storage.saveRecord({...first,data:{food:"huevo"},updatedAt:"2026-12-19T10:01:00.000Z"});
const changed=await storage.settleOutboxResult(sent,{outcome:"local-wins"});
assert.equal(changed.applied,false,"A delayed remote response must not settle a newer local operation.");
assert.equal((await storage.allOutbox()).length,1,"A newer pending operation must remain queued.");
const remoteBase=makeBase(), remoteStorage=storageFor(remoteBase);
const remoteRecord={id:"r2",profileId,kind:"ejercicio",data:{minutes:30},createdAt:"2026-12-19T10:02:00.000Z",updatedAt:"2026-12-19T10:02:00.000Z"};
await remoteStorage.saveRecord(remoteRecord);
const remoteRow=[...remoteBase.stores.records.values()][0];
const applied=await storage.applyRemoteRecord(remoteRow);
assert.equal(applied.applied,true,"A valid encrypted remote record should reconcile.");
assert.deepEqual((await storage.getRecord("r2")).data,{minutes:30},"Remote encrypted data must authenticate and decrypt for its owner.");
const stale={...remoteRow,updatedAt:"2026-12-19T09:00:00.000Z"};
assert.equal((await storage.applyRemoteRecord(stale)).reason,"stale-remote","Older remote versions must not overwrite local records.");
assert.equal(await storage.applyRemotePreference({key:"profile:other:settings",value:{__niumiFamilyEncryptedV1:true,packet:{}}}),false,"Foreign profile preferences must be rejected.");
const prefBase=makeBase(), prefStorage=storageFor(prefBase);
await prefStorage.setPreference("profile:owner:settings",{units:"metric"},"2026-12-19T10:00:00.000Z");
const prefSent=(await prefStorage.allOutbox()).find(op=>op.entity==="preference");
const prefRemote={...prefSent.payload,updatedAt:"2026-12-19T10:01:00.000Z"};
assert.equal(await storage.applyRemotePreference(prefRemote),true,"Authenticated remote preferences may be applied when no local edit is pending.");
assert.deepEqual(await storage.getPreference("profile:owner:settings"),{units:"metric"},"Remote preference payload must remain independently encrypted.");
console.log("NIÚMI profile-encrypted sync reconciliation: PASS");
