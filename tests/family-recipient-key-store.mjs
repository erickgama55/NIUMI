import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { indexedDB } from "fake-indexeddb";
globalThis.crypto ||= webcrypto;
import { createFamilyRecipientKeyPair } from "../family-profile-key-envelope.mjs";
import { createIndexedDbFamilyRecipientKeyStore } from "../family-recipient-key-store.mjs";

const dbName="niumi-family-recipient-key-store-"+crypto.randomUUID();
const open=indexedDB.open(dbName,1);
open.onupgradeneeded=()=>open.result.createObjectStore("vaultMeta",{keyPath:"id"});
const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error)});
const store=createIndexedDbFamilyRecipientKeyStore(db);
const pair=await createFamilyRecipientKeyPair();
const saved=await store.save({recipientUid:"recipient-a",keyId:"device-key-0001",keyPair:pair});
assert.equal(saved.recipientUid,"recipient-a");
assert.equal("privateKey" in saved,false);
assert.equal(pair.privateKey.extractable,false);
const loaded=await store.get({recipientUid:"recipient-a",keyId:"device-key-0001"});
assert.equal(loaded.privateKey.extractable,false);
assert.equal(loaded.privateKey.type,"private");
assert.deepEqual(loaded.publicKey,saved.publicKey);
const duplicatePair=await createFamilyRecipientKeyPair();
await assert.rejects(()=>store.save({recipientUid:"recipient-a",keyId:"device-key-0001",keyPair:duplicatePair}),
  /no se reemplaza una clave/);
const stillOriginal=await store.get({recipientUid:"recipient-a",keyId:"device-key-0001"});
assert.deepEqual(stillOriginal.publicKey,saved.publicKey,
  "A repeated key ID must never replace the private key that may already have active grants.");
assert.deepEqual(await store.save({recipientUid:"recipient-a",keyId:"device-key-0001",keyPair:pair}),saved,
  "Saving the exact same key identity is idempotent.");
assert.equal(await store.get({recipientUid:"recipient-b",keyId:"device-key-0001"}),null);
assert.deepEqual((await store.list("recipient-a")).map(row=>row.keyId),["device-key-0001"]);
assert.deepEqual(await store.list("recipient-b"),[]);
const extractable=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
const extractablePublic=await crypto.subtle.exportKey("jwk",extractable.publicKey);
await assert.rejects(()=>store.save({recipientUid:"recipient-a",keyId:"device-key-0002",
  keyPair:{privateKey:extractable.privateKey,publicKey:extractablePublic}}),/no exportable/);
db.close();
const reopened=indexedDB.open(dbName,1);
const db2=await new Promise((resolve,reject)=>{reopened.onsuccess=()=>resolve(reopened.result);reopened.onerror=()=>reject(reopened.error)});
const store2=createIndexedDbFamilyRecipientKeyStore(db2);
const afterRestart=await store2.get({recipientUid:"recipient-a",keyId:"device-key-0001"});
assert.equal(afterRestart.privateKey.extractable,false);
const peer=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);
const shared=await crypto.subtle.deriveBits({name:"ECDH",public:peer.publicKey},afterRestart.privateKey,256);
assert.equal(shared.byteLength,32);
await store2.remove({recipientUid:"recipient-a",keyId:"device-key-0001"});
assert.equal(await store2.get({recipientUid:"recipient-a",keyId:"device-key-0001"}),null);
db2.close();
console.log("NIÚMI local non-exportable recipient key persistence: PASS");
