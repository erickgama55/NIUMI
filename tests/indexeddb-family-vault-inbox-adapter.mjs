import assert from "node:assert/strict";
import { createIndexedDbFamilyVaultInboxAdapter } from "../indexeddb-family-vault-inbox-adapter.mjs";

class FakeRequest {}
class FakeDB {
  constructor() {
    this.stores=new Map([
      ["profileVaultInbox",new Map()],
      ["vaultMeta",new Map()]
    ]);
    this.objectStoreNames={contains:name=>this.stores.has(name)};
  }
  transaction(names,mode) {
    const list=Array.isArray(names)?names:[names];
    const staged=new Map(list.map(name=>[name,new Map(this.stores.get(name))]));
    let pending=0,scheduled=false,settled=false;
    const tx={error:null,oncomplete:null,onabort:null,onerror:null};
    const complete=()=>{
      if(pending||scheduled||settled)return;
      scheduled=true;
      queueMicrotask(()=>{
        scheduled=false;
        if(pending||settled)return;
        settled=true;
        if(mode==="readwrite")for(const [name,map] of staged)this.stores.set(name,map);
        tx.oncomplete?.();
      });
    };
    tx.abort=()=>{
      if(settled)return;
      settled=true;
      tx.error=new Error("abort");
      queueMicrotask(()=>tx.onabort?.());
    };
    tx.objectStore=name=>{
      if(!list.includes(name))throw new Error("store not in transaction");
      const map=staged.get(name);
      const request=work=>{
        const req=new FakeRequest();pending++;scheduled=false;
        queueMicrotask(()=>{
          if(settled){pending--;return;}
          try{req.result=work();req.onsuccess?.();}
          catch(error){req.error=error;req.onerror?.();tx.error=error;tx.onerror?.();}
          pending--;complete();
        });
        return req;
      };
      return {
        get:key=>request(()=>map.get(key)),
        getAll:()=>request(()=>[...map.values()]),
        put:value=>request(()=>map.set(value.id,value))
      };
    };
    return tx;
  }
}

const db=new FakeDB();
const adapter=createIndexedDbFamilyVaultInboxAdapter(db);
const packet={application:"NIUMI-FAMILY-DATA",version:1,profileId:"owner",store:"outbox",recordId:"opaque",envelope:{application:"NIUMI-VAULT-DATA",version:1,cipher:"AES-256-GCM",iv:"iv",data:"ciphertext"}};
const row={opId:"outbox:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",profileId:"owner",kind:"family-outbox-v1",familyEncrypted:true,packet,createdAt:"2026-12-20T00:00:00.000Z"};

await adapter.acceptInboxAndCursor("owner",[row],"cursor-1",null);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-1");
assert.deepEqual(await adapter.listInbox("owner"),[row]);
assert.deepEqual(await adapter.listInbox("paty"),[]);

// Replaying the same page is idempotent.
await adapter.acceptInboxAndCursor("owner",[row],"cursor-1","cursor-1");
assert.equal((await adapter.listInbox("owner")).length,1);

// Same operation identity with different ciphertext must fail closed and
// leave the existing row and cursor unchanged.
const collision={...row,packet:{...packet,envelope:{...packet.envelope,data:"different-ciphertext"}}};
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[collision],"cursor-2","cursor-1"),/Colisión/);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-1");
assert.deepEqual(await adapter.listInbox("owner"),[row]);

// Duplicate operation identities inside one page are deduplicated when the
// encrypted packet is byte-for-byte equivalent at the stable-object level.
const duplicatePageRow={...row,opId:"outbox:"+"b".repeat(64)};
await adapter.acceptInboxAndCursor("owner",[duplicatePageRow,duplicatePageRow],"cursor-duplicate","cursor-1");
assert.equal((await adapter.listInbox("owner")).filter(item=>item.opId===duplicatePageRow.opId).length,1);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-duplicate");

// A same-page identity collision aborts the entire page and must not advance
// its cursor or persist the first row from that page.
const samePageFirst={...row,opId:"outbox:"+"c".repeat(64)};
const samePageCollision={...samePageFirst,packet:{...packet,envelope:{...packet.envelope,data:"different-in-page"}}};
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[samePageFirst,samePageCollision],"cursor-collision","cursor-duplicate"),/Colisión/);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-duplicate");
assert.equal((await adapter.listInbox("owner")).some(item=>item.opId===samePageFirst.opId),false);
assert.equal((await adapter.listInbox("owner")).length,2,
  "A failed page collision must preserve both previously committed distinct operations.");

// A different profile cannot read or overwrite the owner's inbox row.
const patyRow={...row,profileId:"paty",opId:"outbox:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"};
await adapter.acceptInboxAndCursor("paty",[patyRow],"paty-cursor",null);
assert.equal((await adapter.listInbox("paty")).length,1);
assert.equal((await adapter.listInbox("owner")).length,2,
  "Owner inbox must retain the original row plus the distinct same-page operation.");
assert.equal(await adapter.getInboxCursor("paty"),"paty-cursor");

// Omitting the expected cursor is rejected; all direct callers must use CAS.
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner[],",[], "cursor-unsafe"),/cursor esperado es obligatorio/);

// A delayed page fetched from an older cursor must not overwrite newer progress.
const staleRow={...row,opId:"outbox:"+"d".repeat(64)};
await assert.rejects(
  ()=>adapter.acceptInboxAndCursor("owner",[staleRow],"cursor-stale", null),
  /Cursor de inbox obsoleto/
);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-duplicate");
assert.equal((await adapter.listInbox("owner")).some(item=>item.opId===staleRow.opId),false);

// Two concurrent page responses based on the same cursor cannot both commit.
const concurrentA={...row,opId:"outbox:"+"e".repeat(64)};
const concurrentB={...row,opId:"outbox:"+"f".repeat(64)};
const concurrent=await Promise.allSettled([
  adapter.acceptInboxAndCursor("owner",[concurrentA],"cursor-race-a","cursor-duplicate"),
  adapter.acceptInboxAndCursor("owner",[concurrentB],"cursor-race-b","cursor-duplicate")
]);
assert.equal(concurrent.filter(item=>item.status==="fulfilled").length,1);
assert.equal(concurrent.filter(item=>item.status==="rejected").length,1);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-race-a");
assert.equal((await adapter.listInbox("owner")).some(item=>item.opId===concurrentB.opId),false);

await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[{...row,opId:"outbox:abc"}],"bad","cursor-duplicate"),/solo admite sobres cifrados/,
  "Malformed operation IDs must be rejected before entering the inbox.");
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[{...row,opId:"outbox:"+"A".repeat(64)}],"bad","cursor-duplicate"),/solo admite sobres cifrados/,
  "Uppercase operation IDs must be rejected because authenticated IDs are canonical lowercase hex.");
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[{...row,familyEncrypted:false}],"bad","cursor-duplicate"),/solo admite sobres cifrados/);
await assert.rejects(()=>adapter.listInbox("owner",101),/límite/);
console.log("NIÚMI IndexedDB encrypted inbox adapter: PASS");
