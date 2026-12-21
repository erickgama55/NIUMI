import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { reserveFamilyVaultVectorClock, familyVaultClockKey } from "../family-vault-vector-clock-store.mjs";

class Request {}
class FakeDB {
  constructor(){this.rows=new Map();this.objectStoreNames={contains:name=>name==="profileVaultClocks"};}
  transaction(name,mode){
    assert.equal(name,"profileVaultClocks");assert.equal(mode,"readwrite");
    const tx={oncomplete:null,onabort:null,onerror:null,error:null,abort(){this.error ||= new Error("aborted");this.onabort?.();}};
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

// Two individually valid clocks can exceed the device bound when merged.
// Reject before persisting an unusable 65-device clock.
const overflowEntity="record:clock-union-overflow";
const overflowKey=await familyVaultClockKey("owner",overflowEntity);
const currentClock={};
for(let i=0;i<40;i++) currentClock[`dev-current-${String(i).padStart(2,"0")}`]=1;
currentClock[deviceA]=2;
db.rows.set(overflowKey,{id:overflowKey,version:1,clock:currentClock});
const observedClock={};
for(let i=0;i<25;i++) observedClock[`dev-observed-${String(i).padStart(2,"0")}`]=1;
const beforeOverflow=structuredClone(db.rows.get(overflowKey));
await assert.rejects(
  ()=>reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:overflowEntity,deviceId:deviceA,observedClock}),
  /unión de relojes causales excede el límite/
);
assert.deepEqual(db.rows.get(overflowKey),beforeOverflow,
  "A rejected clock union must not persist a vector clock above the 64-device bound.");
for(const row of db.rows.values()) {
  assert.match(row.id,/^clock:[0-9a-f]{64}$/);
  assert.equal(Object.hasOwn(row,"entityId"),false);
  assert.equal(Object.hasOwn(row,"profileId"),false);
}
await assert.rejects(()=>reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"",deviceId:deviceA}),/inválida/);
await assert.rejects(()=>reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"record:x",deviceId:"bad"}),/inválida/);
console.log("NIÚMI persistent vector clock reservations: PASS");
