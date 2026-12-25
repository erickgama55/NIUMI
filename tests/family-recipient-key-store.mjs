import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { indexedDB } from "fake-indexeddb";
globalThis.crypto ||= webcrypto;
import { createFamilyRecipientKeyPair } from "../family-profile-key-envelope.mjs";
import { createIndexedDbFamilyRecipientKeyStore } from "../family-recipient-key-store.mjs";

const dbName = "niumi-family-recipient-key-store-" + crypto.randomUUID();
const open = indexedDB.open(dbName, 1);
open.onupgradeneeded = () => open.result.createObjectStore("vaultMeta", { keyPath: "id" });
const db = await new Promise((resolve, reject) => {
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
const store = createIndexedDbFamilyRecipientKeyStore(db);
const pair = await createFamilyRecipientKeyPair();
const saved = await store.save({ recipientUid: "recipient-a", keyId: "device-key-0001", keyPair: pair });
assert.equal(saved.recipientUid, "recipient-a");
assert.equal(saved.keyId, "device-key-0001");
assert.equal("privateKey" in saved, false, "Save result must not expose the private key.");
assert.equal(pair.privateKey.extractable, false);
const loaded = await store.get({ recipientUid: "recipient-a", keyId: "device-key-0001" });
assert.equal(loaded.privateKey.extractable, false);
assert.equal(loaded.privateKey.type, "private");
assert.deepEqual(loaded.publicKey, saved.publicKey);
assert.equal(await store.get({ recipientUid: "recipient-b", keyId: "device-key-0001" }), null,
  "A different Firebase UID must not resolve this device key.");
assert.deepEqual((await store.list("recipient-a")).map(row => row.keyId), ["device-key-0001"]);
assert.deepEqual(await store.list("recipient-b"), []);
await assert.rejects(() => store.save({
  recipientUid: "recipient-a", keyId: "device-key-0002",
  keyPair: { ...pair, privateKey: await crypto.subtle.exportKey("pkcs8", pair.privateKey).then(bytes =>
    crypto.subtle.importKey("pkcs8", bytes, pair.privateKey.algorithm, true, ["deriveBits"])) }
}), /no exportable|no exportable|no exportable|no exportable/i).catch(async () => {
  await assert.rejects(() => store.save({
    recipientUid: "recipient-a", keyId: "device-key-0002",
    keyPair: { ...pair, privateKey: await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]).then(keys => keys.privateKey) }
  }), /no exportable|no exportable|no exportable|no exportable/i);
});
db.close();
const reopened = indexedDB.open(dbName, 1);
const db2 = await new Promise((resolve, reject) => {
  reopened.onsuccess = () => resolve(reopened.result);
  reopened.onerror = () => reject(reopened.error);
});
const afterRestart = await createIndexedDbFamilyRecipientKeyStore(db2)
  .get({ recipientUid: "recipient-a", keyId: "device-key-0001" });
assert.equal(afterRestart.privateKey.extractable, false,
  "Private CryptoKey must survive browser restart without becoming extractable.");
const envelope = await crypto.subtle.deriveBits({
  name: "ECDH", public: await crypto.subtle.importKey("jwk", afterRestart.publicKey,
    { name: "ECDH", namedCurve: "P-256" }, false, [])
}, afterRestart.privateKey, 256);
assert.equal(envelope.byteLength, 32, "Persisted private key must remain usable for ECDH.");
await createIndexedDbFamilyRecipientKeyStore(db2).remove({
  recipientUid: "recipient-a", keyId: "device-key-0001"
});
assert.equal(await createIndexedDbFamilyRecipientKeyStore(db2)
  .get({ recipientUid: "recipient-a", keyId: "device-key-0001" }), null);
db2.close();
console.log("NIÚMI local non-exportable recipient key persistence: PASS");
