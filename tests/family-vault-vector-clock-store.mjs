import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { reserveFamilyVaultVectorClock } from "../family-vault-vector-clock-store.mjs";

class Request {}
class FakeDB {
  constructor(){this.rows=new Map();this.objectStoreNames={contains:name=>name==="profileVaultClocks"};}
  transaction(name,mode){
    assert.equal(name,"profileVaultClocks");assert.equal(mode,"readwrite");
    const tx={oncomplete:null,onabort:null,onerror:null,error:null};
    const request=work=>{const req=new Request();queueMicrotask(()=>{try{req.result=work();req.onsuccess?.();}catch(e){req.error=e;req.onerror?.();tx.error=e;tx.onerror?.();}});return req;};
    tx.objectStore=()=>({
      get:id=>request(()=>this.rows.get(id)),
      put:row=>queueMicrotask(()=>{this.rows.set(row.id,structuredClone(row));tx.oncomplete?.();})
    });
    return tx;
  }
}
const db=new FakeDB();
const deviceA="device-alpha-0001",deviceB="device-bravo-0002";
const first=await reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"record:weight-1",deviceId:deviceA});
assert.deepEqual(first,{[deviceA]:1});
const second=await reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"record:weight-1",deviceId:deviceA});
assert.deepEqual(second,{[deviceA]:2});
const merged=await reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"record:weight-1",deviceId:deviceB,observedClock:{[deviceA]:4}});
assert.deepEqual(merged,{[deviceA]:4,[deviceB]:1});
const specialIdClock=await reserveFamilyVaultVectorClock(db,{
  profileId:"owner",entityId:"record:special-device-id",deviceId:deviceA,
  observedClock:JSON.parse('{"__proto__":7}')
});
assert.equal(Object.hasOwn(specialIdClock,"__proto__"),true,
  "Observed special device IDs must remain own vector-clock entries.");
assert.equal(specialIdClock["__proto__"],7,
  "Observed counters for special device IDs must not be lost during reservation.");
const otherEntity=await reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"record:weight-2",deviceId:deviceA});
assert.deepEqual(otherEntity,{[deviceA]:1});
const otherProfile=await reserveFamilyVaultVectorClock(db,{profileId:"paty",entityId:"record:weight-1",deviceId:deviceA});
assert.deepEqual(otherProfile,{[deviceA]:1});
assert.equal(db.rows.size,4);
for(const row of db.rows.values()) {
  assert.match(row.id,/^clock:[0-9a-f]{64}$/);
  assert.equal(Object.hasOwn(row,"entityId"),false);
  assert.equal(Object.hasOwn(row,"profileId"),false);
}
await assert.rejects(()=>reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"",deviceId:deviceA}),/inválida/);
await assert.rejects(()=>reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"record:x",deviceId:"bad"}),/inválida/);
console.log("NIÚMI persistent vector clock reservations: PASS");
