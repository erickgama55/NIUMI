import assert from "node:assert/strict";
import { createIndexedDbFamilyVaultInboxAdapter } from "../indexeddb-family-vault-inbox-adapter.mjs";

class Request {}
class DB {
  constructor() {
    this.data=new Map([["profileVaultInbox",new Map()],["vaultMeta",new Map()]]);
    this.objectStoreNames={contains:name=>this.data.has(name)};
  }
  transaction(names) {
    const stores=Array.isArray(names)?names:[names];
    const tx={oncomplete:null,onabort:null,onerror:null,error:null};
    const map=this.data.get(stores[0]);
    tx.objectStore=name=>({
      getAll:()=>{const req=new Request();queueMicrotask(()=>{req.result=[...this.data.get(name).values()];req.onsuccess?.();tx.oncomplete?.();});return req;},
      get:id=>{const req=new Request();queueMicrotask(()=>{req.result=this.data.get(name).get(id);req.onsuccess?.();tx.oncomplete?.();});return req;}
    });
    return tx;
  }
}
const db=new DB();
const adapter=createIndexedDbFamilyVaultInboxAdapter(db);
const mk=(char)=>({id:"owner::outbox:"+char.repeat(64),opId:"outbox:"+char.repeat(64),
  profileId:"owner",kind:"family-outbox-v1",familyEncrypted:true,packet:{ciphertext:char}});
db.data.get("profileVaultInbox").set(mk("0").id,{...mk("0"),status:"applied"});
db.data.get("profileVaultInbox").set(mk("1").id,mk("1"));
db.data.get("profileVaultInbox").set(mk("2").id,mk("2"));
const first=await adapter.listPendingInbox("owner",1);
assert.equal(first.length,1);
assert.equal(first[0].opId,mk("1").opId);
assert.equal((await adapter.listPendingInbox("owner",100)).length,2);
assert.deepEqual(await adapter.listPendingInbox("paty",100),[]);
console.log("NIÚMI pending inbox retrieval: PASS");
