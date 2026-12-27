import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { indexedDB } from "fake-indexeddb";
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
  assert.equal(Object.hasOwn(row,"entityId"),false,
    "Entity identifiers must stay hashed in clock rows");
  // profileId is tagged (as it already is in inbox/outbox rows) so profile
  // deletion can purge exactly that profile's clocks; see audit step 2.
  if(row.id!==overflowKey) assert.equal(typeof row.profileId,"string");
}
await assert.rejects(()=>reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"",deviceId:deviceA}),/inválida/);
await assert.rejects(()=>reserveFamilyVaultVectorClock(db,{profileId:"owner",entityId:"record:x",deviceId:"bad"}),/inválida/);

// Exercise real IndexedDB transaction scheduling with simultaneous reservations.
// A read/modify/write race must never hand the same counter to two operations.
const realDbName = "niumi-vector-clock-concurrency-" + crypto.randomUUID();
const openRequest = indexedDB.open(realDbName, 1);
openRequest.onupgradeneeded = () => openRequest.result.createObjectStore("profileVaultClocks", { keyPath: "id" });
const realDb = await new Promise((resolve, reject) => {
  openRequest.onsuccess = () => resolve(openRequest.result);
  openRequest.onerror = () => reject(openRequest.error);
});
const concurrentReservations = await Promise.all(Array.from({ length: 24 }, () =>
  reserveFamilyVaultVectorClock(realDb, {
    profileId: "owner", entityId: "record:concurrent-reservations", deviceId: deviceA
  })
));
const concurrentCounters = concurrentReservations.map(clock => clock[deviceA]).sort((a, b) => a - b);
assert.deepEqual(concurrentCounters, Array.from({ length: 24 }, (_, index) => index + 1),
  "Concurrent reservations must receive unique, gap-free counters when no reservation fails.");
// A reserved tick that is never used (for example, the app crashes after
// reservation) must not be reused by the next mutation.
const abandoned = await reserveFamilyVaultVectorClock(realDb, {
  profileId: "owner", entityId: "record:concurrent-reservations", deviceId: deviceA
});
assert.equal(abandoned[deviceA], 25);
const afterRestart = await reserveFamilyVaultVectorClock(realDb, {
  profileId: "owner", entityId: "record:concurrent-reservations", deviceId: deviceA
});
assert.equal(afterRestart[deviceA], 26,
  "A counter reserved before a crash must remain consumed after restart.");
realDb.close();
await new Promise((resolve, reject) => {
  const deletion = indexedDB.deleteDatabase(realDbName);
  deletion.onsuccess = resolve;
  deletion.onerror = () => reject(deletion.error);
  deletion.onblocked = () => reject(new Error("Vector clock concurrency database deletion was blocked."));
});
console.log("NIÚMI persistent vector clock reservations: PASS");
