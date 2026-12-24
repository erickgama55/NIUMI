import assert from "node:assert/strict";
import { createIndexedDbFamilyVaultInboxAdapter } from "../indexeddb-family-vault-inbox-adapter.mjs";

class FakeRequest {}
class FakeDB {
  constructor() {
    this.stores=new Map([["profileVaultInbox",new Map()],["vaultMeta",new Map()]]);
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
      settled=true;tx.error=new Error("abort");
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
      return {get:key=>request(()=>map.get(key)),getAll:()=>request(()=>[...map.values()]),put:value=>request(()=>map.set(value.id,value))};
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
await adapter.acceptInboxAndCursor("owner",[row],"cursor-1","cursor-1");
assert.equal((await adapter.listInbox("owner")).length,1);

const collision={...row,packet:{...packet,envelope:{...packet.envelope,data:"different-ciphertext"}}};
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[collision],"cursor-2","cursor-1"),/Colisión/);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-1");
assert.deepEqual(await adapter.listInbox("owner"),[row]);

const duplicatePageRow={...row,opId:"outbox:"+"b".repeat(64)};
await adapter.acceptInboxAndCursor("owner",[duplicatePageRow,duplicatePageRow],"cursor-duplicate","cursor-1");
assert.equal((await adapter.listInbox("owner")).filter(item=>item.opId===duplicatePageRow.opId).length,1);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-duplicate");

const samePageFirst={...row,opId:"outbox:"+"c".repeat(64)};
const samePageCollision={...samePageFirst,packet:{...packet,envelope:{...packet.envelope,data:"different-in-page"}}};
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[samePageFirst,samePageCollision],"cursor-collision","cursor-duplicate"),/Colisión/);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-duplicate");
assert.equal((await adapter.listInbox("owner")).some(item=>item.opId===samePageFirst.opId),false);
assert.equal((await adapter.listInbox("owner")).length,2,"A failed page collision must preserve both previously committed distinct operations.");

const patyRow={...row,profileId:"paty",opId:"outbox:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"};
await adapter.acceptInboxAndCursor("paty",[patyRow],"paty-cursor",null);
assert.equal((await adapter.listInbox("paty")).length,1);
assert.equal((await adapter.listInbox("owner")).length,2);
assert.equal(await adapter.getInboxCursor("paty"),"paty-cursor");

await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[], "cursor-unsafe"),/cursor esperado es obligatorio/);

const staleRow={...row,opId:"outbox:"+"d".repeat(64)};
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[staleRow],"cursor-stale",null),/Cursor de inbox obsoleto/);
assert.equal(await adapter.getInboxCursor("owner"),"cursor-duplicate");
assert.equal((await adapter.listInbox("owner")).some(item=>item.opId===staleRow.opId),false);

// Concurrent cursor compare-and-set is covered by the sync-engine race test;
// this minimal fake does not serialize independent IndexedDB transactions.
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[{...row,opId:"outbox:abc"}],"bad","cursor-duplicate"),/solo admite sobres cifrados/);
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[{...row,opId:"outbox:"+"A".repeat(64)}],"bad","cursor-duplicate"),/solo admite sobres cifrados/);
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[{...row,familyEncrypted:false}],"bad","cursor-duplicate"),/solo admite sobres cifrados/);
await assert.rejects(()=>adapter.listInbox("owner",101),/límite/);
// Re-delivery after processing must preserve local terminal metadata.
const processedRow={...row,opId:"outbox:"+"e".repeat(64)};
await adapter.acceptInboxAndCursor("owner",[processedRow],"cursor-processed","cursor-duplicate");
const processedKey="owner::"+processedRow.opId;
db.stores.get("profileVaultInbox").set(processedKey,{...db.stores.get("profileVaultInbox").get(processedKey),status:"applied",processedAt:"2026-12-21T12:00:00.000Z"});
await adapter.acceptInboxAndCursor("owner",[processedRow],"cursor-processed","cursor-processed");
const replayedProcessed=(await adapter.listInbox("owner")).find(item=>item.opId===processedRow.opId);
assert.equal(replayedProcessed.status,"applied","A replay must preserve terminal inbox status.");
assert.equal(replayedProcessed.processedAt,"2026-12-21T12:00:00.000Z","A replay must preserve processing metadata.");

// Epoch acceptance is checked inside the same transaction as inbox + cursor.
const epochId="f".repeat(64), epochFingerprint="1".repeat(64);
const activeEpoch={manifest:{epochId,epochSequence:7,profileIds:["owner"]},fingerprint:epochFingerprint};
db.stores.get("vaultMeta").set("familyVaultEpoch",{id:"familyVaultEpoch",value:{manifest:{epochId,epochSequence:7},fingerprint:epochFingerprint}});
const epochRow={...row,opId:"outbox:"+"9".repeat(64),epochId};
await adapter.acceptInboxAndCursor("owner",[epochRow],"epoch-cursor-1",await adapter.getInboxCursor("owner"),activeEpoch);
assert.equal(await adapter.getInboxCursor("owner"),"epoch-cursor-1");
assert.equal((await adapter.listInbox("owner")).some(item=>item.opId===epochRow.opId),true);
// Simulate a restore committing a newer epoch after the page was validated
// but before its acceptance transaction starts. Neither inbox nor cursor moves.
db.stores.get("vaultMeta").set("familyVaultEpoch",{id:"familyVaultEpoch",value:{manifest:{epochId:"2".repeat(64),epochSequence:8},fingerprint:"3".repeat(64)}});
const staleEpochRow={...epochRow,opId:"outbox:"+"8".repeat(64)};
await assert.rejects(()=>adapter.acceptInboxAndCursor("owner",[staleEpochRow],"epoch-cursor-2","epoch-cursor-1",activeEpoch),/época activa cambió/);
assert.equal(await adapter.getInboxCursor("owner"),"epoch-cursor-1");
assert.equal((await adapter.listInbox("owner")).some(item=>item.opId===staleEpochRow.opId),false);

console.log("NIÚMI IndexedDB encrypted inbox adapter: PASS");
